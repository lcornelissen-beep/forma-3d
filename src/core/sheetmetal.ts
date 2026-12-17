import type { SheetFlange, SheetSpec, Vec2 } from './model';
import type { SideProfile } from './arch';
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

/** A straight piece of the middle line and where it lies in the flat blank. */
export interface SheetPiece {
  a: Vec2;
  b: Vec2;
  s0: number;
  s1: number;
}

export interface SheetSection {
  /** closed outline of the bent section (points + bulges, one per segment, the last closes it) */
  points: Vec2[];
  bulges: number[];
  flatLength: number;
  bends: SheetBend[];
  /** middle line with its bend arcs */
  mid: { points: Vec2[]; bulges: number[] };
  /** straight pieces (between the bend zones) */
  pieces: SheetPiece[];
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
  const pieces: SheetPiece[] = [];
  let at = 0;
  const rp = round.points;
  for (let i = 0; i + 1 < rp.length; i++) {
    const b = round.bulges[i] ?? 0;
    if (Math.abs(b) < 1e-12) {
      const l = dist(rp[i], rp[i + 1]);
      if (l > 1e-9) pieces.push({ a: rp[i], b: rp[i + 1], s0: at, s1: at + l });
      at += l;
      continue;
    }
    const angle = 4 * Math.atan(Math.abs(b));
    const k = s.k ?? dinK(r, t);
    const allowance = angle * (r + k * t);
    bends.push({ angle, dir: (Math.sign(b) * side) as 1 | -1, at: at + allowance / 2, allowance, k });
    at += allowance;
  }
  return { points, bulges, flatLength: at, bends, mid: { points: round.points, bulges: round.bulges }, pieces };
}

/** Sheet data kept on the body (what the flat pattern needs). */
export type SheetData = SheetSpec & { flatLength: number; bends: SheetBend[]; mid: SheetSection['mid']; pieces: SheetPiece[] };

const leftOf = (d: Vec2): Vec2 => ({ x: -d.y, y: d.x });

/**
 * Where a plan point near the sheet lies in the flat blank: `s` along the blank, `d` its distance from
 * the middle line. Points in a bend zone are spread over the bend allowance. Null when it is not near.
 */
export function unfoldPoint(sh: SheetData, p: Vec2): { s: number; d: number } | null {
  const { points: rp, bulges } = sh.mid;
  const k = sh.k;
  let best: { s: number; d: number } | null = null;
  let at = 0;
  let bend = 0;
  for (let i = 0; i + 1 < rp.length; i++) {
    const a = rp[i];
    const b = rp[i + 1];
    const bu = bulges[i] ?? 0;
    let cand: { s: number; d: number; len: number } | null = null;
    if (Math.abs(bu) < 1e-12) {
      const l = dist(a, b);
      if (l < 1e-12) continue;
      const dx = (b.x - a.x) / l;
      const dy = (b.y - a.y) / l;
      const t = (p.x - a.x) * dx + (p.y - a.y) * dy;
      const d = Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx);
      cand = t >= -1e-6 && t <= l + 1e-6 ? { s: at + Math.max(0, Math.min(l, t)), d, len: l } : { s: 0, d: Infinity, len: l };
    } else {
      const theta = 4 * Math.atan(bu);
      const c = dist(a, b);
      const R = c / (2 * Math.sin(Math.abs(theta) / 2));
      const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const n = leftOf({ x: (b.x - a.x) / c, y: (b.y - a.y) / c });
      const h = (c / 2) * ((1 - bu * bu) / (2 * bu));
      const ctr = { x: m.x + n.x * h, y: m.y + n.y * h };
      const ang = (q: Vec2) => Math.atan2(q.y - ctr.y, q.x - ctr.x);
      let sweep = ang(p) - ang(a);
      // into the arc's own turning direction, 0 … |θ|
      sweep = theta > 0 ? ((sweep % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) : ((-sweep % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      const allowance = sh.bends[bend]?.allowance ?? Math.abs(theta) * R;
      bend++;
      const inside = sweep <= Math.abs(theta) + 1e-6;
      cand = inside ? { s: at + (sweep / Math.abs(theta)) * allowance, d: Math.abs(dist(p, ctr) - R), len: allowance } : { s: 0, d: Infinity, len: allowance };
      void k;
    }
    if (cand.d < (best?.d ?? Infinity)) best = { s: cand.s, d: cand.d };
    at += cand.len;
  }
  return best && best.d <= sh.thickness * 0.75 + 1e-6 ? best : null;
}

/**
 * Bend direction of a flange: away from the inside of the profile (its middle line's centre, like the
 * brim of a hat channel); for a flat sheet away from the material. `flip` turns it round.
 */
export function flangeDir(sh: SheetSpec, piece: SheetPiece, fl: SheetFlange, mid?: Vec2[]): Vec2 {
  const l = dist(piece.a, piece.b);
  const d = { x: (piece.b.x - piece.a.x) / l, y: (piece.b.y - piece.a.y) / l };
  const n = leftOf(d);
  // the material lies right of the line (left when flipped)
  let out = sh.flip ? -1 : 1;
  if (mid && mid.length > 2) {
    const c = mid.reduce((a, p) => ({ x: a.x + p.x / mid.length, y: a.y + p.y / mid.length }), { x: 0, y: 0 });
    const side = (c.x - piece.a.x) * n.x + (c.y - piece.a.y) * n.y;
    if (Math.abs(side) > 1e-6) out = side > 0 ? -1 : 1;
  }
  if (fl.flip) out = -out;
  return { x: n.x * out, y: n.y * out };
}

/** Straight part of a flange (outside length minus bend radius and thickness). */
export const flangeStraight = (sh: SheetSpec, fl: SheetFlange) => fl.length - sh.radius - sh.thickness;

/**
 * Cross section of an edge flange, swept along its straight piece: a quarter ring (inner radius r) off
 * the top or bottom edge, then the straight flange. It reaches 0.5 mm into the sheet so the union is clean.
 */
export function flangeProfile(sh: SheetSpec, piece: SheetPiece, fl: SheetFlange, y0: number, y1: number, mid?: Vec2[]): SideProfile | null {
  const t = sh.thickness;
  const r = sh.radius;
  const straight = flangeStraight(sh, fl);
  if (!(straight > 1e-6)) return null;
  const u = flangeDir(sh, piece, fl, mid);
  const l = dist(piece.a, piece.b);
  const d = { x: (piece.b.x - piece.a.x) / l, y: (piece.b.y - piece.a.y) / l };
  // the sweep runs along sideW(u) = (−u.y, u.x): start at whichever end makes that the piece direction
  const forward = Math.abs(-u.y - d.x) + Math.abs(u.x - d.y) < 1e-6;
  const origin = forward ? piece.a : piece.b;
  const sgn = fl.edge === 'top' ? 1 : -1;
  const y = fl.edge === 'top' ? y1 : y0;
  const cx = t / 2 + r;
  const N = 12;
  const pts: Vec2[] = [{ x: -t / 2, y: y - sgn * 0.0005 }, { x: t / 2, y: y - sgn * 0.0005 }];
  for (let i = 0; i <= N; i++) {
    const a = Math.PI - (i / N) * (Math.PI / 2);
    pts.push({ x: cx + r * Math.cos(a), y: y + sgn * r * Math.sin(a) });
  }
  pts.push({ x: cx + straight, y: y + sgn * r }, { x: cx + straight, y: y + sgn * (r + t) });
  for (let i = 0; i <= N; i++) {
    const a = Math.PI / 2 + (i / N) * (Math.PI / 2);
    pts.push({ x: cx + (r + t) * Math.cos(a), y: y + sgn * (r + t) * Math.sin(a) });
  }
  // bottom flanges run the other way round: keep the outline counter-clockwise
  return { origin, u, length: l, points: sgn > 0 ? pts : [...pts].reverse() };
}
