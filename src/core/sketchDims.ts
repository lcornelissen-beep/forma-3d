import type { CircleFeature, FormaDocument, PolylineFeature, RectFeature, SketchFace, Vec2 } from './model';
import { findFeature, isSketch, updateFeature } from './model';
import type { DimRef } from './dimensions';

/**
 * Dimensions placed on a sketch like the SolidWorks Smart Dimension: they stay on the sketch, are drawn with
 * extension lines, a dimension line and arrows beside the geometry, and drive it (typing a value changes the
 * sketch). All values in sketch coordinates (plan x / y, or along a side face), metres.
 */
export type SketchDim =
  /** length of an edge: rect edges 0 top (y min), 1 right, 2 bottom, 3 left; polyline segment index */
  | { kind: 'len'; seg: number; off: number }
  /** diameter of a circle */
  | { kind: 'dia'; off: number }
  /** distance along x or y from a sketch point (rect corner, circle centre, polyline point) to a fixed line x = to / y = to (a body edge or a point of another sketch) */
  | { kind: 'dist'; axis: 'x' | 'y'; pt: number; to: number; off: number };

export type DimSketch = RectFeature | CircleFeature | PolylineFeature;

/** Drawn form of a dimension: measured points a, b; the dimension line runs parallel to a→b, `off` along n. */
export interface DimShape {
  a: Vec2;
  b: Vec2;
  n: Vec2;
  off: number;
  value: number;
  ref: DimRef;
  prefix?: string;
  /** diameter: a leader through the centre instead of extension lines */
  leader?: boolean;
}

export function dimSketch(doc: FormaDocument, id: string): DimSketch | null {
  const f = findFeature(doc, id);
  return isSketch(f) && (f.type === 'rect' || f.type === 'circle' || f.type === 'polyline') ? f : null;
}

/** Points a distance can start from. */
export function dimPoints(f: DimSketch): Vec2[] {
  if (f.type === 'rect') return [{ x: f.x, y: f.y }, { x: f.x + f.w, y: f.y }, { x: f.x + f.w, y: f.y + f.h }, { x: f.x, y: f.y + f.h }];
  if (f.type === 'circle') return [{ x: f.cx, y: f.cy }];
  return f.points;
}

/** Straight edges that can carry a length: [a, b] per edge index. */
export function dimEdges(f: DimSketch): ([Vec2, Vec2] | null)[] {
  if (f.type === 'circle') return [];
  const p = dimPoints(f);
  const n = p.length;
  const segs = f.type === 'rect' || f.closed ? n : n - 1;
  return Array.from({ length: segs }, (_, i) => (f.type === 'polyline' && Math.abs(f.bulges?.[i] ?? 0) > 1e-9 ? null : [p[i], p[(i + 1) % n]]));
}

function centre(f: DimSketch): Vec2 {
  if (f.type === 'circle') return { x: f.cx, y: f.cy };
  const p = dimPoints(f);
  return { x: p.reduce((t, q) => t + q.x, 0) / p.length, y: p.reduce((t, q) => t + q.y, 0) / p.length };
}

/** Unit normal of the edge a→b that points away from the sketch's centre. */
export function outward(f: DimSketch, a: Vec2, b: Vec2): Vec2 {
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  let n = { x: -(b.y - a.y) / l, y: (b.x - a.x) / l };
  const c = centre(f);
  const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  if ((m.x - c.x) * n.x + (m.y - c.y) * n.y < 0) n = { x: -n.x, y: -n.y };
  return n;
}

/** Shape of one stored dimension (null if it no longer fits the sketch). */
export function dimShape(f: DimSketch, d: SketchDim): DimShape | null {
  if (d.kind === 'dia') {
    if (f.type !== 'circle') return null;
    const k = Math.SQRT1_2;
    return { a: { x: f.cx - f.r * k, y: f.cy - f.r * k }, b: { x: f.cx + f.r * k, y: f.cy + f.r * k }, n: { x: k, y: k }, off: d.off, value: 2 * f.r, ref: { kind: 'circle-d' }, prefix: 'Ø', leader: true };
  }
  if (d.kind === 'len') {
    const e = dimEdges(f)[d.seg];
    if (!e) return null;
    const [a, b] = e;
    const ref: DimRef = f.type === 'rect' ? { kind: d.seg % 2 === 0 ? 'rect-w' : 'rect-h' } : { kind: 'seg', index: d.seg };
    return { a, b, n: outward(f, a, b), off: d.off, value: Math.hypot(b.x - a.x, b.y - a.y), ref };
  }
  const p = dimPoints(f)[d.pt];
  if (!p) return null;
  const b = d.axis === 'x' ? { x: d.to, y: p.y } : { x: p.x, y: d.to };
  return { a: p, b, n: d.axis === 'x' ? { x: 0, y: 1 } : { x: 1, y: 0 }, off: d.off, value: Math.abs(d.axis === 'x' ? p.x - d.to : p.y - d.to), ref: { kind: 'dist', axis: d.axis, pt: d.pt, to: d.to } };
}

/** Same dimension already on the sketch (same edge, the circle, or the same point and axis)? */
export function sameDim(a: SketchDim, b: SketchDim): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'len' && b.kind === 'len') return a.seg === b.seg;
  if (a.kind === 'dist' && b.kind === 'dist') return a.axis === b.axis && a.pt === b.pt;
  return true;
}

/** Adds (or replaces) a dimension on a sketch. */
export function withSketchDim(doc: FormaDocument, id: string, d: SketchDim): FormaDocument | null {
  const f = dimSketch(doc, id);
  if (!f || !dimShape(f, d)) return null;
  const dims = [...(f.dims ?? []).filter((x) => !sameDim(x, d)), d];
  return updateFeature(doc, id, { dims } as Partial<DimSketch>);
}

/** Moves a whole sketch in its plane (a driving distance dimension). */
export function translateSketch(f: DimSketch, dx: number, dy: number): Partial<DimSketch> {
  if (f.type === 'rect') return { x: f.x + dx, y: f.y + dy };
  if (f.type === 'circle') return { cx: f.cx + dx, cy: f.cy + dy };
  return {
    points: f.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
    ...(f.ellipse ? { ellipse: { ...f.ellipse, cx: f.ellipse.cx + dx, cy: f.ellipse.cy + dy } } : {}),
  };
}

/** Sketch plane of a sketch: a side face, or plan at a height. */
export function dimPlane(f: DimSketch): { face?: SketchFace; elevation: number } {
  return f.face ? { face: f.face, elevation: 0 } : { elevation: f.elevation ?? 0 };
}
