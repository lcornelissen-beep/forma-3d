import type { FormaDocument, SketchFeature, Vec2 } from './model';

export const CIRCLE_SEGMENTS = 96;

export function dist(a: Vec2, b: Vec2) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Signed area (shoelace). Positive = counter-clockwise in plan coordinates. */
export function signedArea(pts: Vec2[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

/** Length of a polyline including arc segments. */
export function polylineLength(pts: Vec2[], closed: boolean, bulges: number[] = []): number {
  let l = 0;
  const segs = closed && pts.length > 2 ? pts.length : pts.length - 1;
  for (let i = 0; i < segs; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const bulge = bulges[i] ?? 0;
    const c = dist(a, b);
    if (Math.abs(bulge) < 1e-9) l += c;
    else {
      const theta = 4 * Math.atan(Math.abs(bulge));
      l += (c / (2 * Math.sin(theta / 2))) * theta;
    }
  }
  return l;
}

/** Points along an arc segment from a to b (excluding a, including b). */
export function arcPoints(a: Vec2, b: Vec2, bulge: number, perFullCircle = 72): Vec2[] {
  if (Math.abs(bulge) < 1e-9) return [b];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const c = Math.hypot(dx, dy);
  if (c < 1e-12) return [b];
  const theta = 4 * Math.atan(bulge);
  const k = (c / 2) * ((1 - bulge * bulge) / (2 * bulge));
  const center = { x: (a.x + b.x) / 2 - (dy / c) * k, y: (a.y + b.y) / 2 + (dx / c) * k };
  const r = Math.hypot(a.x - center.x, a.y - center.y);
  const sa = Math.atan2(a.y - center.y, a.x - center.x);
  const n = Math.max(4, Math.ceil((Math.abs(theta) / (Math.PI * 2)) * perFullCircle));
  const out: Vec2[] = [];
  for (let i = 1; i < n; i++) {
    const t = sa + (theta * i) / n;
    out.push({ x: center.x + r * Math.cos(t), y: center.y + r * Math.sin(t) });
  }
  out.push(b);
  return out;
}

/** Midpoint of a (possibly curved) segment. */
export function segmentMid(a: Vec2, b: Vec2, bulge: number): Vec2 {
  const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  if (Math.abs(bulge) < 1e-9) return m;
  const c = dist(a, b);
  const sagitta = (bulge * c) / 2;
  // positive bulge = counter-clockwise = arc lies to the right of a→b
  return { x: m.x + ((b.y - a.y) / c) * sagitta, y: m.y - ((b.x - a.x) / c) * sagitta };
}

function rotate(v: Vec2, ang: number): Vec2 {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
}

/** Unit direction in which a segment leaves its end point (tangent at b). */
export function endTangent(a: Vec2, b: Vec2, bulge: number): Vec2 {
  const c = dist(a, b) || 1;
  const chord = { x: (b.x - a.x) / c, y: (b.y - a.y) / c };
  return rotate(chord, 2 * Math.atan(bulge));
}

/**
 * Bulge of an arc from `a` to `q` that continues tangentially from direction `dir`.
 * Without a direction a quarter circle turning left is used.
 */
export function tangentBulge(dir: Vec2 | null, a: Vec2, q: Vec2): number {
  const c = dist(a, q);
  if (c < 1e-9) return 0;
  if (!dir) return Math.tan(Math.PI / 8);
  const u = { x: (q.x - a.x) / c, y: (q.y - a.y) / c };
  let alpha = Math.atan2(dir.x * u.y - dir.y * u.x, dir.x * u.x + dir.y * u.y);
  const lim = (179 / 180) * Math.PI;
  alpha = Math.max(-lim, Math.min(lim, alpha));
  const b = Math.tan(alpha / 2);
  return Math.abs(b) < 1e-6 ? 0 : b;
}

/** Expands a polyline with bulges into straight points for display and extrusion. */
export function expandPolyline(points: Vec2[], closed: boolean, bulges: number[] = []): Vec2[] {
  if (!points.length) return [];
  const out: Vec2[] = [points[0]];
  const segs = closed ? points.length : points.length - 1;
  for (let i = 0; i < segs; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    out.push(...arcPoints(a, b, bulges[i] ?? 0));
  }
  if (closed) out.pop(); // last equals first
  return out;
}

function segmentsIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const o = (p: Vec2, q: Vec2, r: Vec2) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = o(c, d, a);
  const d2 = o(c, d, b);
  const d3 = o(a, b, c);
  const d4 = o(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** True if no two non-adjacent edges of the closed polygon cross. */
export function isSimplePolygon(pts: Vec2[]): boolean {
  const n = pts.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    for (let j = i + 1; j < n; j++) {
      if (Math.abs(i - j) <= 1 || (i === 0 && j === n - 1)) continue;
      if (segmentsIntersect(a, b, pts[j], pts[(j + 1) % n])) return false;
    }
  }
  return true;
}

/** Outline of a sketch in plan coordinates (circles are tessellated). */
export function outlineOf(f: SketchFeature): { points: Vec2[]; closed: boolean } {
  switch (f.type) {
    case 'rect':
      return {
        points: [
          { x: f.x, y: f.y },
          { x: f.x + f.w, y: f.y },
          { x: f.x + f.w, y: f.y + f.h },
          { x: f.x, y: f.y + f.h },
        ],
        closed: true,
      };
    case 'circle':
      return {
        points: Array.from({ length: CIRCLE_SEGMENTS }, (_, i) => {
          const t = (i / CIRCLE_SEGMENTS) * Math.PI * 2;
          return { x: f.cx + f.r * Math.cos(t), y: f.cy + f.r * Math.sin(t) };
        }),
        closed: true,
      };
    case 'polyline':
      return { points: expandPolyline(f.points, f.closed, f.bulges), closed: f.closed };
  }
}

export type SnapKind = 'end' | 'mid' | 'center';
export interface SnapPoint {
  p: Vec2;
  kind: SnapKind;
}

/** All points the cursor can snap to: endpoints, edge midpoints, circle centers and quadrants. */
export function snapPoints(doc: FormaDocument): SnapPoint[] {
  const out: SnapPoint[] = [];
  for (const f of doc.features) {
    if (f.type === 'pushpull') continue;
    if (f.type === 'circle') {
      out.push({ p: { x: f.cx, y: f.cy }, kind: 'center' });
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) out.push({ p: { x: f.cx + dx * f.r, y: f.cy + dy * f.r }, kind: 'end' });
      continue;
    }
    if (f.type === 'polyline') {
      f.points.forEach((p) => out.push({ p, kind: 'end' }));
      const segs = f.closed ? f.points.length : f.points.length - 1;
      for (let i = 0; i < segs; i++) {
        out.push({ p: segmentMid(f.points[i], f.points[(i + 1) % f.points.length], f.bulges?.[i] ?? 0), kind: 'mid' });
      }
      continue;
    }
    const { points } = outlineOf(f);
    points.forEach((p) => out.push({ p, kind: 'end' }));
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      out.push({ p: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, kind: 'mid' });
    }
  }
  return out;
}
