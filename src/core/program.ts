import type { Day, Exercise, Load, Unit } from './types';

type Def = [name: string, sets: number, min: number, max: number, opts?: { perSide?: boolean; unit?: Unit; load?: Load }];

const PROGRAM: Record<Day, Def[]> = {
  push: [
    ['Développé couché haltères', 4, 8, 12],
    ['Développé incliné 30°', 3, 8, 12],
    ['Développé épaules assis', 3, 8, 12],
    ['Élévations latérales', 3, 12, 20],
    ['Extension triceps nuque', 3, 10, 15],
  ],
  pull: [
    ['Tractions pronation', 4, 4, 8, { load: 'bodyweight' }],
    ['Rowing un bras, appui banc', 4, 8, 12, { perSide: true }],
    ['Rowing poitrine sur banc incliné', 3, 10, 12],
    ['Pull-over haltère', 2, 10, 15],
    ['Oiseau, poitrine sur banc incliné', 3, 12, 20],
    ['Curl sur banc incliné', 3, 8, 12],
  ],
  legs: [
    ['Fentes bulgares', 3, 8, 10, { perSide: true }],
    ['Soulevé de terre roumain', 3, 8, 10],
    ['Descente de marche lente, 3-4 s', 3, 8, 12, { perSide: true }],
    ['Mollets debout sur une jambe', 3, 12, 20, { perSide: true }],
    ['Mollets assis, haltère sur le genou', 3, 15, 20],
    ['Planche latérale', 3, 30, 45, { perSide: true, unit: 'sec', load: 'none' }],
  ],
};

/** Programme de départ. Repos : 2 min sur les 2 premiers exercices, 1 min ensuite. */
export function starterProgram(): Exercise[] {
  const out: Exercise[] = [];
  for (const day of Object.keys(PROGRAM) as Day[]) {
    PROGRAM[day].forEach(([name, sets, repMin, repMax, o = {}], i) => {
      out.push({
        id: `${day}-${i + 1}`,
        name,
        day,
        sets,
        repMin,
        repMax,
        unit: o.unit ?? 'reps',
        perSide: o.perSide ?? false,
        load: o.load ?? 'dumbbell',
        rest: i < 2 ? 120 : 60,
        order: i,
        archived: false,
      });
    });
  }
  return out;
}
