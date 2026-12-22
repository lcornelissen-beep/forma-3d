import type { OpeningFeature, Vec2, WallFeature } from './model';
import { dist, expandPolyline, offsetPolyline } from './sketch';

export interface Chain {
  points: Vec2[];
  bulges: number[];
}

export interface WallGeometry {
  /** closed outline of the wall body (for closed walls: outer ring) */
  outer: Chain;
  /** inner ring of a closed wall (cut out) */
  inner?: Chain;
}

/** Unit vector pointing to the right of the drawing direction a→b, same convention as offsetPolyline. */
export function rightNormal(a: Vec2, b: Vec2): Vec2 {
  const o = offsetPolyline({ points: [a, b], closed: false }, 1);
  if (!o) return { x: 0, y: 0 };
  return { x: o.points[0].x - a.x, y: o.points[0].y - a.y };
}

function sides(w: WallFeature): { right: number; left: number } {
  const t = w.thickness;
  return w.justify === 'left' ? { right: t, left: 0 } : w.justify === 'right' ? { right: 0, left: t } : { right: t / 2, left: t / 2 };
}

function off(w: WallFeature, d: number): Chain | null {
  const bulges = w.points.map((_, i) => w.bulges?.[i] ?? 0);
  if (Math.abs(d) < 1e-12) return { points: w.points, bulges };
  return offsetPolyline({ points: w.points, closed: w.closed, bulges }, d);
}

/**
 * Wall body from the axis. Open walls: right side + reversed left side form one polygon.
 * Closed walls: an outer and an inner ring ('left' = wall inside the axis, 'right' = outside).
 */
export function wallGeometry(w: WallFeature): WallGeometry | null {
  if (w.points.length < 2 || !(w.thickness > 0)) return null;
  const { right, left } = sides(w);
  if (w.closed) {
    if (w.points.length < 3) return null;
    // for closed chains offsetPolyline: positive = outward
    const outer = off(w, w.justify === 'left' ? 0 : w.justify === 'right' ? w.thickness : w.thickness / 2);
    const inner = off(w, w.justify === 'left' ? -w.thickness : w.justify === 'right' ? 0 : -w.thickness / 2);
    if (!outer || !inner) return null;
    return { outer, inner };
  }
  const r = off(w, right);
  const l = off(w, -left);
  if (!r || !l) return null;
  const n = r.points.length;
  const points = [...r.points, ...[...l.points].reverse()];
  const bulges: number[] = [];
  for (let i = 0; i < n - 1; i++) bulges.push(r.bulges[i] ?? 0);
  bulges.push(0); // end cap
  for (let k = l.points.length - 1; k > 0; k--) bulges.push(-(l.bulges[k - 1] ?? 0));
  bulges.push(0); // start cap
  return { outer: { points, bulges } };
}

export function expandChain(c: Chain): Vec2[] {
  return expandPolyline(c.points, true, c.bulges);
}

/** Plan rectangle cut by an opening (a little deeper than the wall), or null if it does not fit the segment. */
export function openingOutline(w: WallFeature, o: OpeningFeature): Vec2[] | null {
  const n = w.points.length;
  const segs = w.closed ? n : n - 1;
  if (o.segment < 0 || o.segment >= segs) return null;
  const a = w.points[o.segment];
  const b = w.points[(o.segment + 1) % n];
  const bulge = w.bulges?.[o.segment] ?? 0;
  if (Math.abs(bulge) > 1e-9) return null; // openings in curved walls: later
  const len = dist(a, b);
  if (!(o.width > 0) || o.offset - o.width / 2 < -1e-9 || o.offset + o.width / 2 > len + 1e-9) return null;
  const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  const rn = rightNormal(a, b);
  let { right, left } = sides(w);
  if (w.closed && w.justify !== 'center') {
    // closed walls: 'right' is outside and 'left' is inside, whichever way round the room was drawn
    const area = w.points.reduce((sum, p, i) => sum + p.x * w.points[(i + 1) % n].y - w.points[(i + 1) % n].x * p.y, 0);
    const outsideIsRight = area * (u.x * rn.y - u.y * rn.x) < 0;
    const onRight = (w.justify === 'right') === outsideIsRight;
    right = onRight ? w.thickness : 0;
    left = onRight ? 0 : w.thickness;
  }
  const mid = (right - left) / 2; // wall body center relative to the axis, along rn
  const half = (right + left) / 2 + 0.05;
  const c = { x: a.x + u.x * o.offset + rn.x * mid, y: a.y + u.y * o.offset + rn.y * mid };
  const hw = o.width / 2;
  return [
    { x: c.x - u.x * hw - rn.x * half, y: c.y - u.y * hw - rn.y * half },
    { x: c.x + u.x * hw - rn.x * half, y: c.y + u.y * hw - rn.y * half },
    { x: c.x + u.x * hw + rn.x * half, y: c.y + u.y * hw + rn.y * half },
    { x: c.x - u.x * hw + rn.x * half, y: c.y - u.y * hw + rn.y * half },
  ];
}

/** Nearest straight axis segment of a wall to a plan point and the distance along it. */
export function nearestSegment(w: WallFeature, p: Vec2): { segment: number; offset: number; length: number } | null {
  const n = w.points.length;
  const segs = w.closed ? n : n - 1;
  let best: { segment: number; offset: number; length: number; d: number } | null = null;
  for (let i = 0; i < segs; i++) {
    if (Math.abs(w.bulges?.[i] ?? 0) > 1e-9) continue;
    const a = w.points[i];
    const b = w.points[(i + 1) % n];
    const len = dist(a, b);
    if (len < 1e-9) continue;
    const t = Math.max(0, Math.min(len, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / len));
    const q = { x: a.x + ((b.x - a.x) * t) / len, y: a.y + ((b.y - a.y) * t) / len };
    const d = dist(p, q);
    if (!best || d < best.d) best = { segment: i, offset: t, length: len, d };
  }
  return best && { segment: best.segment, offset: best.offset, length: best.length };
}

