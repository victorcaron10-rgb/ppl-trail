import { describe, expect, it } from 'vitest';
import { baselineKm, buildPlan, phaseFor, recentBest, weekRuns } from './plan';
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
    expect(baselineKm(runs, '2026-W51', 20)).toBe(27.5); // (25+30)/2, première semaine ignorée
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

describe('volume récent et semaines allégées', () => {
  it('ne divise pas par 4 quand il y a moins de 4 semaines saisies', () => {
    // W48 entamée (ignorée), puis 2 semaines à 40 km
    const runs = [run('2026-11-27', 10), run('2026-12-01', 40), run('2026-12-08', 40)];
    expect(baselineKm(runs, '2026-W51', 25)).toBe(40);
  });
  it('une première semaine entamée ne fait pas chuter le plan', () => {
    expect(baselineKm([run('2026-12-18', 8), run('2026-12-22', 40)], '2026-W53', 40)).toBe(40);
  });
  it('une coupure fait bien baisser le volume', () => {
    const runs = [run('2026-11-03', 5), run('2026-11-17', 40), run('2026-11-24', 40)];
    expect(baselineKm(runs, '2026-W51', 40)).toBe(20); // W47 40, W48 40, W49 0, W50 0
  });
  it('la semaine allégée garde sa date quand le temps passe', () => {
    const at = (today: string) => buildPlan({ ...input, baseKm: 40, today }).filter((w) => w.recovery).map((w) => w.week);
    expect(at('2026-12-16')).toEqual(['2027-W01', '2027-W05', '2027-W09']);
    expect(at('2026-12-30')).toEqual(['2027-W01', '2027-W05', '2027-W09']);
    expect(at('2027-01-06')[0]).toBe('2027-W01');
  });
});

describe('détail d’une semaine', () => {
  const race = { raceDistance: 59, raceElevation: 1210 };
  for (const baseKm of [8, 20, 40, 70])
    it(`les sorties retombent sur l’objectif (base ${baseKm} km)`, () => {
      for (const w of buildPlan({ ...input, baseKm })) {
        const list = weekRuns(w, race).filter((r) => r.kind !== 'course');
        expect(list.reduce((a, r) => a + r.km, 0), w.week).toBe(w.km);
        if (w.km) expect(list.reduce((a, r) => a + r.dplus, 0), w.week).toBe(w.dplus);
        expect(list.every((r) => r.km > 0 && r.dplus >= 0), w.week).toBe(true);
      }
    });
  it('contenu par phase', () => {
    const plan = buildPlan({ ...input, baseKm: 40 });
    const kinds = (week: string) => weekRuns(plan.find((w) => w.week === week)!, race).map((r) => r.kind);
    expect(kinds('2026-W51')).toEqual(['longue', 'facile', 'facile', 'facile']);
    expect(kinds('2027-W10')).toEqual(['longue', 'qualité', 'facile', 'facile']);
    expect(kinds('2027-W15')).toEqual(['longue', 'qualité', 'facile']);
    expect(kinds('2027-W16')).toEqual(['facile', 'facile', 'course']);
    expect(kinds('2027-W17')).toEqual([]);
  });
});
