import { solveSketch } from './constraints';
import { effectiveConstraints } from './sketchStatus';
import { MIN_SIZE, elevationOf, findFeature, isSketch, pushPullFor, updateFeature, type FormaDocument, type SketchFace, type Vec2 } from './model';
import { dist, outlineOf, polylineLength, segmentMid } from './sketch';
import { dimPoints, dimShape, dimSketch, outward, sameDim, translateSketch, type DimShape, type SketchDim } from './sketchDims';

export type DimRef =
  | { kind: 'rect-w' }
  | { kind: 'rect-h' }
  | { kind: 'circle-r' }
  | { kind: 'circle-d' }
  | { kind: 'seg'; index: number }
  | { kind: 'height' }
  /** distance of a sketch point to a fixed line: typing a value moves the whole sketch */
  | { kind: 'dist'; axis: 'x' | 'y'; pt: number; to: number };

export interface Dimension {
  /** feature whose value changes */
  featureId: string;
  ref: DimRef;
  value: number;
  /** plan position and world height of the label */
  at: Vec2;
  y: number;
  /** sketch on a side face: `at` is in face coordinates, `off` is the distance along the face normal */
  face?: SketchFace;
  off?: number;
  editable: boolean;
  prefix?: string;
  /** drawn like a SolidWorks dimension: extension lines, dimension line beside the edge, arrows */
  line?: DimShape;
  /** placed with the Smart Dimension tool (stays on the sketch), index in the sketch's dims */
  stored?: number;
}

/** Dimensions to show for the selected feature (a sketch or a push/pull and its profile). */
export function dimensionsFor(doc: FormaDocument, selectedId: string): Dimension[] {
  const f = findFeature(doc, selectedId);
  if (!f) return [];
  const sketch = isSketch(f) ? f : 'target' in f ? findFeature(doc, f.target) : undefined;
  if (!isSketch(sketch)) return [];
  const e = elevationOf(sketch);
  const out: Dimension[] = [];
  const placed = sketch.type === 'rect' || sketch.type === 'circle' || sketch.type === 'polyline' ? (sketch.dims ?? []) : [];
  const has = (d: SketchDim) => placed.some((x) => sameDim(x, d));
  const ds = dimSketch(doc, sketch.id);
  if (sketch.type === 'rect') {
    // like SolidWorks: width above the top edge, height beside the right edge
    if (!has({ kind: 'len', seg: 0, off: 0 }) && !has({ kind: 'len', seg: 2, off: 0 })) out.push({ featureId: sketch.id, ref: { kind: 'rect-w' }, value: sketch.w, at: { x: sketch.x + sketch.w / 2, y: sketch.y }, y: e, editable: true, line: dimShape(ds!, { kind: 'len', seg: 0, off: 0 })! });
    if (!has({ kind: 'len', seg: 1, off: 0 }) && !has({ kind: 'len', seg: 3, off: 0 })) out.push({ featureId: sketch.id, ref: { kind: 'rect-h' }, value: sketch.h, at: { x: sketch.x + sketch.w, y: sketch.y + sketch.h / 2 }, y: e, editable: true, line: dimShape(ds!, { kind: 'len', seg: 1, off: 0 })! });
  } else if (sketch.type === 'circle') {
    if (!has({ kind: 'dia', off: 0 })) out.push({ featureId: sketch.id, ref: { kind: 'circle-d' }, value: 2 * sketch.r, at: { x: sketch.cx + sketch.r / 2, y: sketch.cy }, y: e, editable: true, prefix: 'Ø', line: dimShape(ds!, { kind: 'dia', off: 0 })! });
  } else {
    const n = sketch.points.length;
    const segs = sketch.closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const a = sketch.points[i];
      const b = sketch.points[(i + 1) % n];
      const bulge = sketch.bulges?.[i] ?? 0;
      const straight = Math.abs(bulge) < 1e-9;
      if (straight && has({ kind: 'len', seg: i, off: 0 })) continue;
      out.push({
        featureId: sketch.id,
        ref: { kind: 'seg', index: i },
        value: straight ? dist(a, b) : polylineLength([a, b], false, [bulge]),
        at: segmentMid(a, b, bulge),
        y: e,
        editable: straight,
        prefix: straight ? undefined : '⌒',
        ...(straight && ds ? { line: { a, b, n: outward(ds, a, b), off: 0, value: dist(a, b), ref: { kind: 'seg' as const, index: i } } } : {}),
      });
    }
  }
  out.push(...placedDimensions(doc, sketch.id));
  const pp = pushPullFor(doc, sketch.id);
  // a weldment has no height of its own: the section sets it
  if (pp && !pp.frame) {
    const pts = outlineOf(sketch).points;
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const center = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
    if (sketch.face) out.push({ featureId: pp.id, ref: { kind: 'height' }, value: Math.abs(pp.distance), at: center, y: e + pp.distance, editable: true, prefix: 'H', off: pp.distance });
    else {
      // plan sizes sit on the top edges of the body; the height sits on the front corner edge,
      // so no label covers the top face (holes, sketches drawn on it)
      const top = e + Math.max(0, pp.distance);
      for (const d of out) d.y = top;
      const corner = pts.reduce((best, p) => (p.x + p.y > best.x + best.y ? p : best), pts[0]);
      out.push({ featureId: pp.id, ref: { kind: 'height' }, value: Math.abs(pp.distance), at: corner, y: e + pp.distance / 2, editable: true, prefix: 'H' });
    }
  }
  return sketch.face ? out.map((d) => ({ ...d, face: sketch.face })) : out;
}

/** Dimensions placed on a sketch with the Smart Dimension tool (shown whenever the sketch is shown). */
export function placedDimensions(doc: FormaDocument, sketchId: string): Dimension[] {
  const f = dimSketch(doc, sketchId);
  if (!f?.dims?.length) return [];
  const e = elevationOf(f);
  const out: Dimension[] = [];
  f.dims.forEach((d, i) => {
    const sh = dimShape(f, d);
    if (!sh) return;
    out.push({ featureId: f.id, ref: sh.ref, value: sh.value, at: { x: (sh.a.x + sh.b.x) / 2, y: (sh.a.y + sh.b.y) / 2 }, y: e, editable: true, ...(sh.prefix ? { prefix: sh.prefix } : {}), line: sh, stored: i, ...(f.face ? { face: f.face } : {}) });
  });
  return out;
}

/** Applies a typed dimension value. Returns null if the value is not possible. */
export function applyDimension(doc: FormaDocument, featureId: string, ref: DimRef, value: number): FormaDocument | null {
  // a distance may be 0 (point on the reference line), sizes need at least MIN_SIZE
  if (!(value >= (ref.kind === 'dist' ? 0 : MIN_SIZE))) return null;
  const f = findFeature(doc, featureId);
  if (!f) return null;
  if (ref.kind === 'height' && f.type === 'pushpull') return updateFeature(doc, f.id, { distance: Math.sign(f.distance || 1) * value });
  if (ref.kind === 'rect-w' && f.type === 'rect') return updateFeature(doc, f.id, { w: value });
  if (ref.kind === 'rect-h' && f.type === 'rect') return updateFeature(doc, f.id, { h: value });
  if (ref.kind === 'circle-r' && f.type === 'circle') return updateFeature(doc, f.id, { r: value });
  if (ref.kind === 'circle-d' && f.type === 'circle') return updateFeature(doc, f.id, { r: value / 2 });
  if (ref.kind === 'dist') {
    const ds = dimSketch(doc, featureId);
    const p = ds && dimPoints(ds)[ref.pt];
    if (!ds || !p) return null;
    const cur = ref.axis === 'x' ? p.x - ref.to : p.y - ref.to;
    // keep the side of the reference line the point is on
    const want = (cur < 0 ? -1 : 1) * value;
    const d = want - cur;
    return updateFeature(doc, featureId, translateSketch(ds, ref.axis === 'x' ? d : 0, ref.axis === 'y' ? d : 0));
  }
  if (ref.kind === 'seg' && f.type === 'polyline') {
    const n = f.points.length;
    const i = ref.index;
    const j = (i + 1) % n;
    const a = f.points[i];
    const b = f.points[j];
    const l = dist(a, b);
    if (l < 1e-9 || Math.abs(f.bulges?.[i] ?? 0) > 1e-9) return null;
    const held = effectiveConstraints(f);
    if (held.length) {
      // driving dimension: the length becomes a constraint and the solver adjusts the sketch (placed dimensions hold too)
      const constraints = [...(f.constraints ?? []).filter((c) => !(c.type === 'length' && c.seg === i)), { type: 'length' as const, seg: i, value }];
      const solve = [...held.filter((c) => !(c.type === 'length' && c.seg === i)), { type: 'length' as const, seg: i, value }];
      const r = solveSketch(f.points, f.closed, solve, [i], f.bulges);
      // a length held only by a placed dimension stays a dimension, not an extra relation
      const keep = f.constraints?.length || !f.dims?.some((d) => d.kind === 'len' && d.seg === i) ? { constraints } : {};
      return r.ok ? updateFeature(doc, f.id, { points: r.points, ...keep }) : null;
    }
    const nb = { x: a.x + ((b.x - a.x) / l) * value, y: a.y + ((b.y - a.y) / l) * value };
    return updateFeature(doc, f.id, { points: f.points.map((p, k) => (k === j ? nb : p)) });
  }
  return null;
}
