/**
 * Floor plan from a vector PDF (architect's drawing): line segments → wall pairs → FORMA walls.
 * Pure geometry, no pdf.js here (see pdfImport.ts for reading the file), so it is unit-testable.
 *
 * Walls in a plan are two parallel lines a wall thickness apart. We pair parallel segments
 * 7–60 cm apart (at the chosen scale), take the middle line as the wall axis, merge layered walls
 * (outer face, insulation line, inner face) and join the ends at corners and T-junctions.
 */
import type { Vec2, WallFeature } from '../core/model';

export interface Seg {
  a: Vec2;
  b: Vec2;
}

/** 2D affine matrix as in PDF: [a, b, c, d, e, f] → x' = a·x + c·y + e, y' = b·x + d·y + f */
export type Matrix = [number, number, number, number, number, number];

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

export function multiply(m: Matrix, n: Matrix): Matrix {
  // apply m first, then n (PDF "cm" pre-multiplies the current matrix: ctm = m × ctm)
  return [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
}

export function apply(m: Matrix, x: number, y: number): Vec2 {
  return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] };
}

/** pdf.js draw ops inside a constructPath (DrawOPS): moveTo 0, lineTo 1, curveTo 2, quadraticCurveTo 3, closePath 4 */
export function pathSegments(data: ArrayLike<number>, m: Matrix): Seg[] {
  const out: Seg[] = [];
  let start: Vec2 | null = null;
  let cur: Vec2 | null = null;
  for (let i = 0; i < data.length; ) {
    const op = data[i++];
    if (op === 0) {
      cur = apply(m, data[i++], data[i++]);
      start = cur;
    } else if (op === 1) {
      const p = apply(m, data[i++], data[i++]);
      if (cur) out.push({ a: cur, b: p });
      cur = p;
    } else if (op === 2) {
      // curves (door swings) are not walls: skip, keep the end point
      i += 4;
      cur = apply(m, data[i++], data[i++]);
    } else if (op === 3) {
      i += 2;
      cur = apply(m, data[i++], data[i++]);
    } else if (op === 4) {
      if (cur && start && (cur.x !== start.x || cur.y !== start.y)) out.push({ a: cur, b: start });
      cur = start;
    } else break;
  }
  return out;
}

/** Real-world meters per PDF point at a drawing scale 1:n (1 pt = 1/72 inch). */
export function metersPerPoint(scale: number): number {
  return (0.0254 / 72) * scale;
}

export interface DetectedWall {
  a: Vec2;
  b: Vec2;
  thickness: number;
}

export interface DetectOptions {
  minThickness?: number;
  maxThickness?: number;
  minLength?: number;
}

const len = (s: Seg) => Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
const sub = (p: Vec2, q: Vec2): Vec2 => ({ x: p.x - q.x, y: p.y - q.y });
const dot = (p: Vec2, q: Vec2) => p.x * q.x + p.y * q.y;

/** Segments in meters, PDF y up → plan y down (so the plan looks the same from the top view). */
export function toMeters(segs: Seg[], mPerUnit: number): Seg[] {
  return segs.map((s) => ({ a: { x: s.a.x * mPerUnit, y: -s.a.y * mPerUnit }, b: { x: s.b.x * mPerUnit, y: -s.b.y * mPerUnit } }));
}

interface Line {
  s: Seg;
  d: Vec2;
  n: Vec2;
  len: number;
  /** stretches already used as a wall face, per side of the line (a line can face a wall on each side) */
  covered: { [side: number]: [number, number][] };
}

function coveredShare(c: [number, number][], t0: number, t1: number): number {
  let sum = 0;
  for (const [a, b] of c) sum += Math.max(0, Math.min(b, t1) - Math.max(a, t0));
  return sum / Math.max(1e-9, t1 - t0);
}

/** Pairs of parallel segments become walls (axis in the middle). Input in meters. */
export function detectWalls(segs: Seg[], opt: DetectOptions = {}): DetectedWall[] {
  const minT = opt.minThickness ?? 0.07;
  const maxT = opt.maxThickness ?? 0.6;
  const minL = opt.minLength ?? 0.25;
  const lines: Line[] = segs
    .filter((s) => len(s) >= minL)
    .map((s) => {
      const l = len(s);
      const d = { x: (s.b.x - s.a.x) / l, y: (s.b.y - s.a.y) / l };
      return { s, d, n: { x: -d.y, y: d.x }, len: l, covered: { 1: [], [-1]: [] } };
    });
  const cands: { i: number; j: number; dist: number; t0: number; t1: number }[] = [];
  const cosTol = Math.cos((1.5 * Math.PI) / 180);
  for (let i = 0; i < lines.length; i++) {
    const A = lines[i];
    for (let j = i + 1; j < lines.length; j++) {
      const B = lines[j];
      if (Math.abs(dot(A.d, B.d)) < cosTol) continue;
      const da = dot(sub(B.s.a, A.s.a), A.n);
      const db = dot(sub(B.s.b, A.s.a), A.n);
      if (Math.abs(da - db) > 0.01) continue;
      const dist = Math.abs((da + db) / 2);
      if (dist < minT || dist > maxT) continue;
      const ta = dot(sub(B.s.a, A.s.a), A.d);
      const tb = dot(sub(B.s.b, A.s.a), A.d);
      const t0 = Math.max(0, Math.min(ta, tb));
      const t1 = Math.min(A.len, Math.max(ta, tb));
      if (t1 - t0 < Math.max(0.3, dist * 1.2)) continue;
      cands.push({ i, j, dist, t0, t1 });
    }
  }
  cands.sort((p, q) => p.dist - q.dist || q.t1 - q.t0 - (p.t1 - p.t0));
  const walls: DetectedWall[] = [];
  for (const c of cands) {
    const A = lines[c.i];
    const B = lines[c.j];
    // the same stretch on B, in B's own parameter
    const pa = { x: A.s.a.x + A.d.x * c.t0, y: A.s.a.y + A.d.y * c.t0 };
    const pb = { x: A.s.a.x + A.d.x * c.t1, y: A.s.a.y + A.d.y * c.t1 };
    const ub = [dot(sub(pa, B.s.a), B.d), dot(sub(pb, B.s.a), B.d)].sort((x, y) => x - y) as [number, number];
    const side = dot(sub(B.s.a, A.s.a), A.n) > 0 ? 1 : -1;
    const sideB = dot(sub(A.s.a, B.s.a), B.n) > 0 ? 1 : -1;
    if (coveredShare(A.covered[side], c.t0, c.t1) > 0.5 || coveredShare(B.covered[sideB], ub[0], ub[1]) > 0.5) continue;
    A.covered[side].push([c.t0, c.t1]);
    B.covered[sideB].push(ub);
    const off = { x: (A.n.x * side * c.dist) / 2, y: (A.n.y * side * c.dist) / 2 };
    walls.push({ a: { x: pa.x + off.x, y: pa.y + off.y }, b: { x: pb.x + off.x, y: pb.y + off.y }, thickness: c.dist });
  }
  return joinCorners(mergeLayers(walls));
}

/** Two thin walls side by side (e.g. masonry + insulation drawn as three lines) become one wall. */
export function mergeLayers(walls: DetectedWall[]): DetectedWall[] {
  const list = [...walls];
  let changed = true;
  while (changed) {
    changed = false;
    outer: for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const A = list[i];
        const B = list[j];
        const la = Math.hypot(A.b.x - A.a.x, A.b.y - A.a.y);
        const d = { x: (A.b.x - A.a.x) / la, y: (A.b.y - A.a.y) / la };
        const n = { x: -d.y, y: d.x };
        const lb = Math.hypot(B.b.x - B.a.x, B.b.y - B.a.y);
        if (Math.abs(d.x * (B.b.x - B.a.x) + d.y * (B.b.y - B.a.y)) / lb < 0.999) continue;
        const off = dot(sub(B.a, A.a), n);
        if (Math.abs(dot(sub(B.b, A.a), n) - off) > 0.01) continue;
        if (Math.abs(Math.abs(off) - (A.thickness + B.thickness) / 2) > 0.01) continue;
        const ta = [0, la];
        const tb = [dot(sub(B.a, A.a), d), dot(sub(B.b, A.a), d)].sort((x, y) => x - y);
        const ov = Math.min(ta[1], tb[1]) - Math.max(ta[0], tb[0]);
        if (ov < 0.8 * Math.min(la, lb)) continue;
        const t0 = Math.min(ta[0], tb[0]);
        const t1 = Math.max(ta[1], tb[1]);
        const thickness = A.thickness + B.thickness;
        // new axis: halfway between the outer faces
        const sgn = off > 0 ? 1 : -1;
        const shift = sgn * (B.thickness / 2);
        const p = (t: number) => ({ x: A.a.x + d.x * t + n.x * shift, y: A.a.y + d.y * t + n.y * shift });
        list.splice(j, 1);
        list[i] = { a: p(t0), b: p(t1), thickness };
        changed = true;
        break outer;
      }
    }
  }
  return list;
}

function intersect(p: Vec2, d: Vec2, q: Vec2, e: Vec2): Vec2 | null {
  const den = d.x * e.y - d.y * e.x;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((q.x - p.x) * e.y - (q.y - p.y) * e.x) / den;
  return { x: p.x + d.x * t, y: p.y + d.y * t };
}

/** Wall ends stop at the inner corner of the line pair: extend them to the axis of the wall they meet. */
export function joinCorners(walls: DetectedWall[]): DetectedWall[] {
  const out = walls.map((w) => ({ ...w, a: { ...w.a }, b: { ...w.b } }));
  const dirOf = (w: DetectedWall) => {
    const l = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    return { x: (w.b.x - w.a.x) / l, y: (w.b.y - w.a.y) / l };
  };
  for (const w of out) {
    for (const end of ['a', 'b'] as const) {
      const p = w[end];
      const d = dirOf(w);
      let best: { x: Vec2; dist: number } | null = null;
      for (const o of out) {
        if (o === w) continue;
        const e = dirOf(o);
        if (Math.abs(dot(d, e)) > 0.5) continue; // only clearly crossing walls
        const x = intersect(p, d, o.a, e);
        if (!x) continue;
        const dist = Math.hypot(x.x - p.x, x.y - p.y);
        if (dist > (w.thickness + o.thickness) / 2 + 0.05) continue;
        // the meeting point must lie on the other wall (or just past its end)
        const lo = Math.hypot(o.b.x - o.a.x, o.b.y - o.a.y);
        const t = dot(sub(x, o.a), e);
        if (t < -w.thickness - 0.05 || t > lo + w.thickness + 0.05) continue;
        if (!best || dist < best.dist) best = { x, dist };
      }
      if (best) w[end] = best.x;
    }
  }
  return out.filter((w) => Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) > 0.05);
}

export interface WallChain {
  points: Vec2[];
  closed: boolean;
  thickness: number;
}

/**
 * Walls of the same thickness that meet end to end become one wall chain (clean corners, no notch);
 * a chain that comes back to its start is a closed room outline.
 */
export function chainWalls(walls: DetectedWall[], tol = 0.01): WallChain[] {
  const near = (p: Vec2, q: Vec2) => Math.hypot(p.x - q.x, p.y - q.y) < tol;
  const used = new Set<number>();
  const chains: WallChain[] = [];
  for (let i = 0; i < walls.length; i++) {
    if (used.has(i)) continue;
    used.add(i);
    const t = walls[i].thickness;
    const pts: Vec2[] = [walls[i].a, walls[i].b];
    const sameT = (j: number) => !used.has(j) && Math.abs(walls[j].thickness - t) < 0.002;
    // grow at the end, then at the start
    for (const atEnd of [true, false]) {
      for (;;) {
        const tip = atEnd ? pts[pts.length - 1] : pts[0];
        const j = walls.findIndex((w, k) => sameT(k) && (near(w.a, tip) || near(w.b, tip)));
        if (j < 0) break;
        used.add(j);
        const other = near(walls[j].a, tip) ? walls[j].b : walls[j].a;
        if (atEnd) pts.push(other);
        else pts.unshift(other);
      }
    }
    const closed = pts.length >= 4 && near(pts[0], pts[pts.length - 1]);
    if (closed) pts.pop();
    chains.push({ points: pts, closed, thickness: t });
  }
  return chains;
}

/** FORMA walls from detected ones; the plan's lower left corner goes to the origin. */
export function wallsFromPlan(walls: DetectedWall[], o: { height: number; elevation: number; name: (i: number) => string; newId: () => string }): WallFeature[] {
  if (!walls.length) return [];
  const xs = walls.flatMap((w) => [w.a.x, w.b.x]);
  const ys = walls.flatMap((w) => [w.a.y, w.b.y]);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const r = (v: number) => Math.round(v * 1000) / 1000;
  return chainWalls(walls).map((c, i) => ({
    id: o.newId(),
    type: 'wall',
    name: o.name(i + 1),
    points: c.points.map((p) => ({ x: r(p.x - x0), y: r(p.y - y0) })),
    closed: c.closed,
    thickness: Math.round(c.thickness * 1000) / 1000,
    height: o.height,
    justify: 'center',
    ...(o.elevation ? { elevation: o.elevation } : {}),
  }));
}
