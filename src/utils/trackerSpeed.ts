// Gemessene individuelle Top-Speed-Werte aus den Tracker-Sessions eines Spielers.
//
// Bewusst KEINE Report-Metriken, kein trackerAnalysis-Summarywert, kein
// Teamdurchschnitt und keine Defaults: Die Teamvergleich-Spalte soll genau den
// höchsten tatsächlich im Tracker des Spielers gespeicherten Wert zeigen.

export interface MeasuredTopSpeed {
  value: number | null;
  sessionId?: string;
  date?: string;
  source?: 'session' | 'gps';
}

const toFiniteSpeed = (value: any): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  return num;
};

/**
 * Maximalwert über alle Tracker-Sessions des Spielers.
 * Quellen sind der Session-Maximalwert und die einzelnen GPS-Messpunkte.
 * Sprint-Unterwerte werden absichtlich nicht einbezogen: sie sind in den
 * vorhandenen BIN-Importen aus dem Session-Maxwert abgeleitet (+0,3 km/h) und
 * damit keine eigenständige Messung.
 */
export function getMeasuredTopSpeed(player: any): MeasuredTopSpeed {
  const playerId = String(player?.id ?? player?._docId ?? '');
  const history = Array.isArray(player?.trackerHistory) ? player.trackerHistory : [];
  let best: MeasuredTopSpeed = { value: null };

  for (const session of history) {
    if (!session) continue;

    // Nur Einträge, die eindeutig diesem Spieler gehören.
    const ownerId = String(session.spielerId ?? session.playerId ?? '');
    if (ownerId && playerId && ownerId !== playerId) continue;

    const date = String(session.datum ?? session.sessionDate ?? session.date ?? '').slice(0, 10) || undefined;
    const sessionId = String(session.id ?? '') || undefined;
    const candidates: Array<{ value: number; source: 'session' | 'gps' }> = [];

    const sessionMax = toFiniteSpeed(session.maxGeschwindigkeitKmh ?? session.maxSpeedKmh);
    if (sessionMax !== null) candidates.push({ value: sessionMax, source: 'session' });

    const points = Array.isArray(session.gpsPunkte) ? session.gpsPunkte : [];
    for (const point of points) {
      const pointSpeed = toFiniteSpeed(point?.geschwindigkeitKmh ?? point?.speedKmh ?? point?.geschwindigkeit);
      if (pointSpeed !== null) candidates.push({ value: pointSpeed, source: 'gps' });
    }

    for (const candidate of candidates) {
      if (best.value === null || candidate.value > best.value) {
        best = {
          value: candidate.value,
          sessionId,
          date,
          source: candidate.source
        };
      }
    }
  }

  return best;
}

export interface MedianTopSpeed {
  value: number | null;
  sessions: number;
}

/**
 * Median der Session-Maximalwerte über alle Tracker-Sessions des Spielers.
 *
 * Warum Median statt Maximum: Der höchste Einzelwert über 10–55 Sessions
 * landet bei fast jedem Spieler an derselben Obergrenze (~32,5 km/h) und
 * verwischt dadurch die echten positionsspezifischen Unterschiede (z. B.
 * Torhüter vs. Stürmer). Der Median beschreibt die typische Session-Spitze
 * und ist robuster gegen einzelne Ausreißer.
 *
 * Bewusst nur session.maxGeschwindigkeitKmh / maxSpeedKmh: einzelne
 * GPS-Punkte sind Momentanwerte und würden den „Top"-Wert nach unten ziehen.
 */
export function getMedianTopSpeed(player: any): MedianTopSpeed {
  const playerId = String(player?.id ?? player?._docId ?? '');
  const history = Array.isArray(player?.trackerHistory) ? player.trackerHistory : [];
  const values: number[] = [];

  for (const session of history) {
    if (!session) continue;

    // Nur Einträge, die eindeutig diesem Spieler gehören.
    const ownerId = String(session.spielerId ?? session.playerId ?? '');
    if (ownerId && playerId && ownerId !== playerId) continue;

    const sessionMax = toFiniteSpeed(session.maxGeschwindigkeitKmh ?? session.maxSpeedKmh);
    if (sessionMax !== null) values.push(sessionMax);
  }

  if (values.length === 0) return { value: null, sessions: 0 };

  values.sort((a, b) => a - b);
  const mid = Math.floor(values.length / 2);
  const median = values.length % 2 === 0
    ? (values[mid - 1] + values[mid]) / 2
    : values[mid];

  return { value: median, sessions: values.length };
}
