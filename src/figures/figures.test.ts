import { describe, expect, it } from 'vitest';
import { starterProgram } from '../core/program';
import { ROUTINES } from '../core/renfo';
import { figureFor, RENFO_FIGURES } from './library';
import { bounds, solve } from './pose';

describe('schémas', () => {
  it('chaque exercice du programme de départ a son schéma', () => {
    for (const e of starterProgram()) expect(figureFor(e.name), e.name).toBeDefined();
  });
  it('chaque exercice de renfo a son schéma', () => {
    for (const r of Object.values(ROUTINES)) r.moves.forEach((_, i) => expect(RENFO_FIGURES[`${r.id}${i + 1}`]).toBeDefined());
  });
  it('un exercice créé ou renommé n’affiche pas de schéma trompeur', () => {
    expect(figureFor('Hip thrust')).toBeUndefined();
    expect(figureFor('developpe COUCHE haltères')).toBeDefined();
  });
  it('les positions sont calculables', () => {
    for (const e of starterProgram()) {
      const f = figureFor(e.name)!.fig;
      for (const p of f.frames) for (const v of Object.values(solve(p, f))) expect(v.every(Number.isFinite)).toBe(true);
      expect(bounds(f).every(Number.isFinite)).toBe(true);
    }
  });
});
