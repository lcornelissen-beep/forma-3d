import { solveSketch } from './constraints';
import { MIN_SIZE, elevationOf, findFeature, isSketch, pushPullFor, updateFeature, type FormaDocument, type SketchFace, type Vec2 } from './model';
import { dist, outlineOf, polylineLength, segmentMid } from './sketch';

export type DimRef = { kind: 'rect-w' } | { kind: 'rect-h' } | { kind: 'circle-r' } | { kind: 'seg'; index: number } | { kind: 'height' };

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
}

/** Dimensions to show for the selected feature (a sketch or a push/pull and its profile). */
export function dimensionsFor(doc: FormaDocument, selectedId: string): Dimension[] {
  const f = findFeature(doc, selectedId);
  if (!f) return [];
  const sketch = isSketch(f) ? f : 'target' in f ? findFeature(doc, f.target) : undefined;
  if (!isSketch(sketch)) return [];
  const e = elevationOf(sketch);
  const out: Dimension[] = [];
  if (sketch.type === 'rect') {
    out.push({ featureId: sketch.id, ref: { kind: 'rect-w' }, value: sketch.w, at: { x: sketch.x + sketch.w / 2, y: sketch.y }, y: e, editable: true });
    out.push({ featureId: sketch.id, ref: { kind: 'rect-h' }, value: sketch.h, at: { x: sketch.x + sketch.w, y: sketch.y + sketch.h / 2 }, y: e, editable: true });
  } else if (sketch.type === 'circle') {
    out.push({ featureId: sketch.id, ref: { kind: 'circle-r' }, value: sketch.r, at: { x: sketch.cx + sketch.r / 2, y: sketch.cy }, y: e, editable: true, prefix: 'R' });
  } else {
    const n = sketch.points.length;
    const segs = sketch.closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const a = sketch.points[i];
      const b = sketch.points[(i + 1) % n];
      const bulge = sketch.bulges?.[i] ?? 0;
      const straight = Math.abs(bulge) < 1e-9;
      out.push({
        featureId: sketch.id,
        ref: { kind: 'seg', index: i },
        value: straight ? dist(a, b) : polylineLength([a, b], false, [bulge]),
        at: segmentMid(a, b, bulge),
        y: e,
        editable: straight,
        prefix: straight ? undefined : '⌒',
      });
    }
  }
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

/** Applies a typed dimension value. Returns null if the value is not possible. */
export function applyDimension(doc: FormaDocument, featureId: string, ref: DimRef, value: number): FormaDocument | null {
  if (!(value >= MIN_SIZE)) return null;
  const f = findFeature(doc, featureId);
  if (!f) return null;
  if (ref.kind === 'height' && f.type === 'pushpull') return updateFeature(doc, f.id, { distance: Math.sign(f.distance || 1) * value });
  if (ref.kind === 'rect-w' && f.type === 'rect') return updateFeature(doc, f.id, { w: value });
  if (ref.kind === 'rect-h' && f.type === 'rect') return updateFeature(doc, f.id, { h: value });
  if (ref.kind === 'circle-r' && f.type === 'circle') return updateFeature(doc, f.id, { r: value });
  if (ref.kind === 'seg' && f.type === 'polyline') {
    const n = f.points.length;
    const i = ref.index;
    const j = (i + 1) % n;
    const a = f.points[i];
    const b = f.points[j];
    const l = dist(a, b);
    if (l < 1e-9 || Math.abs(f.bulges?.[i] ?? 0) > 1e-9) return null;
    if (f.constraints?.length) {
      // driving dimension: the length becomes a constraint and the solver adjusts the sketch
      const constraints = [...f.constraints.filter((c) => !(c.type === 'length' && c.seg === i)), { type: 'length' as const, seg: i, value }];
      const r = solveSketch(f.points, f.closed, constraints, [i], f.bulges);
      return r.ok ? updateFeature(doc, f.id, { points: r.points, constraints }) : null;
    }
    const nb = { x: a.x + ((b.x - a.x) / l) * value, y: a.y + ((b.y - a.y) / l) * value };
    return updateFeature(doc, f.id, { points: f.points.map((p, k) => (k === j ? nb : p)) });
  }
  return null;
}
