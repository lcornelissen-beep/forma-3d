import type { Vec2 } from './model';

/**
 * Geometric constraints for polyline sketches (like SolidWorks sketch relations) and a small solver.
 * Segments are numbered from the point they start at: segment i runs from points[i] to points[i + 1]
 * (the last one of a closed chain back to points[0]).
 */
export type SketchConstraint =
  | { type: 'horizontal' | 'vertical'; seg: number }
  | { type: 'length'; seg: number; value: number }
  | { type: 'parallel' | 'perpendicular' | 'equal'; a: number; b: number }
  | { type: 'fix'; point: number; at: Vec2 };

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
function residuals(x: Float64Array, n: number, cs: SketchConstraint[]): number[] {
  const P = (i: number) => [x[2 * i], x[2 * i + 1]] as const;
  const D = (seg: number) => {
    const [a, b] = segEnds(seg, n);
    const [ax, ay] = P(a);
    const [bx, by] = P(b);
    return [bx - ax, by - ay] as const;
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

function jacobian(x: Float64Array, n: number, cs: SketchConstraint[], free: number[]): number[][] {
  const r0 = residuals(x, n, cs);
  const J = r0.map(() => new Array<number>(free.length).fill(0));
  const h = 1e-7;
  free.forEach((v, j) => {
    const keep = x[v];
    x[v] = keep + h;
    const rp = residuals(x, n, cs);
    x[v] = keep - h;
    const rm = residuals(x, n, cs);
    x[v] = keep;
    for (let i = 0; i < r0.length; i++) J[i][j] = (rp[i] - rm[i]) / (2 * h);
  });
  return J;
}

/**
 * Moves the points as little as possible so that all constraints hold (damped minimum-norm Gauss-Newton).
 * `pinned` points (e.g. the one being dragged) stay where they are, if the constraints allow it.
 */
export function solveSketch(points: Vec2[], closed: boolean, cs: SketchConstraint[], pinned: number[] = []): SolveResult {
  const n = points.length;
  const valid = cs.filter((c) => {
    const segs = segmentCount(n, closed);
    if ('seg' in c) return c.seg >= 0 && c.seg < segs;
    if ('a' in c) return c.a >= 0 && c.a < segs && c.b >= 0 && c.b < segs && c.a !== c.b;
    return c.point >= 0 && c.point < n;
  });
  const x = new Float64Array(points.flatMap((p) => [p.x, p.y]));
  const attempt = (pins: number[]) => {
    const y = Float64Array.from(x);
    const free = [...Array(2 * n).keys()].filter((v) => !pins.includes(v >> 1));
    let r = residuals(y, n, valid);
    for (let it = 0; it < 60 && r.some((v) => Math.abs(v) > 1e-10); it++) {
      const J = jacobian(y, n, valid, free);
      // (J Jᵀ + λ I) z = r, step = −Jᵀ z
      const A = J.map((ri, i) => J.map((rj, j) => ri.reduce((s, v, k) => s + v * rj[k], 0) + (i === j ? 1e-9 : 0)));
      const z = solveLinear(A, r);
      if (!z) {
        // redundant constraints: fall back to a gradient step
        free.forEach((v, k) => (y[v] -= 0.5 * J.reduce((s, row, i) => s + row[k] * r[i], 0)));
      } else free.forEach((v, k) => (y[v] -= J.reduce((s, row, i) => s + row[k] * z[i], 0)));
      r = residuals(y, n, valid);
    }
    return { y, ok: r.every((v) => Math.abs(v) < 1e-7) };
  };
  let res = attempt(pinned);
  if (!res.ok && pinned.length) res = attempt([]);
  const out = Array.from({ length: n }, (_, i) => ({ x: res.y[2 * i], y: res.y[2 * i + 1] }));
  // degrees of freedom: 2 per point minus independent constraint equations (a free sketch can also move as a whole)
  const all = [...Array(2 * n).keys()];
  const J = valid.length ? jacobian(Float64Array.from(res.y), n, valid, all) : [];
  const dof = 2 * n - rank(J);
  return { points: res.ok ? out : points, ok: res.ok, dof };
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
