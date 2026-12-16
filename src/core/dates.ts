// Dates "locales" au format YYYY-MM-DD (heure de Paris), semaines ISO 8601.
// Toute l'arithmétique passe par des timestamps UTC à minuit : aucun effet
// des changements d'heure.

export type YMD = string;
export type WeekKey = string; // "2026-W51"

const pad = (n: number) => String(n).padStart(2, '0');
const DAY = 86_400_000;

function toUTC(s: YMD): number {
  const [y, m, d] = s.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}
function fromUTC(t: number): YMD {
  const dt = new Date(t);
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function isYMD(s: unknown): s is YMD {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return fromUTC(toUTC(s)) === s;
}

export const addDays = (s: YMD, n: number): YMD => fromUTC(toUTC(s) + n * DAY);
/** a - b en jours */
export const diffDays = (a: YMD, b: YMD): number => Math.round((toUTC(a) - toUTC(b)) / DAY);
/** 1 = lundi … 7 = dimanche */
export function dayOfWeek(s: YMD): number {
  const g = new Date(toUTC(s)).getUTCDay();
  return g === 0 ? 7 : g;
}

export function isoWeek(s: YMD): { year: number; week: number } {
  const thursday = addDays(s, 4 - dayOfWeek(s));
  const year = Number(thursday.slice(0, 4));
  const week = Math.floor(diffDays(thursday, `${year}-01-01`) / 7) + 1;
  return { year, week };
}

export function weekKey(s: YMD): WeekKey {
  const { year, week } = isoWeek(s);
  return `${year}-W${pad(week)}`;
}

export function parseWeekKey(k: WeekKey): { year: number; week: number } {
  const m = /^(\d{4})-W(\d{2})$/.exec(k);
  if (!m) throw new Error(`Semaine invalide : ${k}`);
  return { year: Number(m[1]), week: Number(m[2]) };
}

export function weekMonday(k: WeekKey): YMD {
  const { year, week } = parseWeekKey(k);
  const jan4 = `${year}-01-04`;
  const monday1 = addDays(jan4, 1 - dayOfWeek(jan4));
  return addDays(monday1, (week - 1) * 7);
}

export const weekDays = (k: WeekKey): YMD[] => {
  const mon = weekMonday(k);
  return Array.from({ length: 7 }, (_, i) => addDays(mon, i));
};
export const weekThursday = (k: WeekKey): YMD => addDays(weekMonday(k), 3);
export const addWeeks = (k: WeekKey, n: number): WeekKey => weekKey(addDays(weekMonday(k), 7 * n));
export const weeksInYear = (year: number): number => isoWeek(`${year}-12-28`).week;
/** Mois (YYYY-MM) auquel appartient une semaine : celui de son jeudi. */
export const weekMonth = (k: WeekKey): string => weekThursday(k).slice(0, 7);

export function todayParis(now: Date = new Date()): YMD {
  // en-CA formate en YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

const fmt = (opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('fr-FR', { ...opts, timeZone: 'UTC' });
const fmtShort = fmt({ weekday: 'short', day: 'numeric', month: 'short' });
const fmtLong = fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fmtDM = fmt({ day: 'numeric', month: 'short' });

export const formatShort = (s: YMD) => fmtShort.format(new Date(toUTC(s)));
export const formatLong = (s: YMD) => fmtLong.format(new Date(toUTC(s)));
export const formatDayMonth = (s: YMD) => fmtDM.format(new Date(toUTC(s)));
