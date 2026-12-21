/**
 * Measuring between two picked points (with the normals of the faces they lie on), and mass properties
 * from the CAD kernel converted to FORMA world axes (x, y up, z = plan y).
 */
export type V3 = [number, number, number];

export interface MeasurePick {
  p: V3;
  /** outward normal of the picked face (null for a sketch line or a corner) */
  n: V3 | null;
  /** body the point lies on */
  body?: string;
  /** what the point snapped to: corner, middle of an edge, centre of a hole/arc, an edge or a face */
  snap?: 'corner' | 'mid' | 'center' | 'edge' | 'face';
}

export interface MeasureResult {
  distance: number;
  dx: number;
  dy: number;
  dz: number;
  /** angle between the two faces in degrees (0 = parallel and facing the same way) */
  angle?: number;
  /** two parallel faces: their distance along the normal (wall thickness, gap) */
  normalDistance?: number;
}

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.sqrt(dot(a, a));

export function measure(a: MeasurePick, b: MeasurePick): MeasureResult {
  const d: V3 = [b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]];
  const res: MeasureResult = { distance: len(d), dx: Math.abs(d[0]), dy: Math.abs(d[1]), dz: Math.abs(d[2]) };
  if (a.n && b.n && len(a.n) > 0 && len(b.n) > 0) {
    const c = dot(a.n, b.n) / (len(a.n) * len(b.n));
    res.angle = (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI;
    if (Math.abs(c) > 0.9999) res.normalDistance = Math.abs(dot(d, a.n) / len(a.n));
  }
  return res;
}

/** Raw kernel result: OCC axes (x, −plan y, height), metres, density 1. */
export interface KernelProps {
  volume: number;
  area: number;
  center: V3;
  /** inertia matrix about the centre of mass for density 1 (m⁵), row-major 3×3 */
  inertia: number[];
}

export interface MassProps {
  volume: number;
  area: number;
  /** kg, null without a material density */
  mass: number | null;
  density: number | null;
  /** centre of mass, world axes */
  center: V3;
  /** principal-axis-aligned values of the inertia tensor about the centre of mass, world axes, kg·m² (null without density) */
  inertia: { xx: number; yy: number; zz: number; xy: number; xz: number; yz: number } | null;
}

/** OCC (x, y, z) = world (x, −z, y): world (x, y, z) = (X, Z, −Y). */
export function massProps(k: KernelProps, density: number | null): MassProps {
  const [cx, cy, cz] = k.center;
  const I = (i: number, j: number) => k.inertia[i * 3 + j];
  // R maps OCC to world: rows are world axes in OCC components
  const R = [
    [1, 0, 0],
    [0, 0, 1],
    [0, -1, 0],
  ];
  const W = (i: number, j: number) => {
    let s = 0;
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) s += R[i][a] * I(a, b) * R[j][b];
    return s;
  };
  const rho = density ?? null;
  const zero = (v: number) => (Math.abs(v) < 1e-18 ? 0 : v);
  return {
    volume: k.volume,
    area: k.area,
    density: rho,
    mass: rho ? k.volume * rho : null,
    center: [cx, cz, -cy],
    inertia: rho ? { xx: W(0, 0) * rho, yy: W(1, 1) * rho, zz: W(2, 2) * rho, xy: zero(W(0, 1) * rho), xz: zero(W(0, 2) * rho), yz: zero(W(1, 2) * rho) } : null,
  };
}
