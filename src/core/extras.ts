// Course à pied et argent économisé : calculés depuis les données brutes.
import { addWeeks, diffDays, todayParis, weekKey, type WeekKey, type YMD } from './dates';
import type { Run, Settings } from './types';

export const liveRuns = (runs: Run[]) => runs.filter((r) => !r.deletedAt);

export interface RunTotals {
  count: number;
  km: number;
  dplus: number;
  seconds: number;
}

export function runTotals(runs: Run[]): RunTotals {
  return liveRuns(runs).reduce(
    (t, r) => ({ count: t.count + 1, km: t.km + r.distance, dplus: t.dplus + r.elevation, seconds: t.seconds + r.duration }),
    { count: 0, km: 0, dplus: 0, seconds: 0 },
  );
}

export const runsOfWeek = (runs: Run[], wk: WeekKey) => liveRuns(runs).filter((r) => weekKey(r.date) === wk);

/** Kilomètres par semaine sur les n dernières semaines (la plus ancienne en premier). */
export function weeklyKm(runs: Run[], current: WeekKey, n: number): { week: WeekKey; km: number; dplus: number }[] {
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const week = addWeeks(current, -i);
    const t = runTotals(runsOfWeek(runs, week));
    out.push({ week, km: t.km, dplus: t.dplus });
  }
  return out;
}

/** Allure en min/km, format 5'32. */
export function pace(km: number, seconds: number): string {
  if (!km || !seconds) return '–';
  const s = Math.round(seconds / km);
  return `${Math.floor(s / 60)}'${String(s % 60).padStart(2, '0')}`;
}

export function fmtHMS(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return h ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`;
}

/** Mont Cassel, point culminant des Monts de Flandres (176 m). */
export const CASSEL = 176;

// ── Argent économisé ─────────────────────────────────────────────────────
export function savingsStart(s: Pick<Settings, 'gymSince' | 'createdAt'>): YMD {
  return s.gymSince ?? todayParis(new Date(s.createdAt));
}

/** Économie cumulée au jour près (abonnement mensuel × 12 / 365 par jour, jour de départ inclus). */
export function savings(s: Pick<Settings, 'gymMonthly' | 'gymSince' | 'createdAt'>, today: YMD): number {
  const days = diffDays(today, savingsStart(s)) + 1;
  if (days <= 0 || s.gymMonthly <= 0) return 0;
  return Math.floor((days * s.gymMonthly * 12) / 365);
}

/** Date à laquelle le matériel est remboursé par l'économie (null si pas de coût). */
export function equipmentPaidOn(s: Pick<Settings, 'gymMonthly' | 'gymSince' | 'createdAt' | 'equipmentCost'>): YMD | null {
  if (s.equipmentCost <= 0 || s.gymMonthly <= 0) return null;
  const days = Math.ceil((s.equipmentCost * 365) / (s.gymMonthly * 12)) - 1;
  const start = new Date(savingsStart(s) + 'T00:00:00Z');
  start.setUTCDate(start.getUTCDate() + days);
  return start.toISOString().slice(0, 10);
}
