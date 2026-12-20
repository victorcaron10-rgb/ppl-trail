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

/** Durée exacte d'une sortie : « 55:08 » ou « 1:02:05 ». */
export function fmtExact(seconds: number): string {
  const t = Math.round(seconds);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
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

// ── Badges course : des étapes ───────────────────────────────────────────
export interface RunBadge {
  id: string;
  icon: string;
  label: string;
  hint: string;
  earned: boolean;
  when?: YMD;
}

export function runBadges(runs: Run[]): RunBadge[] {
  const list = liveRuns(runs).sort((a, b) => (a.date === b.date ? a.createdAt - b.createdAt : a.date < b.date ? -1 : 1));
  const firstWhere = (f: (r: Run) => boolean) => list.find(f)?.date;
  const cumulWhen = (key: 'distance' | 'elevation', goal: number) => {
    let t = 0;
    for (const r of list) {
      t += r[key];
      if (t >= goal) return r.date;
    }
    return undefined;
  };
  const defs: [string, string, string, string, YMD | undefined][] = [
    ['r1', '1', 'Première sortie', 'Enregistrer une sortie', list[0]?.date],
    ['d10', '10', '10 km', 'Une sortie de 10 km', firstWhere((r) => r.distance >= 10)],
    ['d21', '21', 'Semi', 'Une sortie de 21,1 km', firstWhere((r) => r.distance >= 21.1)],
    ['d30', '30', '30 km', 'Une sortie de 30 km', firstWhere((r) => r.distance >= 30)],
    ['d42', '42', 'Marathon', 'Une sortie de 42,2 km', firstWhere((r) => r.distance >= 42.195)],
    ['d50', '50+', 'Ultra', 'Une sortie de 50 km ou plus', firstWhere((r) => r.distance >= 50)],
    ['e500', '500', 'Grimpeur', 'Une sortie avec 500 m D+', firstWhere((r) => r.elevation >= 500)],
    ['e1000', '1000', 'Profil course', 'Une sortie avec 1 000 m D+', firstWhere((r) => r.elevation >= 1000)],
    ['c10', '10×', '10 Cassel', `${10 * CASSEL} m D+ cumulés (10 × mont Cassel)`, cumulWhen('elevation', 10 * CASSEL)],
    ['c50', '50×', '50 Cassel', `${(50 * CASSEL).toLocaleString('fr-FR')} m D+ cumulés`, cumulWhen('elevation', 50 * CASSEL)],
    ['ev', '8849', 'Everest', '8 849 m D+ cumulés', cumulWhen('elevation', 8849)],
    ['k100', '100', '100 km', '100 km cumulés', cumulWhen('distance', 100)],
    ['k500', '500', '500 km', '500 km cumulés', cumulWhen('distance', 500)],
    ['k1000', '1000', '1 000 km', '1 000 km cumulés', cumulWhen('distance', 1000)],
  ];
  return defs.map(([id, icon, label, hint, when]) => ({ id, icon, label, hint, earned: !!when, when }));
}
