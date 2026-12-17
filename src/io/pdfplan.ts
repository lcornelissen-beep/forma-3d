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
  // Only nearly parallel lines a wall thickness apart can pair up. Group the lines by direction (1° steps)
  // and sort each group by its distance from the origin, so every line only meets its few neighbours
  // instead of all others (real plans have tens of thousands of segments: hatching, furniture, text).
  const groups = new Map<number, number[]>();
  const angleKey = (l: Line) => {
    let a = (Math.atan2(l.d.y, l.d.x) * 180) / Math.PI;
    if (a < 0) a += 180;
    if (a >= 180) a -= 180;
    return Math.round(a) % 180;
  };
  lines.forEach((l, i) => {
    const k = angleKey(l);
    const g = groups.get(k);
    if (g) g.push(i);
    else groups.set(k, [i]);
  });
  const tryPair = (i: number, j: number) => {
    const A = lines[i];
    const B = lines[j];
    if (Math.abs(dot(A.d, B.d)) < cosTol) return;
    const da = dot(sub(B.s.a, A.s.a), A.n);
    const db = dot(sub(B.s.b, A.s.a), A.n);
    // CAD plans draw wall faces exactly parallel (PDF rounding stays below a few mm)
    if (Math.abs(da - db) > 0.004) return;
    const dist = Math.abs((da + db) / 2);
    if (dist < minT || dist > maxT) return;
    const ta = dot(sub(B.s.a, A.s.a), A.d);
    const tb = dot(sub(B.s.b, A.s.a), A.d);
    const t0 = Math.max(0, Math.min(ta, tb));
    const t1 = Math.min(A.len, Math.max(ta, tb));
    if (t1 - t0 < Math.max(0.3, dist * 1.2)) return;
    cands.push({ i, j, dist, t0, t1 });
  };
  // per line: how many parallel lines lie close by and run alongside it for most of its length.
  // Hatching, stair treads drawn densely and patterns have many; a wall face has one or two (layers).
  const crowd = new Uint16Array(lines.length);
  // the reference direction differs from a line by up to 1.5°: offsets at the midpoints may be off a little
  const reach = maxT + 0.2;
  const sweeps: { idx: Int32Array; own: Uint8Array; o: Float64Array; t0: Float64Array; t1: Float64Array }[] = [];
  for (const [key, members] of groups) {
    // this group and the next direction (179° meets 0°): each pair of groups once
    const nextKey = (key + 1) % 180;
    const others = nextKey === key ? [] : (groups.get(nextKey) ?? []);
    // reference direction in the middle of both groups; offsets measured at the midpoints
    const ang = ((key + 0.5) * Math.PI) / 180;
    const ref = { d: { x: Math.cos(ang), y: Math.sin(ang) }, n: { x: -Math.sin(ang), y: Math.cos(ang) } };
    const order = [...members.map((i) => [i, 1] as const), ...others.map((i) => [i, 0] as const)]
      .map(([i, ow]) => {
        const s = lines[i].s;
        const ta = s.a.x * ref.d.x + s.a.y * ref.d.y;
        const tb = s.b.x * ref.d.x + s.b.y * ref.d.y;
        const o = ((s.a.x + s.b.x) / 2) * ref.n.x + ((s.a.y + s.b.y) / 2) * ref.n.y;
        return { i, ow, o, t0: Math.min(ta, tb), t1: Math.max(ta, tb) };
      })
      .sort((p, q) => p.o - q.o);
    const n = order.length;
    const sw = { idx: new Int32Array(n), own: new Uint8Array(n), o: new Float64Array(n), t0: new Float64Array(n), t1: new Float64Array(n) };
    order.forEach((e, k) => {
      sw.idx[k] = e.i;
      sw.own[k] = e.ow;
      sw.o[k] = e.o;
      sw.t0[k] = e.t0;
      sw.t1[k] = e.t1;
    });
    sweeps.push(sw);
  }
  // visit every close, overlapping pair of nearly parallel lines once
  const eachPair = (visit: (i: number, j: number, ov: number, li: number, lj: number) => void) => {
    for (const { idx, own, o, t0, t1 } of sweeps) {
      const n = idx.length;
      for (let x = 0; x < n; x++) {
        for (let y = x + 1; y < n && o[y] - o[x] <= reach; y++) {
          if (!own[x] && !own[y]) continue;
          const ov = Math.min(t1[x], t1[y]) - Math.max(t0[x], t0[y]);
          if (ov < 0.3) continue;
          visit(idx[x], idx[y], ov, t1[x] - t0[x], t1[y] - t0[y]);
        }
      }
    }
  };
  eachPair((i, j, ov, li, lj) => {
    if (ov > 0.5 * li && crowd[i] < 65535) crowd[i]++;
    if (ov > 0.5 * lj && crowd[j] < 65535) crowd[j]++;
  });
  // a wall drawn at 1:50 has up to five lines (render, insulation, masonry, plaster): four neighbours
  const CROWD = 4;
  eachPair((i, j) => {
    if (crowd[i] > CROWD || crowd[j] > CROWD) return;
    tryPair(Math.min(i, j), Math.max(i, j));
  });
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
  return joinCorners(dropStrays(mergeLayers(walls)));
}

/** Two thin walls side by side (e.g. masonry + insulation drawn as three lines) become one wall. */
export function mergeLayers(walls: DetectedWall[]): DetectedWall[] {
  let list = [...walls];
  // passes until nothing merges; in each pass a wall only meets walls of the same direction close by
  for (let pass = 0; pass < 8; pass++) {
    const groups = new Map<number, number[]>();
    list.forEach((w, i) => {
      let a = (Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x) * 180) / Math.PI;
      if (a < 0) a += 180;
      const k = Math.round(a) % 180;
      const g = groups.get(k);
      if (g) g.push(i);
      else groups.set(k, [i]);
    });
    const used = new Set<number>();
    const merged: DetectedWall[] = [];
    for (const [key, members] of groups) {
      const pool = [...members, ...(((key + 1) % 180 === key ? [] : groups.get((key + 1) % 180)) ?? [])];
      const w0 = list[members[0]];
      const l0 = Math.hypot(w0.b.x - w0.a.x, w0.b.y - w0.a.y) || 1;
      const ref = { x: -(w0.b.y - w0.a.y) / l0, y: (w0.b.x - w0.a.x) / l0 };
      const sorted = pool.map((i) => ({ i, o: dot(list[i].a, ref) })).sort((p, q) => p.o - q.o);
      for (let x = 0; x < sorted.length; x++) {
        const i = sorted[x].i;
        if (used.has(i)) continue;
        for (let y = x + 1; y < sorted.length && sorted[y].o - sorted[x].o <= 1.3; y++) {
          const j = sorted[y].i;
          if (used.has(j) || i === j) continue;
          const m = mergePair(list[i], list[j]);
          if (m) {
            used.add(i);
            used.add(j);
            merged.push(m);
            break;
          }
        }
      }
    }
    if (!merged.length) break;
    list = [...list.filter((_, i) => !used.has(i)), ...merged];
  }
  return list;
}

/** One wall from two thin walls lying face to face, or null. */
function mergePair(A: DetectedWall, B: DetectedWall): DetectedWall | null {
  const la = Math.hypot(A.b.x - A.a.x, A.b.y - A.a.y);
  const d = { x: (A.b.x - A.a.x) / la, y: (A.b.y - A.a.y) / la };
  const n = { x: -d.y, y: d.x };
  const lb = Math.hypot(B.b.x - B.a.x, B.b.y - B.a.y);
  if (Math.abs(d.x * (B.b.x - B.a.x) + d.y * (B.b.y - B.a.y)) / lb < 0.999) return null;
  const off = dot(sub(B.a, A.a), n);
  if (Math.abs(dot(sub(B.b, A.a), n) - off) > 0.01) return null;
  if (Math.abs(Math.abs(off) - (A.thickness + B.thickness) / 2) > 0.01) return null;
  const ta = [0, la];
  const tb = [dot(sub(B.a, A.a), d), dot(sub(B.b, A.a), d)].sort((x, y) => x - y);
  const ov = Math.min(ta[1], tb[1]) - Math.max(ta[0], tb[0]);
  // both layers run along (nearly) the whole wall; a short stroke next to a long wall is no layer
  if (ov < 0.8 * Math.max(la, lb)) return null;
  const t0 = Math.min(ta[0], tb[0]);
  const t1 = Math.max(ta[1], tb[1]);
  // new axis: halfway between the outer faces
  const shift = (off > 0 ? 1 : -1) * (B.thickness / 2);
  const p = (t: number) => ({ x: A.a.x + d.x * t + n.x * shift, y: A.a.y + d.y * t + n.y * shift });
  return { a: p(t0), b: p(t1), thickness: A.thickness + B.thickness };
}

function intersect(p: Vec2, d: Vec2, q: Vec2, e: Vec2): Vec2 | null {
  const den = d.x * e.y - d.y * e.x;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((q.x - p.x) * e.y - (q.y - p.y) * e.x) / den;
  return { x: p.x + d.x * t, y: p.y + d.y * t };
}

const wallLen = (w: DetectedWall) => Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
const LONG = 1;

/**
 * Two parallel strokes of furniture or text can look like a short wall. A real short wall (a stub between
 * doors, a chimney) always meets a longer wall; a short one standing alone is dropped.
 */
export function dropStrays(walls: DetectedWall[]): DetectedWall[] {
  const long = walls.filter((w) => wallLen(w) >= LONG);
  if (long.length === walls.length) return walls;
  const maxT = walls.reduce((m, w) => Math.max(m, w.thickness), 0);
  const near = segmentGrid(long, maxT + 0.3);
  const touches = (w: DetectedWall) => {
    for (const p of [w.a, w.b]) {
      for (const k of near(p)) {
        const o = long[k];
        const lo = wallLen(o);
        const e = { x: (o.b.x - o.a.x) / lo, y: (o.b.y - o.a.y) / lo };
        const t = dot(sub(p, o.a), e);
        const off = Math.abs(dot(sub(p, o.a), { x: -e.y, y: e.x }));
        const reach = (w.thickness + o.thickness) / 2 + 0.05;
        if (!(t > -reach && t < lo + reach && off < reach + 0.01)) continue;
        // a stub runs into the wall across it, or continues it in line
        const c = Math.abs(dot(e, { x: (w.b.x - w.a.x) / wallLen(w), y: (w.b.y - w.a.y) / wallLen(w) }));
        if (c < 0.26 || (c > 0.999 && off < 0.02)) return true;
      }
    }
    return false;
  };
  return walls.filter((w) => wallLen(w) >= LONG || touches(w));
}

/** Grid buckets for segments, so a query only meets the walls nearby. */
function segmentGrid(walls: DetectedWall[], pad: number, cell = 1) {
  const map = new Map<string, number[]>();
  walls.forEach((w, i) => {
    const x0 = Math.floor((Math.min(w.a.x, w.b.x) - pad) / cell);
    const x1 = Math.floor((Math.max(w.a.x, w.b.x) + pad) / cell);
    const y0 = Math.floor((Math.min(w.a.y, w.b.y) - pad) / cell);
    const y1 = Math.floor((Math.max(w.a.y, w.b.y) + pad) / cell);
    // long diagonal walls would fill a big box: only the cells along the segment
    const l = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    const cells = new Set<string>();
    if ((x1 - x0 + 1) * (y1 - y0 + 1) <= 64) {
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) cells.add(x + ',' + y);
    } else {
      const steps = Math.ceil(l / (cell / 2));
      const r = Math.ceil(pad / cell);
      for (let k = 0; k <= steps; k++) {
        const cx = Math.floor((w.a.x + ((w.b.x - w.a.x) * k) / steps) / cell);
        const cy = Math.floor((w.a.y + ((w.b.y - w.a.y) * k) / steps) / cell);
        for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) cells.add(cx + dx + ',' + (cy + dy));
      }
    }
    for (const c of cells) {
      const g = map.get(c);
      if (g) g.push(i);
      else map.set(c, [i]);
    }
  });
  return (p: Vec2) => map.get(Math.floor(p.x / cell) + ',' + Math.floor(p.y / cell)) ?? [];
}

/** Wall ends stop at the inner corner of the line pair: extend them to the axis of the wall they meet. */
export function joinCorners(walls: DetectedWall[]): DetectedWall[] {
  const out = walls.map((w) => ({ ...w, a: { ...w.a }, b: { ...w.b } }));
  const dirOf = (w: DetectedWall) => {
    const l = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    return { x: (w.b.x - w.a.x) / l, y: (w.b.y - w.a.y) / l };
  };
  // ends move by at most about a wall thickness; the original positions decide who meets whom
  const maxT = out.reduce((m, w) => Math.max(m, w.thickness), 0);
  const near = segmentGrid(walls, 2 * maxT + 0.2);
  const dirs = walls.map(dirOf);
  for (let wi = 0; wi < out.length; wi++) {
    const w = out[wi];
    for (const end of ['a', 'b'] as const) {
      const p = w[end];
      const d = dirOf(w);
      let best: { x: Vec2; dist: number; long: boolean } | null = null;
      for (const oi of near(walls[wi][end])) {
        if (oi === wi) continue;
        const o = out[oi];
        const e = dirs[oi];
        if (Math.abs(dot(d, e)) > 0.5) continue; // only clearly crossing walls
        const x = intersect(p, d, o.a, e);
        if (!x) continue;
        const dist = Math.hypot(x.x - p.x, x.y - p.y);
        if (dist > (w.thickness + o.thickness) / 2 + 0.05) continue;
        // the meeting point must lie on the other wall (or just past its end)
        const lo = Math.hypot(o.b.x - o.a.x, o.b.y - o.a.y);
        const t = dot(sub(x, o.a), e);
        if (t < -w.thickness - 0.05 || t > lo + w.thickness + 0.05) continue;
        // a corner meets the long wall, even if a short piece (a stub, a stray) lies closer
        const long = lo >= LONG;
        if (!best || (long && !best.long) || (long === best.long && dist < best.dist)) best = { x, dist, long };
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
  const cell = Math.max(tol, 1e-6) * 2;
  const ends = new Map<string, number[]>();
  const key = (cx: number, cy: number) => cx + ',' + cy;
  walls.forEach((w, i) => {
    for (const p of [w.a, w.b]) {
      const k = key(Math.floor(p.x / cell), Math.floor(p.y / cell));
      const g = ends.get(k);
      if (g) g.push(i);
      else ends.set(k, [i]);
    }
  });
  const around = (p: Vec2) => {
    const cx = Math.floor(p.x / cell);
    const cy = Math.floor(p.y / cell);
    const r: number[] = [];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) r.push(...(ends.get(key(cx + dx, cy + dy)) ?? []));
    return r.sort((x, y) => x - y);
  };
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
        const j = around(tip).find((k) => sameT(k) && (near(walls[k].a, tip) || near(walls[k].b, tip))) ?? -1;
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

/**
 * Every line of the plan, traced: segments (in meters, plan coordinates) joined into open polylines where
 * their ends meet (1 mm), duplicates and dots dropped. Used to lay the drawing 1:1 under the model so no
 * line of the plan gets lost, even where no wall was recognised.
 */
export function traceLines(segs: Seg[], opt: { maxLines?: number; minLen?: number } = {}): Vec2[][] {
  const tol = 0.001;
  const minLen = opt.minLen ?? 0.005;
  const key = (p: Vec2) => `${Math.round(p.x / tol)},${Math.round(p.y / tol)}`;
  const seen = new Set<string>();
  const list: Seg[] = [];
  for (const s of segs) {
    if (Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) < minLen) continue;
    const k1 = `${key(s.a)}|${key(s.b)}`;
    const k2 = `${key(s.b)}|${key(s.a)}`;
    if (seen.has(k1) || seen.has(k2)) continue;
    seen.add(k1);
    list.push(s);
  }
  // ends → segments that touch them
  const at = new Map<string, number[]>();
  list.forEach((s, i) => {
    for (const p of [s.a, s.b]) {
      const k = key(p);
      const l = at.get(k);
      if (l) l.push(i);
      else at.set(k, [i]);
    }
  });
  const used = new Uint8Array(list.length);
  const out: Vec2[][] = [];
  const next = (p: Vec2): { i: number; q: Vec2 } | null => {
    for (const i of at.get(key(p)) ?? []) {
      if (used[i]) continue;
      const s = list[i];
      return { i, q: key(s.a) === key(p) ? s.b : s.a };
    }
    return null;
  };
  for (let i = 0; i < list.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const chain = [list[i].a, list[i].b];
    for (let n = next(chain[chain.length - 1]); n; n = next(chain[chain.length - 1])) {
      used[n.i] = 1;
      chain.push(n.q);
    }
    for (let n = next(chain[0]); n; n = next(chain[0])) {
      used[n.i] = 1;
      chain.unshift(n.q);
    }
    out.push(chain);
    if (opt.maxLines && out.length >= opt.maxLines) break;
  }
  return out;
}
