import type { Vec2 } from './model';

/**
 * Subdivision surfaces (Catmull-Clark) with sharp creases.
 * A push/pull body is turned into a control cage (outline × height rings); each level
 * splits every face into quads and pulls the points towards a smooth limit surface.
 */

export type V3 = [number, number, number];

export interface PolyMesh {
  verts: V3[];
  /** faces as vertex index loops, counter-clockwise seen from outside */
  faces: number[][];
  /** sharp edges, as keys from edgeKey() */
  creases: Set<string>;
}

export interface SubdOptions {
  /** subdivision steps, 0–4 */
  levels: number;
  /** keep the top and bottom rim sharp (flat caps, rounded in plan) */
  crease: boolean;
  /** extra horizontal cage rings along the height (0 = only top and bottom) */
  rings?: number;
  /** cage points moved by hand: vertex index → offset */
  moves?: Record<string, [number, number, number]>;
}

export const SUBD_MAX_LEVELS = 4;

export const edgeKey = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];

function convex(pts: Vec2[]): boolean {
  let sign = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const c = pts[(i + 2) % pts.length];
    const cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cr) < 1e-12) continue;
    const s = Math.sign(cr);
    if (sign && s !== sign) return false;
    sign = s;
  }
  return true;
}

/** Ear clipping for simple polygons (counter-clockwise in plan). */
function earcut(pts: Vec2[]): [number, number, number][] {
  const idx = pts.map((_, i) => i);
  const tris: [number, number, number][] = [];
  const cross = (a: Vec2, b: Vec2, c: Vec2) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const inTri = (p: Vec2, a: Vec2, b: Vec2, c: Vec2) => cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
  let guard = 0;
  while (idx.length > 3 && guard++ < 10000) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const ia = idx[(i + idx.length - 1) % idx.length];
      const ib = idx[i];
      const ic = idx[(i + 1) % idx.length];
      if (cross(pts[ia], pts[ib], pts[ic]) <= 1e-12) continue;
      if (idx.some((j) => j !== ia && j !== ib && j !== ic && inTri(pts[j], pts[ia], pts[ib], pts[ic]))) continue;
      tris.push([ia, ib, ic]);
      idx.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) break;
  }
  if (idx.length === 3) tris.push([idx[0], idx[1], idx[2]]);
  return tris;
}

/**
 * Control cage of an extruded outline. Plan (x, y) → world (x, height, y) like the rest of the viewport.
 * Faces are wound counter-clockwise seen from outside (three.js convention, Y up).
 */
export function extrusionCage(outline: Vec2[], y0: number, y1: number, crease: boolean, rings = 0, moves?: SubdOptions['moves']): PolyMesh {
  // remove a repeated closing point
  let pts = outline.slice();
  if (pts.length > 2 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < 1e-9) pts = pts.slice(0, -1);
  // plan y = world z; seen from above (+Y) with z pointing down on screen, counter-clockwise in (x, -z) means
  // clockwise in (x, z). Normalise to positive signed area in (x, z) and fix winding below.
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area += a.x * b.y - b.x * a.y;
  }
  if (area < 0) pts = pts.reverse();
  const n = pts.length;
  const rows = rings + 2;
  const verts: V3[] = [];
  for (let r = 0; r < rows; r++) {
    const y = y0 + ((y1 - y0) * r) / (rows - 1);
    for (const p of pts) verts.push([p.x, y, p.y]);
  }
  for (const [k, d] of Object.entries(moves ?? {})) {
    const v = verts[Number(k)];
    if (v) for (let c = 0; c < 3; c++) v[c] += d[c];
  }
  const at = (r: number, i: number) => r * n + (i % n);
  const faces: number[][] = [];
  // sides: with positive area in (x, z), outward winding seen from outside is (i+1 → i) bottom then up
  for (let r = 0; r < rows - 1; r++) for (let i = 0; i < n; i++) faces.push([at(r, i + 1), at(r, i), at(r + 1, i), at(r + 1, i + 1)]);
  const top = rows - 1;
  if (convex(pts)) {
    faces.push(pts.map((_, i) => at(0, i)));
    faces.push(pts.map((_, i) => at(top, n - 1 - i)));
  } else {
    for (const [a, b, c] of earcut(pts)) {
      faces.push([at(0, a), at(0, b), at(0, c)]);
      faces.push([at(top, c), at(top, b), at(top, a)]);
    }
  }
  const creases = new Set<string>();
  if (crease) for (let i = 0; i < n; i++) {
    creases.add(edgeKey(at(0, i), at(0, i + 1)));
    creases.add(edgeKey(at(top, i), at(top, i + 1)));
  }
  return { verts, faces, creases };
}

/** One Catmull-Clark step. Boundary and crease edges use the sharp (curve) rules. */
export function catmullClark(m: PolyMesh): PolyMesh {
  const nv = m.verts.length;
  const facePts: V3[] = m.faces.map((f) => mul(f.reduce<V3>((s, i) => add(s, m.verts[i]), [0, 0, 0]), 1 / f.length));
  const edges = new Map<string, { a: number; b: number; faces: number[]; idx: number }>();
  m.faces.forEach((f, fi) => {
    for (let k = 0; k < f.length; k++) {
      const a = f[k];
      const b = f[(k + 1) % f.length];
      const key = edgeKey(a, b);
      const e = edges.get(key);
      if (e) e.faces.push(fi);
      else edges.set(key, { a, b, faces: [fi], idx: 0 });
    }
  });
  const sharp = (key: string, e: { faces: number[] }) => e.faces.length !== 2 || m.creases.has(key);
  const out: V3[] = [];
  // 1. vertex points
  const vFaces: number[][] = Array.from({ length: nv }, () => []);
  m.faces.forEach((f, fi) => f.forEach((i) => vFaces[i].push(fi)));
  const vEdges: { other: number; sharp: boolean }[][] = Array.from({ length: nv }, () => []);
  for (const [key, e] of edges) {
    const s = sharp(key, e);
    vEdges[e.a].push({ other: e.b, sharp: s });
    vEdges[e.b].push({ other: e.a, sharp: s });
  }
  for (let i = 0; i < nv; i++) {
    const v = m.verts[i];
    const es = vEdges[i];
    const sh = es.filter((e) => e.sharp);
    if (sh.length >= 3 || !es.length) out.push(v);
    else if (sh.length === 2) out.push(mul(add(add(mul(v, 6), m.verts[sh[0].other]), m.verts[sh[1].other]), 1 / 8));
    else {
      const n = es.length;
      const F = mul(vFaces[i].reduce<V3>((s, fi) => add(s, facePts[fi]), [0, 0, 0]), 1 / vFaces[i].length);
      const R = mul(es.reduce<V3>((s, e) => add(s, mul(add(v, m.verts[e.other]), 0.5)), [0, 0, 0]), 1 / n);
      out.push(mul(add(add(F, mul(R, 2)), mul(v, n - 3)), 1 / n));
    }
  }
  // 2. face points
  const fBase = out.length;
  out.push(...facePts);
  // 3. edge points
  for (const [key, e] of edges) {
    e.idx = out.length;
    const mid = mul(add(m.verts[e.a], m.verts[e.b]), 0.5);
    if (sharp(key, e)) out.push(mid);
    else out.push(mul(add(add(m.verts[e.a], m.verts[e.b]), add(facePts[e.faces[0]], facePts[e.faces[1]])), 0.25));
  }
  const faces: number[][] = [];
  m.faces.forEach((f, fi) => {
    for (let k = 0; k < f.length; k++) {
      const prev = f[(k + f.length - 1) % f.length];
      const cur = f[k];
      const next = f[(k + 1) % f.length];
      faces.push([cur, edges.get(edgeKey(cur, next))!.idx, fBase + fi, edges.get(edgeKey(prev, cur))!.idx]);
    }
  });
  const creases = new Set<string>();
  for (const key of m.creases) {
    const e = edges.get(key);
    if (!e) continue;
    creases.add(edgeKey(e.a, e.idx));
    creases.add(edgeKey(e.idx, e.b));
  }
  return { verts: out, faces, creases };
}

export function subdivide(m: PolyMesh, levels: number): PolyMesh {
  let cur = m;
  for (let i = 0; i < Math.max(0, Math.min(SUBD_MAX_LEVELS, Math.round(levels))); i++) cur = catmullClark(cur);
  return cur;
}

/** Fan-triangulated indices of a polygon mesh. */
export function triangles(m: PolyMesh): number[] {
  const out: number[] = [];
  for (const f of m.faces) for (let k = 1; k < f.length - 1; k++) out.push(f[0], f[k], f[k + 1]);
  return out;
}

/** Enclosed volume (divergence theorem). Positive for outward winding. */
export function meshVolume(m: PolyMesh): number {
  const t = triangles(m);
  let v = 0;
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [m.verts[t[i]], m.verts[t[i + 1]], m.verts[t[i + 2]]];
    v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  return v;
}

export interface SubdMeshData {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  edges: Float32Array;
}

/** Smooth triangle mesh (world coordinates, Y up) of a subdivided extrusion; creases are drawn as edges. */
export function subdMeshData(outline: Vec2[], y0: number, y1: number, opt: SubdOptions): SubdMeshData {
  const m = subdivide(extrusionCage(outline, y0, y1, opt.crease, opt.rings ?? 0, opt.moves), opt.levels);
  const positions = new Float32Array(m.verts.flat());
  const idx = triangles(m);
  const normals = new Float32Array(positions.length);
  for (let i = 0; i < idx.length; i += 3) {
    const [a, b, c] = [m.verts[idx[i]], m.verts[idx[i + 1]], m.verts[idx[i + 2]]];
    const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const w: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n: V3 = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    for (const j of [idx[i], idx[i + 1], idx[i + 2]]) for (let k = 0; k < 3; k++) normals[j * 3 + k] += n[k];
  }
  for (let i = 0; i < normals.length; i += 3) {
    const l = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
    normals[i] /= l;
    normals[i + 1] /= l;
    normals[i + 2] /= l;
  }
  const edges: number[] = [];
  for (const key of m.creases) {
    const [a, b] = key.split('_').map(Number);
    edges.push(...m.verts[a], ...m.verts[b]);
  }
  return { positions, normals, indices: new Uint32Array(idx), edges: new Float32Array(edges) };
}
