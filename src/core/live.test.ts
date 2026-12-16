import { describe, expect, it } from 'vitest';
import { after, estimateRemaining, estimateSession, nextPending, pickSetToDrop, SESSION_BUDGET } from './live';
import { starterProgram } from './program';
import { DAYS, type SessionEntry } from './types';

const prog = starterProgram();
const exById = new Map(prog.map((e) => [e.id, e]));
const entriesFor = (day: string): SessionEntry[] =>
  prog
    .filter((e) => e.day === day)
    .map((e) => ({ exerciseId: e.id, sets: Array.from({ length: e.sets }, () => ({ weight: 10, reps: 10, done: false })) }));

describe('mode guidé', () => {
  it('chaque séance de départ tient dans l’heure, échauffement compris', () => {
    for (const d of DAYS) {
      const t = estimateSession(entriesFor(d), exById);
      expect(t).toBeLessThanOrEqual(SESSION_BUDGET);
      expect(t).toBeGreaterThan(35 * 60);
    }
  });

  it('enchaîne les séries dans l’ordre et saute celles déjà faites', () => {
    const en = entriesFor('push');
    expect(nextPending(en, { e: 0, s: 0 })).toEqual({ e: 0, s: 0 });
    expect(after(en, { e: 0, s: 3 })).toEqual({ e: 1, s: 0 });
    en[1].sets[0].done = true;
    expect(after(en, { e: 0, s: 3 })).toEqual({ e: 1, s: 1 });
    const last = en.length - 1;
    expect(after(en, { e: last, s: en[last].sets.length - 1 })).toBeNull();
  });

  it('l’estimation baisse au fil de la séance', () => {
    const en = entriesFor('legs');
    const full = estimateRemaining(en, exById, { e: 0, s: 0 });
    en[0].sets[0].done = true;
    const less = estimateRemaining(en, exById, { e: 0, s: 1 });
    expect(less).toBeLessThan(full);
    expect(estimateRemaining(en, exById, null)).toBe(0);
  });

  it('propose de retirer une série sans toucher à la série en cours', () => {
    const en = entriesFor('pull'); // tractions 4, rowing 4, …
    const drop = pickSetToDrop(en, { e: 0, s: 0 });
    expect(drop).toEqual({ e: 1, s: 3 }); // rowing : 4 restantes > tractions : 3 (hors série en cours)
    en[1].sets.splice(3, 1);
    expect(pickSetToDrop(en, { e: 0, s: 0 })).toEqual({ e: 0, s: 3 }); // égalité 3-3 → premier exercice, jamais la série en cours
    // jamais la dernière série d'un exercice à une série
    const one: SessionEntry[] = [{ exerciseId: 'x', sets: [{ weight: 1, reps: 1, done: false }] }];
    expect(pickSetToDrop(one, null)).toBeNull();
  });
});
