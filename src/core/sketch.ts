import { elevationOf, isSketch, type SketchFace, type CircleFeature, type FormaDocument, type PolylineFeature, type RectFeature, type SketchFeature, type Vec2 } from './model';

export type NewSketch = Omit<RectFeature, 'id' | 'name'> | Omit<PolylineFeature, 'id' | 'name'> | Omit<CircleFeature, 'id' | 'name'>;
import { rebuild } from './rebuild';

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
      if (f.cornerRadius) {
        const c = chainOf(f);
        return { points: expandPolyline(c.points, true, c.bulges), closed: true };
      }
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
    case 'polyline': {
      const c = chainOf(f);
      return { points: expandPolyline(c.points, c.closed, c.bulges), closed: c.closed };
    }
  }
}

/** Rect or polyline as a chain of straight/arc segments, with corner radius applied. */
export function chainOf(f: RectFeature | PolylineFeature): { points: Vec2[]; bulges: number[]; closed: boolean } {
  const base =
    f.type === 'rect'
      ? {
          points: [
            { x: f.x, y: f.y },
            { x: f.x + f.w, y: f.y },
            { x: f.x + f.w, y: f.y + f.h },
            { x: f.x, y: f.y + f.h },
          ],
          bulges: [0, 0, 0, 0],
          closed: true,
        }
      : f.smooth
        ? smoothChain(f.points, f.closed)
        : { points: f.points, bulges: f.points.map((_, i) => f.bulges?.[i] ?? 0), closed: f.closed };
  return f.type === 'polyline' && f.smooth ? base : f.cornerRadius && f.cornerRadius > 0 ? { ...roundCorners(base.points, base.bulges, base.closed, f.cornerRadius), closed: base.closed } : base;
}

/**
 * Rounds every corner where two straight segments meet with a tangent arc of radius r.
 * Corners next to an arc, or where the segments are too short, keep the largest radius that fits.
 */
export function roundCorners(points: Vec2[], bulges: number[], closed: boolean, r: number): { points: Vec2[]; bulges: number[] } {
  const n = points.length;
  if (n < 3) return { points, bulges };
  const segLen = (i: number) => dist(points[i], points[(i + 1) % n]);
  const outP: Vec2[] = [];
  const outB: number[] = [];
  // trim distance at every vertex (0 = keep sharp)
  const trim: number[] = points.map((p, i) => {
    if (!closed && (i === 0 || i === n - 1)) return 0;
    const prev = (i - 1 + n) % n;
    if (Math.abs(bulges[prev] ?? 0) > 1e-9 || Math.abs(bulges[i] ?? 0) > 1e-9) return 0;
    const a = points[prev];
    const b = points[(i + 1) % n];
    const u = { x: a.x - p.x, y: a.y - p.y };
    const v = { x: b.x - p.x, y: b.y - p.y };
    const lu = Math.hypot(u.x, u.y);
    const lv = Math.hypot(v.x, v.y);
    if (lu < 1e-9 || lv < 1e-9) return 0;
    const cos = Math.max(-1, Math.min(1, (u.x * v.x + u.y * v.y) / (lu * lv)));
    const inner = Math.acos(cos); // angle between the two segments
    if (inner < 1e-3 || Math.PI - inner < 1e-3) return 0;
    return r / Math.tan(inner / 2);
  });
  // never trim more than half of a segment from each side
  for (let i = 0; i < n; i++) {
    const prev = (i - 1 + n) % n;
    const limit = Math.min(trim[i] ? segLen(prev) / 2 : Infinity, trim[i] ? segLen(i) / 2 : Infinity);
    if (trim[i] > limit) trim[i] = limit;
  }
  for (let i = 0; i < n; i++) {
    const p = points[i];
    if (!trim[i]) {
      outP.push(p);
      outB.push(bulges[i] ?? 0);
      continue;
    }
    const a = points[(i - 1 + n) % n];
    const b = points[(i + 1) % n];
    const toA = { x: a.x - p.x, y: a.y - p.y };
    const toB = { x: b.x - p.x, y: b.y - p.y };
    const la = Math.hypot(toA.x, toA.y);
    const lb = Math.hypot(toB.x, toB.y);
    const p1 = { x: p.x + (toA.x / la) * trim[i], y: p.y + (toA.y / la) * trim[i] };
    const p2 = { x: p.x + (toB.x / lb) * trim[i], y: p.y + (toB.y / lb) * trim[i] };
    // turn direction: cross of incoming and outgoing direction
    const din = { x: p.x - a.x, y: p.y - a.y };
    const cross = din.x * toB.y - din.y * toB.x;
    const inner = Math.acos(Math.max(-1, Math.min(1, (toA.x * toB.x + toA.y * toB.y) / (la * lb))));
    const sweep = Math.PI - inner;
    outP.push(p1, p2);
    outB.push(Math.sign(cross) * Math.tan(sweep / 4), bulges[i] ?? 0);
  }
  return { points: outP, bulges: outB };
}

export type SnapKind = 'end' | 'mid' | 'center';
export interface SnapPoint {
  p: Vec2;
  kind: SnapKind;
  /** world Y of the point */
  elevation: number;
  /** set for points of sketches on a side face (p is then in face coordinates) */
  face?: SketchFace;
}

/** All points the cursor can snap to: endpoints, edge midpoints, circle centers and quadrants. */
export function snapPoints(doc: FormaDocument): SnapPoint[] {
  const out: SnapPoint[] = [];
  let face: SketchFace | undefined;
  const push = (p: Vec2, kind: SnapKind, elevation: number) => out.push({ p, kind, elevation, ...(face ? { face } : {}) });
  for (const f of doc.features) {
    face = undefined;
    if (f.type === 'wall') {
      // wall axis points on the floor, so walls can continue from each other
      const e = f.elevation ?? 0;
      f.points.forEach((p) => push(p, 'end', e));
      continue;
    }
    if (!isSketch(f)) continue;
    face = f.face;
    const e = elevationOf(f);
    if (f.type === 'circle') {
      push({ x: f.cx, y: f.cy }, 'center', e);
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) push({ x: f.cx + dx * f.r, y: f.cy + dy * f.r }, 'end', e);
      continue;
    }
    if (f.type === 'polyline') {
      f.points.forEach((p) => push(p, 'end', e));
      const segs = f.closed ? f.points.length : f.points.length - 1;
      for (let i = 0; i < segs; i++) push(segmentMid(f.points[i], f.points[(i + 1) % f.points.length], f.bulges?.[i] ?? 0), 'mid', e);
      continue;
    }
    const { points } = outlineOf(f);
    points.forEach((p) => push(p, 'end', e));
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, 'mid', e);
    }
  }
  // corners and edge midpoints of the top faces of solids, so sketches can be stacked precisely
  face = undefined;
  for (const solid of rebuild(doc).solids) {
    const f = doc.features.find((x) => x.id === solid.profileId);
    if (isSketch(f) && f.face) continue;
    if (f?.type === 'circle') {
      push({ x: f.cx, y: f.cy }, 'center', solid.y1);
      continue;
    }
    if (f?.type === 'polyline') {
      f.points.forEach((p) => push(p, 'end', solid.y1));
      continue;
    }
    solid.outline.forEach((p, i) => {
      const q = solid.outline[(i + 1) % solid.outline.length];
      push(p, 'end', solid.y1);
      push({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, 'mid', solid.y1);
    });
  }
  return out;
}

// ---------- offset ----------

interface OffSeg {
  a: Vec2;
  b: Vec2;
  bulge: number;
}

function arcCenter(a: Vec2, b: Vec2, bulge: number): Vec2 {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const c = Math.hypot(dx, dy);
  const k = (c / 2) * ((1 - bulge * bulge) / (2 * bulge));
  return { x: (a.x + b.x) / 2 - (dy / c) * k, y: (a.y + b.y) / 2 + (dx / c) * k };
}

/** Offsets one segment to its right-hand side by d (negative = left). Null if an arc would vanish. */
function offsetSegment(a: Vec2, b: Vec2, bulge: number, d: number): OffSeg | null {
  if (Math.abs(bulge) < 1e-9) {
    const l = dist(a, b);
    const n = { x: (b.y - a.y) / l, y: -(b.x - a.x) / l };
    return { a: { x: a.x + n.x * d, y: a.y + n.y * d }, b: { x: b.x + n.x * d, y: b.y + n.y * d }, bulge: 0 };
  }
  const c = arcCenter(a, b, bulge);
  const r = dist(a, c);
  // counter-clockwise arcs have their center on the left → right side is outside
  const r2 = bulge > 0 ? r + d : r - d;
  if (r2 <= 1e-6) return null;
  const s = r2 / r;
  return { a: { x: c.x + (a.x - c.x) * s, y: c.y + (a.y - c.y) * s }, b: { x: c.x + (b.x - c.x) * s, y: c.y + (b.y - c.y) * s }, bulge };
}

function lineIntersection(p: OffSeg, q: OffSeg): Vec2 | null {
  const r = { x: p.b.x - p.a.x, y: p.b.y - p.a.y };
  const s = { x: q.b.x - q.a.x, y: q.b.y - q.a.y };
  const den = r.x * s.y - r.y * s.x;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((q.a.x - p.a.x) * s.y - (q.a.y - p.a.y) * s.x) / den;
  return { x: p.a.x + r.x * t, y: p.a.y + r.y * t };
}

/** Join between the end of `prev` and the start of `next`: one shared point or two points with a straight connector. */
function join(prev: OffSeg, next: OffSeg): Vec2[] {
  if (dist(prev.b, next.a) < 1e-9) return [next.a];
  if (prev.bulge === 0 && next.bulge === 0) {
    const x = lineIntersection(prev, next);
    if (x) return [x];
  }
  return [prev.b, next.a];
}

/**
 * Offsets a polyline. For closed shapes positive d goes outward, for open ones to the right.
 * Straight corners are mitred, arcs keep their center (concentric).
 */
export function offsetPolyline(f: Pick<PolylineFeature, 'points' | 'closed' | 'bulges'>, d: number): { points: Vec2[]; bulges: number[] } | null {
  const pts = f.points;
  const n = pts.length;
  const segCount = f.closed ? n : n - 1;
  if (segCount < 1) return null;
  const side = f.closed && signedArea(pts) < 0 ? -1 : 1;
  const segs: OffSeg[] = [];
  for (let i = 0; i < segCount; i++) {
    const s = offsetSegment(pts[i], pts[(i + 1) % n], f.bulges?.[i] ?? 0, d * side);
    if (!s) return null;
    segs.push(s);
  }
  const points: Vec2[] = [];
  const bulges: number[] = [];
  if (f.closed) {
    for (let i = 0; i < segCount; i++) {
      const j = join(segs[(i - 1 + segCount) % segCount], segs[i]);
      if (j.length === 2) {
        points.push(j[0]);
        bulges.push(0);
      }
      points.push(j[j.length - 1]);
      bulges.push(segs[i].bulge);
    }
  } else {
    points.push(segs[0].a);
    bulges.push(segs[0].bulge);
    for (let i = 1; i < segCount; i++) {
      const j = join(segs[i - 1], segs[i]);
      if (j.length === 2) {
        points.push(j[0]);
        bulges.push(0);
      }
      points.push(j[j.length - 1]);
      bulges.push(segs[i].bulge);
    }
    points.push(segs[segCount - 1].b);
  }
  return { points, bulges };
}

/** New sketch (without id/name) offset from f by d. Positive = outward / to the right. */
export function offsetSketch(f: SketchFeature, d: number): NewSketch | null {
  const e = f.face ? { face: f.face } : f.elevation ? { elevation: f.elevation } : {};
  if (f.type === 'rect') {
    const w = f.w + 2 * d;
    const h = f.h + 2 * d;
    return w > 1e-6 && h > 1e-6 ? { type: 'rect', x: f.x - d, y: f.y - d, w, h, ...e } : null;
  }
  if (f.type === 'circle') return f.r + d > 1e-6 ? { type: 'circle', cx: f.cx, cy: f.cy, r: f.r + d, ...e } : null;
  const o = offsetPolyline(f, d);
  if (!o) return null;
  const hasArc = o.bulges.some((b) => Math.abs(b) > 1e-9);
  return { type: 'polyline', points: o.points, closed: f.closed, ...(hasArc ? { bulges: o.bulges } : {}), ...e };
}

/** Closest segment of a sketch outline to p, with the offset direction there (outward / right-hand). */
export function offsetFrame(f: SketchFeature, p: Vec2): { anchor: Vec2; normal: Vec2 } {
  const { points, closed } = outlineOf(f);
  const side = closed && signedArea(points) < 0 ? -1 : 1;
  let best = { d: Infinity, anchor: p, normal: { x: 1, y: 0 } };
  const segs = closed ? points.length : points.length - 1;
  for (let i = 0; i < segs; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
    const q = { x: a.x + dx * t, y: a.y + dy * t };
    const d = dist(p, q);
    if (d < best.d) {
      const l = Math.sqrt(l2);
      best = { d, anchor: q, normal: { x: (dy / l) * side, y: (-dx / l) * side } };
    }
  }
  return { anchor: best.anchor, normal: best.normal };
}

/** Points per span of a spline (enough for smooth display and a faithful kernel polygon). */
export const SPLINE_STEPS = 12;

/** Centripetal Catmull-Rom curve through the points, sampled as a straight-segment chain. */
export function smoothChain(points: Vec2[], closed: boolean): { points: Vec2[]; bulges: number[]; closed: boolean } {
  const n = points.length;
  if (n < 3) return { points, bulges: points.map(() => 0), closed };
  const at = (i: number) => (closed ? points[(i + n) % n] : points[Math.max(0, Math.min(n - 1, i))]);
  const out: Vec2[] = [];
  const spans = closed ? n : n - 1;
  for (let i = 0; i < spans; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const steps = i === spans - 1 && !closed ? SPLINE_STEPS + 1 : SPLINE_STEPS;
    for (let k = 0; k < steps; k++) out.push(catmullRom(p0, p1, p2, p3, k / SPLINE_STEPS));
  }
  return { points: out, bulges: out.map(() => 0), closed };
}

function catmullRom(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, u: number): Vec2 {
  const d = (a: Vec2, b: Vec2) => Math.max(1e-6, Math.sqrt(Math.hypot(b.x - a.x, b.y - a.y)));
  const t0 = 0;
  const t1 = t0 + d(p0, p1);
  const t2 = t1 + d(p1, p2);
  const t3 = t2 + d(p2, p3);
  const t = t1 + (t2 - t1) * u;
  const lerp = (a: Vec2, b: Vec2, ta: number, tb: number) => {
    const k = tb - ta < 1e-9 ? 0 : (t - ta) / (tb - ta);
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
  };
  const a1 = lerp(p0, p1, t0, t1);
  const a2 = lerp(p1, p2, t1, t2);
  const a3 = lerp(p2, p3, t2, t3);
  const b1 = lerp(a1, a2, t0, t2);
  const b2 = lerp(a2, a3, t1, t3);
  return lerp(b1, b2, t1, t2);
}

/** Number of points an ellipse is sampled with (display, plain geometry). */
export const ELLIPSE_POINTS = 72;

/** Points on an ellipse, starting at the end of the rx axis, counter-clockwise. */
export function ellipsePoints(e: { cx: number; cy: number; rx: number; ry: number; rot: number }, n = ELLIPSE_POINTS): Vec2[] {
  const [c, s] = [Math.cos(e.rot), Math.sin(e.rot)];
  return Array.from({ length: n }, (_, i) => {
    const t = (2 * Math.PI * i) / n;
    const x = e.rx * Math.cos(t);
    const y = e.ry * Math.sin(t);
    return { x: e.cx + x * c - y * s, y: e.cy + x * s + y * c };
  });
}

/**
 * The exact ellipse of a polyline, if its points still are the sampled ellipse (possibly moved as a whole:
 * the centre then follows). Otherwise null (the points were edited one by one).
 */
export function ellipseOf(f: { ellipse?: { cx: number; cy: number; rx: number; ry: number; rot: number }; points: Vec2[] }) {
  const e = f.ellipse;
  if (!e || f.points.length !== ELLIPSE_POINTS) return null;
  const ref = ellipsePoints(e);
  const dx = f.points[0].x - ref[0].x;
  const dy = f.points[0].y - ref[0].y;
  const tol = 1e-7 + Math.max(e.rx, e.ry) * 1e-6;
  for (let i = 0; i < ELLIPSE_POINTS; i++) if (Math.abs(f.points[i].x - ref[i].x - dx) > tol || Math.abs(f.points[i].y - ref[i].y - dy) > tol) return null;
  return { ...e, cx: e.cx + dx, cy: e.cy + dy };
}
