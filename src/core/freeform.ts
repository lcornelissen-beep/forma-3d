/** Revolve (lathe) and loft: profiles for the viewport preview and the CAD kernel. */
import type { SketchFeature, Vec2 } from './model';
import { chainOf } from './sketch';
import type { Chain } from './walls';

/** Exact chain of a closed sketch; a circle becomes two half arcs. */
export function sketchChain(f: SketchFeature): Chain {
  if (f.type === 'circle') return { points: [{ x: f.cx - f.r, y: f.cy }, { x: f.cx + f.r, y: f.cy }], bulges: [1, 1] };
  const c = chainOf(f);
  return { points: c.points, bulges: c.bulges };
}

export interface RevolveShape {
  /** plan position of the vertical axis */
  axis: Vec2;
  /** exact profile in (radius, height above the sketch plane) */
  chain: Chain;
  /** polygon of the profile in (radius, height), arcs expanded */
  points: Vec2[];
  angle: number;
  radius: number;
  height: number;
  /**
   * lying lathe part: the body built around the vertical axis is turned about the axis foot (axis, sketch
   * height) so that its axis runs along +x or +z (shafts, rollers, pins of machines)
   */
  lie?: 'x' | 'z';
}

/**
 * The sketch is stood up around one of its edges (default: left): the distance from that edge becomes the radius,
 * the position along it the height (top of the screen in top view = top of the body). `gap` moves the axis away
 * from the edge (rings). Mappings that mirror the drawing flip the arc direction.
 */
export function revolveShape(f: SketchFeature, outline: Vec2[], angle: number, edge: 'left' | 'right' | 'top' | 'bottom' = 'left', gap = 0): RevolveShape | null {
  if (!(angle > 0 && angle <= 360) || !(gap >= 0)) return null;
  const minX = Math.min(...outline.map((p) => p.x));
  const maxX = Math.max(...outline.map((p) => p.x));
  const minY = Math.min(...outline.map((p) => p.y));
  const maxY = Math.max(...outline.map((p) => p.y));
  if (!(maxX - minX > 1e-6 && maxY - minY > 1e-6)) return null;
  const m = {
    left: { map: (p: Vec2): Vec2 => ({ x: p.x - minX + gap, y: maxY - p.y }), flip: true, axis: { x: minX - gap, y: maxY }, r: maxX - minX, h: maxY - minY },
    right: { map: (p: Vec2): Vec2 => ({ x: maxX - p.x + gap, y: maxY - p.y }), flip: false, axis: { x: maxX + gap, y: maxY }, r: maxX - minX, h: maxY - minY },
    top: { map: (p: Vec2): Vec2 => ({ x: p.y - minY + gap, y: p.x - minX }), flip: true, axis: { x: minX, y: minY - gap }, r: maxY - minY, h: maxX - minX },
    bottom: { map: (p: Vec2): Vec2 => ({ x: maxY - p.y + gap, y: p.x - minX }), flip: false, axis: { x: minX, y: maxY + gap }, r: maxY - minY, h: maxX - minX },
  }[edge];
  const c = sketchChain(f);
  return {
    axis: m.axis,
    chain: { points: c.points.map(m.map), bulges: c.bulges.map((b) => (m.flip ? -b : b)) },
    points: outline.map(m.map),
    angle,
    radius: m.r + gap,
    height: m.h,
  };
}

/** Footprint polygon around a vertical axis (for picking and hosting sketches). */
export function discFootprint(c: Vec2, r: number, n = 32): Vec2[] {
  return Array.from({ length: n }, (_, i) => ({ x: c.x + r * Math.cos((2 * Math.PI * i) / n), y: c.y + r * Math.sin((2 * Math.PI * i) / n) }));
}
