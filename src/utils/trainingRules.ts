// Zentrale Regeln für die Trainingsplanung.
// Sonntag und Mittwoch sind gesperrt; die "letzte reguläre Trainingseinheit"
// ist die Quelle für die Kaderübernahme bei neuen Einheiten.

/** 0 = Sonntag, 3 = Mittwoch. */
export const BLOCKED_TRAINING_WEEKDAYS = [0, 3] as const;

/** Datum (YYYY-MM-DD, DD.MM.YYYY oder Date) sicher auf ISO normalisieren. */
export const toIsoDate = (value: any): string => {
  if (!value) return '';
  if (value instanceof Date) {
    if (isNaN(value.getTime())) return '';
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
  }
  const raw = String(value).trim();
  const iso = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  const german = raw.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/);
  if (german) {
    let year = Number(german[3]);
    if (year < 100) year += 2000;
    return `${year}-${german[1].padStart(2, '0')}-${german[2].padStart(2, '0')}`;
  }
  const parsed = new Date(raw);
  if (isNaN(parsed.getTime())) return '';
  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
};

/**
 * ISO-Datum (YYYY-MM-DD) als LOKALES Datum parsen.
 * `new Date('2026-02-08')` wird von JavaScript als UTC interpretiert und kann
 * in positiven Zeitzonen zum Vortag werden. Mit 12:00 Uhr lokal ist der
 * Wochentag unabhängig von Sommer-/Winterzeit korrekt (Mo = 0 ... So = 6).
 */
export const parseLocalIsoDate = (value: string): Date => {
  const iso = String(value || '').match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!iso) return new Date(value);
  return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]), 12, 0, 0, 0);
};

export const getTrainingWeekday = (value: any): number | null => {
  const iso = toIsoDate(value);
  if (!iso) return null;
  const date = new Date(`${iso}T12:00:00`);
  return isNaN(date.getTime()) ? null : date.getDay();
};

/** Sonntag (0) und Mittwoch (3) dürfen keine Trainingseinheit sein. */
export const isBlockedTrainingWeekday = (value: any): boolean => {
  const weekday = getTrainingWeekday(value);
  return weekday === 0 || weekday === 3;
};

const PLATZHALTER_INHALTE = ['Aktivierung', 'Hauptteil', 'SP Hauptteil 2', 'Schluss', '—'];

/**
 * Konkrete Inhalte im Sinne der Mittwoch-Ausnahme: echte Trainingsübungen,
 * Skizzen/Bilder oder detaillierte Abläufe in wichtigen Infos/Bemerkungen.
 * Leere Platzhalter und reine Spieltags-/Frei-Vorlagen zählen nicht.
 */
export const hasConcreteTrainingContent = (session: any): boolean => {
  const content = session?.content || {};
  const texts = [content.warmup, content.main1, content.main2, content.closing]
    .filter((text: any) => typeof text === 'string');
  const hasOwnText = texts.some((text: string) =>
    text.trim().length > 1 && !PLATZHALTER_INHALTE.includes(text.trim()));
  const hasImages = [content.warmupImages, content.main1Images, content.main2Images, content.closingImages]
    .some((images: any) => Array.isArray(images) && images.length > 0);
  const hasNotes = [session?.importantInfo, session?.remarks]
    .some((text: any) => {
      if (typeof text !== 'string') return false;
      const trimmed = text.trim();
      // "automatisch generiert am …" ist kein konkreter Trainingsinhalt.
      return trimmed.length > 1 && !/^automatisch generiert\b/i.test(trimmed);
    });
  const hasNoteImages = [session?.importantInfoImages, session?.remarksImages]
    .some((images: any) => Array.isArray(images) && images.length > 0);
  return hasOwnText || hasImages || hasNotes || hasNoteImages;
};

/** Keine Spiele, keine freien Tage, keine gesperrten Wochentage. */
export const isRegularTrainingSession = (session: any): boolean => {
  if (!session || !toIsoDate(session.date)) return false;
  if (isBlockedTrainingWeekday(session.date)) return false;
  const status = String(session.status || '').trim().toLowerCase();
  if (['spieltag', 'spielfrei', 'spiel frei', 'frei', 'pause'].includes(status)) return false;
  if (String(session.duration || '').trim().toLowerCase() === 'spieltag') return false;
  if (Number(session.loadLevel) === 0) return false;
  return true;
};

const sessionTime = (value: any): number => {
  const iso = toIsoDate(value);
  return iso ? new Date(`${iso}T12:00:00`).getTime() : 0;
};

/**
 * Letzte reguläre Einheit mit Teilnehmern – optional die letzte VOR einem
 * bestimmten Datum. Ohne Datum zählt der heutige Tag als Grenze: geplante
 * zukünftige Einheiten dürfen die Vorlage nicht überschreiben. Gibt es vor der
 * Grenze keine Einheit, wird die jüngste reguläre Einheit insgesamt verwendet.
 */
export const getLastRegularSession = (sessions: any[], beforeDate?: any): any | null => {
  const candidates = (Array.isArray(sessions) ? sessions : [])
    .filter(isRegularTrainingSession)
    .filter((session: any) => Array.isArray(session.players) && session.players.length > 0);
  if (candidates.length === 0) return null;

  const todayEnd = new Date(`${toIsoDate(new Date())}T23:59:59`).getTime();
  const before = beforeDate === undefined || beforeDate === null ? todayEnd : sessionTime(beforeDate);
  const prior = candidates.filter((session: any) => sessionTime(session.date) < before);
  const pool = prior.length > 0 ? prior : candidates;
  return [...pool].sort((a: any, b: any) => sessionTime(b.date) - sessionTime(a.date))[0] || null;
};
