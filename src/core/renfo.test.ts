import { describe, expect, it } from 'vitest';
import { buildSteps, nextRoutine, renfoAdvice, renfoBadges, renfoStreak, renfoXp, routineSeconds, type Renfo, type RoutineId } from './renfo';

let n = 0;
const rf = (date: string, routine: RoutineId = 'A', extra: Partial<Renfo> = {}): Renfo => ({ id: 'r' + n++, date, routine, rounds: 2, duration: 700, createdAt: n, ...extra });

describe('renfo course', () => {
  it('dure 12 minutes environ (2 tours de 6 × 40/20 s)', () => {
    expect(routineSeconds(2)).toBe(700);
    const steps = buildSteps(2);
    expect(steps.filter((s) => s.kind === 'work')).toHaveLength(12);
    expect(steps.at(-1)!.kind).toBe('work');
    expect(steps.reduce((a, s) => a + s.seconds, 0)).toBe(700);
    expect(buildSteps(1).reduce((a, s) => a + s.seconds, 0)).toBe(routineSeconds(1));
  });
  it('alterne A → B → C, en ignorant les circuits supprimés', () => {
    expect(nextRoutine([])).toBe('A');
    expect(nextRoutine([rf('2026-12-14', 'A'), rf('2026-12-16', 'B')])).toBe('C');
    expect(nextRoutine([rf('2026-12-14', 'C')])).toBe('A');
    expect(nextRoutine([rf('2026-12-14', 'A'), rf('2026-12-16', 'B', { deletedAt: 1 })])).toBe('B');
  });
  it('XP : 30 par circuit, 3 au plus par semaine', () => {
    const w = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17'].map((d) => rf(d));
    expect(renfoXp(w)).toBe(90);
    expect(renfoXp([...w, rf('2026-12-21')])).toBe(120);
  });
  it('série de semaines à 3 circuits', () => {
    const w50 = ['2026-12-07', '2026-12-09', '2026-12-11'].map((d) => rf(d));
    const w51 = ['2026-12-14', '2026-12-15'].map((d) => rf(d));
    expect(renfoStreak([...w50, ...w51], '2026-12-16')).toBe(1); // semaine en cours pas encore à 3 : ne casse rien
    expect(renfoStreak([...w50, ...w51, rf('2026-12-17')], '2026-12-17')).toBe(2);
    expect(renfoStreak(w50, '2026-12-23')).toBe(0);
  });
  it('badges', () => {
    const b = renfoBadges([rf('2026-12-14', 'A'), rf('2026-12-15', 'B'), rf('2026-12-16', 'C')]);
    expect(b.filter((x) => x.earned).map((x) => x.id)).toEqual(['rf1', 'rfabc', 'rfw']);
    expect(renfoBadges([]).some((x) => x.earned)).toBe(false);
  });
  it('affûtage : 1 tour ; semaine de course : repos', () => {
    expect(renfoAdvice('2027-04-25', '2027-03-01')).toBe('normal');
    expect(renfoAdvice('2027-04-25', '2027-04-17')).toBe('light');
    expect(renfoAdvice('2027-04-25', '2027-04-21')).toBe('rest');
  });
});
