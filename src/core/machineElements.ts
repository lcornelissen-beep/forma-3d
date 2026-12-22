/**
 * Machine elements in engineering detail, built from plain extrusions (fast, no CAD kernel needed) so a
 * machine with hundreds of parts stays smooth: pillow block and flange bearing units, stepped shafts with
 * keys, IEC gear motors with ribbed housings, jaw couplings, toothed belt drives with guards, ISO 15552
 * cylinders, linear axes on profile rails with ball screw, welded machine frames with levelling feet,
 * aluminium profile guards with polycarbonate and an interlocked door, signal towers, sensors, operator
 * panels. Main dimensions follow the standards and typical maker tables (values in mm in the tables,
 * metres in the API). World axes as in the machine kit: x along the machine, y up, z towards the operator.
 */
import type { Vec2 } from './model';
import type { Kit, V3 } from './machineKit';
import { sectionById, sectionShape } from './frames';

export type Axis = 'x' | 'y' | 'z';
const mm = (v: number) => v / 1000;

// ------------------------------------------------------------------ geometry helpers

/**
 * Local frame along an axis: a runs along the axis (sign ±1), (u, v) across it. For x and z, v is the
 * height; for y, u = x and v = z. Every shape is one sketch + one push/pull of the kit.
 */
export class Frame3 {
  constructor(
    readonly k: Kit,
    readonly o: V3,
    readonly axis: Axis,
    readonly s: 1 | -1 = 1,
  ) {}

  w(a: number, u: number, v: number): V3 {
    const [x, y, z] = this.o;
    if (this.axis === 'x') return [x + this.s * a, y + v, z + u];
    if (this.axis === 'z') return [x + u, y + v, z + this.s * a];
    return [x + u, y + this.s * a, z + v];
  }

  box(name: string, a0: number, a1: number, u0: number, u1: number, v0: number, v1: number, mat?: string): string {
    const p = this.w(a0, u0, v0);
    const q = this.w(a1, u1, v1);
    const min: V3 = [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.min(p[2], q[2])];
    const size: V3 = [Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1]), Math.abs(q[2] - p[2])];
    return this.k.box(name, min, size, mat);
  }

  /** Cylinder along the axis from a0 to a1 at (u, v). */
  cylA(name: string, a0: number, a1: number, u: number, v: number, r: number, mat?: string): string {
    const p = this.w(a0, u, v);
    const q = this.w(a1, u, v);
    const len = Math.abs(a1 - a0);
    if (this.axis === 'x') return this.k.cylX(name, p[0] < q[0] ? p : q, r, len, mat);
    if (this.axis === 'z') return this.k.cylZ(name, p[2] < q[2] ? p : q, r, len, mat);
    return this.k.cylY(name, p[1] < q[1] ? p : q, r, len, mat);
  }

  /** Cylinder along u from u0 to u1 at (a, v). */
  cylU(name: string, u0: number, u1: number, a: number, v: number, r: number, mat?: string): string {
    const p = this.w(a, Math.min(u0, u1), v);
    const len = Math.abs(u1 - u0);
    return this.axis === 'x' ? this.k.cylZ(name, p, r, len, mat) : this.k.cylX(name, p, r, len, mat);
  }

  /** Cylinder along v from v0 to v1 at (a, u). */
  cylV(name: string, v0: number, v1: number, a: number, u: number, r: number, mat?: string): string {
    const p = this.w(a, u, Math.min(v0, v1));
    const len = Math.abs(v1 - v0);
    return this.axis === 'y' ? this.k.cylZ(name, p, r, len, mat) : this.k.cylY(name, p, r, len, mat);
  }

  /**
   * Turned part on the axis line (u, v): profile points (a along the axis, r from it), any a range and
   * either direction of the frame.
   */
  lathe(name: string, prof: [number, number][], mat?: string, u = 0, v = 0): string {
    const as = prof.map((p) => p[0]);
    const a0 = Math.min(...as);
    const a1 = Math.max(...as);
    // the kit draws from the lowest world coordinate along the axis
    const start = this.s > 0 ? this.w(a0, u, v) : this.w(a1, u, v);
    const local = prof.map(([a, r]): [number, number] => [this.s > 0 ? a - a0 : a1 - a, r]);
    return this.k.lathe(name, start, this.axis, local, mat);
  }

  /** Prism along the axis with an outline in (u, v). */
  prismA(name: string, pts: Vec2[], a0: number, a1: number, mat?: string, bulges?: number[]): string {
    const [x, y, z] = this.o;
    const lo = Math.min(this.s * a0, this.s * a1);
    const len = Math.abs(a1 - a0);
    if (this.axis === 'x') return this.k.profileZY(name, pts.map((p) => ({ x: z + p.x, y: y + p.y })), x + lo, len, mat, bulges);
    if (this.axis === 'z') return this.k.profileXY(name, pts.map((p) => ({ x: x + p.x, y: y + p.y })), z + lo, len, mat, bulges);
    return this.k.plan(name, pts.map((p) => ({ x: x + p.x, y: z + p.y })), y + lo, len, mat, bulges);
  }

  /** Prism along v (the height for x and z axes) with an outline in (a, u). */
  prismV(name: string, pts: Vec2[], v0: number, v1: number, mat?: string): string {
    const world = pts.map((p) => this.w(p.x, p.y, 0));
    const [, y, z] = this.o;
    if (this.axis === 'y') return this.k.profileXY(name, world.map((q) => ({ x: q[0], y: q[1] })), z + Math.min(v0, v1), Math.abs(v1 - v0), mat);
    return this.k.plan(name, world.map((q) => ({ x: q[0], y: q[2] })), y + Math.min(v0, v1), Math.abs(v1 - v0), mat);
  }
}

/** Regular hexagon, across flats s, centred at (cx, cy). */
export function hexPts(s: number, cx = 0, cy = 0): Vec2[] {
  const r = s / Math.sqrt(3);
  return Array.from({ length: 6 }, (_, i) => ({ x: cx + r * Math.cos((i * Math.PI) / 3), y: cy + r * Math.sin((i * Math.PI) / 3) }));
}

/** Circle as polygon (for outlines that also need straight parts). */
function arcPts(cx: number, cy: number, r: number, a0: number, a1: number, n: number): Vec2[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = a0 + ((a1 - a0) * i) / n;
    return { x: cx + r * Math.cos(t), y: cy + r * Math.sin(t) };
  });
}

/** Ribbed (finned) round housing as a star outline: n fins of height `fin` on radius r. */
export function finnedPts(r: number, fin: number, n: number, cx = 0, cy = 0): Vec2[] {
  const out: Vec2[] = [];
  const step = (2 * Math.PI) / n;
  const half = step * 0.18;
  for (let i = 0; i < n; i++) {
    const t = i * step;
    out.push({ x: cx + r * Math.cos(t - half * 1.6), y: cy + r * Math.sin(t - half * 1.6) });
    out.push({ x: cx + (r + fin) * Math.cos(t - half), y: cy + (r + fin) * Math.sin(t - half) });
    out.push({ x: cx + (r + fin) * Math.cos(t + half), y: cy + (r + fin) * Math.sin(t + half) });
    out.push({ x: cx + r * Math.cos(t + half * 1.6), y: cy + r * Math.sin(t + half * 1.6) });
  }
  return out;
}

/** Toothed outline (pulley, spider): n teeth between radii ri and ro. */
export function toothPts(ro: number, ri: number, n: number): Vec2[] {
  const out: Vec2[] = [];
  const step = (2 * Math.PI) / n;
  for (let i = 0; i < n; i++) {
    const t = i * step;
    out.push({ x: ro * Math.cos(t - step * 0.2), y: ro * Math.sin(t - step * 0.2) });
    out.push({ x: ro * Math.cos(t + step * 0.2), y: ro * Math.sin(t + step * 0.2) });
    out.push({ x: ri * Math.cos(t + step * 0.32), y: ri * Math.sin(t + step * 0.32) });
    out.push({ x: ri * Math.cos(t + step * 0.68), y: ri * Math.sin(t + step * 0.68) });
  }
  return out;
}

/** Square with chamfered corners (cylinder caps, flanges). */
function chamferedSquare(a: number, c: number): Vec2[] {
  const h = a / 2;
  return [
    { x: -h + c, y: -h }, { x: h - c, y: -h }, { x: h, y: -h + c }, { x: h, y: h - c },
    { x: h - c, y: h }, { x: -h + c, y: h }, { x: -h, y: h - c }, { x: -h, y: -h + c },
  ];
}

/** Aluminium system profile (square side a, slot opening w) with four T-slots, centred. */
export function aluProfilePts(a: number, w: number): Vec2[] {
  const h = a / 2;
  const d1 = a * 0.1; // slot neck depth
  const d2 = a * 0.26; // slot bottom
  const wt = w * 1.95; // undercut width
  const side = (rot: number): Vec2[] => {
    // one side from left corner to right corner, slot in the middle, side normal −y before rotation
    const pts: Vec2[] = [
      { x: -h + a * 0.03, y: -h }, { x: -w / 2, y: -h }, { x: -w / 2, y: -h + d1 }, { x: -wt / 2, y: -h + d1 },
      { x: -wt / 2 + a * 0.04, y: -h + d2 }, { x: wt / 2 - a * 0.04, y: -h + d2 }, { x: wt / 2, y: -h + d1 }, { x: w / 2, y: -h + d1 },
      { x: w / 2, y: -h }, { x: h - a * 0.03, y: -h },
    ];
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    return pts.map((p) => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c }));
  };
  return [0, 1, 2, 3].flatMap((i) => side((i * Math.PI) / 2));
}

// ------------------------------------------------------------------ fasteners

/** ISO 4017 / 4032 / 7089: hex across flats, head height, washer outer ⌀ and thickness (mm). */
export const HEX: Record<string, [s: number, k: number, d2: number, h: number]> = {
  M5: [8, 3.5, 10, 1], M6: [10, 4, 12, 1.6], M8: [13, 5.3, 16, 1.6], M10: [16, 6.4, 20, 2], M12: [18, 7.5, 24, 2.5],
  M14: [21, 8.8, 28, 2.5], M16: [24, 10, 30, 3], M20: [30, 12.5, 37, 3], M24: [36, 15, 44, 4],
};

/**
 * Hex bolt head with washer sitting on a surface at (a, u, v) of a frame, pointing out along +a.
 * Returns the two bodies.
 */
export function boltHead(f: Frame3, size: string, a: number, u: number, v: number): string[] {
  const [s, k, d2, h] = HEX[size] ?? HEX.M10;
  return [f.cylA(`ISO 7089 ${size}`, a, a + mm(h), u, v, mm(d2) / 2, 'steel+zinc-blue'), f.prismA(`ISO 4017 ${size}`, hexPts(mm(s), u, v), a + mm(h), a + mm(h) + mm(k), 'steel+zinc-blue')];
}

// ------------------------------------------------------------------ bearing units

/** UCP pillow blocks: d, centre height H, length L, bolt spacing J, base width A, base thickness H1, total height H2, insert width B, bolt, C kN (insert UC2xx). */
export const UCP_UNITS: Record<string, [number, number, number, number, number, number, number, number, string, number]> = {
  UCP204: [20, 33.3, 127, 95, 38, 14, 65, 31, 'M10', 13.5], UCP205: [25, 36.5, 140, 105, 38, 15, 71, 34.1, 'M10', 14.8],
  UCP206: [30, 42.9, 165, 121, 48, 17, 83, 38.1, 'M12', 20.3], UCP207: [35, 47.6, 167, 127, 48, 18, 93, 42.9, 'M12', 27],
  UCP208: [40, 49.2, 184, 137, 54, 18, 98, 49.2, 'M14', 32.5], UCP209: [45, 54, 190, 146, 54, 20, 106, 49.2, 'M14', 35.1],
  UCP210: [50, 57.2, 206, 159, 60, 21, 114, 51.6, 'M16', 37.1], UCP211: [55, 63.5, 219, 171, 60, 23, 126, 55.6, 'M16', 43.4],
  UCP212: [60, 69.8, 241, 184, 70, 25, 138, 65.1, 'M16', 52.4],
};
/** UCF square flange units: d, flange L, bolt spacing J, flange thickness, total width, bolt, C kN. */
export const UCF_UNITS: Record<string, [number, number, number, number, number, string, number]> = {
  UCF204: [20, 86, 64, 11, 25.5, 'M10', 13.5], UCF205: [25, 95, 70, 13, 27, 'M10', 14.8], UCF206: [30, 108, 83, 13, 31, 'M10', 20.3],
  UCF207: [35, 117, 92, 15, 34, 'M12', 27], UCF208: [40, 130, 102, 15, 36, 'M14', 32.5], UCF209: [45, 137, 105, 16, 38, 'M14', 35.1],
  UCF210: [50, 143, 111, 16, 40, 'M14', 37.1], UCF211: [55, 162, 130, 18, 43, 'M16', 43.4], UCF212: [60, 175, 143, 18, 48, 'M16', 52.4],
};

/** Smallest unit of the table for a shaft of at least d mm. */
export function unitFor(table: Record<string, (number | string)[]>, d: number): string {
  const keys = Object.keys(table);
  return keys.find((key) => (table[key][0] as number) >= d - 1e-9) ?? keys[keys.length - 1];
}

/**
 * Pillow block unit UCP (grey cast iron housing, insert bearing with set screws, grease nipple, two
 * hex bolts on the base). `c` = point on the shaft axis, `axis` = shaft direction. The base stands at
 * c.y − H. Returns the bodies and the unit code.
 */
export function pillowBlock(k: Kit, c: V3, axis: 'x' | 'z', d: number): { bodies: string[]; code: string; H: number; C: number; baseY: number } {
  const code = unitFor(UCP_UNITS, d);
  const [, H, L, J, A, H1, H2, B, bolt, C] = UCP_UNITS[code];
  const f = new Frame3(k, c, axis);
  const R = mm(H2 - H);
  const n = `${k.L('Stehlager', 'pillow block')} ${code}`;
  const ids: string[] = [];
  // base with rounded ends
  ids.push(f.box(n, -mm(A) / 2, mm(A) / 2, -mm(L) / 2, mm(L) / 2, -mm(H), -mm(H) + mm(H1), 'gjl250+ral7016'));
  // pedestal (trapezoid), housing ring
  const top = R * 0.55;
  ids.push(f.prismA(n, [{ x: -mm(L) * 0.32, y: -mm(H) + mm(H1) }, { x: mm(L) * 0.32, y: -mm(H) + mm(H1) }, { x: R * 0.95, y: -top }, { x: -R * 0.95, y: -top }], -mm(A) * 0.36, mm(A) * 0.36, 'gjl250+ral7016'));
  // housing ring around the bore, cast edges broken
  const ri = d / 2 + d * 0.16;
  ids.push(f.lathe(n, toM(ringProfile(-A * 0.42, A * 0.42, ri + 1, H2 - H, (H2 - H) * 0.09)), 'gjl250+ral7016'));
  // insert UC: inner ring wider than the outer ring, sticks out on both sides, set screws on the collar side
  const ro = d / 2 + d * 0.42;
  const wo = Math.min(B * 0.55, A * 0.8);
  const ins = `${n} ${k.L('Spannlager', 'insert')} UC${code.slice(3)}`;
  ids.push(f.lathe(ins, toM([[-B / 2 + 0.6, d / 2], [-B / 2, d / 2 + 0.6], [-B / 2, ri], [-wo / 2, ri], [-wo / 2, ro - 1], [-wo / 2 + 1, ro], [wo / 2 - 1, ro], [wo / 2, ro - 1], [wo / 2, ri], [B / 2, ri], [B / 2, d / 2 + 0.6], [B / 2 - 0.6, d / 2]]), '100cr6+ground'));
  // lip seals (NBR) on both sides between inner ring and housing
  for (const e of [-1, 1]) ids.push(f.lathe(`${ins} ${k.L('Dichtung', 'seal')}`, toM(e < 0 ? [[-A * 0.42 - 0.4, ri], [-A * 0.42 - 0.4, ri + 1.2], [-A * 0.42, ri + 1.2], [-A * 0.42, ri]] : [[A * 0.42, ri], [A * 0.42, ri + 1.2], [A * 0.42 + 0.4, ri + 1.2], [A * 0.42 + 0.4, ri]]), 'nbr'));
  // set screw ISO 4029 (cup point, hexagon socket) on top of the inner ring collar
  const top0 = c[1] + mm(ri);
  ids.push(k.lathe(`${n} ${k.L('Gewindestift ISO 4029', 'set screw ISO 4029')}`, [f.w(mm(B) * 0.36, 0, 0)[0], top0 - 0.003, f.w(mm(B) * 0.36, 0, 0)[2]], 'y', [[0, 0], [0, mm(d) * 0.08], [0.0035, mm(d) * 0.08], [0.004, mm(d) * 0.03], [0.004, 0]], '42crmo4+black-oxide'));
  // grease nipple DIN 71412 on top
  ids.push(f.cylV(`${n} ${k.L('Schmiernippel', 'grease nipple')}`, R - 0.002, R + 0.01, 0, 0, 0.0035, 'brass'));
  // two hex bolts on the base (pointing up = along v)
  const vb = -mm(H) + mm(H1);
  const [s, kk, d2, hh] = HEX[bolt];
  for (const su of [-1, 1]) {
    ids.push(f.cylV(`ISO 7089 ${bolt}`, vb, vb + mm(hh), 0, su * mm(J) / 2, mm(d2) / 2, 'steel+zinc-blue'));
    ids.push(f.prismV(`ISO 4017 ${bolt}`, hexPts(mm(s), 0, su * mm(J) / 2), vb + mm(hh), vb + mm(hh) + mm(kk), 'c45+zinc-blue'));
  }
  return { bodies: ids, code, H: mm(H), C, baseY: c[1] - mm(H) };
}

/**
 * Square flange bearing unit UCF on a wall: `c` = shaft axis point on the wall surface, the unit sticks
 * out along `out` (+1 / −1 along the axis). Four bolts through the wall.
 */
export function flangeBearing(k: Kit, c: V3, axis: 'x' | 'z', out: 1 | -1, d: number): { bodies: string[]; code: string; C: number } {
  const code = unitFor(UCF_UNITS, d);
  const [, L, J, T, A, bolt, C] = UCF_UNITS[code];
  const f = new Frame3(k, c, axis, out);
  const n = `${k.L('Flanschlager', 'flange bearing')} ${code}`;
  const ids: string[] = [];
  ids.push(f.prismA(n, chamferedSquare(mm(L), mm(L) * 0.2), 0, mm(T), 'gjl250+ral7016'));
  ids.push(f.lathe(n, toM(ringProfile(T, A, d / 2 + d * 0.16 + 1, L * 0.36, L * 0.03)), 'gjl250+ral7016'));
  ids.push(f.lathe(`${n} ${k.L('Spannlager', 'insert')}`, toM(ringProfile(A, A + d * 0.35, d / 2, d / 2 + d * 0.16, 0.6)), '100cr6+ground'));
  ids.push(f.cylA(`${n} ${k.L('Schmiernippel', 'grease nipple')}`, mm(T), mm(T) + 0.008, mm(L) * 0.3, mm(L) * 0.3, 0.0035, 'brass'));
  const [s, kk, d2, hh] = HEX[bolt];
  for (const su of [-1, 1]) for (const sv of [-1, 1]) {
    const u = (su * mm(J)) / 2;
    const v = (sv * mm(J)) / 2;
    ids.push(f.cylA(`ISO 7089 ${bolt}`, mm(T), mm(T) + mm(hh), u, v, mm(d2) / 2, 'steel+zinc-blue'));
    ids.push(f.prismA(`ISO 4017 ${bolt}`, hexPts(mm(s), u, v), mm(T) + mm(hh), mm(T) + mm(hh) + mm(kk), 'c45+zinc-blue'));
  }
  return { bodies: ids, code, C };
}

// ------------------------------------------------------------------ shafts, keys, couplings

/** DIN 6885-1 parallel keys: shaft range up to d → b, h, shaft groove depth t1 (mm). */
export const KEYS: [number, number, number, number][] = [
  [12, 4, 4, 2.5], [17, 5, 5, 3], [22, 6, 6, 3.5], [30, 8, 7, 4], [38, 10, 8, 5], [44, 12, 8, 5], [50, 14, 9, 5.5],
  [58, 16, 10, 6], [65, 18, 11, 7], [75, 20, 12, 7.5], [85, 22, 14, 9], [95, 25, 14, 9],
];
export function keyFor(d: number): { b: number; h: number; t1: number } {
  const row = KEYS.find((r) => d <= r[0]) ?? KEYS[KEYS.length - 1];
  return { b: row[1], h: row[2], t1: row[3] };
}

/** Edge chamfer of turned parts (mm) by diameter, as usual in the workshop (DIN ISO 13715 edges). */
export function chamferFor(d: number): number {
  return d <= 10 ? 0.5 : d <= 30 ? 1 : d <= 60 ? 1.5 : d <= 100 ? 2 : 3;
}
/** DIN 332-1 form A centre holes: up to shaft ⌀ → pilot d1, countersink d2 (mm). */
export const CENTRE_HOLES: [number, number, number][] = [[10, 1.6, 3.35], [25, 2.5, 5.3], [40, 3.15, 6.7], [63, 4, 8.5], [100, 5, 10.6], [1e9, 6.3, 13.2]];
/** DIN 509 undercut form F (for a ground seat against a shoulder): up to ⌀ → width f, depth t1 (mm). */
export const UNDERCUTS: [number, number, number][] = [[18, 2, 0.2], [80, 2.5, 0.3], [1e9, 4, 0.5]];
const pick3 = (t: [number, number, number][], d: number) => t.find((r) => d <= r[0]) ?? t[t.length - 1];

/**
 * Turned shaft profile (a along the axis, r from it; mm) from segments [⌀, length]: chamfered ends,
 * DIN 509 undercuts in front of every shoulder a seat runs against, broken shoulder edges and DIN 332
 * centre holes in both end faces (so the shaft can be turned and ground between centres).
 */
export function shaftProfile(segs: [number, number][], centre = true): [number, number][] {
  const L = segs.reduce((t, s) => t + s[1], 0);
  const d0 = segs[0][0];
  const dn = segs[segs.length - 1][0];
  const c0 = Math.min(chamferFor(d0), segs[0][1] / 3);
  const cn = Math.min(chamferFor(dn), segs[segs.length - 1][1] / 3);
  const top: [number, number][] = [[0, d0 / 2 - c0], [c0, d0 / 2]];
  let a = 0;
  for (let i = 0; i + 1 < segs.length; i++) {
    a += segs[i][1];
    const r1 = segs[i][0] / 2;
    const r2 = segs[i + 1][0] / 2;
    if (Math.abs(r2 - r1) < 1e-9) continue;
    const up = r2 > r1;
    const lo = Math.min(r1, r2);
    const hi = Math.max(r1, r2);
    const [, f, t] = pick3(UNDERCUTS, 2 * lo);
    const cs = Math.min(0.5 + (hi - lo) * 0.1, (hi - lo) / 2);
    const room = up ? segs[i][1] : segs[i + 1][1];
    const groove = hi - lo >= 1 && room > 3 * f;
    if (up) {
      if (groove) top.push([a - f, r1], [a - f * 0.55, r1 - t], [a, r1 - t]);
      else top.push([a, r1]);
      top.push([a, r2 - cs], [a + cs, r2]);
    } else {
      top.push([a - cs, r1], [a, r1 - cs]);
      if (groove) top.push([a, r2 - t], [a + f * 0.55, r2 - t], [a + f, r2]);
      else top.push([a, r2]);
    }
  }
  top.push([L - cn, dn / 2], [L, dn / 2 - cn]);
  if (!centre) return [[0, 0], ...top, [L, 0]];
  const hole = (d: number): [number, number, number] => {
    const [, d1, d2] = pick3(CENTRE_HOLES, d);
    // 60° countersink, then the pilot bore
    return [d1 / 2, d2 / 2, ((d2 - d1) / 2) * Math.sqrt(3)];
  };
  const [p0, q0, h0] = hole(d0);
  const [p1, q1, h1] = hole(dn);
  const t0 = h0 + p0 * 2.4;
  const t1 = h1 + p1 * 2.4;
  return [
    [0, q0], ...top, [L, q1], [L - h1, p1], [L - t1, p1], [L - t1, 0], [t0, 0], [t0, p0], [h0, p0],
  ];
}

/** Ring profile (mm) with broken edges: a0…a1 along the axis, radii ri…ro, chamfer c. */
export function ringProfile(a0: number, a1: number, ri: number, ro: number, c: number): [number, number][] {
  const cc = Math.min(c, (a1 - a0) / 3, (ro - ri) / 3);
  return [[a0, ri + cc], [a0, ro - cc], [a0 + cc, ro], [a1 - cc, ro], [a1, ro - cc], [a1, ri + cc], [a1 - cc, ri], [a0 + cc, ri]];
}

const toM = (prof: [number, number][]): [number, number][] => prof.map(([a, r]) => [mm(a), mm(r)]);

/**
 * Stepped shaft along an axis from `start`, turned in one piece (shaftProfile): segments [⌀ mm, length mm]; keys at [segment index, offset mm
 * from the segment start, length mm] (DIN 6885 A, sticking out of the groove). Returns the bodies.
 */
export function steppedShaft(k: Kit, name: string, start: V3, axis: Axis, segs: [number, number][], keys: [number, number, number][] = [], sign: 1 | -1 = 1): string[] {
  const f = new Frame3(k, start, axis, sign);
  // one turned part: chamfers, undercuts at the shoulders, centre holes
  const ids: string[] = [f.lathe(name, toM(shaftProfile(segs)), 'c45+ground')];
  let a = 0;
  const starts: number[] = [];
  for (const [, len] of segs) {
    starts.push(a);
    a += mm(len);
  }
  for (const [i, off, len] of keys) {
    const d = segs[i]?.[0];
    if (!d) continue;
    const kk = keyFor(d);
    const a0 = starts[i] + mm(off);
    const v0 = mm(d) / 2 - mm(kk.t1);
    ids.push(f.box(`${k.L('Passfeder', 'key')} DIN 6885 A ${kk.b}×${kk.h}×${len}`, a0, a0 + mm(len), -mm(kk.b) / 2, mm(kk.b) / 2, v0, v0 + mm(kk.h), 'c45'));
  }
  return ids;
}

/** Jaw coupling (elastic spider) between two shaft ends, centred at `c` along the axis; d = larger bore (mm). */
export function jawCoupling(k: Kit, c: V3, axis: Axis, d: number): string[] {
  const f = new Frame3(k, c, axis);
  const D = Math.max(30, d * 2.2);
  const l = Math.max(20, d * 1.1);
  const n = `${k.L('Klauenkupplung', 'jaw coupling')} ${Math.round(D)}`;
  const ch = chamferFor(D);
  return [
    f.lathe(n, toM(ringProfile(-l - 6, -6, d / 2, D / 2, ch)), '6082'),
    f.prismA(`${n} ${k.L('Zahnkranz 92 Shore A', 'spider 92 Shore A')}`, toothPts(mm(D) / 2 * 0.98, mm(D) / 2 * 0.62, 6), -0.006, 0.006, 'signalRed'),
    f.lathe(n, toM(ringProfile(6, l + 6, d / 2, D / 2, ch)), '6082'),
    f.cylV(`${n} ${k.L('Gewindestift', 'set screw')}`, mm(D) / 2 - 0.001, mm(D) / 2 + 0.002, -mm(l) / 2 - 0.006, 0, 0.003, '42crmo4+black-oxide'),
    f.cylV(`${n} ${k.L('Gewindestift', 'set screw')}`, mm(D) / 2 - 0.001, mm(D) / 2 + 0.002, mm(l) / 2 + 0.006, 0, 0.003, '42crmo4+black-oxide'),
  ];
}

// ------------------------------------------------------------------ motors and gear motors

/** IEC 60072 frames (4-pole, IE3): power kW, shaft height H, shaft D, E, housing ⌀, length, foot A, B, flange P (mm), rpm. */
export const IEC_MOTORS: [frame: string, kw: number, H: number, D: number, E: number, dia: number, L: number, A: number, B: number, P: number, n: number][] = [
  ['63', 0.18, 63, 11, 23, 120, 210, 100, 80, 140, 1350], ['71', 0.37, 71, 14, 30, 140, 240, 112, 90, 160, 1380],
  ['80', 0.75, 80, 19, 40, 160, 280, 125, 100, 200, 1420], ['90S', 1.1, 90, 24, 50, 180, 310, 140, 100, 200, 1430],
  ['90L', 1.5, 90, 24, 50, 180, 335, 140, 125, 200, 1430], ['100L', 3, 100, 28, 60, 200, 370, 160, 140, 250, 1440],
  ['112M', 4, 112, 28, 60, 225, 390, 190, 140, 250, 1445], ['132S', 5.5, 132, 38, 80, 265, 440, 216, 140, 300, 1455],
  ['132M', 7.5, 132, 38, 80, 265, 480, 216, 178, 300, 1460], ['160M', 11, 160, 42, 110, 315, 600, 254, 210, 350, 1465],
  ['160L', 15, 160, 42, 110, 315, 645, 254, 254, 350, 1470], ['180M', 18.5, 180, 48, 110, 355, 680, 279, 241, 350, 1475],
];
export function iecFor(kw: number) {
  const row = IEC_MOTORS.find((r) => r[1] >= kw - 1e-9) ?? IEC_MOTORS[IEC_MOTORS.length - 1];
  const [frame, p, H, D, E, dia, L, A, B, P, n] = row;
  return { frame, kw: p, H, D, E, dia, L, A, B, P, n };
}

/** Output shaft ⌀ of a helical gear unit for an output torque (Nm), from usual maker size steps. */
export function gearShaftFor(T2: number): number {
  const steps: [number, number][] = [[50, 20], [130, 25], [200, 30], [300, 35], [500, 40], [820, 50], [1500, 60], [3000, 70], [6000, 90]];
  return (steps.find(([t]) => T2 <= t) ?? steps[steps.length - 1])[1];
}

export interface GearMotorOpts {
  kw: number;
  /** output torque (Nm); default from the power at 100 min⁻¹ */
  torque?: number;
  /** foot: feet under the gear unit (shaft height from the foot); flange: B5 flange at the output */
  mount?: 'foot' | 'flange';
  /** servo motor (square, with connectors) instead of an IEC induction motor */
  servo?: boolean;
}

/**
 * Coaxial helical gear motor: output shaft with key, gear unit (foot or flange), intermediate housing,
 * IEC motor with cooling fins, terminal box with cable gland, fan cowl with grille, name plate.
 * `out` = end of the output shaft, the motor lies behind it along `axis` in direction `back` (±1).
 * Returns the bodies and the main sizes.
 */
export function gearMotorUnit(k: Kit, name: string, out: V3, axis: 'x' | 'z', back: 1 | -1, o: GearMotorOpts): { bodies: string[]; footY: number; d2: number; frame: string; length: number; foot?: { min: V3; size: V3 } } {
  const m = iecFor(o.kw);
  const T2 = o.torque ?? (9550 * m.kw) / 100;
  const d2 = gearShaftFor(T2);
  const f = new Frame3(k, out, axis, back);
  const ids: string[] = [];
  const g = mm(Math.max(m.dia * 0.95, d2 * 3.6, 110));
  const E2 = mm(d2 * 2);
  const gn = `${name} – ${k.L('Stirnradgetriebe', 'helical gear unit')}`;
  // output shaft with key
  ids.push(f.lathe(`${gn} ${k.L('Abtriebswelle', 'output shaft')} Ø${d2}`, toM(shaftProfile([[d2, (E2 + 0.01) * 1000]])), '42crmo4+ground'));
  const kk = keyFor(d2);
  ids.push(f.box(`${k.L('Passfeder', 'key')} DIN 6885 A ${kk.b}×${kk.h}`, mm(d2) * 0.2, E2 - mm(d2) * 0.2, -mm(kk.b) / 2, mm(kk.b) / 2, mm(d2) / 2 - mm(kk.t1), mm(d2) / 2 - mm(kk.t1) + mm(kk.h), 'c45'));
  // output bearing cover, housing: lower block and rounded top
  // output bearing cover with radial shaft seal, held by four socket head screws
  const cov = `${gn} ${k.L('Lagerdeckel', 'bearing cover')}`;
  ids.push(f.lathe(cov, toM(ringProfile((E2 - 0.012) * 1000, E2 * 1000, d2 / 2 + 0.5, d2 * 1.25, 1.5)), 'gjl250+ral5015'));
  ids.push(f.lathe(`${cov} ${k.L('Radialwellendichtring DIN 3760', 'shaft seal DIN 3760')}`, toM(ringProfile((E2 - 0.014) * 1000, (E2 - 0.011) * 1000, d2 / 2, d2 / 2 + 4, 0.4)), 'nbr'));
  for (let i = 0; i < 4; i++) {
    const t = Math.PI / 4 + (i * Math.PI) / 2;
    ids.push(f.lathe(`ISO 4762 M6 ${k.L('Lagerdeckel', 'bearing cover')}`, [[E2 - 0.012 - 0.006, 0], [E2 - 0.012 - 0.006, 0.005], [E2 - 0.012 - 0.0005, 0.005], [E2 - 0.012, 0.0045], [E2 - 0.012, 0]], 'c45+black-oxide', Math.cos(t) * mm(d2) * 1.02, Math.sin(t) * mm(d2) * 1.02));
  }
  const a0 = E2;
  const a1 = E2 + g * 1.05;
  ids.push(f.box(gn, a0, a1, -g / 2, g / 2, -g * 0.72, g * 0.12, 'gjl250+ral5015'));
  ids.push(f.cylA(gn, a0, a1, 0, g * 0.12, g / 2, 'gjl250+ral5015'));
  // cast stiffening ribs on both sides, oil level and drain plugs (DIN 908, hexagon socket, with seal ring)
  const rib = `${gn} ${k.L('Gussrippe', 'cast rib')}`;
  for (const su of [-1, 1]) for (const ra of [a0 + g * 0.28, a1 - g * 0.28]) {
    ids.push(f.prismA(rib, [{ x: su * g / 2, y: -g * 0.66 }, { x: su * (g / 2 + 0.009), y: -g * 0.6 }, { x: su * (g / 2 + 0.009), y: g * 0.02 }, { x: su * g / 2, y: g * 0.1 }], ra - 0.006, ra + 0.006, 'gjl250+ral5015'));
  }
  // the plugs stick out of the side face u = +g/2: a frame along u there
  const plug = (label: string, a: number, v: number) => {
    const p0 = f.w(a, g / 2, v);
    const p1 = f.w(a, g / 2 + 1, v);
    const dir = (axis === 'x' ? Math.sign(p1[2] - p0[2]) : Math.sign(p1[0] - p0[0])) as 1 | -1;
    const pf = new Frame3(k, p0, axis === 'x' ? 'z' : 'x', dir);
    ids.push(pf.lathe(`${gn} ${label} DIN 908`, [[0, 0], [0, 0.011], [0.002, 0.011], [0.002, 0.009], [0.009, 0.009], [0.01, 0.008], [0.01, 0]], 'c45+zinc-blue'));
  };
  plug(k.L('Ölstandsschraube', 'oil level plug'), (a0 + a1) / 2, -g * 0.12);
  plug(k.L('Ölablassschraube', 'oil drain plug'), a0 + g * 0.5, -g * 0.6);
  // breather valve on top: hexagon, body and cap
  const brTop = out[1] + g * 0.12 + g / 2 - 0.004;
  const brAt = f.w((a0 + a1) / 2, 0, 0);
  ids.push(k.lathe(`${gn} ${k.L('Entlüftungsventil', 'breather valve')}`, [brAt[0], brTop, brAt[2]], 'y', [[0, 0], [0, 0.0085], [0.006, 0.0085], [0.006, 0.0055], [0.012, 0.0055], [0.012, 0.0075], [0.016, 0.0075], [0.019, 0.004], [0.019, 0]], 'brass'));
  let footY = out[1] - g * 0.72;
  let foot: { min: V3; size: V3 } | undefined;
  if ((o.mount ?? 'foot') === 'foot') {
    const ft = g * 0.1;
    const p = f.w(a0 + g * 0.04, -g * 0.72, 0);
    const q = f.w(a1 - g * 0.04, g * 0.72, 0);
    foot = { min: [Math.min(p[0], q[0]), 0, Math.min(p[2], q[2])], size: [Math.abs(q[0] - p[0]), 0, Math.abs(q[2] - p[2])] };
    ids.push(f.box(`${gn} ${k.L('Fuß', 'foot')}`, a0 + g * 0.04, a1 - g * 0.04, -g * 0.72, g * 0.72, -g * 0.72 - ft, -g * 0.72, 'gjl250+ral5015'));
    footY = out[1] - g * 0.72 - ft;
    const bolt = g > 0.2 ? 'M16' : g > 0.14 ? 'M12' : 'M10';
    const [s, kh, dw, hw] = HEX[bolt];
    for (const sa of [a0 + g * 0.18, a1 - g * 0.18]) for (const su of [-1, 1]) {
      ids.push(f.cylV(`ISO 7089 ${bolt}`, -g * 0.72, -g * 0.72 + mm(hw), sa, su * g * 0.58, mm(dw) / 2, 'steel+zinc-blue'));
      ids.push(f.prismV(`ISO 4017 ${bolt}`, hexPts(mm(s), sa, su * g * 0.58), -g * 0.72 + mm(hw), -g * 0.72 + mm(hw) + mm(kh), 'c45+zinc-blue'));
    }
  } else {
    // B5 flange at the output side with four bolts
    const fl = g * 0.85;
    ids.push(f.prismA(`${gn} ${k.L('Flansch', 'flange')} B5`, chamferedSquare(fl * 1.3, fl * 0.25), E2 - 0.016, E2, 'gjl250+ral5015'));
    const [s, kh] = HEX.M12;
    for (const su of [-1, 1]) for (const sv of [-1, 1]) ids.push(f.prismA('ISO 4017 M12', hexPts(mm(s), su * fl * 0.48, sv * fl * 0.48), E2 - 0.016 - mm(kh), E2 - 0.016, 'c45+zinc-blue'));
  }
  // intermediate housing and motor flange
  const a2 = a1 + g * 0.28;
  const r = mm(m.dia) / 2;
  const rf = Math.max(r * 1.05, mm(m.P) / 2);
  // intermediate housing: cast cone from the gear unit to the motor flange
  ids.push(f.lathe(gn, [[a1, 0], [a1, g * 0.42], [a1 + 0.006, g * 0.42], [a2 - 0.004, Math.min(rf * 0.92, g * 0.5)], [a2, Math.min(rf * 0.92, g * 0.5)], [a2, 0]], 'gjl250+ral5015'));
  const mn = `${name} – ${o.servo ? k.L('Servomotor', 'servo motor') : `${k.L('Drehstrommotor IE3', 'induction motor IE3')} ${m.frame}`}`;
  // motor flange (A-side end shield) with centring spigot
  ids.push(f.lathe(`${mn} ${k.L('Flansch-Lagerschild', 'flange end shield')}`, [[a2, 0], [a2, rf * 0.8], [a2 + 0.003, rf * 0.8], [a2 + 0.003, rf - 0.002], [a2 + 0.005, rf], [a2 + 0.012, rf], [a2 + 0.014, rf - 0.002], [a2 + 0.014, 0]], 'ac46000+ral5015'));
  const am = a2 + 0.014;
  const Lm = mm(m.L) * 0.72;
  if (o.servo) {
    const sq = r * 1.7;
    ids.push(f.prismA(mn, chamferedSquare(sq, sq * 0.12), am, am + Lm, 'ac46000+ral9005'));
    ids.push(f.box(`${mn} ${k.L('Stecker Leistung', 'power connector')}`, am + Lm * 0.6, am + Lm * 0.6 + 0.03, -0.015, 0.015, sq / 2, sq / 2 + 0.03, 'black'));
    ids.push(f.box(`${mn} ${k.L('Stecker Geber', 'encoder connector')}`, am + Lm * 0.82, am + Lm * 0.82 + 0.022, -0.011, 0.011, sq / 2, sq / 2 + 0.025, 'black'));
  } else {
    ids.push(f.prismA(mn, finnedPts(r * 0.92, r * 0.1, 20), am, am + Lm, 'ac46000+ral5015'));
    // B-side end shield with bearing hub, edges rounded off
    ids.push(f.lathe(`${mn} ${k.L('Lagerschild B-Seite', 'end shield B side')}`, [[am + Lm, 0], [am + Lm, r * 0.95], [am + Lm + 0.012, r * 0.95], [am + Lm + 0.016, r * 0.9], [am + Lm + 0.016, r * 0.5], [am + Lm + 0.02, r * 0.45], [am + Lm + 0.02, 0]], 'gjl250+ral5015'));
    const cowl = am + Lm + 0.02;
    const Lc = mm(m.L) * 0.2;
    // sheet steel fan cowl, drawn: cylinder with a rounded rear edge
    ids.push(f.lathe(`${mn} ${k.L('Lüfterhaube', 'fan cowl')}`, [[cowl - 0.004, 0], [cowl - 0.004, r * 0.98], [cowl + Lc * 0.78, r * 0.98], [cowl + Lc * 0.9, r * 0.95], [cowl + Lc * 0.97, r * 0.88], [cowl + Lc, r * 0.8], [cowl + Lc, 0]], 'dc01+ral5015'));
    // eye bolt DIN 580 on top (from frame 100 on, IEC 60034)
    if (m.dia >= 200) {
      const ea = am + Lm * 0.82;
      const eTop = r * 0.92 + r * 0.1;
      const eye = `${mn} ${k.L('Ringschraube DIN 580', 'eye bolt DIN 580')} ${m.dia >= 300 ? 'M12' : 'M10'}`;
      const ep = f.w(ea, 0, eTop);
      const er = m.dia >= 300 ? 0.018 : 0.015;
      const et = er * 0.28;
      ids.push(k.lathe(eye, [ep[0], ep[1] - 0.002, ep[2]], 'y', [[0, 0], [0, er * 0.75], [0.004, er * 0.75], [0.006, er * 0.45], [0.006, 0]], 'c45+zinc-blue'));
      const ring: [number, number][] = Array.from({ length: 10 }, (_, i) => {
        const t = (i * 2 * Math.PI) / 10;
        return [Math.cos(t) * et, er - et + Math.sin(t) * et];
      });
      const ringAxis = axis === 'x' ? 'z' : 'x';
      const rc: V3 = [ep[0], ep[1] + 0.006 + er - et, ep[2]];
      ids.push(new Frame3(k, rc, ringAxis).lathe(eye, ring, 'c45+zinc-blue'));
    }
    // air intake grille: dark opening with concentric bars of the cowl sheet (IP 55, finger safe)
    const gr = `${mn} ${k.L('Lüftergitter', 'fan grille')}`;
    ids.push(f.lathe(gr, [[cowl + Lc - 0.002, 0], [cowl + Lc - 0.002, r * 0.78], [cowl + Lc + 0.001, r * 0.78], [cowl + Lc + 0.001, 0]], 'dc01+ral9005'));
    for (let i = 1; i <= 4; i++) {
      const rr = r * 0.78 * (i / 4.4);
      ids.push(f.lathe(gr, [[cowl + Lc, rr - 0.0025], [cowl + Lc, rr + 0.0025], [cowl + Lc + 0.003, rr + 0.0025], [cowl + Lc + 0.003, rr - 0.0025]], 'dc01+ral5015'));
    }
    // terminal box with lid and cable gland
    const tb = am + Lm * 0.2;
    ids.push(f.box(`${mn} ${k.L('Klemmenkasten', 'terminal box')}`, tb, tb + Lm * 0.36, -r * 0.42, r * 0.42, r * 0.9, r * 0.9 + r * 0.42, 'ac46000+ral5015'));
    ids.push(f.box(`${mn} ${k.L('Klemmenkastendeckel', 'terminal box lid')}`, tb - 0.004, tb + Lm * 0.36 + 0.004, -r * 0.46, r * 0.46, r * 0.9 + r * 0.42, r * 0.9 + r * 0.42 + 0.008, 'ac46000+ral5015'));
    ids.push(f.cylU(`${mn} ${k.L('Kabelverschraubung M25', 'cable gland M25')}`, r * 0.42, r * 0.42 + 0.025, tb + Lm * 0.18, r * 0.9 + r * 0.2, 0.012, 'black'));
    ids.push(f.box(`${mn} ${k.L('Typenschild', 'name plate')}`, am + Lm * 0.6, am + Lm * 0.92, r * 1.0, r * 1.0 + 0.0015, -r * 0.22, r * 0.22, 'aluminium'));
  }
  const length = am + Lm + (o.servo ? 0 : 0.02 + mm(m.L) * 0.2);
  return { bodies: ids, footY, d2, frame: m.frame, length, ...(foot ? { foot } : {}) };
}

// ------------------------------------------------------------------ belt drives

function beltPaths(c1: Vec2, r1: number, c2: Vec2, r2: number, steps = 14) {
  const dx = c2.x - c1.x;
  const dy = c2.y - c1.y;
  const c = Math.hypot(dx, dy) || 1;
  const e = { x: dx / c, y: dy / c };
  const n = { x: -e.y, y: e.x };
  const sb = Math.max(-0.95, Math.min(0.95, (r2 - r1) / c));
  const cb = Math.sqrt(1 - sb * sb);
  const m = { x: n.x * cb - e.x * sb, y: n.y * cb - e.y * sb };
  const ml = { x: -n.x * cb - e.x * sb, y: -n.y * cb - e.y * sb };
  const ang = (v: Vec2) => Math.atan2(v.y, v.x);
  /** end angle below the start (the path runs clockwise) */
  const dec = (a0: number, a1: number) => {
    let b = a1;
    while (b >= a0) b -= 2 * Math.PI;
    while (b < a0 - 2 * Math.PI) b += 2 * Math.PI;
    return b;
  };
  const back = ang({ x: -e.x, y: -e.y });
  // upper run: back of circle 1 → upper tangent → front of circle 2; lower run back again
  const top = (x: number) => [...arcPts(c1.x, c1.y, r1 + x, back, dec(back, ang(m)), steps), ...arcPts(c2.x, c2.y, r2 + x, ang(m), dec(ang(m), ang(e)), steps)];
  const low = (x: number) => [...arcPts(c2.x, c2.y, r2 + x, ang(e), dec(ang(e), ang(ml)), steps), ...arcPts(c1.x, c1.y, r1 + x, ang(ml), dec(ang(ml), back), steps)];
  return { top, low };
}

/** The two halves of a closed belt band of thickness t (each a simple polygon). */
function beltBand(c1: Vec2, r1: number, c2: Vec2, r2: number, t: number): [Vec2[], Vec2[]] {
  const { top, low } = beltPaths(c1, r1, c2, r2);
  return [[...top(t), ...top(0).reverse()], [...low(t), ...low(0).reverse()]];
}

/** Closed outline around both circles (guard plate). */
function beltLoop(c1: Vec2, r1: number, c2: Vec2, r2: number): Vec2[] {
  const { top, low } = beltPaths(c1, r1, c2, r2);
  const pts = [...top(0), ...low(0)];
  return pts.filter((p, i) => {
    const q = pts[(i + 1) % pts.length];
    return Math.hypot(p.x - q.x, p.y - q.y) > 1e-6;
  });
}

/**
 * Toothed belt drive (HTD 8M) between two pulleys on shafts along z, pulleys from z0 to z0 + width.
 * Returns pulley bodies (each turns with its shaft), the belt and the sheet guard around it.
 */
export function beltDrive(k: Kit, name: string, a: Vec2, b: Vec2, da: number, db: number, z0: number, width: number, guard = true): { pulleyA: string[]; pulleyB: string[]; belt: string[]; guard: string[]; ratio: number } {
  const f = new Frame3(k, [0, 0, z0], 'z');
  const pulley = (c: Vec2, d: number, label: string) => {
    const z = Math.max(14, Math.round((Math.PI * d) / 8));
    const pts = toothPts(mm(d) / 2, mm(d) / 2 - 0.0034, z).map((p) => ({ x: p.x + c.x, y: p.y + c.y }));
    const n = `${name} – ${k.L('Zahnscheibe', 'pulley')} HTD 8M-${z} ${label}`;
    return [
      f.prismA(n, pts, 0.002, mm(width) - 0.002, '6082+anodized'),
      f.cylA(`${n} ${k.L('Bordscheibe', 'flange')}`, 0, 0.002, c.x, c.y, mm(d) / 2 + 0.004, 'steel+zinc-blue'),
      f.cylA(`${n} ${k.L('Bordscheibe', 'flange')}`, mm(width) - 0.002, mm(width), c.x, c.y, mm(d) / 2 + 0.004, 'steel+zinc-blue'),
      f.lathe(`${n} ${k.L('Spannbuchse', 'taper bush')}`, [[-0.012, 0], [-0.012, mm(d) * 0.28 - 0.001], [-0.011, mm(d) * 0.28], [0, mm(d) * 0.28], [0, 0]], 'gjl250+phosphated', c.x, c.y),
    ];
  };
  const pa = pulley(a, da, 'A');
  const pb = pulley(b, db, 'B');
  const [up, dn] = beltBand(a, mm(da) / 2, b, mm(db) / 2, 0.0056);
  const bn = `${name} – ${k.L('Zahnriemen', 'toothed belt')} HTD 8M-${Math.round(width - 6)}`;
  const belt = [f.prismA(bn, up, 0.003, mm(width) - 0.003, 'rubber'), f.prismA(bn, dn, 0.003, mm(width) - 0.003, 'rubber')];
  const gIds: string[] = [];
  if (guard) {
    const gn = `${name} – ${k.L('Riemenschutz (ISO 14120, feststehend)', 'belt guard (ISO 14120, fixed)')}`;
    const ga = mm(da) / 2 + 0.03;
    const gb = mm(db) / 2 + 0.03;
    const [gu, gd] = beltBand(a, ga, b, gb, 0.002);
    gIds.push(f.prismA(gn, gu, -0.015, mm(width) + 0.035, 'safetyYellow'), f.prismA(gn, gd, -0.015, mm(width) + 0.035, 'safetyYellow'));
    // front plate (closed side) as the outer shape of the band
    gIds.push(f.prismA(`${gn} ${k.L('Lochblech', 'perforated sheet')}`, beltLoop(a, ga + 0.002, b, gb + 0.002), mm(width) + 0.035, mm(width) + 0.038, 'mesh'));
  }
  return { pulleyA: pa, pulleyB: pb, belt, guard: gIds, ratio: db / da };
}

// ------------------------------------------------------------------ pneumatics

/** ISO 15552: bore → square E, base length L0 (stroke 0), rod d, rod protrusion, tie rod spacing TG (mm), port. */
export const ISO15552: Record<number, [number, number, number, number, number, string]> = {
  32: [45, 94, 12, 48, 32.5, 'G1/8'], 40: [54, 105, 16, 54, 38, 'G1/4'], 50: [64, 106, 20, 69, 46.5, 'G1/4'],
  63: [75, 121, 20, 69, 56.5, 'G3/8'], 80: [93, 128, 25, 86, 72, 'G3/8'], 100: [110, 138, 25, 91, 89, 'G1/2'],
};
export function boreFor(d: number): number {
  const keys = Object.keys(ISO15552).map(Number);
  return keys.find((b) => b >= d - 1e-9) ?? keys[keys.length - 1];
}

/**
 * ISO 15552 cylinder in detail: square end caps with screws, profile barrel with sensor slots, two
 * push-in fittings, two cylinder switches, foot mountings, piston rod with nut and rod clevis.
 * `base` = rear end on the axis; the rod comes out at base + (L0 + stroke) along `dir`.
 * Returns the barrel bodies (fixed) and the rod bodies (moving), plus the force at 6 bar.
 */
export function iso15552(k: Kit, name: string, base: V3, axis: Axis, sign: 1 | -1, boreMm: number, strokeMm: number, mount: 'foot' | 'none' = 'foot'): { barrel: string[]; rod: string[]; tip: V3; bore: number; force6: number } {
  const bore = boreFor(boreMm);
  const [E, L0, dr, out, TG, port] = ISO15552[bore];
  const f = new Frame3(k, base, axis, sign);
  const Ltot = mm(L0 + strokeMm);
  const cap = mm(E) * 0.38;
  const n = `${name} – ISO 15552 Ø${bore}×${Math.round(strokeMm)}`;
  const barrel: string[] = [];
  barrel.push(f.prismA(`${n} ${k.L('Lagerdeckel hinten', 'rear end cap')}`, chamferedSquare(mm(E), mm(E) * 0.14), 0, cap, '6082+anodized'));
  // profile barrel with one sensor slot per side
  const a2 = mm(E - 3) / 2;
  const sl = mm(E) * 0.07;
  const prof: Vec2[] = [];
  for (let i = 0; i < 4; i++) {
    const rot = (i * Math.PI) / 2;
    const side: Vec2[] = [{ x: -a2, y: -a2 }, { x: -sl, y: -a2 }, { x: -sl * 0.7, y: -a2 + sl }, { x: sl * 0.7, y: -a2 + sl }, { x: sl, y: -a2 }];
    for (const p of side) prof.push({ x: p.x * Math.cos(rot) - p.y * Math.sin(rot), y: p.x * Math.sin(rot) + p.y * Math.cos(rot) });
  }
  barrel.push(f.prismA(`${n} ${k.L('Profilrohr', 'profile barrel')}`, prof, cap, Ltot - cap, '6060+anodized'));
  barrel.push(f.prismA(`${n} ${k.L('Lagerdeckel vorn', 'front end cap')}`, chamferedSquare(mm(E), mm(E) * 0.14), Ltot - cap, Ltot, '6082+anodized'));
  barrel.push(f.lathe(`${n} ${k.L('Führungsbuchse mit Abstreifer', 'rod bearing with wiper')}`, [[Ltot, mm(dr) / 2], [Ltot, mm(dr) * 1.05], [Ltot + mm(E) * 0.1 - 0.001, mm(dr) * 1.05], [Ltot + mm(E) * 0.1, mm(dr) * 0.95], [Ltot + mm(E) * 0.1, mm(dr) / 2]], '6082+anodized'));
  // cap screws (4 per cap) on the outer faces
  for (const su of [-1, 1]) for (const sv of [-1, 1]) {
    const rs = mm(E) * 0.07;
    barrel.push(f.lathe(`${n} ${k.L('Deckelschraube', 'cap screw')}`, [[-0.003, 0], [-0.003, rs - 0.0006], [-0.0024, rs], [0, rs], [0, 0]], 'c45+zinc-blue', (su * mm(TG)) / 2, (sv * mm(TG)) / 2));
    barrel.push(f.lathe(`${n} ${k.L('Deckelschraube', 'cap screw')}`, [[Ltot, 0], [Ltot, rs], [Ltot + 0.0024, rs], [Ltot + 0.003, rs - 0.0006], [Ltot + 0.003, 0]], 'c45+zinc-blue', (su * mm(TG)) / 2, (sv * mm(TG)) / 2));
  }
  // push-in fittings with tube stubs on top, cylinder switches in the side slot
  for (const ap of [cap / 2, Ltot - cap / 2]) {
    barrel.push(f.cylV(`${n} ${k.L('Steckverschraubung', 'push-in fitting')} ${port}`, mm(E) / 2, mm(E) / 2 + 0.016, ap, 0, mm(E) * 0.11, 'black'));
    barrel.push(f.cylV(`${n} ${k.L('PU-Schlauch', 'PU tube')}`, mm(E) / 2 + 0.016, mm(E) / 2 + 0.05, ap, 0, mm(E) * 0.065, 'flowBlue'));
  }
  for (const ap of [cap + 0.012, Ltot - cap - 0.04]) barrel.push(f.box(`${n} ${k.L('Zylinderschalter', 'cylinder switch')}`, ap, ap + 0.028, a2 - 0.001, a2 + 0.005, -0.004, 0.004, 'flowOrange'));
  if (mount === 'foot') {
    // MS1 foot mountings under both caps (v = down)
    for (const [a0, a1] of [[-mm(E) * 0.25, cap], [Ltot - cap, Ltot + mm(E) * 0.25]]) {
      barrel.push(f.box(`${n} ${k.L('Fußbefestigung', 'foot mounting')} MS1`, a0, a1, -mm(E) * 0.72, mm(E) * 0.72, -mm(E) / 2 - mm(E) * 0.12, -mm(E) / 2, 'steel+zinc-blue'));
    }
  }
  // rod: inside up to the piston, nut, clevis
  const rod: string[] = [];
  const rn = `${name} – ${k.L('Kolbenstange', 'piston rod')} Ø${dr}`;
  // rod turned and ground, with the rod thread KK at the front end (chamfered)
  const r0 = Ltot - mm(strokeMm) - cap * 0.5;
  const rT = Ltot + mm(out) - mm(dr) * 1.7;
  const rE = Ltot + mm(out) - mm(dr) * 1.2;
  const kk = mm(dr) * 0.4;
  rod.push(f.lathe(rn, [[r0, 0], [r0, mm(dr) / 2 - 0.0005], [r0 + 0.0005, mm(dr) / 2], [rT - 0.001, mm(dr) / 2], [rT, mm(dr) / 2 - 0.001], [rT, kk], [rE + mm(dr) * 0.9 - 0.001, kk], [rE + mm(dr) * 0.9, kk - 0.001], [rE + mm(dr) * 0.9, 0]], '1.4057+ground'));
  rod.push(f.prismA(`${rn} ${k.L('Kolbenstangenmutter', 'rod nut')}`, hexPts(mm(dr) * 1.55), Ltot + mm(out) - mm(dr) * 1.6, Ltot + mm(out) - mm(dr) * 1.1, 'steel+zinc-blue'));
  rod.push(f.box(`${rn} ${k.L('Gabelkopf', 'rod clevis')} ISO 8140`, Ltot + mm(out) - mm(dr) * 1.1, Ltot + mm(out) + mm(dr) * 1.4, -mm(dr) * 0.9, mm(dr) * 0.9, -mm(dr) * 0.9, mm(dr) * 0.9, 'steel+zinc-blue'));
  const force6 = 0.6 * Math.PI * (bore / 2) ** 2 * 0.9; // N at 6 bar, η 0.9
  return { barrel, rod, tip: f.w(Ltot + mm(out) + mm(dr) * 1.4, 0, 0), bore, force6 };
}

// ------------------------------------------------------------------ linear axis

/** ISO 12090-1 profile rail sizes: rail width, rail height, block width, block length, height over all, C kN (typical HG-type). */
export const RAILS: Record<number, [number, number, number, number, number, number]> = {
  15: [15, 15, 34, 61, 28, 11.4], 20: [20, 18, 44, 77, 30, 17.8], 25: [23, 22, 48, 84, 40, 26.5], 30: [28, 26, 60, 98, 45, 38.7],
};

/** Distance from the axis start to the carriage centre at stroke 0 (m), as linearAxis builds it. */
export function carriageOffset(rail: 15 | 20 | 25 | 30 = 20, screw?: number): number {
  const ds = screw ?? (rail <= 15 ? 16 : rail <= 20 ? 20 : rail <= 25 ? 25 : 32);
  return 0.012 + mm(ds) * 1.8 + 0.03 + (mm(RAILS[rail][3]) * 2 + 0.04) / 2;
}

export interface LinearAxisOpts {
  name: string;
  /** start of the axis: centre of the base plate underside at the motor end */
  start: V3;
  axis: 'x' | 'z';
  /** base length (m) and travel (m) */
  length: number;
  stroke: number;
  rail?: 15 | 20 | 25 | 30;
  /** ball screw ⌀ and lead (mm) */
  screw?: number;
  lead?: number;
  period?: number;
  steps?: string[];
}

/**
 * Ball screw axis: base plate, two profile rails with four blocks, carriage plate, ball screw with fixed
 * (BK) and floating (BF) bearing, servo motor with coupling housing, rubber end stops, three inductive
 * sensors, cable chain. Returns the fixed bodies, the moving carriage bodies and the joint data.
 */
export function linearAxis(k: Kit, o: LinearAxisOpts): { fixed: string[]; carriage: string[]; top: number; joint: { origin: V3; axis: V3; amp: number; period: number } } {
  const size = o.rail ?? 20;
  const [rw, rh, bw, bl, H] = RAILS[size];
  const ds = o.screw ?? (size <= 15 ? 16 : size <= 20 ? 20 : size <= 25 ? 25 : 32);
  const f = new Frame3(k, o.start, o.axis);
  const L = o.length;
  const Wb = mm(bw * 2 + 70);
  const tb = mm(size <= 20 ? 20 : 25);
  const ur = Wb / 2 - mm(bw) / 2 - 0.006;
  const n = o.name;
  const fixed: string[] = [];
  fixed.push(f.box(`${n} – ${k.L('Grundplatte (Alu, gefräst)', 'base plate (aluminium, milled)')}`, 0, L, -Wb / 2, Wb / 2, 0, tb, '5083+milled'));
  for (const su of [-1, 1]) fixed.push(f.box(`${n} – ${k.L('Profilschiene', 'profile rail')} ISO 12090 ${size}`, 0.01, L - 0.01, su * ur - mm(rw) / 2, su * ur + mm(rw) / 2, tb, tb + mm(rh), '100cr6+ground'));
  const axisV = tb + mm(H) * 0.55;
  // ball screw with bearing blocks
  fixed.push(f.cylA(`${n} – ${k.L('Kugelgewindetrieb', 'ball screw')} Ø${ds}×${o.lead ?? 10}`, 0.03, L - 0.025, 0, axisV, mm(ds) / 2, '42crmo4+ground'));
  const blk = (a0: number, a1: number, label: string) => {
    fixed.push(f.box(`${n} – ${label}`, a0, a1, -mm(ds) * 1.9, mm(ds) * 1.9, tb, axisV + mm(ds) * 1.3, 'black'));
  };
  blk(0.012, 0.012 + mm(ds) * 1.8, `${k.L('Festlager', 'fixed bearing')} BK${ds - 4}`);
  blk(L - 0.012 - mm(ds) * 1.4, L - 0.012, `${k.L('Loslager', 'floating bearing')} BF${ds - 4}`);
  // coupling housing and servo motor at the start (behind a = 0)
  const sq = mm(size <= 20 ? 80 : 100);
  fixed.push(f.prismA(`${n} – ${k.L('Kupplungsgehäuse', 'coupling housing')}`, chamferedSquare(sq * 0.9, sq * 0.1).map((p) => ({ x: p.x, y: p.y + axisV })), -0.07, 0.012, '6082+anodized'));
  fixed.push(f.prismA(`${n} – ${k.L('Servomotor', 'servo motor')} ${size <= 20 ? '0,4' : '0,75'} kW`, chamferedSquare(sq, sq * 0.12).map((p) => ({ x: p.x, y: p.y + axisV })), -0.07 - sq * 1.9, -0.07, 'ac46000+ral9005'));
  fixed.push(f.box(`${n} – ${k.L('Stecker', 'connector')}`, -0.07 - sq * 1.4, -0.07 - sq * 1.1, -0.014, 0.014, axisV + sq / 2, axisV + sq / 2 + 0.028, 'black'));
  // end stops, sensors (limit, home, limit) on the side
  for (const a of [0.012 + mm(ds) * 1.8, L - 0.012 - mm(ds) * 1.4 - 0.02]) fixed.push(f.cylA(`${n} – ${k.L('Endanschlag Gummipuffer', 'rubber end stop')}`, a, a + 0.02, ur, tb + mm(rh) + 0.012, 0.009, 'rubber'));
  for (const a of [0.08, L / 2, L - 0.08]) {
    fixed.push(f.cylU(`${n} – ${k.L('Induktiver Sensor M8', 'inductive sensor M8')}`, Wb / 2, Wb / 2 + 0.035, a, tb * 0.5, 0.004, 'cw614n+nickel'));
    fixed.push(f.cylU(`${n} – ${k.L('Sensorstecker M8', 'sensor connector M8')}`, Wb / 2 + 0.035, Wb / 2 + 0.05, a, tb * 0.5, 0.005, 'black'));
  }
  // cable chain: lower run on a tray beside the axis, with the bend
  const cw = 0.03;
  fixed.push(f.box(`${n} – ${k.L('Energiekettenrinne', 'cable chain tray')}`, L * 0.15, L * 0.95, -Wb / 2 - cw - 0.012, -Wb / 2 - 0.002, 0, 0.004, '6060+anodized'));
  const links = Math.max(4, Math.round((L * 0.45) / 0.03));
  for (let i = 0; i < links; i++) {
    const a = L * 0.5 + i * 0.03;
    fixed.push(f.box(`${n} – ${k.L('Energiekette', 'cable chain')}`, a, a + 0.027, -Wb / 2 - cw - 0.008, -Wb / 2 - 0.006, 0.004, 0.026, 'black'));
  }
  // carriage at the start position (a = stroke start)
  const a0 = 0.012 + mm(ds) * 1.8 + 0.03;
  const plateL = mm(bl) * 2 + 0.04;
  const carriage: string[] = [];
  for (const su of [-1, 1]) for (const da of [0, plateL - mm(bl)]) carriage.push(f.box(`${n} – ${k.L('Führungswagen', 'carriage block')} ${size}`, a0 + da, a0 + da + mm(bl), su * ur - mm(bw) / 2, su * ur + mm(bw) / 2, tb + 0.004, tb + mm(H), '100cr6+ground'));
  const tp = 0.02;
  carriage.push(f.box(`${n} – ${k.L('Schlittenplatte (Alu)', 'carriage plate (aluminium)')}`, a0, a0 + plateL, -Wb / 2, Wb / 2, tb + mm(H), tb + mm(H) + tp, '6082+anodized'));
  carriage.push(f.box(`${n} – ${k.L('Mutterngehäuse', 'nut housing')}`, a0 + plateL / 2 - mm(ds) * 1.3, a0 + plateL / 2 + mm(ds) * 1.3, -mm(ds) * 1.3, mm(ds) * 1.3, axisV - mm(ds) * 1.2, tb + mm(H), '6082+anodized'));
  const wAxis = f.w(1, 0, 0);
  const dir: V3 = [wAxis[0] - o.start[0], wAxis[1] - o.start[1], wAxis[2] - o.start[2]];
  return { fixed, carriage, top: o.start[1] + tb + mm(H) + tp, joint: { origin: f.w(a0, 0, axisV), axis: dir, amp: Math.min(o.stroke, L - plateL - 2 * (a0 - 0.0)), period: o.period ?? 3 } };
}

// ------------------------------------------------------------------ frames, guards, accessories

/** Levelling foot (M16, ⌀80 swivel pad with rubber) standing on the floor at (x, z); returns the bodies. Height 75 mm. */
export function levellingFoot(k: Kit, x: number, z: number, thread = 'M16'): string[] {
  const d = Number(thread.slice(1)) / 1000;
  const [s, kk] = HEX[thread] ?? HEX.M16;
  return [
    k.cylY(k.L('Stellfuß Gummiauflage', 'levelling foot rubber pad'), [x, 0, z], 0.04, 0.005, 'rubber'),
    k.cylY(`${k.L('Stellfuß', 'levelling foot')} Ø80 ${thread}`, [x, 0.005, z], 0.038, 0.012, 'steel+zinc-blue'),
    k.cylY(`${k.L('Stellfuß Gewindespindel', 'levelling foot spindle')} ${thread}`, [x, 0.017, z], d / 2, 0.058, '1.4301'),
    k.plan(`ISO 4032 ${thread}`, hexPts(mm(s), x, z), 0.05, mm(kk), 'c45+zinc-blue'),
  ];
}

export interface WeldFrameOpts {
  name: string;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** top of the frame (under the plate), m */
  height: number;
  section?: string;
  /** machine bed plate thickness (m), 0 = none */
  plate?: number;
  plateMaterial?: string;
  /** spread load on the bed (kg) for the deflection check */
  load?: number;
}

/**
 * Welded machine frame from hollow sections (EN 10219) with mitred top ring, bottom ring, posts every
 * ≤ 1.2 m, foot plates, levelling feet (as copies) and a bed plate. Notes give mass and deflection.
 */
export function weldFrame(k: Kit, o: WeldFrameOpts): { top: number; notes: string[] } {
  const secId = o.section ?? 'shs-60x60x4';
  const sec = sectionById(secId) ?? sectionById('shs-60x60x4')!;
  const a = sec.dims[0] / 1000;
  const t = (sec.dims[2] ?? 3) / 1000;
  const hc = o.height - a / 2;
  const { x0, x1, z0, z1 } = o;
  const xi0 = x0 + a / 2;
  const xi1 = x1 - a / 2;
  const zi0 = z0 + a / 2;
  const zi1 = z1 - a / 2;
  const fy = 0.075 + 0.012; // top of the foot plates
  const yb = 0.18 + a / 2;
  const ids: string[] = [];
  const ring = () => [{ x: xi0, y: zi0 }, { x: xi1, y: zi0 }, { x: xi1, y: zi1 }, { x: xi0, y: zi1 }];
  ids.push(k.weld(k.L('Rahmen oben', 'top ring'), ring(), true, sec.id, { y: hc }));
  ids.push(k.weld(k.L('Rahmen unten', 'bottom ring'), ring(), true, sec.id, { y: yb }));
  const nx = Math.max(1, Math.ceil((xi1 - xi0) / 1.2));
  const xs = Array.from({ length: nx + 1 }, (_, i) => xi0 + ((xi1 - xi0) * i) / nx);
  for (const x of xs) for (const z of [zi0, zi1]) ids.push(k.weld(k.L('Stütze', 'post'), [{ x, y: fy }, { x, y: o.height - a }], false, sec.id, { onZ: z }));
  // cross members on the top ring between the inner posts
  for (const x of xs.slice(1, -1)) ids.push(k.weld(k.L('Querträger', 'cross member'), [{ x, y: zi0 + a / 2 }, { x, y: zi1 - a / 2 }], false, sec.id, { y: hc }));
  // foot plates (welded) under every post
  for (const x of xs) for (const z of [zi0, zi1]) ids.push(k.box(k.L('Fußplatte 100×100×12', 'foot plate 100×100×12'), [x - 0.05, 0.075, z - 0.05], [0.1, 0.012, 0.1], 's235+ral5015'));
  const label = sec.kind === 'shs' ? `${k.L('Quadratrohr', 'SHS')} ${sec.dims[0]}×${sec.dims[1]}×${sec.dims[2]}` : sec.id;
  k.part(`${o.name} (${k.L('geschweißt, S235JRH', 'welded, S235JRH')}, ${label})`, ids, { material: 's235+ral5015' });
  // levelling feet as one part with copies
  const foot = levellingFoot(k, xs[0], zi0);
  const copies = xs.flatMap((x) => [zi0, zi1].map((z) => ({ move: [x - xs[0], 0, z - zi0] as V3, turn: [0, 0, 0] as V3 }))).slice(1);
  k.part(`${k.L('Stellfuß', 'levelling foot')} M16 Ø80 (${copies.length + 1}×)`, foot, { material: 'steel', copies });
  let top = o.height;
  if (o.plate && o.plate > 0) {
    k.part(`${k.L('Aufspannplatte', 'machine bed plate')} ${Math.round(o.plate * 1000)} mm (${o.plateMaterial === 'steel' ? 'S355, ' + k.L('plangefräst', 'face milled') : 'EN AW-5083, ' + k.L('plangefräst', 'face milled')})`, [k.box(k.L('Aufspannplatte', 'machine bed plate'), [x0, o.height, z0], [x1 - x0, o.plate, z1 - z0], o.plateMaterial ?? 'aluminium')], { material: o.plateMaterial ?? 'aluminium' });
    top += o.plate;
  }
  // mass and deflection of the long top members (simply supported between posts, half the load each)
  const area = sectionShape(sec).area;
  const len = 2 * (2 * (xi1 - xi0) + 2 * (zi1 - zi0)) + xs.length * 2 * (o.height - a - fy) + (xs.length - 2) * (zi1 - zi0 - a);
  const mass = len * area * 7850;
  const b = sec.dims[0];
  const I = (b ** 4 - (b - 2 * t * 1000) ** 4) / 12; // mm⁴
  const span = ((xi1 - xi0) / nx) * 1000;
  const q = (((o.load ?? 200) * 9.81) / 2 / ((xi1 - xi0) * 1000)); // N/mm per long side
  const fmax = (5 * q * span ** 4) / (384 * 210000 * I);
  const fmt = (v: number, d = 1) => String(Math.round(v * 10 ** d) / 10 ** d).replace('.', k.lang === 'de' ? ',' : '.');
  return {
    top,
    notes: [
      k.L(
        `Gestell: ${label}, S235JRH, ${xs.length * 2} Stützen, Gewicht ca. ${Math.round(mass)} kg (Zuschnittliste im Gestell). Durchbiegung Längsträger bei ${o.load ?? 200} kg verteilt: ${fmt(fmax, 2)} mm auf ${Math.round(span)} mm (Richtwert ≤ L/1000 = ${fmt(span / 1000, 2)} mm ${fmax <= span / 1000 ? 'eingehalten' : 'überschritten: größeres Profil oder mehr Stützen'}). Stellfüße M16 zum Ausrichten, danach kontern.`,
        `Frame: ${label}, S235JRH, ${xs.length * 2} posts, mass about ${Math.round(mass)} kg (cut list on the frame). Deflection of the long members at ${o.load ?? 200} kg spread: ${fmt(fmax, 2)} mm over ${Math.round(span)} mm (guide ≤ L/1000 = ${fmt(span / 1000, 2)} mm ${fmax <= span / 1000 ? 'met' : 'exceeded: larger section or more posts'}). Levelling feet M16, lock after aligning.`,
      ),
    ],
  };
}

export interface GuardOpts {
  name: string;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** bottom and top of the guard (m) */
  y0: number;
  y1: number;
  /** door on the operator side (+z) */
  door?: boolean;
  roof?: boolean;
  profile?: 40 | 45;
  /** passages for conveyors in the end walls (x0 or x1): z range and height range, with a tunnel outside */
  openings?: { side: 'x0' | 'x1'; z0: number; z1: number; y0: number; y1: number; tunnel?: number }[];
}

/**
 * Guard housing from aluminium profiles 40×40 (slot 8) with 6 mm polycarbonate panels, a hinged door on
 * the operator side with handle and an interlock switch (ISO 14119). The door gets a revolute joint.
 */
export function profileGuard(k: Kit, o: GuardOpts): { frame: string; door?: string; notes: string[] } {
  const a = mm(o.profile ?? 40);
  const pts = aluProfilePts(a, a * 0.205);
  const { x0, x1, z0, z1, y0, y1 } = o;
  const ids: string[] = [];
  const pn = `${k.L('Alu-Profil', 'aluminium profile')} ${Math.round(a * 1000)}×${Math.round(a * 1000)} ${k.L('Nut', 'slot')} ${o.profile === 45 ? 10 : 8}`;
  const nx = Math.max(1, Math.ceil((x1 - x0 - a) / 1.0));
  const nz = Math.max(1, Math.ceil((z1 - z0 - a) / 1.0));
  const xs = Array.from({ length: nx + 1 }, (_, i) => x0 + a / 2 + ((x1 - x0 - a) * i) / nx);
  const zs = Array.from({ length: nz + 1 }, (_, i) => z0 + a / 2 + ((z1 - z0 - a) * i) / nz);
  const post = (x: number, z: number) => ids.push(k.plan(pn, pts.map((p) => ({ x: x + p.x, y: z + p.y })), y0, y1 - y0, '6060+anodized'));
  for (const x of xs) for (const z of [zs[0], zs[zs.length - 1]]) post(x, z);
  for (const z of zs.slice(1, -1)) for (const x of [xs[0], xs[xs.length - 1]]) post(x, z);
  const railX = (y: number, z: number) => ids.push(k.profileZY(pn, pts.map((p) => ({ x: z + p.x, y: y + p.y })), xs[0] + a / 2, xs[xs.length - 1] - xs[0] - a, '6060+anodized'));
  const railZ = (y: number, x: number) => ids.push(k.profileXY(pn, pts.map((p) => ({ x: x + p.x, y: y + p.y })), zs[0] + a / 2, zs[zs.length - 1] - zs[0] - a, '6060+anodized'));
  for (const y of [y0 + a / 2, y1 - a / 2]) {
    for (const z of [zs[0], zs[zs.length - 1]]) railX(y, z);
    for (const x of [xs[0], xs[xs.length - 1]]) railZ(y, x);
  }
  // panels (6 mm polycarbonate in the slot plane), the door bay stays open for the door
  const doorBay = o.door ? Math.floor(nx / 2) : -1;
  const panel = (name: string, min: V3, size: V3) => ids.push(k.box(name, min, size, 'polycarbonate'));
  const pc = k.L('Polycarbonat 6 mm', 'polycarbonate 6 mm');
  const ph = y1 - y0 - 2 * a;
  for (let i = 0; i < nx; i++) {
    const w = xs[i + 1] - xs[i] - a;
    panel(pc, [xs[i] + a / 2, y0 + a, zs[0] - 0.003], [w, ph, 0.006]);
    if (i !== doorBay) panel(pc, [xs[i] + a / 2, y0 + a, zs[zs.length - 1] - 0.003], [w, ph, 0.006]);
  }
  for (let i = 0; i < nz; i++) {
    const za = zs[i] + a / 2;
    const zb = zs[i + 1] - a / 2;
    for (const [side, x] of [['x0', xs[0]], ['x1', xs[xs.length - 1]]] as const) {
      const ops = (o.openings ?? []).filter((q) => q.side === side && q.z1 > za && q.z0 < zb);
      if (!ops.length) {
        panel(pc, [x - 0.003, y0 + a, za], [0.006, ph, zb - za]);
        continue;
      }
      // panel pieces around the passage: beside it full height, below and above it
      const q = ops[0];
      const oz0 = Math.max(za, q.z0);
      const oz1 = Math.min(zb, q.z1);
      if (oz0 - za > 0.01) panel(pc, [x - 0.003, y0 + a, za], [0.006, ph, oz0 - za]);
      if (zb - oz1 > 0.01) panel(pc, [x - 0.003, y0 + a, oz1], [0.006, ph, zb - oz1]);
      if (q.y0 - (y0 + a) > 0.01) panel(pc, [x - 0.003, y0 + a, oz0], [0.006, q.y0 - y0 - a, oz1 - oz0]);
      if (y1 - a - q.y1 > 0.01) panel(pc, [x - 0.003, q.y1, oz0], [0.006, y1 - a - q.y1, oz1 - oz0]);
    }
  }
  // tunnels in front of the passages (ISO 13857: slot ≤ 180 mm → reach distance ≥ 850 mm)
  const tunnels: string[] = [];
  for (const q of o.openings ?? []) {
    const L = q.tunnel ?? 0.85;
    const xa = q.side === 'x0' ? xs[0] - a / 2 - L : xs[xs.length - 1] + a / 2;
    const tn = k.L('Tunnel Polycarbonat', 'tunnel polycarbonate');
    tunnels.push(k.box(tn, [xa, q.y1, q.z0], [L, 0.006, q.z1 - q.z0], 'polycarbonate'));
    for (const zz of [q.z0, q.z1 - 0.006]) tunnels.push(k.box(tn, [xa, q.y0, zz], [L, q.y1 - q.y0, 0.006], 'polycarbonate'));
    tunnels.push(k.box(`${tn} ${k.L('Rahmen', 'frame')}`, [q.side === 'x0' ? xa : xa + L - 0.02, q.y0, q.z0 - 0.02], [0.02, q.y1 - q.y0 + 0.02, q.z1 - q.z0 + 0.04], '6060+anodized'));
  }
  if (o.roof) panel(pc, [xs[0] + a / 2, y1 - a / 2 - 0.003, zs[0] + a / 2], [xs[xs.length - 1] - xs[0] - a, 0.006, zs[zs.length - 1] - zs[0] - a]);
  const frameName = `${o.name} (${pn}, ${pc})`;
  k.part(frameName, ids, { material: '6060+anodized' });
  if (tunnels.length) k.part(`${k.L('Durchlauftunnel', 'pass-through tunnels')} (${(o.openings ?? []).length}×, ISO 13857)`, tunnels, { material: 'polycarbonate' });
  let doorName: string | undefined;
  const notes = [
    k.L(
      `Schutzeinhausung: Alu-Profil ${Math.round(a * 1000)}, Polycarbonat 6 mm (schlagfest), Höhe ${Math.round((y1 - y0) * 1000)} mm. Trennende Schutzeinrichtung nach ISO 14120; geschlossene Füllungen, daher kein Durchgreifen nach ISO 13857.${o.door ? ' Tür mit Sicherheitsschalter mit Zuhaltung (ISO 14119), Öffnen nur im Stillstand.' : ''}`,
      `Guard housing: aluminium profile ${Math.round(a * 1000)}, polycarbonate 6 mm (impact resistant), height ${Math.round((y1 - y0) * 1000)} mm. Fixed and movable guards to ISO 14120; closed panels, so no reaching through to ISO 13857.${o.door ? ' Door with interlocking switch with guard locking (ISO 14119), opens only at standstill.' : ''}`,
    ),
  ];
  if (o.door && doorBay >= 0) {
    const dx0 = xs[doorBay] + a / 2 + 0.004;
    const dx1 = xs[doorBay + 1] - a / 2 - 0.004;
    const zf = zs[zs.length - 1] + a / 2 + 0.002;
    const dy0 = y0 + a + 0.004;
    const dy1 = y1 - a - 0.004;
    const da = mm(30);
    const dpts = aluProfilePts(da, da * 0.2);
    const d: string[] = [];
    const dn = `${k.L('Tür', 'door')} ${k.L('Alu-Profil 30', 'aluminium profile 30')}`;
    for (const x of [dx0 + da / 2, dx1 - da / 2]) d.push(k.plan(dn, dpts.map((p) => ({ x: x + p.x, y: zf + da / 2 + p.y })), dy0, dy1 - dy0, '6060+anodized'));
    for (const y of [dy0 + da / 2, dy1 - da / 2]) d.push(k.profileZY(dn, dpts.map((p) => ({ x: zf + da / 2 + p.x, y: y + p.y })), dx0 + da, dx1 - dx0 - 2 * da, '6060+anodized'));
    d.push(k.box(pc, [dx0 + da, dy0 + da, zf + da / 2 - 0.003], [dx1 - dx0 - 2 * da, dy1 - dy0 - 2 * da, 0.006], 'polycarbonate'));
    // handle and the actuator of the safety switch
    const hy = y0 + (y1 - y0) * 0.5;
    d.push(k.box(k.L('Türgriff', 'door handle'), [dx1 - da - 0.02, hy - 0.08, zf + da + 0.03], [0.02, 0.16, 0.012], 'black'));
    for (const yy of [hy - 0.08, hy + 0.068]) d.push(k.box(k.L('Türgriff', 'door handle'), [dx1 - da - 0.02, yy, zf + da], [0.02, 0.012, 0.03], 'black'));
    d.push(k.box(k.L('Betätiger Sicherheitsschalter', 'safety switch actuator'), [dx1 - 0.03, hy + 0.15, zf + da], [0.03, 0.02, 0.015], 'steel'));
    doorName = `${k.L('Schutztür mit Griff', 'guard door with handle')} (${Math.round((dx1 - dx0) * 1000)}×${Math.round((dy1 - dy0) * 1000)})`;
    k.part(doorName, d, { material: '6060+anodized', joint: { kind: 'revolute', origin: [dx0, dy0, zf + da / 2], axis: [0, 1, 0], drive: { mode: 'stroke', amp: 80, period: 10, phase: Math.PI } } });
    // hinges on the left post, safety switch on the right post
    const hinge: string[] = [];
    for (const yy of [dy0 + 0.1, dy1 - 0.14]) hinge.push(k.box(k.L('Scharnier', 'hinge'), [dx0 - a / 2 - 0.004, yy, zf], [a / 2 + 0.024, 0.06, 0.012], 'black'));
    k.part(`${k.L('Scharniere', 'hinges')} (2×)`, hinge, { material: 'black' });
    const sw = [k.box(k.L('Sicherheitsschalter mit Zuhaltung', 'safety switch with guard locking'), [dx1 + 0.004, hy + 0.12, zf - 0.005], [a * 0.95, 0.09, 0.035], 'safetyYellow')];
    k.part(k.L('Sicherheitsschalter mit Zuhaltung (ISO 14119, PL d)', 'safety switch with guard locking (ISO 14119, PL d)'), sw, { material: 'safetyYellow' });
  }
  return { frame: frameName, door: doorName, notes };
}

/** Signal tower (red, yellow, green, buzzer) on a pole, base at `at` (top of the mounting surface). */
export function stackLight(k: Kit, at: V3, pole = 0.2): string[] {
  const [x, y, z] = at;
  const ids = [k.cylY(k.L('Signalsäule Fuß', 'signal tower base'), [x, y, z], 0.03, 0.02, 'black'), k.cylY(k.L('Signalsäule Rohr', 'signal tower pole'), [x, y + 0.02, z], 0.0125, pole, '6060+anodized')];
  let yy = y + 0.02 + pole;
  for (const [mat, n] of [['flowGreen', k.L('grün', 'green')], ['safetyYellow', k.L('gelb', 'yellow')], ['signalRed', k.L('rot', 'red')]] as const) {
    ids.push(k.cylY(`${k.L('Leuchtelement', 'light element')} ${n}`, [x, yy, z], 0.03, 0.045, mat));
    yy += 0.047;
  }
  ids.push(k.cylY(k.L('Summer', 'buzzer'), [x, yy, z], 0.03, 0.03, 'black'));
  return ids;
}

/** Operator panel on a swivel arm (column on the floor), screen facing `facing` (±1 along z), with e-stop and buttons. */
export function operatorPanel(k: Kit, x: number, z: number, facing: 1 | -1, height = 1.45): string[] {
  const fz = facing;
  const pz = z + fz * 0.25;
  const ids = [
    k.box(k.L('Säule Bedienarm', 'column of the swivel arm'), [x - 0.04, 0, z - 0.04], [0.08, height - 0.25, 0.08], 'dc01+ral7035'),
    k.box(k.L('Fußplatte Säule', 'column base plate'), [x - 0.12, 0, z - 0.12], [0.24, 0.015, 0.24], 'dc01+ral7035'),
    k.cylY(k.L('Gelenk', 'swivel joint'), [x, height - 0.25, z], 0.05, 0.05, 'black'),
    k.box(k.L('Tragarm', 'support arm'), [x - 0.025, height - 0.2, Math.min(z, pz) - 0.0], [0.05, 0.05, Math.abs(pz - z)], 'dc01+ral7035'),
    k.box(k.L('Bediengehäuse', 'panel enclosure'), [x - 0.25, height - 0.18, pz - (fz > 0 ? 0 : 0.1)], [0.5, 0.42, 0.1], 'dc01+ral7035'),
    k.box(k.L('Touch-Display 15"', 'touch display 15"'), [x - 0.18, height - 0.07, fz > 0 ? pz + 0.1 : pz - 0.102], [0.33, 0.24, 0.002], 'black'),
    k.cylZ(k.L('NOT-HALT Taster', 'e-stop button'), [x + 0.2, height + 0.15, fz > 0 ? pz + 0.1 : pz - 0.125], 0.02, 0.025, 'signalRed'),
    k.cylZ(k.L('NOT-HALT Kragen', 'e-stop collar'), [x + 0.2, height + 0.15, fz > 0 ? pz + 0.1 : pz - 0.105], 0.028, 0.005, 'safetyYellow'),
    k.cylZ(k.L('Taster Start', 'start button'), [x + 0.2, height + 0.05, fz > 0 ? pz + 0.1 : pz - 0.112], 0.012, 0.012, 'flowGreen'),
    k.cylZ(k.L('Taster Stopp', 'stop button'), [x + 0.2, height - 0.02, fz > 0 ? pz + 0.1 : pz - 0.112], 0.012, 0.012, 'black'),
    k.cylZ(k.L('Schlüsselschalter Betriebsart', 'mode key switch'), [x + 0.2, height - 0.09, fz > 0 ? pz + 0.1 : pz - 0.112], 0.012, 0.012, 'steel'),
  ];
  return ids;
}

/** Inductive sensor (M12/M18, flush) with two nuts, plug and angle bracket, sensing face at `tip` looking along −dir. */
export function proxSensor(k: Kit, tip: V3, axis: Axis, sign: 1 | -1, size = 12): string[] {
  const f = new Frame3(k, tip, axis, sign);
  const r = mm(size) / 2;
  const n = `${k.L('Induktiver Sensor', 'inductive sensor')} M${size}`;
  return [
    f.cylA(n, 0, mm(size * 4.2), 0, 0, r, 'stainless'),
    f.cylA(`${n} ${k.L('Sensorfläche', 'sensing face')}`, -0.002, 0, 0, 0, r * 0.9, 'flowOrange'),
    f.prismA(`ISO 4032 M${size}`, hexPts(mm(size * 1.45)), mm(size * 1.2), mm(size * 1.6), 'cw614n+nickel'),
    f.prismA(`ISO 4032 M${size}`, hexPts(mm(size * 1.45)), mm(size * 1.9), mm(size * 2.3), 'cw614n+nickel'),
    f.box(`${n} ${k.L('Haltewinkel', 'bracket')}`, mm(size * 1.6), mm(size * 1.9), -r * 2, r * 2, -r * 3, r * 2, '1.4301'),
    f.cylA(`${n} ${k.L('Stecker M12', 'plug M12')}`, mm(size * 4.2), mm(size * 4.2) + 0.03, 0, 0, 0.0075, 'black'),
  ];
}
