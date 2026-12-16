import type { WeekKey, YMD } from './dates';

export type Day = 'push' | 'pull' | 'legs';
export const DAYS: Day[] = ['push', 'pull', 'legs'];
export const DAY_LABEL: Record<Day, string> = { push: 'Push', pull: 'Pull', legs: 'Legs' };

/** dumbbell : poids par haltère · bodyweight : lest (ceinture) · none : sans charge */
export type Load = 'dumbbell' | 'bodyweight' | 'none';
export type Unit = 'reps' | 'sec';

export interface Exercise {
  id: string;
  name: string;
  day: Day;
  sets: number;
  repMin: number;
  repMax: number;
  unit: Unit;
  perSide: boolean;
  load: Load;
  /** repos en secondes */
  rest: number;
  order: number;
  archived: boolean;
}

export interface SetEntry {
  /** kg par haltère, ou lest pour le poids du corps ; null si vide */
  weight: number | null;
  /** répétitions ou secondes */
  reps: number | null;
  done: boolean;
}

export interface SessionEntry {
  exerciseId: string;
  sets: SetEntry[];
}

export interface Session {
  id: string;
  day: Day;
  date: YMD;
  status: 'draft' | 'done';
  entries: SessionEntry[];
  note: string;
  feeling: number | null;
  halved?: boolean;
  createdAt: number;
  updatedAt: number;
  validatedAt?: number;
  deletedAt?: number;
  /** séance guidée : début / fin réels */
  startedAt?: number;
  finishedAt?: number;
  /** état du mode guidé, pour reprendre exactement où on en était */
  live?: LiveState;
  /** l'alerte « au-delà d'1 h » a été ignorée pour cette séance */
  budgetDismissed?: boolean;
}

export type LivePhase = 'ready' | 'warmup' | 'work' | 'rest' | 'finish';
export interface LiveState {
  phase: LivePhase;
  /** série en cours : index d'exercice et de série */
  e: number;
  s: number;
  /** fin du repos ou de l'échauffement (timestamp) */
  endAt?: number;
  total?: number;
}

export type JokerReason = 'maladie' | 'travail' | 'récupération';
export interface Joker {
  id: string;
  week: WeekKey;
  reason: JokerReason;
  createdAt: number;
}

export interface Settings {
  /** palier des haltères en kg */
  step: number;
  /** charge maximale par haltère */
  maxLoad: number;
  /** palier de lest (ceinture) */
  lestStep: number;
  raceName: string;
  raceDate: YMD;
  raceTime: string;
  raceDistance: number;
  raceElevation: number;
  /** dates des courses déclarées terminées */
  finishedRaces: YMD[];
  /** timestamp de la dernière sauvegarde exportée */
  lastBackup: number | null;
  /** première ouverture de l'app */
  createdAt: number;
  /** abonnement de salle évité (€ / mois) */
  gymMonthly: number;
  /** date à partir de laquelle on compte l'économie (null = première ouverture) */
  gymSince: YMD | null;
  /** coût du matériel acheté, pour voir quand il est amorti (0 = masqué) */
  equipmentCost: number;
  /** volume de course actuel (km/sem), utilisé tant qu'il n'y a pas 2 semaines de sorties */
  runBaseKm: number;
}

export type RunType = 'footing' | 'trail' | 'fractionné' | 'longue';
export const RUN_TYPE_LABEL: Record<RunType, string> = { footing: 'Footing', trail: 'Trail', fractionné: 'Fractionné', longue: 'Sortie longue' };

export interface Run {
  id: string;
  date: YMD;
  type: RunType;
  /** km */
  distance: number;
  /** m D+ */
  elevation: number;
  /** secondes */
  duration: number;
  feeling: number | null;
  note: string;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}

export const DEFAULT_SETTINGS = (now = Date.now()): Settings => ({
  step: 5,
  maxLoad: 25,
  lestStep: 5,
  raceName: 'Nord Trail Monts de Flandres',
  raceDate: '2027-04-25',
  raceTime: '07:00',
  raceDistance: 59,
  raceElevation: 1210,
  finishedRaces: [],
  lastBackup: null,
  createdAt: now,
  gymMonthly: 50,
  gymSince: null,
  equipmentCost: 0,
  runBaseKm: 40,
});

export const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);
