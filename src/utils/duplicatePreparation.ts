// Deep-Copy der kompletten Sommervorbereitung in die Wintervorbereitung.
// Quelle sind sowohl die Vorbereitungs-Tabelle (vorbereitung_sommer) als auch
// die detailreichen Trainingseinheiten (training_sessions) des Sommerzeitraums.
// Alle Einträge werden chronologisch auf die gewählten Trainingstage verteilt.

import { toIsoDate } from './trainingRules';

export const SUMMER_PREP_START = '2026-07-06';
export const SUMMER_PREP_END = '2026-08-16';
export const DEFAULT_WINTER_PREP_START = '2027-01-05';

export const WEEKDAY_SHORT_DE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'] as const;
export const WEEKDAY_LONG_DE = [
  'Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'
] as const;

export const parseIsoDate = (iso: string): Date => new Date(`${iso}T12:00:00`);

const isoWeek = (date: Date): number => {
  const target = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNumber = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNumber);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  return Math.ceil(((target.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
};

/** Datum des n. gewählten Trainingstags, beginnend am Startdatum (inklusive). */
export const buildConsecutiveTrainingDates = (
  startDate: string,
  weekdays: number[],
  count: number
): string[] => {
  const dates: string[] = [];
  const iso = toIsoDate(startDate);
  if (!iso || weekdays.length === 0 || count <= 0) return dates;
  const cursor = parseIsoDate(iso);
  if (isNaN(cursor.getTime())) return dates;

  let guard = 0;
  while (dates.length < count && guard < 20000) {
    guard++;
    if (weekdays.includes(cursor.getDay())) dates.push(toIsoDate(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return dates;
};

const deepClone = <T,>(value: T): T => {
  if (typeof structuredClone === 'function') {
    try { return structuredClone(value); } catch { /* Fallback unten */ }
  }
  return JSON.parse(JSON.stringify(value ?? null)) as T;
};

export interface DuplicatePreparationInput {
  summerUnits: any[];
  summerSessions: any[];
  startDate: string;
  trainingDays: number[];
  now?: number;
}

export interface DuplicatePreparationResult {
  winterUnits: any[];
  winterSessions: any[];
  endDate: string;
  total: number;
}

/**
 * Erzeugt vollständig neue, unabhängige Einträge. Die Reihenfolge folgt dem
 * ursprünglichen Sommerdatum (Vorbereitungstabelle und Trainingsplanung
 * gemeinsam); Einheit 1 landet auf dem 1. gewählten Trainingstag usw.
 */
export const duplicateSummerPreparation = ({
  summerUnits = [],
  summerSessions = [],
  startDate,
  trainingDays,
  now = Date.now()
}: DuplicatePreparationInput): DuplicatePreparationResult => {
  const sources = [
    ...(Array.isArray(summerUnits) ? summerUnits : []).map(item => ({
      kind: 'unit' as const, item, date: toIsoDate(item?.date || item?.datum)
    })),
    ...(Array.isArray(summerSessions) ? summerSessions : []).map(item => ({
      kind: 'session' as const, item, date: toIsoDate(item?.date)
    }))
  ]
    .filter(entry => !!entry.date)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.kind === 'unit' ? -1 : 1));

  const dates = buildConsecutiveTrainingDates(startDate, trainingDays, sources.length);
  const winterUnits: any[] = [];
  const winterSessions: any[] = [];
  let teCounter = 0;

  sources.forEach((source, index) => {
    const iso = dates[index];
    if (!iso) return;
    const date = parseIsoDate(iso);
    const clone = deepClone(source.item);

    if (source.kind === 'unit') {
      teCounter += 1;
      winterUnits.push({
        ...clone,
        id: `winter_${now}_u_${index}`,
        date: iso,
        datum: iso,
        day: WEEKDAY_SHORT_DE[date.getDay()],
        wochentag: WEEKDAY_LONG_DE[date.getDay()],
        kw: isoWeek(date),
        te: teCounter,
        duplicatedFrom: source.item?.id || null
      });
    } else {
      winterSessions.push({
        ...clone,
        id: `ts_${now}_w_${index}`,
        date: iso,
        weekday: WEEKDAY_LONG_DE[date.getDay()],
        duplicatedFrom: source.item?.id || null
      });
    }
  });

  const lastDate = dates[dates.length - 1] || toIsoDate(startDate);
  return {
    winterUnits,
    winterSessions,
    endDate: lastDate,
    total: winterUnits.length + winterSessions.length
  };
};
