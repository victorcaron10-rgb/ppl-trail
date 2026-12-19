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

/**
 * Volume récent : moyenne des semaines terminées (4 au plus), semaines sans sortie comprises.
 * La toute première semaine saisie est ignorée : elle est souvent entamée en cours de route.
 * Tant qu'il n'y a pas 2 semaines utilisables : volume de départ réglé.
 */
export function baselineKm(runs: Run[], current: WeekKey, fallback: number): number {
  const dates = runs.filter((r) => !r.deletedAt).map((r) => r.date).sort();
  if (!dates.length) return fallback;
  const first = weekKey(dates[0]);
  let sum = 0;
  let weeks = 0;
  let weeksWithRuns = 0;
  for (let i = 1; i <= 4; i++) {
    const week = addWeeks(current, -i);
    if (week <= first) break;
    const t = runTotals(runsOfWeek(runs, week));
    sum += t.km;
    weeks++;
    if (t.count) weeksWithRuns++;
  }
  return weeksWithRuns >= 2 ? Math.max(sum / weeks, 8) : fallback;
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
  // semaines allégées comptées depuis la course : elles ne se décalent pas quand le plan se recale
  const isRecovery = (n: number) => n >= 4 && n % 4 === 3;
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

// ── Détail d'une semaine ───────────────────────────────────────────────────
export interface PlannedRun {
  kind: 'longue' | 'qualité' | 'facile' | 'course';
  title: string;
  km: number;
  dplus: number;
  detail: string;
}

/** Contenu de la séance de qualité : progresse à l'approche de la course. */
function quality(w: PlanWeek): { title: string; detail: string; hilly: boolean } {
  if (w.recovery) return { title: 'Footing avec lignes droites', detail: '6 × 20 s en accélération souple, retour en trottinant.', hilly: false };
  if (w.phase === 'développement') {
    const reps = Math.min(10, Math.max(6, 20 - w.n));
    return { title: 'Côtes courtes', detail: `${reps} × 1 min en montée, retour en marchant. Échauffement et retour au calme : 15 min chacun.`, hilly: true };
  }
  if (w.phase === 'spécifique') {
    return w.n % 2 === 0
      ? { title: 'Côtes longues', detail: '6 × 2 min en montée, en alternant course et marche rapide. Descentes relâchées.', hilly: true }
      : { title: 'Seuil', detail: '3 × 8 min à allure soutenue mais contrôlée, 2 min de footing lent entre les blocs.', hilly: false };
  }
  return { title: 'Rappel d’allure', detail: '5 × 1 min un peu plus vite, récupération complète. Finis avec de la réserve.', hilly: false };
}

/** Sorties suggérées d'une semaine : leur total retombe sur l'objectif de km et de D+. */
export function weekRuns(w: PlanWeek, race: { raceDistance: number; raceElevation: number }): PlannedRun[] {
  const easy = (km: number, dplus: number, detail = 'Allure où tu peux parler.'): PlannedRun => ({ kind: 'facile', title: 'Footing facile', km, dplus, detail });
  if (w.phase === 'course') {
    const a = Math.ceil(w.km / 2);
    const d = r5(w.dplus / 2);
    return [
      easy(a, d, 'En début de semaine, très tranquille.'),
      easy(w.km - a, w.dplus - d, 'Court, avec 3 ou 4 accélérations de 15 s. Puis repos les 2 jours avant.'),
      { kind: 'course', title: 'Jour J', km: race.raceDistance, dplus: race.raceElevation, detail: 'Pars doucement, marche dans les côtes raides, mange et bois dès la première heure.' },
    ];
  }
  if (w.km <= 0) return [];
  if (w.phase === 'récupération' || w.phase === 'libre') {
    const a = Math.round(w.km / 3);
    const d = r5(w.dplus / 3);
    return [easy(a, d), easy(a, d), easy(w.km - 2 * a, w.dplus - 2 * d, 'Seulement si les jambes suivent.')];
  }

  const rest = w.km - w.longRun;
  const out: PlannedRun[] = [];
  const longD = r5(w.dplus * 0.6);
  let leftD = w.dplus - longD;
  out.push({
    kind: 'longue',
    title: 'Sortie longue',
    km: w.longRun,
    dplus: longD,
    detail:
      w.phase === 'spécifique' && !w.recovery
        ? 'Terrain vallonné, montées raides en marche rapide. Teste ton ravitaillement et ton matériel.'
        : w.phase === 'développement'
          ? 'Parcours vallonné, allure tranquille du début à la fin.'
          : w.phase === 'affûtage'
            ? 'Plus courte, tranquille : garde de la fraîcheur.'
            : 'Tranquille, en aisance respiratoire.',
  });
  let left = rest;
  if (w.phase !== 'base') {
    const q = quality(w);
    const km = Math.round(rest * 0.38);
    const d = q.hilly ? r5(leftD * 0.6) : r5(leftD / 3);
    out.push({ kind: 'qualité', title: q.title, km, dplus: d, detail: q.detail });
    left -= km;
    leftD -= d;
  }
  const count = w.phase === 'base' ? 3 : w.n === 1 ? 1 : 2;
  for (let i = count; i > 0; i--) {
    const km = i === 1 ? left : Math.round(left / i);
    const d = i === 1 ? leftD : r5(leftD / i);
    out.push(easy(km, d, w.phase === 'base' && i === 1 ? 'Termine par 4 lignes droites de 20 s.' : undefined));
    left -= km;
    leftD -= d;
  }
  return out;
}
