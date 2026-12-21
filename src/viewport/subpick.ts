/**
 * Faces, edges and corners of a body, from its render mesh: a face is the patch of triangles around the
 * clicked one that runs on without a crease (a plane, or a smooth curved surface like a cylinder); an edge
 * is the run of edge segments that continues smoothly; a corner is where edges meet at an angle.
 * All coordinates are world coordinates (metres, y up), flat arrays of x, y, z.
 */

type V = [number, number, number];

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V) => Math.hypot(a[0], a[1], a[2]);
const at = (arr: ArrayLike<number>, i: number): V => [arr[i * 3], arr[i * 3 + 1], arr[i * 3 + 2]];

function keyer(tol: number) {
  return (p: V) => `${Math.round(p[0] / tol)},${Math.round(p[1] / tol)},${Math.round(p[2] / tol)}`;
}

function scaleOf(arr: ArrayLike<number>): number {
  let lo = [Infinity, Infinity, Infinity];
  let hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i + 2 < arr.length; i += 3)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], arr[i + k]);
      hi[k] = Math.max(hi[k], arr[i + k]);
    }
  return Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
}

export interface TriMesh {
  /** 9 numbers per triangle */
  tris: Float32Array;
  normals: V[];
  areas: number[];
  /** neighbours across each shared edge */
  adj: number[][];
}

export function triMesh(tris: Float32Array): TriMesh {
  const n = tris.length / 9;
  const key = keyer(scaleOf(tris) * 1e-6);
  const normals: V[] = [];
  const areas: number[] = [];
  const edgeMap = new Map<string, number[]>();
  for (let t = 0; t < n; t++) {
    const a = at(tris, t * 3);
    const b = at(tris, t * 3 + 1);
    const c = at(tris, t * 3 + 2);
    const cr = cross(sub(b, a), sub(c, a));
    const l = len(cr);
    areas.push(l / 2);
    normals.push(l > 0 ? [cr[0] / l, cr[1] / l, cr[2] / l] : [0, 0, 0]);
    const ks = [key(a), key(b), key(c)];
    for (let e = 0; e < 3; e++) {
      const k1 = ks[e];
      const k2 = ks[(e + 1) % 3];
      if (k1 === k2) continue;
      const ek = k1 < k2 ? `${k1}|${k2}` : `${k2}|${k1}`;
      const list = edgeMap.get(ek);
      if (list) list.push(t);
      else edgeMap.set(ek, [t]);
    }
  }
  const adj: number[][] = Array.from({ length: n }, () => []);
  for (const list of edgeMap.values())
    for (const i of list) for (const j of list) if (i !== j && !adj[i].includes(j)) adj[i].push(j);
  return { tris, normals, areas, adj };
}

/**
 * The face around triangle `start`: neighbours join while the surface turns by less than `maxTurnDeg`
 * between them (a cylinder made of narrow strips stays one face, a box edge splits).
 */
export function faceRegion(m: TriMesh, start: number, maxTurnDeg = 15): number[] {
  if (!m.normals[start]) return [];
  const cosT = Math.cos((maxTurnDeg * Math.PI) / 180);
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length) {
    const t = queue.pop()!;
    for (const u of m.adj[t]) {
      if (seen.has(u) || m.areas[u] === 0) continue;
      if (dot(m.normals[t], m.normals[u]) < cosT) continue;
      seen.add(u);
      queue.push(u);
    }
  }
  return [...seen];
}

export interface FaceInfo {
  tris: number[];
  area: number;
  center: V;
  /** set when the face is flat */
  normal?: V;
}

export function faceInfo(m: TriMesh, region: number[]): FaceInfo {
  const tris: number[] = [];
  let area = 0;
  const c: V = [0, 0, 0];
  const nSum: V = [0, 0, 0];
  for (const t of region) {
    const w = m.areas[t];
    area += w;
    for (let k = 0; k < 9; k++) tris.push(m.tris[t * 9 + k]);
    for (let v = 0; v < 3; v++) for (let k = 0; k < 3; k++) c[k] += (m.tris[t * 9 + v * 3 + k] / 3) * w;
    for (let k = 0; k < 3; k++) nSum[k] += m.normals[t][k] * w;
  }
  const center: V = area > 0 ? [c[0] / area, c[1] / area, c[2] / area] : at(m.tris, region[0] * 3);
  const nl = len(nSum) || 1;
  const n: V = [nSum[0] / nl, nSum[1] / nl, nSum[2] / nl];
  const flat = region.every((t) => m.areas[t] === 0 || dot(m.normals[t], n) > 0.9999);
  return { tris, area, center, ...(flat ? { normal: n } : {}) };
}

export interface EdgeGraph {
  /** 6 numbers per segment */
  segs: Float32Array;
  /** segments meeting at each end (by point key) */
  ends: Map<string, number[]>;
  key: (p: V) => string;
  /** corner points: where edges meet at an angle, or an edge ends */
  corners: V[];
}

const segEnd = (g: { segs: Float32Array }, s: number, end: 0 | 1): V => at(g.segs, s * 2 + end);
const dirOf = (g: { segs: Float32Array }, s: number): V => {
  const d = sub(segEnd(g, s, 1), segEnd(g, s, 0));
  const l = len(d) || 1;
  return [d[0] / l, d[1] / l, d[2] / l];
};

/** Two segments meeting at a point continue one edge if only they meet there and the turn is small. */
function continues(g: EdgeGraph, a: number, b: number, maxTurnDeg: number): boolean {
  const da = dirOf(g, a);
  const db = dirOf(g, b);
  return Math.abs(dot(da, db)) > Math.cos((maxTurnDeg * Math.PI) / 180);
}

export function edgeGraph(segs: Float32Array, maxTurnDeg = 35): EdgeGraph {
  const key = keyer(scaleOf(segs) * 1e-6);
  const ends = new Map<string, number[]>();
  const n = segs.length / 6;
  for (let s = 0; s < n; s++) {
    const a = segEnd({ segs }, s, 0);
    const b = segEnd({ segs }, s, 1);
    if (len(sub(a, b)) === 0) continue;
    for (const p of [a, b]) {
      const k = key(p);
      const l = ends.get(k);
      if (l) l.push(s);
      else ends.set(k, [s]);
    }
  }
  const g: EdgeGraph = { segs, ends, key, corners: [] };
  const seen = new Set<string>();
  for (let s = 0; s < n; s++)
    for (const end of [0, 1] as const) {
      const p = segEnd(g, s, end);
      const k = key(p);
      if (seen.has(k)) continue;
      seen.add(k);
      const list = ends.get(k) ?? [];
      if (list.length !== 2 || !continues(g, list[0], list[1], maxTurnDeg)) g.corners.push(p);
    }
  return g;
}

/** The whole edge through segment `start`, as a point list (closed loops repeat no point). */
export function edgeChain(g: EdgeGraph, start: number, maxTurnDeg = 35): { pts: V[]; closed: boolean } {
  const walk = (from: number, tip: V): { pts: V[]; closed: boolean } => {
    const pts: V[] = [];
    let cur = from;
    let p = tip;
    for (let guard = 0; guard < 100000; guard++) {
      const list = (g.ends.get(g.key(p)) ?? []).filter((x) => x !== cur);
      if (list.length !== 1 || !continues(g, cur, list[0], maxTurnDeg)) return { pts, closed: false };
      const next = list[0];
      if (next === start) return { pts, closed: true };
      const a = segEnd(g, next, 0);
      const b = segEnd(g, next, 1);
      const other = g.key(a) === g.key(p) ? b : a;
      pts.push(other);
      cur = next;
      p = other;
    }
    return { pts, closed: false };
  };
  const a = segEnd(g, start, 0);
  const b = segEnd(g, start, 1);
  const fwd = walk(start, b);
  if (fwd.closed) return { pts: [a, b, ...fwd.pts.slice(0, -1)], closed: true };
  const back = walk(start, a);
  return { pts: [...back.pts.reverse(), a, b, ...fwd.pts], closed: false };
}

export interface EdgeInfo {
  pts: number[];
  length: number;
  closed: boolean;
  /** set when all points lie on one circle */
  radius?: number;
  /** centre of that circle */
  center?: V;
}

export function edgeInfo(chain: { pts: V[]; closed: boolean }): EdgeInfo {
  const p = chain.pts;
  let center: V | undefined;
  let length = 0;
  for (let i = 1; i < p.length; i++) length += len(sub(p[i], p[i - 1]));
  if (chain.closed && p.length > 2) length += len(sub(p[0], p[p.length - 1]));
  let radius: number | undefined;
  if (p.length >= 5) {
    // circle through three points spread along the edge, then check the others
    const a = p[0];
    const b = p[Math.floor(p.length / 3)];
    const c = p[Math.floor((2 * p.length) / 3)];
    const ab = sub(b, a);
    const ac = sub(c, a);
    const nrm = cross(ab, ac);
    const n2 = dot(nrm, nrm);
    if (n2 > 1e-24) {
      const t1 = cross(nrm, ab).map((v) => v * dot(ac, ac)) as V;
      const t2 = cross(ac, nrm).map((v) => v * dot(ab, ab)) as V;
      const off: V = [(t1[0] + t2[0]) / (2 * n2), (t1[1] + t2[1]) / (2 * n2), (t1[2] + t2[2]) / (2 * n2)];
      const ctr: V = [a[0] + off[0], a[1] + off[1], a[2] + off[2]];
      const r = len(off);
      if (p.every((q) => Math.abs(len(sub(q, ctr)) - r) < r * 0.01)) {
        radius = r;
        center = ctr;
      }
    }
  }
  return { pts: p.flat(), length, closed: chain.closed, ...(radius ? { radius } : {}), ...(center ? { center } : {}) };
}

/** Body edges lying in one plane, as references for sketching (SolidWorks: snap to model geometry). */
export interface PlaneRefs {
  segs: [V, V][];
  corners: V[];
  /** middles of straight edges */
  mids: V[];
  /** centres of round edges (holes, arcs) */
  centers: V[];
}

/** Every edge of the graph whose points all lie on the plane (point p0, unit normal n), with corners, middles and centres. */
export function planeRefs(g: EdgeGraph, p0: V | null, n: V | null, tol = 1e-5): PlaneRefs {
  const on = (p: V) => !p0 || !n || Math.abs(dot(n, sub(p, p0))) < tol;
  const out: PlaneRefs = { segs: [], corners: [], mids: [], centers: [] };
  const done = new Set<number>();
  const nSeg = g.segs.length / 6;
  for (let s = 0; s < nSeg; s++) {
    if (done.has(s)) continue;
    const a = segEnd(g, s, 0);
    const b = segEnd(g, s, 1);
    if (!on(a) || !on(b) || len(sub(a, b)) === 0) continue;
    const chain = edgeChain(g, s);
    // mark the chain's segments as done
    const keys = new Set(chain.pts.map((q) => g.key(q)));
    for (const q of chain.pts) for (const t of g.ends.get(g.key(q)) ?? []) if (keys.has(g.key(segEnd(g, t, 0))) && keys.has(g.key(segEnd(g, t, 1)))) done.add(t);
    if (!chain.pts.every(on)) {
      out.segs.push([a, b]);
      continue;
    }
    const pts = chain.pts;
    for (let i = 0; i + 1 < pts.length + (chain.closed ? 1 : 0); i++) out.segs.push([pts[i], pts[(i + 1) % pts.length]]);
    const info = edgeInfo(chain);
    if (info.center) out.centers.push(info.center);
    else if (pts.length === 2) out.mids.push([(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2, (pts[0][2] + pts[1][2]) / 2]);
  }
  for (const c of g.corners) if (on(c)) out.corners.push(c);
  return out;
}

/** Distance between two picked elements (corner, edge or face); flat faces use their plane. */
export function distanceBetween(
  a: { kind: string; pts?: number[]; tris?: number[]; normal?: V; center?: V; radius?: number },
  b: { kind: string; pts?: number[]; tris?: number[]; normal?: V; center?: V; radius?: number },
): { distance: number; delta?: V; parallel?: boolean; centers?: boolean } {
  const pointsOf = (e: typeof a) => {
    const arr = e.kind === 'face' ? (e.tris ?? []) : (e.pts ?? []);
    const out: V[] = [];
    for (let i = 0; i + 2 < arr.length; i += 3) out.push([arr[i], arr[i + 1], arr[i + 2]]);
    return out;
  };
  if (a.kind === 'vertex' && b.kind === 'vertex' && a.pts && b.pts) {
    const d = sub(at(b.pts, 0), at(a.pts, 0));
    return { distance: len(d), delta: d };
  }
  // like SolidWorks: round edges (holes) measure from their centre
  const pointOf = (e: typeof a): V | null => (e.kind === 'vertex' && e.pts ? at(e.pts, 0) : e.kind === 'edge' && e.radius && e.center ? e.center : null);
  const ca = pointOf(a);
  const cb = pointOf(b);
  if (ca && cb && (a.kind === 'edge' || b.kind === 'edge')) {
    const d = sub(cb, ca);
    return { distance: len(d), delta: d, centers: true };
  }
  // two parallel flat faces: their gap
  if (a.kind === 'face' && b.kind === 'face' && a.normal && b.normal && a.center && b.center && Math.abs(dot(a.normal, b.normal)) > 0.9999) {
    return { distance: Math.abs(dot(a.normal, sub(b.center, a.center))), parallel: true };
  }
  // a corner (or every point of an edge) against a flat face: distance to its plane
  const plane = a.kind === 'face' && a.normal && a.center ? a : b.kind === 'face' && b.normal && b.center ? b : null;
  const other = plane === a ? b : a;
  if (plane && other.kind !== 'face') {
    const ds = pointsOf(other).map((q) => Math.abs(dot(plane.normal!, sub(q, plane.center!))));
    return { distance: Math.min(...ds) };
  }
  // otherwise the closest pair of points
  const pa = pointsOf(a);
  const pb = pointsOf(b);
  let best = Infinity;
  for (const p of pa) for (const q of pb) best = Math.min(best, len(sub(p, q)));
  return { distance: best };
}
