import { describe, expect, it } from 'vitest';
import { baselineKm, buildPlan, phaseFor, recentBest } from './plan';
import { runBadges } from './extras';
import type { Run } from './types';

const run = (date: string, distance: number, elevation = 0): Run => ({
  id: `r${date}${distance}${elevation}`, date, type: 'footing', distance, elevation, duration: distance * 360, feeling: null, note: '', createdAt: 1, updatedAt: 1,
});
const input = { raceDate: '2027-04-25', raceDistance: 59, raceElevation: 1210, runs: [] as Run[], today: '2026-12-16', baseKm: 20 };

describe('plan de course', () => {
  it('phases dans le bon ordre jusqu’au 25/04/2027', () => {
    const plan = buildPlan(input);
    expect(plan[0]).toMatchObject({ week: '2026-W51', n: 18, phase: 'base' });
    expect(plan.find((w) => w.week === '2027-W16')).toMatchObject({ n: 0, phase: 'course' });
    expect(plan.filter((w) => w.phase === 'affûtage').map((w) => w.week)).toEqual(['2027-W14', '2027-W15']);
    expect(plan.at(-1)!.week).toBe('2027-W18');
    expect(phaseFor(9)).toBe('développement');
    expect(phaseFor(8)).toBe('spécifique');
  });
  it('progression de +10 % max par semaine, jamais au-delà du pic', () => {
    const plan = buildPlan(input).filter((w) => w.n >= 3);
    const normal = plan.filter((w) => !w.recovery);
    for (let i = 1; i < normal.length; i++) expect(normal[i].km).toBeLessThanOrEqual(Math.ceil(normal[i - 1].km * 1.1) + 1);
    expect(Math.max(...plan.map((w) => w.km))).toBeLessThanOrEqual(59);
    expect(plan.some((w) => w.recovery)).toBe(true);
    expect(Math.max(...plan.map((w) => w.longRun))).toBeLessThanOrEqual(35);
  });
  it('part de 40 km/semaine et monte en douceur jusqu’au pic', () => {
    const plan = buildPlan({ ...input, baseKm: 40 });
    const build = plan.filter((w) => w.n >= 3 && !w.recovery);
    expect(build[0].km).toBeGreaterThanOrEqual(40);
    expect(build[0].km).toBeLessThanOrEqual(43);
    expect(build.at(-1)!.km).toBe(59);
    // pas de long plateau au pic : seulement la dernière semaine de construction l'atteint
    expect(build.filter((w) => w.km >= 58).length).toBeLessThanOrEqual(2);
  });
  it('ne fait jamais baisser un volume déjà plus élevé que la course', () => {
    const plan = buildPlan({ ...input, baseKm: 70 });
    expect(plan.filter((w) => w.n >= 3 && !w.recovery).every((w) => w.km >= 70)).toBe(true);
  });
  it('l’affûtage réduit nettement le volume', () => {
    const plan = buildPlan(input);
    const peak = Math.max(...plan.filter((w) => w.n >= 3).map((w) => w.km));
    const w2 = plan.find((w) => w.n === 2)!;
    const w1 = plan.find((w) => w.n === 1)!;
    expect(w2.km).toBeLessThan(peak);
    expect(w1.km).toBeLessThan(w2.km);
  });
  it('le D+ visé augmente en phase spécifique', () => {
    const plan = buildPlan(input);
    const ratio = (p: string) => { const w = plan.find((x) => x.phase === p && !x.recovery)!; return w.dplus / w.km; };
    expect(ratio('spécifique')).toBeGreaterThan(ratio('base'));
  });
  it('s’appuie sur le volume réel dès 2 semaines de sorties', () => {
    const runs = [run('2026-12-08', 15), run('2026-12-10', 10), run('2026-12-01', 30), run('2026-11-24', 25)];
    expect(baselineKm(runs, '2026-W51', 20)).toBe(20); // (25+30+25+0)/4
    expect(baselineKm([run('2026-12-08', 15)], '2026-W51', 20)).toBe(20); // pas assez d'historique → valeur réglée
  });
  it('après la course, le plan s’arrête et l’app continue', () => {
    const plan = buildPlan({ ...input, today: '2027-05-20' });
    expect(plan).toEqual([]);
  });
  it('meilleure sortie des 30 derniers jours', () => {
    const b = recentBest([run('2026-12-10', 18, 450), run('2026-11-01', 30, 900)], '2026-12-16');
    expect(b).toEqual({ longest: 18, maxDplus: 450 });
  });
});

describe('badges course', () => {
  it('étapes de distance et cumuls', () => {
    const b = runBadges([run('2026-12-01', 10.2, 100), run('2026-12-08', 22, 520), run('2026-12-15', 9, 1200)]);
    const e = (id: string) => b.find((x) => x.id === id)!;
    expect(e('r1').when).toBe('2026-12-01');
    expect(e('d10').when).toBe('2026-12-01');
    expect(e('d21').when).toBe('2026-12-08');
    expect(e('d30').earned).toBe(false);
    expect(e('e500').when).toBe('2026-12-08');
    expect(e('e1000').when).toBe('2026-12-15');
    expect(e('c10').when).toBe('2026-12-15'); // 1 820 m ≥ 1 760
    expect(e('k100').earned).toBe(false);
  });
  it('une sortie supprimée retire le badge', () => {
    expect(runBadges([{ ...run('2026-12-01', 12), deletedAt: 1 }]).every((x) => !x.earned)).toBe(true);
  });
});
