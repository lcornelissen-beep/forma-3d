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
}

/**
 * The sketch is stood up around its left edge: x − minX becomes the radius, maxY − y the height
 * (top of the screen in top view = top of the body). Mirroring y flips the arc direction.
 */
export function revolveShape(f: SketchFeature, outline: Vec2[], angle: number): RevolveShape | null {
  if (!(angle > 0 && angle <= 360)) return null;
  const minX = Math.min(...outline.map((p) => p.x));
  const maxX = Math.max(...outline.map((p) => p.x));
  const minY = Math.min(...outline.map((p) => p.y));
  const maxY = Math.max(...outline.map((p) => p.y));
  if (!(maxX - minX > 1e-6 && maxY - minY > 1e-6)) return null;
  const map = (p: Vec2): Vec2 => ({ x: p.x - minX, y: maxY - p.y });
  const c = sketchChain(f);
  return {
    axis: { x: minX, y: maxY },
    chain: { points: c.points.map(map), bulges: c.bulges.map((b) => -b) },
    points: outline.map(map),
    angle,
    radius: maxX - minX,
    height: maxY - minY,
  };
}

/** Footprint polygon around a vertical axis (for picking and hosting sketches). */
export function discFootprint(c: Vec2, r: number, n = 32): Vec2[] {
  return Array.from({ length: n }, (_, i) => ({ x: c.x + r * Math.cos((2 * Math.PI * i) / n), y: c.y + r * Math.sin((2 * Math.PI * i) / n) }));
}
