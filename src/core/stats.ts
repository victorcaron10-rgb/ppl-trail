// Tout ce qui est « gagné » (XP, records, série, badges) est recalculé ici,
// à partir de l'historique brut. Rien de tout cela n'est stocké.
import { addWeeks, weekKey, weekMonth, type WeekKey, type YMD } from './dates';
import { renfoXp, type Renfo } from './renfo';
import { isRestWeek, requiredDays } from './race';
import type { Day, Joker, Session, SetEntry, Settings } from './types';

export const XP_SESSION = 100;
export const XP_WEEK = 150;
export const XP_RECORD = 25;
export const MAX_RECORDS_XP_PER_SESSION = 3;

export interface Perf {
  weight: number;
  reps: number;
}

export interface RecordInfo extends Perf {
  date: YMD;
  sessionId: string;
}

export interface WeekInfo {
  key: WeekKey;
  days: Day[];
  count: number;
  required: Day[];
  complete: boolean;
}

export type WeekStatus = 'complete' | 'current' | 'joker' | 'rest' | 'broken' | 'before';

export interface Badge {
  id: string;
  label: string;
  hint: string;
  earned: boolean;
  /** date / semaine d'obtention */
  when?: string;
}

export interface Stats {
  done: Session[];
  weeks: Map<WeekKey, WeekInfo>;
  weekStatus: Map<WeekKey, WeekStatus>;
  streak: number;
  bestStreak: number;
  validJokers: Joker[];
  records: Map<string, RecordInfo>;
  /** records battus par séance (ids d'exercice) */
  prBySession: Map<string, string[]>;
  xp: number;
  xpBySession: Map<string, number>;
  badges: Badge[];
}

export const isDone = (s: Session) => s.status === 'done' && !s.deletedAt;

export function sortChrono(a: Session, b: Session): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  return (a.validatedAt ?? a.createdAt) - (b.validatedAt ?? b.createdAt);
}

const counts = (s: SetEntry) => s.done && s.reps !== null && s.reps > 0;

/** Meilleure série d'un exercice dans une séance : plus lourd, puis plus de reps. */
export function bestSet(sets: SetEntry[]): Perf | null {
  let best: Perf | null = null;
  for (const s of sets) {
    if (!counts(s)) continue;
    const p = { weight: s.weight ?? 0, reps: s.reps! };
    if (!best || better(p, best)) best = p;
  }
  return best;
}

export const better = (a: Perf, b: Perf) => a.weight > b.weight || (a.weight === b.weight && a.reps > b.reps);

/** Jokers valides : 1 par mois (mois du jeudi de la semaine), le premier posé l'emporte. */
export function validJokers(jokers: Joker[]): Joker[] {
  const used = new Set<string>();
  const out: Joker[] = [];
  for (const j of [...jokers].sort((a, b) => a.createdAt - b.createdAt)) {
    const m = weekMonth(j.week);
    if (used.has(m)) continue;
    used.add(m);
    out.push(j);
  }
  return out;
}

export function computeStats(
  sessions: Session[],
  jokers: Joker[],
  settings: Pick<Settings, 'raceDate' | 'finishedRaces'>,
  today: YMD,
  renfos: Renfo[] = [],
): Stats {
  const done = sessions.filter(isDone).sort(sortChrono);
  const current = weekKey(today);

  // Semaines
  const weeks = new Map<WeekKey, WeekInfo>();
  for (const s of done) {
    const k = weekKey(s.date);
    let w = weeks.get(k);
    if (!w) {
      w = { key: k, days: [], count: 0, required: requiredDays(settings.raceDate, k), complete: false };
      weeks.set(k, w);
    }
    w.count++;
    if (!w.days.includes(s.day)) w.days.push(s.day);
  }
  for (const w of weeks.values()) w.complete = w.required.every((d) => w.days.includes(d));

  // Série
  const vj = validJokers(jokers);
  const jokerWeeks = new Set(vj.map((j) => j.week));
  const weekStatus = new Map<WeekKey, WeekStatus>();
  let streak = 0;
  let bestStreak = 0;
  const streakReached: Record<number, WeekKey> = {};
  if (done.length) {
    const first = weekKey(done[0].date);
    const last = [current, ...weeks.keys()].sort().pop()!;
    for (let k = first; k <= last; k = addWeeks(k, 1)) {
      const w = weeks.get(k);
      let st: WeekStatus;
      if (w?.complete) {
        st = 'complete';
        streak++;
        if (streak > bestStreak) bestStreak = streak;
        for (const n of [4, 12, 26]) if (streak >= n && !streakReached[n]) streakReached[n] = k;
      } else if (k >= current) st = 'current';
      else if (jokerWeeks.has(k)) st = 'joker';
      else if (isRestWeek(settings.raceDate, k)) st = 'rest';
      else {
        st = 'broken';
        streak = 0;
      }
      weekStatus.set(k, st);
    }
  }

  // Records
  const records = new Map<string, RecordInfo>();
  const prBySession = new Map<string, string[]>();
  for (const s of done) {
    const prs: string[] = [];
    for (const e of s.entries) {
      const b = bestSet(e.sets);
      if (!b) continue;
      const r = records.get(e.exerciseId);
      if (!r) {
        records.set(e.exerciseId, { ...b, date: s.date, sessionId: s.id }); // référence, pas un record
      } else if (better(b, r)) {
        records.set(e.exerciseId, { ...b, date: s.date, sessionId: s.id });
        prs.push(e.exerciseId);
      }
    }
    prBySession.set(s.id, prs);
  }

  // XP
  const xpBySession = new Map<string, number>();
  let xp = 0;
  for (const s of done) {
    const v = XP_SESSION + XP_RECORD * Math.min(MAX_RECORDS_XP_PER_SESSION, prBySession.get(s.id)!.length);
    xpBySession.set(s.id, v);
    xp += v;
  }
  for (const w of weeks.values()) if (w.complete) xp += XP_WEEK;
  xp += renfoXp(renfos);

  // Badges
  const firstComplete = [...weeks.values()].filter((w) => w.complete).map((w) => w.key).sort()[0];
  const firstPR = done.find((s) => prBySession.get(s.id)!.length > 0);
  const finished = [...settings.finishedRaces].sort()[0];
  const badges: Badge[] = [
    { id: 'week1', label: 'Première semaine', hint: 'Une semaine Push-Pull-Legs complète', earned: !!firstComplete, when: firstComplete },
    { id: 'streak4', label: '4 d’affilée', hint: '4 semaines complètes de suite', earned: !!streakReached[4], when: streakReached[4] },
    { id: 'streak12', label: '12 d’affilée', hint: '12 semaines complètes de suite', earned: !!streakReached[12], when: streakReached[12] },
    { id: 'streak26', label: '26 d’affilée', hint: '26 semaines complètes de suite', earned: !!streakReached[26], when: streakReached[26] },
    { id: 's50', label: '50 séances', hint: '50 séances validées', earned: done.length >= 50, when: done[49]?.date },
    { id: 's100', label: '100 séances', hint: '100 séances validées', earned: done.length >= 100, when: done[99]?.date },
    { id: 'pr1', label: 'Premier record', hint: 'Battre un record personnel', earned: !!firstPR, when: firstPR?.date },
    { id: 'race', label: 'Finisher', hint: 'Course terminée', earned: !!finished, when: finished },
  ];

  return { done, weeks, weekStatus, streak, bestStreak, validJokers: vj, records, prBySession, xp, xpBySession, badges };
}

// ── Niveaux ────────────────────────────────────────────────────────────────
export const LEVEL_NAMES = [
  'Plaine de la Lys',
  'Mont de Watten',
  'Mont Kokereel',
  'Scherpenberg',
  'Mont Aigu',
  'Mont Vidaigne',
  'Mont Rouge',
  'Mont Noir',
  'Mont Kemmel',
  'Mont des Cats',
  'Mont des Récollets',
  'Mont Cassel',
];

/** XP cumulée pour atteindre le niveau n (1-indexé) : chaque palier coûte 200 XP de plus que le précédent. */
export const levelThreshold = (n: number) => 300 * (n - 1) + 100 * (n - 1) * (n - 2);

export function levelName(n: number): string {
  return LEVEL_NAMES[n - 1] ?? `Légende des Monts ${n - LEVEL_NAMES.length}`;
}

export function levelFor(xp: number) {
  let n = 1;
  while (levelThreshold(n + 1) <= xp) n++;
  const from = levelThreshold(n);
  const to = levelThreshold(n + 1);
  return { level: n, name: levelName(n), nextName: levelName(n + 1), from, to, progress: (xp - from) / (to - from) };
}

/** Historique d'un exercice, du plus ancien au plus récent. */
export function exerciseHistory(done: Session[], exerciseId: string) {
  const out: { session: Session; sets: SetEntry[]; best: Perf }[] = [];
  for (const s of done) {
    const e = s.entries.find((x) => x.exerciseId === exerciseId);
    if (!e) continue;
    const best = bestSet(e.sets);
    if (best) out.push({ session: s, sets: e.sets.filter(counts), best });
  }
  return out;
}

