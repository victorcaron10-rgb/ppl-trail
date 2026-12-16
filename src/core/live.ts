// Logique du mode guidé : ordre des séries, estimation de durée, raccourcissement.
import type { Day, Exercise, SessionEntry } from './types';

export const SESSION_BUDGET = 60 * 60; // 1 h max
export const WARMUP_SECONDS = 5 * 60;
/** temps d'effort estimé pour une série en répétitions (par côté : x2) */
export const WORK_SECONDS = 40;
/** changement d'exercice : réglage des haltères, installation */
export const TRANSITION_SECONDS = 60;

export interface Cursor {
  e: number;
  s: number;
}

/** Prochaine série non faite à partir du curseur (inclus), sans revenir en arrière. */
export function nextPending(entries: SessionEntry[], from: Cursor): Cursor | null {
  for (let e = from.e; e < entries.length; e++) {
    const start = e === from.e ? from.s : 0;
    for (let s = start; s < entries[e].sets.length; s++) if (!entries[e].sets[s].done) return { e, s };
  }
  return null;
}

/** Série suivant le curseur (exclu). */
export function after(entries: SessionEntry[], c: Cursor): Cursor | null {
  const s = c.s + 1;
  if (s < (entries[c.e]?.sets.length ?? 0)) return nextPending(entries, { e: c.e, s });
  return nextPending(entries, { e: c.e + 1, s: 0 });
}

export function workSeconds(ex: Exercise | undefined): number {
  if (!ex) return WORK_SECONDS;
  const one = ex.unit === 'sec' ? ex.repMax + 10 : WORK_SECONDS;
  return one * (ex.perSide ? 2 : 1);
}

/**
 * Durée restante estimée (s) à partir du curseur : effort + repos entre séries
 * (pas après la dernière) + transitions entre exercices.
 */
export function estimateRemaining(
  entries: SessionEntry[],
  exById: Map<string, Exercise>,
  from: Cursor | null,
  opts: { warmup?: boolean; restingNow?: boolean } = {},
): number {
  let t = opts.warmup ? WARMUP_SECONDS : 0;
  if (!from) return t;
  const pending: { e: number; ex?: Exercise }[] = [];
  for (let e = from.e; e < entries.length; e++) {
    const start = e === from.e ? from.s : 0;
    for (let s = start; s < entries[e].sets.length; s++) {
      if (!entries[e].sets[s].done) pending.push({ e, ex: exById.get(entries[e].exerciseId) });
    }
  }
  pending.forEach((p, i) => {
    t += workSeconds(p.ex);
    const next = pending[i + 1];
    if (next) {
      t += p.ex?.rest ?? 60;
      if (next.e !== p.e) t += TRANSITION_SECONDS;
    }
  });
  return t;
}

/** Estimation d'une séance complète, échauffement compris. */
export function estimateSession(entries: SessionEntry[], exById: Map<string, Exercise>): number {
  return estimateRemaining(entries, exById, nextPending(entries, { e: 0, s: 0 }), { warmup: true });
}

/**
 * Retire une série à faire pour gagner du temps : la dernière série de
 * l'exercice qui a le plus de séries restantes (jamais la série en cours,
 * jamais la dernière série d'un exercice). Renvoie null si rien à retirer.
 */
export function pickSetToDrop(entries: SessionEntry[], current: Cursor | null): Cursor | null {
  let best: { e: number; left: number } | null = null;
  entries.forEach((en, e) => {
    if (current && e < current.e) return;
    const left = en.sets.filter((x, s) => !x.done && !(current && e === current.e && s <= current.s)).length;
    const total = en.sets.length;
    if (left > 0 && total > 1 && (!best || left > best.left)) best = { e, left };
  });
  if (!best) return null;
  const { e } = best as { e: number };
  const sets = entries[e].sets;
  for (let s = sets.length - 1; s >= 0; s--) {
    if (!sets[s].done && !(current && e === current.e && s <= current.s)) return { e, s };
  }
  return null;
}

export const WARMUP: Record<Day, string[]> = {
  push: ['Halos kettlebell × 8 par sens', 'Goblet squat × 10', 'Pompes × 8', 'Rotations d’épaules × 10'],
  pull: ['Swings kettlebell × 15', 'Rowing kettlebell × 10 par bras', 'Halos × 8 par sens', 'Suspension à la barre 20 s'],
  legs: ['Swings kettlebell × 15', 'Goblet squat × 10', 'Fentes arrière × 6 par jambe', 'Montées sur pointes × 15'],
};

export const fmtDuration = (sec: number) => {
  const m = Math.round(sec / 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`;
};
