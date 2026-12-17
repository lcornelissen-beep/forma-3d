import type { Vec2 } from './model';
import { dist, signedArea } from './sketch';

/**
 * Loft with a guide curve: intermediate sections between the lower and the upper profile, each scaled
 * about its centre so that it passes through the guide curve at its height (like a vase whose side
 * follows a drawn line). Round profiles become smooth closed curves through the section points; profiles
 * with corners need the same number of corners and keep them.
 */
export interface GuidedSections {
  /** sections from bottom to top, plan points (closed, counter-clockwise, no repeated end point) */
  sections: { pts: Vec2[]; z: number }[];
  /** true: smooth closed curves through the points; false: polygons */
  smooth: boolean;
}

const RESAMPLE = 48;
const STEPS = 10;

/** Largest turn between neighbouring edges of a closed outline (radians). */
function maxTurn(pts: Vec2[]): number {
  let m = 0;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[(i + n - 1) % n];
    const b = pts[i];
    const c = pts[(i + 1) % n];
    const d1 = { x: b.x - a.x, y: b.y - a.y };
    const d2 = { x: c.x - b.x, y: c.y - b.y };
    const l = Math.hypot(d1.x, d1.y) * Math.hypot(d2.x, d2.y);
    if (l < 1e-18) continue;
    m = Math.max(m, Math.acos(Math.max(-1, Math.min(1, (d1.x * d2.x + d1.y * d2.y) / l))));
  }
  return m;
}

function ccw(pts: Vec2[]): Vec2[] {
  const p = pts.length > 1 && dist(pts[0], pts[pts.length - 1]) < 1e-12 ? pts.slice(0, -1) : pts;
  return signedArea(p) < 0 ? [...p].reverse() : p;
}

/** n points spread evenly by arc length around a closed outline, starting at its first point. */
export function resampleClosed(pts: Vec2[], n: number): Vec2[] {
  const segs = pts.map((p, i) => dist(p, pts[(i + 1) % pts.length]));
  const total = segs.reduce((a, b) => a + b, 0);
  const out: Vec2[] = [];
  let i = 0;
  let acc = 0;
  for (let k = 0; k < n; k++) {
    const want = (k / n) * total;
    while (i < pts.length - 1 && acc + segs[i] < want) acc += segs[i++];
    const f = segs[i] > 0 ? (want - acc) / segs[i] : 0;
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    out.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
  }
  return out;
}

const centre = (pts: Vec2[]) => pts.reduce((a, p) => ({ x: a.x + p.x / pts.length, y: a.y + p.y / pts.length }), { x: 0, y: 0 });

/** B turned (start index) so that its points line up best with A's, both measured from their centres. */
function align(a: Vec2[], b: Vec2[]): Vec2[] {
  const ca = centre(a);
  const cb = centre(b);
  let best = 0;
  let bestD = Infinity;
  for (let s = 0; s < b.length; s++) {
    let d = 0;
    for (let i = 0; i < a.length; i++) {
      const q = b[(i + s) % b.length];
      d += Math.hypot(a[i].x - ca.x - (q.x - cb.x), a[i].y - ca.y - (q.y - cb.y));
    }
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return b.map((_, i) => b[(i + best) % b.length]);
}

/** Where the guide is at height z (plan point), from a polyline of (plan point, height). */
export function guideAt(guide: { p: Vec2; h: number }[], z: number): Vec2 | null {
  for (let i = 0; i + 1 < guide.length; i++) {
    const a = guide[i];
    const b = guide[i + 1];
    const lo = Math.min(a.h, b.h);
    const hi = Math.max(a.h, b.h);
    if (z < lo - 1e-7 || z > hi + 1e-7) continue;
    const f = Math.abs(b.h - a.h) < 1e-12 ? 0 : (z - a.h) / (b.h - a.h);
    return { x: a.p.x + (b.p.x - a.p.x) * f, y: a.p.y + (b.p.y - a.p.y) * f };
  }
  return null;
}

/** Distance from c to the outline along the direction to g (nearest crossing in front). */
function reach(pts: Vec2[], c: Vec2, g: Vec2): number {
  const dx = g.x - c.x;
  const dy = g.y - c.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-12) return 0;
  const ux = dx / len;
  const uy = dy / len;
  let best = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const den = ux * ey - uy * ex;
    if (Math.abs(den) < 1e-15) continue;
    const t = ((a.x - c.x) * ey - (a.y - c.y) * ex) / den;
    const s = ((a.x - c.x) * uy - (a.y - c.y) * ux) / den;
    if (t > 1e-12 && s >= -1e-9 && s <= 1 + 1e-9) best = Math.min(best, t);
  }
  return Number.isFinite(best) ? best : 0;
}

/**
 * Sections of a guided loft. `a`/`b` are the closed outlines (sampled, plan) at heights ea < eb, the guide
 * runs from ea to eb as (plan point, height). Null when the guide does not span the heights or the
 * profiles do not match (corners differ in number).
 */
export function guidedSections(a0: Vec2[], ea: number, b0: Vec2[], eb: number, guide: { p: Vec2; h: number }[]): GuidedSections | null {
  if (guide.length < 2 || !(eb > ea)) return null;
  const hs = guide.map((g) => g.h);
  if (Math.min(...hs) > ea + 1e-4 || Math.max(...hs) < eb - 1e-4) return null;
  const A = ccw(a0);
  const B = ccw(b0);
  if (A.length < 3 || B.length < 3) return null;
  const smooth = maxTurn(A) < 0.6 && maxTurn(B) < 0.6;
  let pa: Vec2[];
  let pb: Vec2[];
  if (smooth) {
    pa = resampleClosed(A, RESAMPLE);
    pb = align(pa, resampleClosed(B, RESAMPLE));
  } else {
    if (A.length !== B.length) return null;
    pa = A;
    pb = align(A, B);
  }
  const clampZ = (z: number) => Math.max(Math.min(...hs), Math.min(Math.max(...hs), z));
  const scaleAt = (pts: Vec2[], z: number) => {
    const g = guideAt(guide, clampZ(z));
    const c = centre(pts);
    if (!g) return 1;
    const r = reach(pts, c, g);
    return r > 1e-12 ? Math.hypot(g.x - c.x, g.y - c.y) / r : 1;
  };
  const s0 = scaleAt(pa, ea);
  const s1 = scaleAt(pb, eb);
  const sections: GuidedSections['sections'] = [];
  for (let k = 0; k <= STEPS; k++) {
    const t = k / STEPS;
    const z = ea + (eb - ea) * t;
    const blend = pa.map((p, i) => ({ x: p.x + (pb[i].x - p.x) * t, y: p.y + (pb[i].y - p.y) * t }));
    // the ends stay the drawn profiles; in between the guide sets the size (relative to its ends)
    const s = k === 0 || k === STEPS ? 1 : scaleAt(blend, z) / (s0 + (s1 - s0) * t);
    if (!(s > 0.01 && s < 100)) return null;
    const c = centre(blend);
    sections.push({ z, pts: blend.map((p) => ({ x: c.x + (p.x - c.x) * s, y: c.y + (p.y - c.y) * s })) });
  }
  return { sections, smooth };
}
