/**
 * Picks study faces of a body by side, without clicking: "the bottom", "the top", "the +x side" …
 * Used by the assistant to set up a strength check (supports and loads) on its own.
 */
import type { StudyFace } from './model';

export type BodySide = 'bottom' | 'top' | '+x' | '-x' | '+z' | '-z';

const NORMALS: Record<BodySide, [number, number, number]> = {
  bottom: [0, -1, 0],
  top: [0, 1, 0],
  '+x': [1, 0, 0],
  '-x': [-1, 0, 0],
  '+z': [0, 0, 1],
  '-z': [0, 0, -1],
};

export const BODY_SIDES = Object.keys(NORMALS) as BodySide[];

/**
 * All triangles (world, 9 numbers each) that face `side` and lie on the outermost level of the body in
 * that direction (within 1 % of its size): e.g. the soles of all feet for 'bottom'. Null if none.
 */
export function sideFace(tris: ArrayLike<number>, side: BodySide): StudyFace | null {
  const n = NORMALS[side];
  const count = Math.floor(tris.length / 9);
  if (!count) return null;
  let hi = -Infinity;
  const ext = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < count * 3; i++) {
    for (let k = 0; k < 3; k++) {
      const v = tris[i * 3 + k];
      ext[k * 2] = Math.min(ext[k * 2], v);
      ext[k * 2 + 1] = Math.max(ext[k * 2 + 1], v);
    }
  }
  const size = Math.hypot(ext[1] - ext[0], ext[3] - ext[2], ext[5] - ext[4]) || 1;
  // the outermost level along n
  for (let i = 0; i < count * 3; i++) {
    const d = tris[i * 3] * n[0] + tris[i * 3 + 1] * n[1] + tris[i * 3 + 2] * n[2];
    hi = Math.max(hi, d);
  }
  const tol = size * 0.01;
  const out: number[] = [];
  let area = 0;
  const c = [0, 0, 0];
  for (let t = 0; t < count; t++) {
    const o = t * 9;
    const ax = tris[o + 3] - tris[o], ay = tris[o + 4] - tris[o + 1], az = tris[o + 5] - tris[o + 2];
    const bx = tris[o + 6] - tris[o], by = tris[o + 7] - tris[o + 1], bz = tris[o + 8] - tris[o + 2];
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
    const len = Math.hypot(cx, cy, cz);
    if (len < 1e-18) continue;
    if ((cx * n[0] + cy * n[1] + cz * n[2]) / len < 0.95) continue;
    let onLevel = true;
    for (let p = 0; p < 3; p++) {
      const d = tris[o + p * 3] * n[0] + tris[o + p * 3 + 1] * n[1] + tris[o + p * 3 + 2] * n[2];
      if (hi - d > tol) onLevel = false;
    }
    if (!onLevel) continue;
    const a = len / 2;
    area += a;
    for (let k = 0; k < 3; k++) c[k] += ((tris[o + k] + tris[o + 3 + k] + tris[o + 6 + k]) / 3) * a;
    for (let k = 0; k < 9; k++) out.push(Math.round(tris[o + k] * 1e7) / 1e7);
  }
  if (!out.length || area <= 0) return null;
  return { tris: out, center: [c[0] / area, c[1] / area, c[2] / area], normal: [...n], area };
}
