import type { Exercise, SetEntry, Settings } from './types';

export type Suggestion =
  | { kind: 'up'; weight: number; text: string }
  | { kind: 'max'; text: string }
  | { kind: 'negatives'; text: string }
  | { kind: 'time'; text: string };

/**
 * Proposition pour la prochaine séance, d'après la dernière fois.
 * Ce n'est qu'une proposition : l'utilisateur décide.
 */
export function suggest(ex: Exercise, last: SetEntry[] | undefined, settings: Pick<Settings, 'step' | 'maxLoad' | 'lestStep'>): Suggestion | null {
  if (!last) return null;
  const done = last.filter((s) => s.done && s.reps !== null);
  if (done.length === 0) return null;
  const allTop = done.length >= ex.sets && done.every((s) => (s.reps ?? 0) >= ex.repMax);
  const weight = Math.max(...done.map((s) => s.weight ?? 0));

  if (ex.load === 'bodyweight' && done.some((s) => (s.reps ?? 0) < ex.repMin)) {
    return { kind: 'negatives', text: `Sous ${ex.repMin} reps : complète tes séries avec des négatives (monte en sautant, descends en 5 s).` };
  }
  if (!allTop) return null;

  if (ex.load === 'none' || ex.unit === 'sec') {
    return { kind: 'time', text: `Haut de fourchette atteint : vise +5 ${ex.unit === 'sec' ? 's' : 'reps'} ou une variante plus dure.` };
  }
  const step = ex.load === 'bodyweight' ? settings.lestStep : settings.step;
  const next = weight + step;
  if (next <= settings.maxLoad) {
    const what = ex.load === 'bodyweight' ? `${next} kg de lest à la ceinture` : `${next} kg par haltère`;
    return { kind: 'up', weight: next, text: `Toutes les séries au top : passe à ${what}, en visant le bas de la fourchette.` };
  }
  return {
    kind: 'max',
    text: `Charge max atteinte (${settings.maxLoad} kg) : ralentis la descente à 3-4 s, ou ajoute 2 reps par série.`,
  };
}
