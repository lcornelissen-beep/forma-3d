/** Basic bodies in one click: a sketch plus the step that gives it height, so every size stays editable. */
import { nextName, type Feature, type FormaDocument, type Vec2 } from './model';
import { rebuild } from './rebuild';

export const PRIMITIVES = ['box', 'cylinder', 'sphere', 'cone'] as const;
export type PrimitiveId = (typeof PRIMITIVES)[number];

/** Free spot on the ground right of the model for a body of the given width. */
export function freeSpot(doc: FormaDocument, width: number): Vec2 {
  const points = rebuild(doc).solids.flatMap((s) => s.outline);
  if (!points.length) return { x: 0, y: 0 };
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const round = (v: number) => Math.round(v * 1000) / 1000;
  return { x: round(Math.max(...xs) + width), y: round((Math.min(...ys) + Math.max(...ys)) / 2) };
}

/** Sketch and body step; `size` is the edge length or diameter in metres, `at` the middle on the ground. */
export function primitiveFeatures(doc: FormaDocument, kind: PrimitiveId, size: number, at: Vec2, names: { body: string; sketch: string }, id: (prefix: string) => string): [Feature, Feature] {
  const r = size / 2;
  const sketch = names.sketch;
  if (kind === 'box' || kind === 'cylinder') {
    const base: Feature = kind === 'box'
      ? { id: id('rect'), type: 'rect', name: sketch, x: at.x - r, y: at.y - r, w: size, h: size }
      : { id: id('circle'), type: 'circle', name: sketch, cx: at.x, cy: at.y, r };
    return [base, { id: id('pp'), type: 'pushpull', name: nextNamed(doc, names.body), target: base.id, distance: size }];
  }
  // turned bodies: half section right of the axis; up is negative y in a sketch on the ground
  const { x, y } = at;
  const base: Feature = kind === 'sphere'
    ? { id: id('poly'), type: 'polyline', name: sketch, points: [{ x, y }, { x, y: y - size }], bulges: [-1, 0], closed: true }
    : { id: id('poly'), type: 'polyline', name: sketch, points: [{ x, y }, { x: x + r, y }, { x, y: y - size }], closed: true };
  return [base, { id: id('rev'), type: 'revolve', name: nextNamed(doc, names.body), target: base.id, angle: 360, axisEdge: 'left' }];
}

/** "Quader 1", "Quader 2", …: counts the bodies that carry this name already. */
function nextNamed(doc: FormaDocument, label: string): string {
  let n = 1;
  while (doc.features.some((f) => f.name === `${label} ${n}`)) n++;
  return `${label} ${n}`;
}

export const sketchName = (doc: FormaDocument, kind: PrimitiveId, label: string) => nextName(doc, kind === 'box' ? 'rect' : kind === 'cylinder' ? 'circle' : 'polyline', label);
