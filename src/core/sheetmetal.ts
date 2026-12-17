import type { SheetSpec, Vec2 } from './model';
import { dist, offsetPolyline, roundCorners } from './sketch';

/**
 * Sheet metal from an open line (the line is one face of the sheet, like a wall's reference line):
 * the bent section as one closed outline with arcs, and the flat pattern (DIN 6935 bend allowance).
 */
export interface SheetBend {
  /** bend angle (radians, 0…π) */
  angle: number;
  /** +1 / −1: bent to one side or the other of the flat blank */
  dir: 1 | -1;
  /** position of the bend line (middle of the bend zone) along the flat blank */
  at: number;
  /** length of the bend zone in the flat blank (bend allowance) */
  allowance: number;
  k: number;
}

export interface SheetSection {
  /** closed outline of the bent section (points + bulges, one per segment, the last closes it) */
  points: Vec2[];
  bulges: number[];
  flatLength: number;
  bends: SheetBend[];
}

/** K-factor after DIN 6935: neutral fibre at r + k·s/2 with k = 0.65 + 0.5·lg(r/s) (r/s < 5), else in the middle. */
export function dinK(r: number, t: number): number {
  if (!(t > 0)) return 0.5;
  const q = r / t;
  if (q >= 5) return 0.5;
  const k = 0.65 + 0.5 * Math.log10(Math.max(q, 0.01));
  return Math.max(0.1, Math.min(0.5, k / 2));
}

/**
 * Bent section of a sheet along an open line. Null when the line is too short for its bends (each
 * straight piece must hold the bend zones at both ends) or the sizes make no sense.
 */
export function sheetSection(line: Vec2[], s: SheetSpec): SheetSection | null {
  const t = s.thickness;
  const r = s.radius;
  if (!(t > 0) || !(r >= 0) || line.length < 2) return null;
  const side = s.flip ? -1 : 1;
  const mid = offsetPolyline({ points: line, closed: false, bulges: line.map(() => 0) }, (side * t) / 2);
  if (!mid) return null;
  const rm = r + t / 2;
  // every corner of the middle line takes rm·tan(θ/2) from both neighbouring pieces
  const pts = mid.points;
  const n = pts.length;
  const trim = pts.map((p, i) => {
    if (i === 0 || i === n - 1) return 0;
    const a = pts[i - 1];
    const b = pts[i + 1];
    const d1 = { x: p.x - a.x, y: p.y - a.y };
    const d2 = { x: b.x - p.x, y: b.y - p.y };
    const l1 = Math.hypot(d1.x, d1.y);
    const l2 = Math.hypot(d2.x, d2.y);
    if (l1 < 1e-12 || l2 < 1e-12) return 0;
    const turn = Math.acos(Math.max(-1, Math.min(1, (d1.x * d2.x + d1.y * d2.y) / (l1 * l2))));
    if (turn < 1e-6) return 0;
    if (Math.PI - turn < 1e-3) return Infinity; // folded back flat: not a bend
    return rm * Math.tan(turn / 2);
  });
  for (let i = 0; i + 1 < n; i++) if (trim[i] + trim[i + 1] > dist(pts[i], pts[i + 1]) + 1e-9) return null;
  const round = roundCorners(pts, pts.map(() => 0), false, rm);
  const A = offsetPolyline({ points: round.points, closed: false, bulges: round.bulges }, t / 2);
  const B = offsetPolyline({ points: round.points, closed: false, bulges: round.bulges }, -t / 2);
  if (!A || !B) return null;
  const points = [...A.points, ...[...B.points].reverse()];
  const bulges = [...A.bulges.slice(0, A.points.length - 1), 0];
  for (let i = B.points.length - 2; i >= 0; i--) bulges.push(-(B.bulges[i] ?? 0));
  bulges.push(0);
  // flat pattern along the middle line: straight pieces plus the bend allowance of every bend
  const bends: SheetBend[] = [];
  let at = 0;
  const rp = round.points;
  for (let i = 0; i + 1 < rp.length; i++) {
    const b = round.bulges[i] ?? 0;
    if (Math.abs(b) < 1e-12) {
      at += dist(rp[i], rp[i + 1]);
      continue;
    }
    const angle = 4 * Math.atan(Math.abs(b));
    const k = s.k ?? dinK(r, t);
    const allowance = angle * (r + k * t);
    bends.push({ angle, dir: (Math.sign(b) * side) as 1 | -1, at: at + allowance / 2, allowance, k });
    at += allowance;
  }
  return { points, bulges, flatLength: at, bends };
}
