/**
 * Sketch operations: mirror sketches about a line, and take over the outline of a body face or its
 * edges into a new sketch ("Elemente übernehmen").
 */
import type { SketchFeature, Vec2 } from './model';
import { ellipsePoints, ellipseOf, outlineOf } from './sketch';

/** A sketch without id and name (distributes over the union). */
export type NewSketch = SketchFeature extends infer T ? (T extends SketchFeature ? Omit<T, 'id' | 'name'> : never) : never;

/** Mirror of p about the line through a and b. */
export function mirrorPoint(p: Vec2, a: Vec2, b: Vec2): Vec2 {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy || 1;
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2;
  const fx = a.x + t * dx;
  const fy = a.y + t * dy;
  return { x: 2 * fx - p.x, y: 2 * fy - p.y };
}

/** A 2-point straight line usable as mirror axis. */
export function axisOf(f: SketchFeature | undefined): [Vec2, Vec2] | null {
  if (f?.type !== 'polyline' || f.closed || f.smooth || f.points.length !== 2) return null;
  if ((f.bulges ?? []).some((b) => Math.abs(b) > 1e-12)) return null;
  return [f.points[0], f.points[1]];
}

/**
 * The mirrored copy of a sketch (without id/name). Circles stay circles, an axis-parallel mirror keeps a
 * rectangle a rectangle, ellipses stay exact; anything else becomes a polyline. Arcs keep their shape
 * (bulges change sign because mirroring flips the direction of travel).
 */
export function mirrorSketch(f: SketchFeature, a: Vec2, b: Vec2): NewSketch {
  const plane = { ...(f.elevation !== undefined ? { elevation: f.elevation } : {}), ...(f.face ? { face: f.face } : {}), ...(f.layer ? { layer: f.layer } : {}) };
  const m = (p: Vec2) => mirrorPoint(p, a, b);
  if (f.type === 'circle') {
    const c = m({ x: f.cx, y: f.cy });
    return { type: 'circle', cx: c.x, cy: c.y, r: f.r, ...plane };
  }
  const axisParallel = Math.abs(a.x - b.x) < 1e-12 || Math.abs(a.y - b.y) < 1e-12;
  if (f.type === 'rect' && axisParallel) {
    const p = m({ x: f.x, y: f.y });
    const q = m({ x: f.x + f.w, y: f.y + f.h });
    return { type: 'rect', x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), w: f.w, h: f.h, ...(f.cornerRadius ? { cornerRadius: f.cornerRadius } : {}), ...plane };
  }
  if (f.type === 'polyline') {
    const e = ellipseOf(f);
    if (e) {
      const c = m({ x: e.cx, y: e.cy });
      const axis = Math.atan2(b.y - a.y, b.x - a.x);
      const n = { cx: c.x, cy: c.y, rx: e.rx, ry: e.ry, rot: 2 * axis - e.rot };
      return { type: 'polyline', points: ellipsePoints(n), closed: true, ellipse: n, ...plane };
    }
    return {
      type: 'polyline',
      points: f.points.map(m),
      closed: f.closed,
      ...(f.bulges ? { bulges: f.bulges.map((x) => -x) } : {}),
      ...(f.smooth ? { smooth: true } : {}),
      ...(f.construction ? { construction: true } : {}),
      ...(f.cornerRadius ? { cornerRadius: f.cornerRadius } : {}),
      ...plane,
    };
  }
  // a rectangle mirrored about a slanted line: its four corners
  const o = outlineOf(f);
  return { type: 'polyline', points: o.points.map(m), closed: true, ...(f.cornerRadius ? { cornerRadius: f.cornerRadius } : {}), ...plane };
}

/** Drops points that lie on the straight line between their neighbours (tessellation leftovers). */
export function simplifyLoop(pts: Vec2[], tol: number): Vec2[] {
  let out = pts.slice();
  let changed = true;
  while (changed && out.length > 3) {
    changed = false;
    for (let i = 0; i < out.length && out.length > 3; i++) {
      const p = out[(i + out.length - 1) % out.length];
      const q = out[i];
      const r = out[(i + 1) % out.length];
      const dx = r.x - p.x;
      const dy = r.y - p.y;
      const l = Math.hypot(dx, dy);
      const d = l < 1e-12 ? Math.hypot(q.x - p.x, q.y - p.y) : Math.abs((q.x - p.x) * dy - (q.y - p.y) * dx) / l;
      if (d < tol) {
        out.splice(i, 1);
        changed = true;
        i--;
      }
    }
  }
  return out;
}

/**
 * Outline loops of a flat horizontal face from its triangles (world x, y up, z = plan y): the edges used
 * by only one triangle, chained into closed loops in plan coordinates. Returns the face height too.
 * Null if the face is not horizontal.
 */
export function faceLoops(tris: ArrayLike<number>): { y: number; loops: Vec2[][] } | null {
  const n = Math.floor(tris.length / 9);
  if (!n) return null;
  let y0 = Infinity;
  let y1 = -Infinity;
  let minX = Infinity;
  let maxX = -Infinity;
  for (let i = 0; i < n * 3; i++) {
    y0 = Math.min(y0, tris[i * 3 + 1]);
    y1 = Math.max(y1, tris[i * 3 + 1]);
    minX = Math.min(minX, tris[i * 3], tris[i * 3 + 2]);
    maxX = Math.max(maxX, tris[i * 3], tris[i * 3 + 2]);
  }
  const size = Math.max(maxX - minX, 1e-6);
  if (y1 - y0 > size * 1e-4 + 1e-7) return null;
  const tol = size * 1e-6 + 1e-9;
  const key = (x: number, z: number) => `${Math.round(x / tol)},${Math.round(z / tol)}`;
  const pts = new Map<string, Vec2>();
  const count = new Map<string, number>();
  const ek = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const dirEdges: [string, string][] = [];
  for (let t = 0; t < n; t++) {
    const ks: string[] = [];
    for (let v = 0; v < 3; v++) {
      const x = tris[t * 9 + v * 3];
      const z = tris[t * 9 + v * 3 + 2];
      const k = key(x, z);
      pts.set(k, { x, y: z });
      ks.push(k);
    }
    if (ks[0] === ks[1] || ks[1] === ks[2] || ks[0] === ks[2]) continue;
    for (let e = 0; e < 3; e++) {
      const a = ks[e];
      const b = ks[(e + 1) % 3];
      count.set(ek(a, b), (count.get(ek(a, b)) ?? 0) + 1);
      dirEdges.push([a, b]);
    }
  }
  // boundary edges keep the direction of their triangle, so loops come out consistently oriented
  const next = new Map<string, string[]>();
  for (const [a, b] of dirEdges) if (count.get(ek(a, b)) === 1) next.set(a, [...(next.get(a) ?? []), b]);
  const loops: Vec2[][] = [];
  const used = new Set<string>();
  for (const start of next.keys()) {
    for (const first of next.get(start)!) {
      if (used.has(`${start}>${first}`)) continue;
      const loop: Vec2[] = [pts.get(start)!];
      used.add(`${start}>${first}`);
      let cur = first;
      let guard = 0;
      while (cur !== start && guard++ < 100000) {
        loop.push(pts.get(cur)!);
        const outs = (next.get(cur) ?? []).filter((x) => !used.has(`${cur}>${x}`));
        if (!outs.length) break;
        used.add(`${cur}>${outs[0]}`);
        cur = outs[0];
      }
      if (cur === start && loop.length >= 3) loops.push(simplifyLoop(loop, size * 1e-5));
    }
  }
  return loops.length ? { y: (y0 + y1) / 2, loops } : null;
}
