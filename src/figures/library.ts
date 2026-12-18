// Schémas des exercices : position de départ → position d'arrivée.
import type { Figure, Pose } from './pose';

const P = (p: Pose) => p;
const db = { at: 'nh', kind: 'db' } as const;
const db2 = { at: 'both', kind: 'db' } as const;
const kb = { at: 'nh', kind: 'kb' } as const;

// ── Décors réutilisés ─────────────────────────────────────────────────────
const flatBench = [
  { k: 'box', p: [40, 100, 112, 8] },
  { k: 'line', p: [55, 108, 55, 150] },
  { k: 'line', p: [137, 108, 137, 150] },
] as Figure['props'];
const lying = (n: [number, number], f: [number, number] = n): Pose => ({
  t: 180, n, f, nl: [35, 90], fl: [42, 84], at: [125, 92], hold: db,
});

const seat = [
  { k: 'box', p: [62, 108, 50, 7] },
  { k: 'line', p: [76, 108, 76, 40], w: 5 },
  { k: 'line', p: [70, 115, 70, 150] },
  { k: 'line', p: [104, 115, 104, 150] },
] as Figure['props'];
const seated = (n: [number, number], f: [number, number] = n): Pose => ({
  t: -90, n, f, nl: [20, 90], fl: [24, 88], at: [85, 101], hold: db,
});

const chestBench = [
  { k: 'line', p: [58, 96, 112, 42], w: 6 },
  { k: 'line', p: [86, 69, 86, 150] },
  { k: 'line', p: [70, 150, 104, 150] },
] as Figure['props'];
const chestSupported = (n: [number, number], extra: Partial<Pose> = {}): Pose => ({
  t: -45, n, f: n, nl: [95, 90], fl: [99, 88], at: [56, 82], hold: db, ...extra,
});

const calfStep = [{ k: 'box', p: [106, 121, 48, 29] }] as Figure['props'];
const calf = (heel: number, extra: Partial<Pose> = {}): Pose => ({
  t: -90, n: [95, 95], f: [85, 85], nl: [90, 90], fl: [96, 150], nf: heel, ff: 30, at: [111, 118], anchor: 'nt', ...extra,
});

const stepDown = [{ k: 'box', p: [55, 128, 55, 22] }] as Figure['props'];
const stepDownFig: Figure = {
  props: stepDown,
  frames: [
    P({ t: -90, n: [95, 95], f: [85, 85], nl: [90, 90], fl: [70, 90], at: [92, 124], anchor: 'na' }),
    P({ t: -75, n: [70, 80], f: [60, 70], nl: [20, 120], fl: [50, 65], at: [92, 124], anchor: 'na' }),
  ],
  hl: ['nLeg'],
};

const sidePlank: Figure = {
  frames: [
    P({ t: 201, n: [90, 180], f: [-60, -110], nl: [-15, 30], fl: [-15, 30], at: [170, 145], anchor: 'na' }),
    P({ t: 193, n: [90, 180], f: [-88, -90], nl: [13, 13], fl: [13, 13], at: [170, 145], anchor: 'na' }),
  ],
  labels: ['Bassin au sol', 'Bassin haut, corps aligné'],
  hl: ['torso'],
};

// ── Programme Push / Pull / Legs ───────────────────────────────────────────
export const PPL_FIGURES: Record<string, { fig: Figure; cue: string }> = {
  'Développé couché haltères': {
    cue: 'Omoplates serrées sur le banc. Descends les haltères au niveau de la poitrine, coudes à 45° du buste, puis pousse vers le haut.',
    fig: { props: flatBench, frames: [lying([95, -85]), lying([-90, -90])], hl: ['nArm'] },
  },
  'Développé incliné 30°': {
    cue: 'Dossier à 30°. Pousse les haltères au-dessus des épaules, sans décoller le bas du dos.',
    fig: {
      props: [{ k: 'line', p: [136, 104, 50, 54], w: 6 }, { k: 'line', p: [136, 104, 166, 104], w: 6 }, { k: 'line', p: [146, 104, 146, 150] }],
      frames: [
        P({ t: 210, n: [100, -80], f: [100, -80], nl: [25, 90], fl: [30, 86], at: [130, 97], hold: db }),
        P({ t: 210, n: [-75, -75], f: [-75, -75], nl: [25, 90], fl: [30, 86], at: [130, 97], hold: db }),
      ],
      hl: ['nArm'],
    },
  },
  'Développé épaules assis': {
    cue: 'Dos contre le dossier, abdos serrés. Pousse au-dessus de la tête sans cambrer, redescends à hauteur d’oreilles.',
    fig: { props: seat, frames: [seated([60, -95]), seated([-88, -90])], hl: ['nArm'] },
  },
  'Élévations latérales': {
    cue: 'Coudes légèrement fléchis. Monte les bras sur les côtés jusqu’à l’horizontale, sans élan, redescends lentement.',
    fig: {
      front: true,
      frames: [
        P({ t: -90, n: [100, 95], f: [80, 85], nl: [92, 90], fl: [88, 90], nf: 160, ff: 20, at: [100, 78], hold: db2 }),
        P({ t: -90, n: [175, 175], f: [5, 5], nl: [92, 90], fl: [88, 90], nf: 160, ff: 20, at: [100, 78], hold: db2 }),
      ],
      labels: ['Vue de face', 'Jusqu’à l’horizontale'],
      hl: ['nArm', 'fArm'],
    },
  },
  'Extension triceps nuque': {
    cue: 'Un haltère tenu à deux mains. Coudes serrés et pointés vers le plafond : seuls les avant-bras bougent.',
    fig: { props: seat, frames: [seated([-100, 110]), seated([-95, -92])], hl: ['nArm'] },
  },
  'Tractions pronation': {
    cue: 'Paumes vers l’avant, mains un peu plus larges que les épaules. Monte le menton au-dessus de la barre, redescends bras tendus.',
    fig: {
      floor: false,
      props: [{ k: 'bar', p: [60, 20, 150] }],
      frames: [
        P({ t: -90, n: [-90, -90], f: [-90, -90], nl: [95, 125], fl: [100, 130], nf: 60, ff: 60, at: [100, 20], anchor: 'nh' }),
        P({ t: -90, n: [80, -95], f: [80, -95], nl: [95, 125], fl: [100, 130], nf: 60, ff: 60, at: [100, 20], anchor: 'nh' }),
      ],
      hl: ['nArm'],
    },
  },
  'Rowing un bras, appui banc': {
    cue: 'Genou et main sur le banc, dos plat. Tire le coude vers la hanche, sans tourner le buste.',
    fig: {
      floor: 142,
      props: [{ k: 'box', p: [55, 112, 105, 8] }, { k: 'line', p: [65, 120, 65, 142] }, { k: 'line', p: [150, 120, 150, 142] }],
      frames: [
        P({ t: -20, n: [96, 96], f: [90, 90], nl: [102, 82], fl: [90, 180], ff: 180, at: [95, 74], hold: db }),
        P({ t: -20, n: [200, 90], f: [90, 90], nl: [102, 82], fl: [90, 180], ff: 180, at: [95, 74], hold: db }),
      ],
      hl: ['nArm'],
    },
  },
  'Rowing poitrine sur banc incliné': {
    cue: 'Poitrine collée au banc incliné. Tire les coudes vers l’arrière en serrant les omoplates.',
    fig: { props: chestBench, frames: [chestSupported([90, 90]), chestSupported([190, 90])], hl: ['nArm'] },
  },
  'Pull-over haltère': {
    cue: 'Allongé, un haltère tenu à deux mains, bras presque tendus. Descends derrière la tête en contrôlant, remonte au-dessus de la poitrine.',
    fig: { props: flatBench, frames: [lying([170, 175]), lying([-80, -80])], hl: ['nArm'] },
  },
  'Oiseau, poitrine sur banc incliné': {
    cue: 'Poitrine sur le banc, bras légèrement fléchis. Ouvre les bras sur les côtés jusqu’à l’horizontale, comme des ailes.',
    fig: {
      props: chestBench,
      frames: [chestSupported([90, 95]), chestSupported([60, 40], { armScale: 0.5 })],
      labels: ['Bras pendants', 'Bras écartés sur les côtés'],
      hl: ['nArm'],
    },
  },
  'Curl sur banc incliné': {
    cue: 'Dossier à 45°, bras pendants derrière le buste. Monte les haltères sans avancer les coudes.',
    fig: {
      props: [{ k: 'line', p: [140, 104, 80, 44], w: 6 }, { k: 'line', p: [140, 104, 170, 104], w: 6 }, { k: 'line', p: [150, 104, 150, 150] }],
      frames: [
        P({ t: 225, n: [90, 90], f: [90, 90], nl: [25, 90], fl: [30, 86], at: [132, 97], hold: db }),
        P({ t: 225, n: [90, -40], f: [90, -40], nl: [25, 90], fl: [30, 86], at: [132, 97], hold: db }),
      ],
      hl: ['nArm'],
    },
  },
  'Fentes bulgares': {
    cue: 'Pied arrière posé sur le banc. Descends à la verticale, genou avant au-dessus du pied.',
    fig: {
      props: [{ k: 'box', p: [10, 124, 50, 26] }],
      frames: [
        P({ t: -88, n: [92, 90], f: [88, 90], nl: [62, 100], fl: [115, 175], ff: 185, at: [112, 145], anchor: 'na', hold: db }),
        P({ t: -85, n: [92, 90], f: [88, 90], nl: [8, 100], fl: [118, 210], ff: 190, at: [112, 145], anchor: 'na', hold: db }),
      ],
      hl: ['nLeg'],
    },
  },
  'Soulevé de terre roumain': {
    cue: 'Dos plat, genoux légèrement fléchis. Pousse les fesses en arrière, haltères le long des jambes, puis remonte en serrant les fessiers.',
    fig: {
      frames: [
        P({ t: -88, n: [92, 90], f: [88, 90], nl: [92, 88], fl: [90, 90], at: [100, 145], anchor: 'na', hold: db }),
        P({ t: -18, n: [90, 90], f: [90, 90], nl: [70, 100], fl: [72, 100], at: [100, 145], anchor: 'na', hold: db }),
      ],
      hl: ['torso'],
    },
  },
  'Descente de marche lente, 3-4 s': {
    cue: 'Debout sur une marche. Descends en 3-4 s jusqu’à effleurer le sol du talon, genou dans l’axe du pied.',
    fig: stepDownFig,
  },
  'Mollets debout sur une jambe': {
    cue: 'Avant du pied sur le bord d’une marche. Monte le plus haut possible, puis descends le talon sous la marche.',
    fig: { props: calfStep, frames: [calf(-30), calf(55)], labels: ['Talon bas', 'Sur la pointe'], hl: ['nLeg'] },
  },
  'Mollets assis, haltère sur le genou': {
    cue: 'Assis, haltère posé sur le genou. Monte sur la pointe des pieds, descends lentement.',
    fig: {
      props: [{ k: 'box', p: [34, 105, 52, 45] }],
      frames: [
        P({ t: -90, n: [60, 50], f: [60, 50], nl: [25, 90], fl: [28, 88], at: [70, 98], hold: { at: 'nk', kind: 'db' } }),
        P({ t: -90, n: [60, 45], f: [60, 45], nl: [8, 98], fl: [11, 96], nf: 65, ff: 65, at: [70, 98], hold: { at: 'nk', kind: 'db' } }),
      ],
      floor: 148,
      hl: ['nLeg'],
    },
  },
  'Planche latérale': {
    cue: 'Coude sous l’épaule. Monte le bassin pour aligner la tête, le bassin et les pieds, et tiens.',
    fig: sidePlank,
  },
};

// ── Renfo course ──────────────────────────────────────────────────────────
export const RENFO_FIGURES: Record<string, Figure> = {
  A1: {
    frames: [
      P({ t: 180, n: [0, 0], f: [0, 0], nl: [-40, 65], fl: [-25, -25], at: [55, 141], anchor: 'sh' }),
      P({ t: 160, n: [0, 0], f: [0, 0], nl: [-10, 80], fl: [-10, -10], at: [55, 141], anchor: 'sh' }),
    ],
    hl: ['torso', 'nLeg'],
  },
  A2: {
    frames: [
      P({ t: 180, n: [8, 8], f: [180, 180], nl: [-3, -3], fl: [0, 0], at: [105, 140] }),
      P({ t: 180, n: [8, 8], f: [180, 180], nl: [-35, -35], fl: [0, 0], at: [105, 140] }),
    ],
    labels: ['Couché sur le côté', 'Jambe du dessus levée'],
    hl: ['nLeg'],
  },
  A3: {
    frames: [
      P({ t: -90, n: [95, 95], f: [85, 85], nl: [90, 90], fl: [92, 90], at: [100, 145], anchor: 'na' }),
      P({ t: -90, n: [130, 140], f: [50, 40], nl: [90, 90], fl: [-5, 85], at: [100, 145], anchor: 'na' }),
    ],
    labels: ['2 pieds', '1 pied, genou souple'],
    hl: ['nLeg'],
  },
  A4: PPL_FIGURES['Mollets debout sur une jambe'].fig,
  A5: {
    props: [{ k: 'line', p: [61, 10, 61, 150], w: 6 }],
    frames: [
      P({ t: -95, n: [95, 95], f: [92, 92], nl: [70, 70], fl: [72, 70], at: [97, 145], anchor: 'na' }),
      P({ t: -95, n: [95, 95], f: [92, 92], nl: [70, 70], fl: [72, 70], nf: -40, ff: -40, at: [97, 145], anchor: 'na' }),
    ],
    labels: ['Dos au mur', 'Pointes de pied levées'],
    hl: ['nLeg'],
  },
  A6: {
    frames: [P({ t: -12.4, n: [90, 0], f: [90, 0], nl: [167.6, 167.6], fl: [167.6, 167.6], nf: 100, ff: 100, at: [130, 145], anchor: 'ne' })],
    labels: ['Corps aligné, fesses serrées'],
    hl: ['torso'],
  },
  B1: {
    frames: [
      P({ t: -88, n: [60, -100], f: [60, -100], nl: [90, 90], fl: [92, 88], at: [100, 145], anchor: 'na', hold: kb }),
      P({ t: -65, n: [75, -85], f: [75, -85], nl: [10, 110], fl: [14, 108], at: [100, 145], anchor: 'na', hold: kb }),
    ],
    labels: ['Kettlebell contre la poitrine', 'Descente en 3 s'],
    hl: ['nLeg', 'fLeg'],
  },
  B2: stepDownFig,
  B3: {
    frames: [
      P({ t: -90, n: [95, 95], f: [85, 85], nl: [90, 90], fl: [92, 90], at: [115, 145], anchor: 'na' }),
      P({ t: -90, n: [95, 95], f: [85, 85], nl: [15, 95], fl: [110, 175], ff: 100, at: [115, 145], anchor: 'na' }),
    ],
    hl: ['nLeg', 'fLeg'],
  },
  B4: {
    props: [{ k: 'line', p: [70, 30, 70, 150], w: 6 }],
    frames: [P({ t: -90, n: [70, 10], f: [70, 10], nl: [0, 90], fl: [2, 88], at: [110, 145], anchor: 'na' })],
    labels: ['Cuisses parallèles au sol, dos au mur'],
    hl: ['nLeg'],
  },
  B5: {
    props: calfStep,
    frames: [calf(55, { fl: [90, 90], ff: 55 }), calf(-30)],
    labels: ['Monte sur 2 pieds', 'Redescends sur 1 pied en 3 s'],
    hl: ['nLeg'],
  },
  B6: {
    frames: [
      P({ t: 180, n: [-90, -90], f: [-90, -90], nl: [-90, 0], fl: [-90, 0], at: [60, 140], anchor: 'sh' }),
      P({ t: 180, n: [190, 180], f: [-90, -90], nl: [-90, 0], fl: [-10, -10], at: [60, 140], anchor: 'sh' }),
    ],
    labels: ['Bras et genoux en l’air', 'Bras et jambe opposés'],
    hl: ['nArm', 'fLeg'],
  },
  C1: {
    frames: [
      P({ t: -35, n: [110, 115], f: [110, 115], nl: [78, 102], fl: [80, 100], at: [100, 145], anchor: 'na', hold: kb }),
      P({ t: -90, n: [0, 0], f: [0, 0], nl: [90, 90], fl: [92, 88], at: [100, 145], anchor: 'na', hold: kb }),
    ],
    labels: ['Hanches en arrière', 'Coup de hanches'],
    hl: ['torso'],
  },
  C2: {
    props: [{ k: 'box', p: [100, 110, 60, 40] }],
    frames: [
      P({ t: -85, n: [100, 100], f: [80, 80], nl: [-5, 95], fl: [80, 95], at: [85, 145], anchor: 'fa' }),
      P({ t: -90, n: [80, 80], f: [100, 100], nl: [90, 90], fl: [0, 90], at: [126, 106], anchor: 'na' }),
    ],
    hl: ['nLeg'],
  },
  C3: {
    frames: [
      P({ t: -85, n: [110, 80], f: [110, 80], nl: [80, 100], fl: [82, 98], at: [100, 145], anchor: 'na' }),
      P({ t: -90, n: [80, 60], f: [80, 60], nl: [90, 90], fl: [92, 88], nf: 65, ff: 65, at: [108, 132], anchor: 'nt' }),
    ],
    labels: ['Genoux souples', 'Petit rebond'],
    hl: ['nLeg'],
  },
  C4: sidePlank,
  C5: {
    frames: [
      P({ t: -20, n: [90, 90], f: [90, 90], nl: [90, 180], fl: [90, 180], nf: 180, ff: 180, at: [80, 144], anchor: 'nk' }),
      P({ t: -20, n: [-5, -5], f: [90, 90], nl: [90, 180], fl: [185, 185], nf: 180, ff: 180, at: [80, 144], anchor: 'nk' }),
    ],
    hl: ['nArm', 'fLeg'],
  },
  C6: {
    frames: [
      P({ t: 0, n: [-3, 0], f: [-3, 0], nl: [180, 180], fl: [180, 180], nf: 180, ff: 180, at: [80, 140] }),
      P({ t: -10, n: [-15, -15], f: [-15, -15], nl: [190, 190], fl: [190, 190], nf: 190, ff: 190, at: [80, 140] }),
    ],
    hl: ['nArm', 'nLeg'],
  },
};

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const BY_NAME = new Map(Object.entries(PPL_FIGURES).map(([k, v]) => [norm(k), v]));

/** Schéma d'un exercice du programme, retrouvé par son nom (aucun si l'exercice a été renommé ou créé). */
export const figureFor = (name: string) => BY_NAME.get(norm(name));
