import { useState, useEffect, useCallback, useRef } from 'react';
import { collection, onSnapshot, doc, setDoc, deleteDoc, query, orderBy, getDocs } from 'firebase/firestore';
import { db, ensureAnonymousSession, isRetryableSnapshotError } from '../firebase';
import { getLocalCollection, saveLocalCollection, enqueueSyncOperation, getPendingLocalItems } from '../lib/offlineStorage';

function sanitizeFirestoreData<T>(obj: T): T {
  if (obj === undefined) return null as unknown as T;
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) {
    return obj.map(sanitizeFirestoreData).filter(v => v !== undefined) as unknown as T;
  }
  const clean: Record<string, any> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      clean[key] = sanitizeFirestoreData(value);
    }
  }
  return clean as T;
}

// Club-aware collection prefix - set synchronously by ClubProvider before child renders
let CLUB_PREFIX = '';
let CLUB_IS_DEMO = true;
let CLUB_READONLY = true;

export function setClubPrefix(prefix: string, isDemo: boolean) {
  CLUB_PREFIX = isDemo ? '' : `_${prefix}`;
  CLUB_IS_DEMO = isDemo;
  CLUB_READONLY = false;
}

// Allow enabling writes while keeping the (empty) demo prefix so no data is lost
export function setClubReadOnly(readOnly: boolean) {
  CLUB_READONLY = readOnly;
}

function prefixed(name: string): string {
  return `${name}${CLUB_PREFIX}`;
}

function isReadOnly(): boolean {
  return CLUB_READONLY;
}

// ── Automatische Versions-Archivierung ──────────────────────────────────────
// Jede Änderung an jedem Datensatz wird IMMER mit Tag, Datum und Uhrzeit
// (minutengenau nach einem Klick) in eigene History-Dokumente gesichert.
// So gehen Inhalte nie mehr verloren – weder durch eigene noch durch
// Kollegen-Änderungen. Versionen lassen sich jederzeit wiederherstellen.
function tsToReadable(ts: number): string {
  return new Date(ts).toLocaleString('de-DE', {
    weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  });
}

// Große Bild-Blobs (Base64) würden die History aufblähen → im Snapshot kürzen.
function trimImagesForHistory<T>(obj: T): T {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) {
    return obj.map(trimImagesForHistory).filter(v => v !== undefined) as unknown as T;
  }
  const out: Record<string, any> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (typeof val === 'string' && val.startsWith('data:') && val.length > 400) {
      out[key] = '[Bild ' + Math.round(val.length / 3) + 'KB gespeichert]';
    } else {
      out[key] = trimImagesForHistory(val);
    }
  }
  return out as T;
}

async function writeAutoHistory<T>(
  effectiveCollection: string,
  idField: keyof T,
  item: T,
  action: 'save' | 'delete'
) {
  try {
    if (effectiveCollection.endsWith('_history')) return;
    if (effectiveCollection.includes('_documents_content')) return;
    const itemId = String((item as any)[idField] || (item as any).id);
    const ts = Date.now();
    const { [idField]: _, ...snapshot } = item as any;
    const trimmed = trimImagesForHistory(sanitizeFirestoreData(snapshot));
    const histRef = doc(db, `${effectiveCollection}_history`, `${itemId}_${ts}_${Math.random().toString(36).slice(2, 7)}`);
    await setDoc(histRef, {
      itemId,
      ts,
      tsIso: new Date(ts).toISOString(),
      readable: tsToReadable(ts),
      action,
      data: trimmed
    });
  } catch (err) {
    console.error('[History] Archivierung fehlgeschlagen (nicht kritisch):', err);
  }
}

export function useCollectionSync<T>(
  collectionName: string,
  idField: keyof T = 'id' as keyof T,
  sortField?: string,
  sortDirection: 'asc' | 'desc' = 'asc',
  enabled: boolean = true
) {
  const [data, setData] = useState<T[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<Error | null>(null);
  const effectiveCollection = prefixed(collectionName);
  const prevCollectionRef = useRef(effectiveCollection);
  const dataRef = useRef<T[]>([]);

  // Offline-first: sofort lokale Daten (IndexedDB) anzeigen, bevor Firestore antwortet.
  useEffect(() => {
    let cancelled = false;
    getLocalCollection(effectiveCollection).then((localItems) => {
      if (cancelled) return;
      if (Array.isArray(localItems) && localItems.length > 0) {
        setData(localItems as T[]);
        dataRef.current = localItems as T[];
        setLoading(false);
      }
    }).catch((e) => console.warn(`[Offline] Lokale Daten für ${effectiveCollection} nicht lesbar:`, e));
    return () => { cancelled = true; };
  }, [effectiveCollection]);

  useEffect(() => {
    if (!enabled || !collectionName) {
      setLoading(false);
      return;
    }

    // Clear stale data when the club changes
    if (prevCollectionRef.current !== effectiveCollection) {
      setData([]);
      dataRef.current = [];
      prevCollectionRef.current = effectiveCollection;
    }

    setLoading(true);
    setError(null);

    // Watchdog (Anti-Haenger): Fall Backend/Regeln nicht antworten,
    // wird das Laden nach 9s garantiert beendet - die Seite bleibt IMMER nutzbar.
    // Sobald ein Snapshot eintrifft, wird er abgeschaltet (kein Fehlalarm).
    const watchdog = window.setTimeout(() => {
      setLoading(false);
      console.warn(`[Watchdog] ${effectiveCollection}: Sync nach 9s beendet (Firestore antwortete nicht) - lokale/zwischengespeicherte Daten bleiben sichtbar.`);
    }, 9000);

    const colRef = collection(db, effectiveCollection);
    const q = sortField ? query(colRef, orderBy(sortField as string, sortDirection)) : colRef;

    // Selbstheilung: Der Firebase-SDK erholt sich nach einem einmaligen
    // "permission-denied" NIE wieder (Listener bleibt "terminal" ohne Daten).
    // Deshalb wird bei Autorisierungs-/Netzwerkfehlern nach kurzer Pause ein
    // NEUER Listener erstellt und die (anonyme) Anmeldung bei Bedarf erneuert.
    let stopped = false;
    let currentUnsubscribe: (() => void) | null = null;
    let retryTimer: number | null = null;
    let fallbackTimer: number | null = null;
    let retries = 0;
    let gotSnapshot = false;

    const applySnapshot = async (snapshot: { forEach: (cb: (docSnap: any) => void) => void }) => {
      gotSnapshot = true;
      window.clearTimeout(watchdog);
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
      const items: T[] = [];
      snapshot.forEach((docSnap) => {
        items.push({ [idField]: docSnap.id, ...docSnap.data() } as unknown as T);
      });

      if (sortField && !q) {
        items.sort((a: any, b: any) => {
          const valA = a[sortField];
          const valB = b[sortField];
          if (valA === undefined) return 1;
          if (valB === undefined) return -1;
          if (valA < valB) return sortDirection === 'asc' ? -1 : 1;
          if (valA > valB) return sortDirection === 'asc' ? 1 : -1;
          return 0;
        });
      }

      // Offline-first: Server-Snapshot mit lokalen Quellen (Sync-Queue,
      // IndexedDB-Cache UND In-Memory-Stand) vereinigen. Ein zeitweiser
      // spärlicher Serverstand darf die lokal vorhandenen Einheiten NICHT
      // ausblenden - sonst verschwinden nach einem Write alle Einheiten.
      try {
        const [pending, cached] = await Promise.all([
          getPendingLocalItems(effectiveCollection),
          getLocalCollection(effectiveCollection),
        ]);
        const idKey = (it: any) => String(it?.[idField] || it?.id);

        const setMap = new Map<string, any>();
        const deleteIds = new Set<string>();
        for (const op of pending) {
          if (op.operation === 'SET' && op.data) setMap.set(op.itemId, op.data);
          else if (op.operation === 'DELETE') deleteIds.add(op.itemId);
        }
        let mergedItems = items;
        if (deleteIds.size > 0) {
          mergedItems = items.filter((it) => !deleteIds.has(idKey(it)));
        }
        for (const [pid, pdata] of setMap) {
          const idx = mergedItems.findIndex((it) => idKey(it) === pid);
          const obj = { [idField]: pid, ...pdata } as unknown as T;
          if (idx >= 0) mergedItems[idx] = obj;
          else mergedItems.push(obj);
        }
        // Cache-Union: lokal bekannte Elemente, die der Server (noch) nicht
        // hat, bleiben sichtbar und gehen NICHT verloren.
        for (const source of [cached, dataRef.current]) {
          if (!Array.isArray(source)) continue;
          const known = new Set(mergedItems.map(idKey));
          for (const localItem of source) {
            const ck = idKey(localItem);
            if (!ck || deleteIds.has(ck)) continue;
            if (!known.has(ck)) {
              mergedItems.push(localItem as T);
              known.add(ck);
            }
          }
        }
        if (stopped) return;
        setData(mergedItems);
        dataRef.current = mergedItems;
        setLoading(false);
        // Caching: Firestore-Stand + offene Writes + Cache-Union lokal spiegeln.
        saveLocalCollection(effectiveCollection, mergedItems).catch((e) =>
          console.warn(`[Offline] Cache ${effectiveCollection} nicht geschrieben:`, e)
        );
      } catch (e) {
        if (stopped) return;
        console.warn(`[Offline] Merge der offenen Writes fehlgeschlagen:`, e);
        setData(items);
        dataRef.current = items;
        setLoading(false);
      }
    };

    const startListener = () => {
      if (stopped) return;
      if (currentUnsubscribe) currentUnsubscribe();
      currentUnsubscribe = onSnapshot(
        q,
        (snapshot) => { void applySnapshot(snapshot); },
        (err) => {
          if (stopped) return;
          console.error(`[Firestore] Error ${effectiveCollection}:`, err.message);
          setError(err);
          setLoading(false);
          // Bei (teils temporären) Autorisierungs-/Netzwerkfehlern erneut verbinden.
          if (isRetryableSnapshotError(err) && retries < 4) {
            retries += 1;
            const delay = 1500 * Math.pow(2, retries - 1);
            retryTimer = window.setTimeout(() => {
              if (stopped) return;
              void ensureAnonymousSession();
              startListener();
            }, delay);
          } else {
            // Nicht behebbar -> Watchdog aus, lokale Daten bleiben sichtbar.
            window.clearTimeout(watchdog);
          }
        }
      );
    };

    startListener();

    // Direktlese-Fallback: Wenn der Streaming-Listener (WebChannel/Langpoll)
    // in diesem Netz dauerhaft hängt, holt ein einzelner getDocs den echten
    // Firestore-Stand. Rein lesend - keine neuen Daten, keine Löschungen.
    fallbackTimer = window.setTimeout(() => {
      if (stopped || gotSnapshot) return;
      void (async () => {
        try {
          const snap = await getDocs(q);
          if (stopped || gotSnapshot) return;
          await applySnapshot(snap);
          console.info(`[Firestore] Direktlese-Fallback ${effectiveCollection}: ${snap.size} Datensätze geladen.`);
        } catch (e: any) {
          console.warn(`[Firestore] Direktlese-Fallback ${effectiveCollection} fehlgeschlagen:`, e?.message || e);
        }
      })();
    }, 2500);

    return () => {
      stopped = true;
      if (currentUnsubscribe) currentUnsubscribe();
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
      window.clearTimeout(watchdog);
    };
  }, [effectiveCollection, idField, sortField, sortDirection, enabled]);

  const addOrUpdateItem = useCallback(
    async (item: T) => {
      const id = String((item as any)[idField] || (item as any).id);
      if (!id) return;

      const optimistic = (prev: T[]) => {
        const index = prev.findIndex((x) => String((x as any)[idField] || (x as any).id) === id);
        if (index >= 0) {
          const updated = [...prev];
          updated[index] = item;
          return updated;
        }
        return sortDirection === 'desc' ? [item, ...prev] : [...prev, item];
      };
      const next = optimistic(dataRef.current);
      setData(next);
      dataRef.current = next;
      saveLocalCollection(effectiveCollection, next).catch(() => {});

      const docRef = doc(db, effectiveCollection, id);
      const { [idField]: _, ...dataToSave } = item as any;
      const sanitized = sanitizeFirestoreData(dataToSave);

      try {
        await setDoc(docRef, sanitized, { merge: true });
        await writeAutoHistory(effectiveCollection, idField, item, 'save');
      } catch (err) {
        console.error(`Error saving item to Firestore ${effectiveCollection}/${id}:`, err);
        // Offline-first: Write in Warteschlange legen statt Fehler werfen,
        // damit das Speichern UI-seitig als Erfolg durchgeht und die Daten
        // lokal erhalten bleiben. Sobald Auth/Wiederholung verfügbar ist,
        // wird der Write automatisch nachgespielt.
        enqueueSyncOperation(effectiveCollection, String(idField), 'SET', id, item).catch(() => {});
        return;
      }
    },
    [effectiveCollection, idField, sortDirection]
  );

  const removeItem = useCallback(
    async (id: string | number) => {
      const idStr = String(id);
      if (!idStr) return;

      const next = dataRef.current.filter((x) => String((x as any)[idField] || (x as any).id) !== idStr);
      setData(next);
      dataRef.current = next;
      saveLocalCollection(effectiveCollection, next).catch(() => {});

      const docRef = doc(db, effectiveCollection, idStr);
      try {
        const deletedItem = data.find((x) => String((x as any)[idField] || (x as any).id) === idStr) as unknown as T;
        if (deletedItem) {
          await writeAutoHistory(effectiveCollection, idField, deletedItem, 'delete');
        }
        await deleteDoc(docRef);
      } catch (err) {
        console.error(`Error removing item from Firestore ${effectiveCollection}/${idStr}:`, err);
        enqueueSyncOperation(effectiveCollection, String(idField), 'DELETE', idStr, {}).catch(() => {});
        throw err;
      }
    },
    [effectiveCollection, idField, data]
  );

  const saveItem = useCallback(
    async (id: string, item: T) => {
      const optimistic = (prev: T[]) => {
        const index = prev.findIndex((x) => String((x as any)[idField] || (x as any).id) === id);
        if (index >= 0) {
          const updated = [...prev];
          updated[index] = item;
          return updated;
        }
        return sortDirection === 'desc' ? [item, ...prev] : [...prev, item];
      };
      const next = optimistic(dataRef.current);
      setData(next);
      dataRef.current = next;
      saveLocalCollection(effectiveCollection, next).catch(() => {});

      const docRef = doc(db, effectiveCollection, id);
      const { [idField]: _, ...dataToSave } = item as any;
      const sanitized = sanitizeFirestoreData(dataToSave);
      try {
        await setDoc(docRef, sanitized, { merge: true });
        await writeAutoHistory(effectiveCollection, idField, item, 'save');
      } catch (err) {
        console.error(`Error saving item to Firestore ${effectiveCollection}/${id}:`, err);
        enqueueSyncOperation(effectiveCollection, String(idField), 'SET', id, item).catch(() => {});
        return;
      }
    },
    [effectiveCollection, idField, sortDirection]
  );

  return {
    data,
    items: data,
    loading,
    error,
    addOrUpdateItem,
    saveItem,
    removeItem,
  };
}
