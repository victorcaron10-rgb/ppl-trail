// Plan de course à pied indicatif jusqu'au jour J, recalculé chaque semaine
// d'après tes sorties réelles. Ce sont des suggestions, jamais des obligations.
import { addWeeks, diffDays, weekKey, weekMonday, type WeekKey, type YMD } from './dates';
import { runsOfWeek, runTotals } from './extras';
import type { Run } from './types';

export type PlanPhase = 'base' | 'développement' | 'spécifique' | 'affûtage' | 'course' | 'récupération' | 'libre';

export const PHASE_LABEL: Record<PlanPhase, string> = {
  base: 'Base',
  développement: 'Développement',
  spécifique: 'Spécifique',
  affûtage: 'Affûtage',
  course: 'Semaine de course',
  récupération: 'Récupération',
  libre: 'Entretien',
};

export const PHASE_ADVICE: Record<PlanPhase, string[]> = {
  base: ['4 sorties : 1 longue tranquille, 3 footings faciles en aisance respiratoire', 'Quelques lignes droites de 20 s en fin de footing', 'Construire l’endurance avant l’intensité'],
  développement: ['4 sorties : 1 longue vallonnée, 1 séance de côtes, 2 footings faciles', 'Côtes : 6 à 10 × 1 min en montée, retour en marchant', 'La sortie longue s’allonge doucement'],
  spécifique: [
    '4 sorties : 1 longue avec D+, 1 séance de côtes ou de seuil, 2 footings faciles',
    'Sorties longues sur terrain de type Monts de Flandres (montées courtes et raides)',
    'Travaille les descentes et la marche rapide en côte',
    'Teste ton ravitaillement et ton matériel du jour J',
    'Un week-end avec 2 sorties enchaînées samedi-dimanche',
  ],
  affûtage: ['3 à 4 sorties plus courtes, garde quelques accélérations courtes', 'Pas de nouvelle chaussure ni de nouveau gel', 'Priorité au sommeil'],
  course: ['2 footings courts et faciles en début de semaine', 'Repos les 2 jours avant', 'Rien de nouveau le jour J'],
  récupération: ['Repos ou footing très léger', 'Marche, vélo tranquille', 'Reprise progressive la semaine suivante'],
  libre: ['Garde 2 sorties par semaine pour entretenir', 'Choisis ton prochain objectif'],
};

export interface PlanWeek {
  week: WeekKey;
  /** semaines avant la semaine de course (0 = semaine de course, négatif = après) */
  n: number;
  phase: PlanPhase;
  recovery: boolean;
  km: number;
  dplus: number;
  longRun: number;
}

export interface PlanInput {
  raceDate: YMD;
  raceDistance: number;
  raceElevation: number;
  runs: Run[];
  today: YMD;
  /** volume de départ si pas encore assez d'historique */
  baseKm: number;
}

export function phaseFor(n: number): PlanPhase {
  if (n < -2) return 'libre';
  if (n < 0) return 'récupération';
  if (n === 0) return 'course';
  if (n <= 2) return 'affûtage';
  if (n <= 8) return 'spécifique';
  if (n <= 14) return 'développement';
  return 'base';
}

/** Volume récent : moyenne des 4 semaines terminées, ou le volume de départ réglé. */
export function baselineKm(runs: Run[], current: WeekKey, fallback: number): number {
  let sum = 0;
  let weeksWithRuns = 0;
  for (let i = 1; i <= 4; i++) {
    const t = runTotals(runsOfWeek(runs, addWeeks(current, -i)));
    sum += t.km;
    if (t.count) weeksWithRuns++;
  }
  return weeksWithRuns >= 2 ? Math.max(sum / 4, 8) : fallback;
}

const r5 = (x: number) => Math.max(0, Math.round(x / 5) * 5);
const r1 = (x: number) => Math.max(0, Math.round(x));

export function buildPlan(p: PlanInput): PlanWeek[] {
  const current = weekKey(p.today);
  const raceWeek = weekKey(p.raceDate);
  const nNow = Math.round(diffDays(weekMonday(raceWeek), weekMonday(current)) / 7);
  const base = baselineKm(p.runs, current, p.baseKm);
  // pic ≈ distance de course, sans jamais faire baisser un volume déjà plus élevé
  const peakKm = Math.max(30, Math.round(p.raceDistance), Math.round(base));
  const peakLong = Math.min(Math.round(p.raceDistance * 0.6), 35);
  const ratio = p.raceDistance > 0 ? p.raceElevation / p.raceDistance : 0; // m D+ par km
  // progression régulière jusqu'au pic (fin de la phase spécifique), +10 %/semaine au plus
  const isRecovery = (n: number) => n >= 4 && (nNow - n) % 4 === 3;
  let buildWeeks = 0;
  for (let n = nNow; n >= 3; n--) if (!isRecovery(n)) buildWeeks++;
  const rate = buildWeeks > 0 ? Math.min(1.1, Math.max(1, (peakKm / base) ** (1 / buildWeeks))) : 1;

  const out: PlanWeek[] = [];
  let prev = base;
  for (let n = nNow; n >= -2; n--) {
    const week = addWeeks(raceWeek, -n);
    const phase = phaseFor(n);
    let km: number;
    let recovery = false;
    if (n >= 3) {
      // progression +10 % max par semaine, plafonnée au pic, semaine allégée toutes les 4 semaines
      const grow = Math.min(peakKm, prev * rate);
      recovery = isRecovery(n);
      km = recovery ? grow * 0.75 : grow;
      if (!recovery) prev = grow;
    } else if (n === 2) km = prev * 0.7;
    else if (n === 1) km = prev * 0.5;
    else if (n === 0) km = 15; // hors course
    else km = n === -1 ? 0 : prev * 0.4;

    const dplusRatio = phase === 'base' ? 0.5 : phase === 'développement' ? 0.8 : phase === 'spécifique' ? 1.2 : 0.8;
    const longShare = phase === 'base' ? 0.35 : phase === 'développement' ? 0.42 : 0.5;
    let longRun = Math.min(peakLong, km * longShare);
    if (phase === 'affûtage') longRun = Math.min(longRun, n === 2 ? peakLong * 0.6 : peakLong * 0.4);
    if (phase === 'course' || phase === 'récupération') longRun = 0;

    out.push({ week, n, phase, recovery, km: r1(km), dplus: r5(km * ratio * dplusRatio), longRun: r1(longRun) });
  }
  return out;
}

export interface WeekProgress {
  km: number;
  dplus: number;
  longest: number;
}

export function weekProgress(runs: Run[], week: WeekKey): WeekProgress {
  const list = runsOfWeek(runs, week);
  const t = runTotals(list);
  return { km: t.km, dplus: t.dplus, longest: Math.max(0, ...list.map((r) => r.distance)) };
}

/** Plus longue sortie et plus gros D+ sur les 30 derniers jours : comparaison au profil de la course. */
export function recentBest(runs: Run[], today: YMD) {
  const recent = runs.filter((r) => !r.deletedAt && diffDays(today, r.date) >= 0 && diffDays(today, r.date) < 30);
  return {
    longest: Math.max(0, ...recent.map((r) => r.distance)),
    maxDplus: Math.max(0, ...recent.map((r) => r.elevation)),
  };
}
