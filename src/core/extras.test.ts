import { describe, expect, it } from 'vitest';
import { fmtExact, equipmentPaidOn, pace, runTotals, savings, weeklyKm } from './extras';
import { BackupError, makeBackup, parseBackup } from './backup';
import { starterProgram } from './program';
import { DEFAULT_SETTINGS, type Run } from './types';

const run = (date: string, distance: number, elevation = 0, duration = 3600, extra: Partial<Run> = {}): Run => ({
  id: `r${date}${distance}`,
  date,
  type: 'footing',
  distance,
  elevation,
  duration,
  feeling: null,
  note: '',
  createdAt: 1,
  updatedAt: 1,
  ...extra,
});

describe('course à pied', () => {
  it('cumule km, D+ et durée en ignorant les sorties supprimées', () => {
    const t = runTotals([run('2026-12-14', 10, 150), run('2026-12-15', 21.1, 400), run('2026-12-16', 5, 0, 1800, { deletedAt: 1 })]);
    expect(t).toEqual({ count: 2, km: 31.1, dplus: 550, seconds: 7200 });
  });
  it('km par semaine ISO, y compris à cheval sur deux années', () => {
    const w = weeklyKm([run('2026-12-31', 8), run('2027-01-03', 12), run('2027-01-04', 6)], '2027-W01', 3);
    expect(w.map((x) => [x.week, x.km])).toEqual([
      ['2026-W52', 0],
      ['2026-W53', 20],
      ['2027-W01', 6],
    ]);
  });
  it('allure min/km', () => {
    expect(pace(10, 3300)).toBe("5'30");
    expect(pace(0, 100)).toBe('–');
    expect(pace(10, 3308)).toBe("5'31");
    expect(fmtExact(3308)).toBe('55:08');
    expect(fmtExact(3725)).toBe('1:02:05');
  });
});

describe('argent économisé', () => {
  const base = { ...DEFAULT_SETTINGS(Date.UTC(2026, 11, 16, 10)), gymSince: '2026-12-16' };
  it('compte au jour près, 50 €/mois', () => {
    expect(savings(base, '2026-12-16')).toBe(1);
    expect(savings(base, '2027-12-15')).toBe(600); // 365 jours = 12 mois
    expect(savings(base, '2026-12-01')).toBe(0); // avant le début
  });
  it('part de la première ouverture si aucune date n’est réglée', () => {
    expect(savings({ ...base, gymSince: null }, '2027-01-14')).toBe(49); // 30 jours
  });
  it('calcule la date où le matériel est remboursé', () => {
    expect(equipmentPaidOn({ ...base, equipmentCost: 0 })).toBeNull();
    const d = equipmentPaidOn({ ...base, equipmentCost: 300 })!;
    expect(savings(base, d)).toBeGreaterThanOrEqual(300);
    const before = new Date(d + 'T00:00:00Z');
    before.setUTCDate(before.getUTCDate() - 1);
    expect(savings(base, before.toISOString().slice(0, 10))).toBeLessThan(300);
  });
});

describe('sauvegarde v2', () => {
  it('une sauvegarde v1 (sans course) s’importe et reçoit une liste de sorties vide', () => {
    const v1 = { app: 'ppl-trail', schemaVersion: 1, exportedAt: '', exercises: starterProgram(), sessions: [], jokers: [], settings: { step: 5 } };
    const d = parseBackup(JSON.stringify(v1));
    expect(d.schemaVersion).toBe(3);
    expect(d.renfos).toEqual([]);
    expect(d.runs).toEqual([]);
    expect(d.settings.gymMonthly).toBe(50);
  });
  it('aller-retour avec des sorties', () => {
    const b = makeBackup({ exercises: [], sessions: [], jokers: [], renfos: [], runs: [run('2026-12-14', 10, 150)], settings: DEFAULT_SETTINGS(1) });
    expect(parseBackup(JSON.stringify(b)).runs).toEqual(b.runs);
  });
  it('refuse une sortie invalide', () => {
    const b = makeBackup({ exercises: [], sessions: [], jokers: [], renfos: [], runs: [{ id: 'x', date: 'hier' } as unknown as Run], settings: DEFAULT_SETTINGS(1) });
    expect(() => parseBackup(JSON.stringify(b))).toThrow(BackupError);
  });
});
