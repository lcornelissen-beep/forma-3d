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

export function polylineLength(pts: Vec2[], closed: boolean): number {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += dist(pts[i - 1], pts[i]);
  if (closed && pts.length > 2) l += dist(pts[pts.length - 1], pts[0]);
  return l;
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
      return { points: f.points, closed: f.closed };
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
    const { points, closed } = outlineOf(f);
    points.forEach((p) => out.push({ p, kind: 'end' }));
    const segs = closed ? points.length : points.length - 1;
    for (let i = 0; i < segs; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      out.push({ p: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, kind: 'mid' });
    }
  }
  return out;
}
