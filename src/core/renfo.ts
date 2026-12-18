// Renforcement spécifique trail : circuits courts guidés au minuteur.
import { addWeeks, weekKey, type WeekKey, type YMD } from './dates';
import { isRestWeek, isTaperDay } from './race';

export type RoutineId = 'A' | 'B' | 'C';

export interface RenfoMove {
  name: string;
  cue: string;
  /** exercice unilatéral : signal de changement de côté à mi-temps */
  sides?: boolean;
}

export interface Routine {
  id: RoutineId;
  name: string;
  focus: string;
  moves: RenfoMove[];
}

export interface Renfo {
  id: string;
  date: YMD;
  routine: RoutineId;
  /** tours terminés */
  rounds: number;
  /** durée réelle en secondes */
  duration: number;
  createdAt: number;
  deletedAt?: number;
}

export const RENFO_WORK = 40;
export const RENFO_REST = 20;
export const RENFO_ROUNDS = 2;
export const RENFO_PER_WEEK = 3;

export const ROUTINES: Record<RoutineId, Routine> = {
  A: {
    id: 'A',
    name: 'Hanches & chevilles',
    focus: 'Stabilité du bassin et des appuis, pour les chemins cassants',
    moves: [
      { name: 'Pont fessier une jambe', cue: 'Bassin bien horizontal, pousse dans le talon', sides: true },
      { name: 'Abduction couché sur le côté', cue: 'Jambe tendue, pointe du pied vers le sol, monte lentement', sides: true },
      { name: 'Équilibre sur une jambe', cue: 'Genou souple ; si c’est facile, ferme les yeux', sides: true },
      { name: 'Mollets une jambe', cue: 'Sur le bord d’une marche, monte haut, descends en 3 s', sides: true },
      { name: 'Releveurs du pied', cue: 'Dos au mur, talons à 30 cm, lève les pointes de pied', },
      { name: 'Planche', cue: 'Corps gainé, fesses serrées, respire', },
    ],
  },
  B: {
    id: 'B',
    name: 'Descentes',
    focus: 'Force excentrique des cuisses et des mollets, pour les descentes des Monts',
    moves: [
      { name: 'Goblet squat lent', cue: 'Kettlebell 10 kg contre la poitrine, descends en 3 s', },
      { name: 'Descente latérale de marche', cue: 'Talon libre effleure le sol en 3 s, genou dans l’axe', sides: true },
      { name: 'Fentes arrière alternées', cue: 'Buste droit, genou avant au-dessus de la cheville', },
      { name: 'Chaise contre le mur', cue: 'Cuisses parallèles au sol, dos collé au mur', },
      { name: 'Mollets excentriques', cue: 'Monte sur 2 pieds, redescends sur 1 pied en 3 s', sides: true },
      { name: 'Dead bug', cue: 'Bas du dos plaqué au sol, bras et jambe opposés', },
    ],
  },
  C: {
    id: 'C',
    name: 'Gainage & ressort',
    focus: 'Puissance des hanches et réactivité des chevilles, pour les montées',
    moves: [
      { name: 'Swing kettlebell', cue: 'Kettlebell 10 kg, l’élan vient des hanches, pas des bras', },
      { name: 'Montées sur banc', cue: 'Pousse sur la jambe du haut, redescends contrôlé', sides: true },
      { name: 'Sauts sur place pieds joints', cue: 'Petits rebonds rapides sur l’avant du pied, genoux souples', },
      { name: 'Planche latérale', cue: 'Bassin haut, corps aligné', sides: true },
      { name: 'Bird dog', cue: 'À quatre pattes, bras et jambe opposés, sans bouger le bassin', },
      { name: 'Superman', cue: 'À plat ventre, décolle bras et jambes, regard au sol', },
    ],
  },
};

const ORDER: RoutineId[] = ['A', 'B', 'C'];

export const liveRenfos = (all: Renfo[]) => all.filter((r) => !r.deletedAt);

/** Circuit suivant dans la rotation A → B → C. */
export function nextRoutine(renfos: Renfo[]): RoutineId {
  const last = liveRenfos(renfos).sort((a, b) => (a.date === b.date ? a.createdAt - b.createdAt : a.date < b.date ? -1 : 1)).at(-1);
  return last ? ORDER[(ORDER.indexOf(last.routine) + 1) % 3] : 'A';
}

export const renfosOfWeek = (renfos: Renfo[], week: WeekKey) => liveRenfos(renfos).filter((r) => weekKey(r.date) === week);

/** Durée prévue du circuit (pas de repos après le dernier exercice). */
export const routineSeconds = (rounds: number, moves = 6) => rounds * moves * (RENFO_WORK + RENFO_REST) - RENFO_REST;

export type RenfoAdvice = 'normal' | 'light' | 'rest';

/** Affûtage : 1 seul tour. Semaine de course et la suivante : repos conseillé. */
export function renfoAdvice(raceDate: YMD, today: YMD): RenfoAdvice {
  if (isRestWeek(raceDate, weekKey(today))) return 'rest';
  if (isTaperDay(raceDate, today)) return 'light';
  return 'normal';
}

/** Une étape du circuit guidé. */
export interface Step {
  kind: 'work' | 'rest';
  round: number;
  move: number;
  seconds: number;
}

export function buildSteps(rounds: number, moves = 6): Step[] {
  const out: Step[] = [];
  for (let r = 0; r < rounds; r++) {
    for (let m = 0; m < moves; m++) {
      out.push({ kind: 'work', round: r, move: m, seconds: RENFO_WORK });
      const last = r === rounds - 1 && m === moves - 1;
      if (!last) out.push({ kind: 'rest', round: r, move: m, seconds: RENFO_REST });
    }
  }
  return out;
}

export const RENFO_XP = 30;

/** XP renfo : 30 par circuit, au plus 3 comptés par semaine. */
export function renfoXp(renfos: Renfo[]): number {
  const perWeek = new Map<WeekKey, number>();
  for (const r of liveRenfos(renfos)) {
    const k = weekKey(r.date);
    perWeek.set(k, Math.min(RENFO_PER_WEEK, (perWeek.get(k) ?? 0) + 1));
  }
  let n = 0;
  for (const v of perWeek.values()) n += v;
  return n * RENFO_XP;
}

export interface RenfoBadge {
  id: string;
  label: string;
  hint: string;
  icon: string;
  earned: boolean;
}

/** Semaines consécutives (jusqu'à la semaine passée) avec 3 circuits. La semaine en cours compte si déjà à 3. */
export function renfoStreak(renfos: Renfo[], today: YMD): number {
  const cur = weekKey(today);
  let n = renfosOfWeek(renfos, cur).length >= RENFO_PER_WEEK ? 1 : 0;
  for (let k = addWeeks(cur, -1); renfosOfWeek(renfos, k).length >= RENFO_PER_WEEK; k = addWeeks(k, -1)) n++;
  return n;
}

function bestStreak(renfos: Renfo[]): number {
  const weeks = new Set<WeekKey>();
  const counts = new Map<WeekKey, number>();
  for (const r of liveRenfos(renfos)) counts.set(weekKey(r.date), (counts.get(weekKey(r.date)) ?? 0) + 1);
  for (const [k, v] of counts) if (v >= RENFO_PER_WEEK) weeks.add(k);
  let best = 0;
  for (const k of weeks) {
    if (weeks.has(addWeeks(k, -1))) continue;
    let n = 0;
    for (let x = k; weeks.has(x); x = addWeeks(x, 1)) n++;
    best = Math.max(best, n);
  }
  return best;
}

export function renfoBadges(renfos: Renfo[]): RenfoBadge[] {
  const all = liveRenfos(renfos);
  const kinds = new Set(all.map((r) => r.routine));
  const best = bestStreak(all);
  return [
    { id: 'rf1', label: 'Premier renfo', hint: 'Terminer un circuit de renfo', icon: '1', earned: all.length >= 1 },
    { id: 'rfabc', label: 'A-B-C', hint: 'Faire les 3 circuits au moins une fois', icon: 'ABC', earned: kinds.size === 3 },
    { id: 'rfw', label: 'Semaine 3/3', hint: '3 circuits dans la même semaine', icon: '3/3', earned: best >= 1 },
    { id: 'rfs4', label: '4 sem. 3/3', hint: '4 semaines d’affilée à 3 circuits', icon: '4×', earned: best >= 4 },
    { id: 'rf25', label: '25 renfos', hint: '25 circuits terminés', icon: '25', earned: all.length >= 25 },
    { id: 'rf50', label: '50 renfos', hint: '50 circuits terminés', icon: '50', earned: all.length >= 50 },
    { id: 'rf100', label: '100 renfos', hint: '100 circuits terminés', icon: '100', earned: all.length >= 100 },
  ];
}
