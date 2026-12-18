// Bonhomme en vue de profil (ou de face) calculé à partir d'angles : les proportions restent justes.
// Angles en degrés, repère SVG : 0 = droite, 90 = bas, -90 = haut, 180 = gauche.

export const LEN = { torso: 46, neck: 15, upper: 26, fore: 24, thigh: 34, shin: 32, foot: 11 };

export type Pt = [number, number];
export type PointName = 'hip' | 'sh' | 'head' | 'ne' | 'nh' | 'fe' | 'fh' | 'nk' | 'na' | 'nt' | 'fk' | 'fa' | 'ft';
export type Limb = 'torso' | 'nArm' | 'fArm' | 'nLeg' | 'fLeg';

export interface Pose {
  /** angle du buste (hanche → épaule) */
  t: number;
  /** bras proche [bras, avant-bras], bras éloigné */
  n: [number, number];
  f: [number, number];
  /** jambe proche [cuisse, tibia], jambe éloignée */
  nl: [number, number];
  fl: [number, number];
  /** angle des pieds (cheville → orteils) ; par défaut vers l'avant */
  nf?: number;
  ff?: number;
  /** point d'ancrage et sa position */
  at: Pt;
  anchor?: PointName;
  /** raccourci des bras (bras tendus vers l'observateur) */
  armScale?: number;
  hold?: { at: 'nh' | 'both' | 'nk'; kind: 'db' | 'kb' };
}

export type Prop =
  | { k: 'line'; p: [number, number, number, number]; w?: number }
  | { k: 'box'; p: [number, number, number, number] }
  | { k: 'bar'; p: [number, number, number] };

export interface Figure {
  frames: Pose[];
  labels?: string[];
  props?: Prop[];
  /** 1 : regarde à droite, -1 : à gauche */
  face?: 1 | -1;
  /** vue de face : bras et jambes de part et d'autre */
  front?: boolean;
  floor?: number | false;
  hl?: Limb[];
}

const dir = (a: number, l: number): Pt => [Math.cos((a * Math.PI) / 180) * l, Math.sin((a * Math.PI) / 180) * l];
const add = (p: Pt, q: Pt): Pt => [p[0] + q[0], p[1] + q[1]];

export type Skeleton = Record<PointName, Pt> & { nso: Pt; fso: Pt; nho: Pt; fho: Pt };

export function solve(pose: Pose, fig: Pick<Figure, 'face' | 'front'>): Skeleton {
  const face = fig.face ?? 1;
  const footDefault = face === 1 ? 0 : 180;
  const hip: Pt = [0, 0];
  const sh = add(hip, dir(pose.t, LEN.torso));
  const head = add(sh, dir(pose.t, LEN.neck));
  const off = fig.front ? 11 : 0;
  const hoff = fig.front ? 6 : 0;
  const nso: Pt = [sh[0] - off, sh[1]];
  const fso: Pt = [sh[0] + off, sh[1]];
  const nho: Pt = [hip[0] - hoff, hip[1]];
  const fho: Pt = [hip[0] + hoff, hip[1]];
  const s = pose.armScale ?? 1;
  const ne = add(nso, dir(pose.n[0], LEN.upper * s));
  const nh = add(ne, dir(pose.n[1], LEN.fore * s));
  const fe = add(fso, dir(pose.f[0], LEN.upper * s));
  const fh = add(fe, dir(pose.f[1], LEN.fore * s));
  const nk = add(nho, dir(pose.nl[0], LEN.thigh));
  const na = add(nk, dir(pose.nl[1], LEN.shin));
  const nt = add(na, dir(pose.nf ?? footDefault, LEN.foot));
  const fk = add(fho, dir(pose.fl[0], LEN.thigh));
  const fa = add(fk, dir(pose.fl[1], LEN.shin));
  const ft = add(fa, dir(pose.ff ?? footDefault, LEN.foot));
  const pts = { hip, sh, head, ne, nh, fe, fh, nk, na, nt, fk, fa, ft, nso, fso, nho, fho };
  const a = pts[pose.anchor ?? 'hip'];
  const dx = pose.at[0] - a[0];
  const dy = pose.at[1] - a[1];
  const out = {} as Skeleton;
  for (const [k, v] of Object.entries(pts)) (out as Record<string, Pt>)[k] = [v[0] + dx, v[1] + dy];
  return out;
}

/** Cadre commun à toutes les positions d'une figure. */
export function bounds(fig: Figure): [number, number, number, number] {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const p of fig.frames) {
    const sk = solve(p, fig);
    for (const v of Object.values(sk)) {
      xs.push(v[0]);
      ys.push(v[1]);
    }
    ys.push(sk.head[1] - 10);
  }
  for (const pr of fig.props ?? []) {
    if (pr.k === 'box') {
      xs.push(pr.p[0], pr.p[0] + pr.p[2]);
      ys.push(pr.p[1], pr.p[1] + pr.p[3]);
    } else if (pr.k === 'bar') {
      xs.push(pr.p[0], pr.p[2]);
      ys.push(pr.p[1]);
    } else {
      xs.push(pr.p[0], pr.p[2]);
      ys.push(pr.p[1], pr.p[3]);
    }
  }
  if (fig.floor !== false) ys.push(fig.floor ?? 150);
  const pad = 12;
  const x0 = Math.min(...xs) - pad;
  const y0 = Math.min(...ys) - pad;
  return [x0, y0, Math.max(...xs) + pad - x0, Math.max(...ys) + pad / 2 - y0];
}
