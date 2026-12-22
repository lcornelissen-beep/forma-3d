import type { Vec2 } from './model';

/**
 * Geometric constraints for polyline sketches (like SolidWorks sketch relations) and a small solver.
 * Segments are numbered from the point they start at: segment i runs from points[i] to points[i + 1]
 * (the last one of a closed chain back to points[0]).
 */
export type SketchConstraint =
  | { type: 'horizontal' | 'vertical'; seg: number }
  | { type: 'length'; seg: number; value: number }
  /** radius of an arc segment (its bulge stays, so the chord scales) */
  | { type: 'radius'; seg: number; value: number }
  | { type: 'parallel' | 'perpendicular' | 'equal'; a: number; b: number }
  /** angle from segment a to segment b, counter-clockwise, in radians */
  | { type: 'angle'; a: number; b: number; value: number }
  /** neighbouring segments meet without a kink (at least one of them an arc) */
  | { type: 'tangent'; a: number; b: number }
  /** two arc segments share their centre */
  | { type: 'concentric'; a: number; b: number }
  | { type: 'fix'; point: number; at: Vec2 }
  /** point lies in the middle of a segment */
  | { type: 'midpoint'; point: number; seg: number }
  /** point lies on the (extended) line of a segment */
  | { type: 'onLine'; point: number; seg: number }
  /** two points lie on top of each other */
  | { type: 'coincident'; p: number; q: number }
  /** two points are mirror images about the line of a segment */
  | { type: 'symmetric'; p: number; q: number; seg: number }
  /** one coordinate of a point is fixed (a placed position dimension to a body edge) */
  | { type: 'coord'; point: number; axis: 'x' | 'y'; value: number };

/** Constraint kinds that relate two segments (a, b). */
export const PAIR_KINDS = ['parallel', 'perpendicular', 'equal', 'angle', 'tangent', 'concentric'] as const;

export interface SolveResult {
  points: Vec2[];
  /** all constraints met (within 1e-7 m) */
  ok: boolean;
  /** remaining degrees of freedom (0 = fully defined) */
  dof: number;
}

export function segmentCount(n: number, closed: boolean): number {
  return closed ? n : n - 1;
}

const segEnds = (seg: number, n: number) => [seg, (seg + 1) % n] as const;

/** Residuals of all constraints for the flat coordinate vector x = [x0, y0, x1, y1, …]. */
function residuals(x: Float64Array, n: number, cs: SketchConstraint[], bulges: number[] = []): number[] {
  const P = (i: number) => [x[2 * i], x[2 * i + 1]] as const;
  const D = (seg: number) => {
    const [a, b] = segEnds(seg, n);
    const [ax, ay] = P(a);
    const [bx, by] = P(b);
    return [bx - ax, by - ay] as const;
  };
  /** direction of a segment where it starts (end = false) or ends (end = true), unit length */
  const tangentAt = (seg: number, end: boolean) => {
    const [dx, dy] = D(seg);
    const l = Math.hypot(dx, dy) || 1e-12;
    // the tangent of an arc deviates from its chord by half the included angle (= 2·atan(bulge))
    const phi = 2 * Math.atan(bulges[seg] ?? 0) * (end ? 1 : -1);
    const c = Math.cos(phi);
    const s = Math.sin(phi);
    return [(dx * c - dy * s) / l, (dx * s + dy * c) / l] as const;
  };
  const centre = (seg: number) => {
    const [a] = segEnds(seg, n);
    const [ax, ay] = P(a);
    const [dx, dy] = D(seg);
    const b = bulges[seg] ?? 0;
    // centre = chord midpoint + normal · (1 − b²) / (4b) · chord
    const k = (1 - b * b) / (4 * (b || 1e-12));
    return [ax + dx / 2 - dy * k, ay + dy / 2 + dx * k] as const;
  };
  const lineDist = (pt: number, seg: number) => {
    const [a] = segEnds(seg, n);
    const [ax, ay] = P(a);
    const [px, py] = P(pt);
    const [dx, dy] = D(seg);
    return ((px - ax) * dy - (py - ay) * dx) / (Math.hypot(dx, dy) || 1e-12);
  };
  const out: number[] = [];
  for (const c of cs) {
    switch (c.type) {
      case 'horizontal':
        out.push(D(c.seg)[1]);
        break;
      case 'vertical':
        out.push(D(c.seg)[0]);
        break;
      case 'length': {
        const [dx, dy] = D(c.seg);
        out.push(Math.hypot(dx, dy) - c.value);
        break;
      }
      case 'parallel':
      case 'perpendicular': {
        const [ax, ay] = D(c.a);
        const [bx, by] = D(c.b);
        const la = Math.hypot(ax, ay) || 1e-12;
        const lb = Math.hypot(bx, by) || 1e-12;
        out.push(c.type === 'parallel' ? (ax * by - ay * bx) / (la * lb) : (ax * bx + ay * by) / (la * lb));
        break;
      }
      case 'equal': {
        const [ax, ay] = D(c.a);
        const [bx, by] = D(c.b);
        out.push(Math.hypot(ax, ay) - Math.hypot(bx, by));
        break;
      }
      case 'fix': {
        const [px, py] = P(c.point);
        out.push(px - c.at.x, py - c.at.y);
        break;
      }
      case 'coord':
        out.push(P(c.point)[c.axis === 'x' ? 0 : 1] - c.value);
        break;
      case 'radius': {
        const [dx, dy] = D(c.seg);
        const b = Math.abs(bulges[c.seg] ?? 0) || 1e-12;
        out.push((Math.hypot(dx, dy) * (1 + b * b)) / (4 * b) - c.value);
        break;
      }
      case 'angle': {
        const [ax, ay] = D(c.a);
        const [bx, by] = D(c.b);
        const cross = ax * by - ay * bx;
        const dot = ax * bx + ay * by;
        const cv = Math.cos(c.value);
        const sv = Math.sin(c.value);
        // signed difference between the actual and the wanted angle, wrapped to (−π, π]
        out.push(Math.atan2(cross * cv - dot * sv, dot * cv + cross * sv));
        break;
      }
      case 'tangent': {
        // the shared vertex: a ends where b starts, or the other way round
        const aEnd = segEnds(c.a, n)[1] === segEnds(c.b, n)[0];
        const [ux, uy] = aEnd ? tangentAt(c.a, true) : tangentAt(c.b, true);
        const [vx, vy] = aEnd ? tangentAt(c.b, false) : tangentAt(c.a, false);
        out.push(ux * vy - uy * vx);
        break;
      }
      case 'concentric': {
        const [ax, ay] = centre(c.a);
        const [bx, by] = centre(c.b);
        out.push(ax - bx, ay - by);
        break;
      }
      case 'midpoint': {
        const [a, b] = segEnds(c.seg, n);
        const [ax, ay] = P(a);
        const [bx, by] = P(b);
        const [px, py] = P(c.point);
        out.push(px - (ax + bx) / 2, py - (ay + by) / 2);
        break;
      }
      case 'onLine':
        out.push(lineDist(c.point, c.seg));
        break;
      case 'coincident': {
        const [px, py] = P(c.p);
        const [qx, qy] = P(c.q);
        out.push(px - qx, py - qy);
        break;
      }
      case 'symmetric': {
        const [a] = segEnds(c.seg, n);
        const [ax, ay] = P(a);
        const [dx, dy] = D(c.seg);
        const l = Math.hypot(dx, dy) || 1e-12;
        const [px, py] = P(c.p);
        const [qx, qy] = P(c.q);
        const mx = (px + qx) / 2;
        const my = (py + qy) / 2;
        // the middle of p–q lies on the axis, and p–q is perpendicular to it
        out.push(((mx - ax) * dy - (my - ay) * dx) / l, ((qx - px) * dx + (qy - py) * dy) / l);
        break;
      }
    }
  }
  return out;
}

/** Solves A·y = b (A square) by Gaussian elimination with partial pivoting; null when singular. */
function solveLinear(A: number[][], b: number[]): number[] | null {
  const m = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < m; c++) {
    let p = c;
    for (let r = c + 1; r < m; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-14) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < m; r++) {
      const f = M[r][c] / M[c][c];
      if (f) for (let k = c; k <= m; k++) M[r][k] -= f * M[c][k];
    }
  }
  const y = new Array<number>(m).fill(0);
  for (let r = m - 1; r >= 0; r--) {
    let s = M[r][m];
    for (let k = r + 1; k < m; k++) s -= M[r][k] * y[k];
    y[r] = s / M[r][r];
  }
  return y;
}

/** Numerical rank of a matrix (rows × cols). */
function rank(J: number[][]): number {
  const M = J.map((r) => [...r]);
  const rows = M.length;
  const cols = rows ? M[0].length : 0;
  let rk = 0;
  for (let c = 0; c < cols && rk < rows; c++) {
    let p = rk;
    for (let r = rk + 1; r < rows; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-9) continue;
    [M[rk], M[p]] = [M[p], M[rk]];
    for (let r = rk + 1; r < rows; r++) {
      const f = M[r][c] / M[rk][c];
      for (let k = c; k < cols; k++) M[r][k] -= f * M[rk][k];
    }
    rk++;
  }
  return rk;
}

function jacobian(x: Float64Array, n: number, cs: SketchConstraint[], free: number[], bulges: number[]): number[][] {
  const r0 = residuals(x, n, cs, bulges);
  const J = r0.map(() => new Array<number>(free.length).fill(0));
  const h = 1e-7;
  free.forEach((v, j) => {
    const keep = x[v];
    x[v] = keep + h;
    const rp = residuals(x, n, cs, bulges);
    x[v] = keep - h;
    const rm = residuals(x, n, cs, bulges);
    x[v] = keep;
    for (let i = 0; i < r0.length; i++) J[i][j] = (rp[i] - rm[i]) / (2 * h);
  });
  return J;
}

/**
 * Moves the points as little as possible so that all constraints hold (damped minimum-norm Gauss-Newton).
 * `pinned` points (e.g. the one being dragged) stay where they are, if the constraints allow it.
 */
export function solveSketch(points: Vec2[], closed: boolean, cs: SketchConstraint[], pinned: number[] = [], bulges: number[] = []): SolveResult {
  const n = points.length;
  const valid = cs.filter((c) => constraintValid(c, n, closed, bulges));
  const x = new Float64Array(points.flatMap((p) => [p.x, p.y]));
  const attempt = (pins: number[]) => {
    const y = Float64Array.from(x);
    const free = [...Array(2 * n).keys()].filter((v) => !pins.includes(v >> 1));
    let r = residuals(y, n, valid, bulges);
    for (let it = 0; it < 60 && r.some((v) => Math.abs(v) > 1e-10); it++) {
      const J = jacobian(y, n, valid, free, bulges);
      // (J Jᵀ + λ I) z = r, step = −Jᵀ z
      const A = J.map((ri, i) => J.map((rj, j) => ri.reduce((s, v, k) => s + v * rj[k], 0) + (i === j ? 1e-9 : 0)));
      const z = solveLinear(A, r);
      if (!z) {
        // redundant constraints: fall back to a gradient step
        free.forEach((v, k) => (y[v] -= 0.5 * J.reduce((s, row, i) => s + row[k] * r[i], 0)));
      } else free.forEach((v, k) => (y[v] -= J.reduce((s, row, i) => s + row[k] * z[i], 0)));
      r = residuals(y, n, valid, bulges);
    }
    return { y, ok: r.every((v) => Math.abs(v) < 1e-7) };
  };
  let res = attempt(pinned);
  if (!res.ok && pinned.length) res = attempt([]);
  const out = Array.from({ length: n }, (_, i) => ({ x: res.y[2 * i], y: res.y[2 * i + 1] }));
  // degrees of freedom: 2 per point minus independent constraint equations (a free sketch can also move as a whole)
  const all = [...Array(2 * n).keys()];
  const J = valid.length ? jacobian(Float64Array.from(res.y), n, valid, all, bulges) : [];
  const dof = 2 * n - rank(J);
  return { points: res.ok ? out : points, ok: res.ok, dof };
}

const isArc = (bulges: number[], seg: number) => Math.abs(bulges[seg] ?? 0) > 1e-9;

/** Whether two segments share a vertex (end of one = start of the other). */
export function adjacentSegments(a: number, b: number, n: number, closed: boolean): boolean {
  if (a === b) return false;
  const [a0, a1] = segEnds(a, n);
  const [b0, b1] = segEnds(b, n);
  return (a1 === b0 || b1 === a0) && (closed || n > 2 || a1 === b0);
}

/** Whether a constraint makes sense for this chain (indices in range, arcs where arcs are needed). */
export function constraintValid(c: SketchConstraint, n: number, closed: boolean, bulges: number[] = []): boolean {
  const segs = segmentCount(n, closed);
  const seg = (i: number) => Number.isInteger(i) && i >= 0 && i < segs;
  const pt = (i: number) => Number.isInteger(i) && i >= 0 && i < n;
  switch (c.type) {
    case 'horizontal':
    case 'vertical':
    case 'length':
      return seg(c.seg);
    case 'radius':
      return seg(c.seg) && isArc(bulges, c.seg) && c.value > 0;
    case 'parallel':
    case 'perpendicular':
    case 'equal':
    case 'angle':
      return seg(c.a) && seg(c.b) && c.a !== c.b;
    case 'tangent':
      return seg(c.a) && seg(c.b) && adjacentSegments(c.a, c.b, n, closed) && (isArc(bulges, c.a) || isArc(bulges, c.b));
    case 'concentric':
      return seg(c.a) && seg(c.b) && c.a !== c.b && isArc(bulges, c.a) && isArc(bulges, c.b);
    case 'fix':
    case 'coord':
      return pt(c.point);
    case 'midpoint':
    case 'onLine': {
      if (!pt(c.point) || !seg(c.seg)) return false;
      const [a, b] = segEnds(c.seg, n);
      return c.point !== a && c.point !== b;
    }
    case 'coincident':
      return pt(c.p) && pt(c.q) && c.p !== c.q;
    case 'symmetric': {
      if (!pt(c.p) || !pt(c.q) || c.p === c.q || !seg(c.seg)) return false;
      const [a, b] = segEnds(c.seg, n);
      return ![a, b].includes(c.p) || ![a, b].includes(c.q);
    }
  }
}

/** Angle from segment a to segment b (counter-clockwise, radians, −π…π). */
export function segmentAngle(points: Vec2[], a: number, b: number): number {
  const n = points.length;
  const [a0, a1] = segEnds(a, n);
  const [b0, b1] = segEnds(b, n);
  const ax = points[a1].x - points[a0].x;
  const ay = points[a1].y - points[a0].y;
  const bx = points[b1].x - points[b0].x;
  const by = points[b1].y - points[b0].y;
  return Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
}

/** Radius of an arc segment (0 for straight ones). */
export function segmentRadius(points: Vec2[], bulges: number[], seg: number): number {
  const b = Math.abs(bulges[seg] ?? 0);
  if (b < 1e-9) return 0;
  return (segmentLength(points, seg) * (1 + b * b)) / (4 * b);
}

/** Constraints that a freshly drawn chain obviously wants: near-horizontal and near-vertical segments. */
export function autoConstraints(points: Vec2[], closed: boolean, existing: SketchConstraint[] = [], toleranceDeg = 1): SketchConstraint[] {
  const n = points.length;
  const out: SketchConstraint[] = [];
  const tol = Math.tan((toleranceDeg * Math.PI) / 180);
  const has = (seg: number) => existing.some((c) => 'seg' in c && c.seg === seg && (c.type === 'horizontal' || c.type === 'vertical'));
  for (let s = 0; s < segmentCount(n, closed); s++) {
    if (has(s)) continue;
    const [a, b] = segEnds(s, n);
    const dx = points[b].x - points[a].x;
    const dy = points[b].y - points[a].y;
    if (Math.hypot(dx, dy) < 1e-9) continue;
    if (Math.abs(dy) <= tol * Math.abs(dx)) out.push({ type: 'horizontal', seg: s });
    else if (Math.abs(dx) <= tol * Math.abs(dy)) out.push({ type: 'vertical', seg: s });
  }
  return out;
}

/** Length of segment `seg` (chord for arcs). */
export function segmentLength(points: Vec2[], seg: number): number {
  const n = points.length;
  const [a, b] = segEnds(seg, n);
  return Math.hypot(points[b].x - points[a].x, points[b].y - points[a].y);
}
