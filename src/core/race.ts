import { addWeeks, diffDays, weekDays, weekKey, type WeekKey, type YMD } from './dates';
import type { Day } from './types';

/** Jours restants avant la course (0 le jour J, négatif après). */
export const daysToRace = (raceDate: YMD, today: YMD) => diffDays(raceDate, today);

/** Les 2 semaines avant la course : proposer de réduire les séries de moitié. */
export function isHalvingPeriod(raceDate: YMD, date: YMD): boolean {
  const d = diffDays(raceDate, date);
  return d >= 1 && d <= 14;
}

/** Les 10 derniers jours : Legs facultative. */
export function isTaperDay(raceDate: YMD, date: YMD): boolean {
  const d = diffDays(raceDate, date);
  return d >= 1 && d <= 10;
}

/** Séances nécessaires pour qu'une semaine soit complète. */
export function requiredDays(raceDate: YMD, week: WeekKey): Day[] {
  return weekDays(week).some((d) => isTaperDay(raceDate, d)) ? ['push', 'pull'] : ['push', 'pull', 'legs'];
}

/** Semaine de la course et semaine suivante : repos, série protégée. */
export function isRestWeek(raceDate: YMD, week: WeekKey): boolean {
  const rw = weekKey(raceDate);
  return week === rw || week === addWeeks(rw, 1);
}

export type RacePhase = 'normal' | 'halving' | 'taper' | 'rest' | 'after';

export function racePhase(raceDate: YMD, today: YMD): RacePhase {
  const wk = weekKey(today);
  if (isRestWeek(raceDate, wk)) return 'rest';
  if (diffDays(today, raceDate) > 0) return 'after';
  if (isTaperDay(raceDate, today)) return 'taper';
  if (isHalvingPeriod(raceDate, today)) return 'halving';
  return 'normal';
}
