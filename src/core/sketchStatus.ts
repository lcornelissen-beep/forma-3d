import { segmentLength, solveSketch, type SketchConstraint } from './constraints';
import type { PolylineFeature, SketchFeature } from './model';

/**
 * How well a sketch is defined, like the SolidWorks status bar and sketch colours:
 * under (blue, can still move), full (black, every size and its position fixed), over (red, relations conflict).
 */
export type SketchState = 'under' | 'full' | 'over';

export interface SketchStatus {
  state: SketchState;
  /** degrees of freedom left (0 when fully or over defined) */
  dof: number;
}

/**
 * The relations of a line chain plus what its placed dimensions hold: an edge length dimension keeps that length,
 * a position dimension keeps that coordinate of its point. Values are the current ones, so the sketch keeps them
 * while a point is dragged.
 */
export function effectiveConstraints(f: PolylineFeature): SketchConstraint[] {
  const out = [...(f.constraints ?? [])];
  for (const d of f.dims ?? []) {
    if (d.kind === 'len' && !out.some((c) => c.type === 'length' && c.seg === d.seg)) out.push({ type: 'length', seg: d.seg, value: segmentLength(f.points, d.seg) });
    if (d.kind === 'dist' && f.points[d.pt]) out.push({ type: 'coord', point: d.pt, axis: d.axis, value: d.axis === 'x' ? f.points[d.pt].x : f.points[d.pt].y });
  }
  return out;
}

/** Status of rectangles, circles and straight/arc line chains; null for other sketch kinds. */
export function sketchStatus(f: SketchFeature): SketchStatus | null {
  if (f.type === 'polyline') {
    if (f.smooth || f.points.length < 2) return null;
    const r = solveSketch(f.points, f.closed, effectiveConstraints(f), [], f.bulges);
    if (!r.ok) return { state: 'over', dof: 0 };
    return { state: r.dof === 0 ? 'full' : 'under', dof: r.dof };
  }
  if (f.type !== 'rect' && f.type !== 'circle') return null;
  // size comes from its own values (width/height, radius) shown as dimensions; the position needs x and y
  const dims = f.dims ?? [];
  const axes = { x: 0, y: 0 };
  for (const d of dims) if (d.kind === 'dist') axes[d.axis]++;
  if (f.type === 'rect') {
    const w = dims.filter((d) => d.kind === 'len' && d.seg % 2 === 0).length;
    const h = dims.filter((d) => d.kind === 'len' && d.seg % 2 === 1).length;
    if (w > 1 || h > 1) return { state: 'over', dof: 0 };
  } else if (dims.filter((d) => d.kind === 'dia').length > 1) return { state: 'over', dof: 0 };
  if (axes.x > 1 || axes.y > 1) return { state: 'over', dof: 0 };
  const dof = 2 - axes.x - axes.y;
  return { state: dof === 0 ? 'full' : 'under', dof };
}
