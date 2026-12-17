/**
 * Lasting assembly mates. A mate refers to faces and axes by the feature that made them (see MateRef),
 * so after any change the planes and axes are found again and the moving part is shifted to match:
 * "stack" puts two horizontal planes together (plus a gap), "concentric" lines up two vertical axes,
 * "flush" lays any two flat faces against each other (sides, roof slopes, faces of turned parts) and
 * turns the moving part as needed, "angle" sets two flat faces at an angle (a lid opened by 60°).
 * Stack and concentric only change `move`.
 */
import type { FormaDocument, Mate, MateRef, Part } from './model';
import { rebuild, type SolidShape } from './rebuild';
import { solidBox } from './bom';
import { applyToPoint, faceAngle, mateAngle, mateFlush, placementMatrix, type V3 } from './placement';
import { sideW, type SideProfile } from './arch';

type Entity = { y0: number; y1: number; outline: { x: number; y: number }[]; axis?: { x: number; z: number }; side?: SideProfile };
type Plane = { p: V3; n: V3 };
/** A flat face: plane plus the rectangle it covers (corner, two edges), none for profile ends. */
type Face = { plane: Plane; at?: V3; e1?: V3; e2?: V3 };

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v: V3): V3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const signedArea = (pts: { x: number; y: number }[]) => pts.reduce((a, p, i) => a + (p.x * pts[(i + 1) % pts.length].y - pts[(i + 1) % pts.length].x * p.y), 0) / 2;

/** Radius if the outline is a circle (many points, all at the same distance from the middle). */
function roundRadius(outline: { x: number; y: number }[]): number | undefined {
  if (outline.length < 16) return undefined;
  const c = centroid(outline);
  const r = outline.map((p) => Math.hypot(p.x - c.x, p.y - c.y));
  const mean = r.reduce((a, b) => a + b, 0) / r.length;
  return r.every((x) => Math.abs(x - mean) < 0.02 * mean) ? mean : undefined;
}

/**
 * Flat side faces of an entity in local coordinates (world: x, y up, z = plan y), normals pointing out
 * of the material. Prisms: one per outline segment. Side profiles: one per profile segment, then the
 * two ends of the sweep.
 */
function facesOf(e: Entity): Face[] {
  const s = e.side;
  if (s) {
    const t = s.tilt ?? 0;
    const c = Math.cos(t);
    const sn = Math.sin(t);
    const w = sideW(s.u);
    const U: V3 = [s.u.x, 0, s.u.y];
    const Y: V3 = [-sn * w.x, c, -sn * w.y];
    const L: V3 = [c * w.x, sn, c * w.y];
    const at = (x: number, y: number, l: number): V3 => [s.origin.x + U[0] * x + Y[0] * y + L[0] * l, (s.base ?? 0) + Y[1] * y + L[1] * l, s.origin.y + U[2] * x + Y[2] * y + L[2] * l];
    const sign = signedArea(s.points) >= 0 ? 1 : -1;
    const n = s.points.length;
    const out: Face[] = s.points.map((a, i) => {
      const b = s.points[(i + 1) % n];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const nn = unit([sign * (dy * U[0] - dx * Y[0]), sign * (dy * U[1] - dx * Y[1]), sign * (dy * U[2] - dx * Y[2])]);
      const A = at(a.x, a.y, 0);
      return { plane: { p: at((a.x + b.x) / 2, (a.y + b.y) / 2, s.length / 2), n: nn }, at: A, e1: sub(at(b.x, b.y, 0), A), e2: [L[0] * s.length, L[1] * s.length, L[2] * s.length] };
    });
    const mid = centroid(s.points);
    out.push({ plane: { p: at(mid.x, mid.y, 0), n: [-L[0], -L[1], -L[2]] } }, { plane: { p: at(mid.x, mid.y, s.length), n: L } });
    return out;
  }
  const o = e.outline;
  if (o.length < 3 || roundRadius(o) !== undefined) return [];
  const sign = signedArea(o) >= 0 ? 1 : -1;
  const h = e.y1 - e.y0;
  return o.map((a, i) => {
    const b = o[(i + 1) % o.length];
    const nn = unit([sign * (b.y - a.y), 0, -sign * (b.x - a.x)]);
    return { plane: { p: [(a.x + b.x) / 2, (e.y0 + e.y1) / 2, (a.y + b.y) / 2], n: nn }, at: [a.x, e.y0, a.y], e1: [b.x - a.x, 0, b.y - a.y], e2: [0, h, 0] };
  });
}

/** Every body by id, also tool bodies merged into others. */
function allSolids(solids: SolidShape[]): Map<string, SolidShape> {
  const m = new Map<string, SolidShape>();
  const walk = (s: SolidShape) => {
    m.set(s.id, s);
    s.booleans.forEach((b) => walk(b.tool));
  };
  solids.forEach(walk);
  return m;
}

/** The pieces of a body a mate can refer to: the body, its pockets, merged tools and holes. */
function entitiesOf(s: SolidShape): Map<string, Entity> {
  const out = new Map<string, Entity>();
  const walk = (b: SolidShape) => {
    out.set(b.id, { y0: b.y0, y1: b.y1, outline: b.outline, side: b.side });
    for (const c of b.cuts) out.set(c.id, { y0: c.y0, y1: c.y1, outline: c.outline });
    for (const h of b.holes ?? []) out.set(h.id, { y0: h.point.y, y1: h.point.y, outline: [], axis: { x: h.point.x, z: h.point.z } });
    for (const t of b.booleans) {
      walk(t.tool);
      out.set(t.feature.id, { y0: t.tool.y0, y1: t.tool.y1, outline: t.tool.outline, side: t.tool.side });
    }
  };
  walk(s);
  return out;
}

const centroid = (pts: { x: number; y: number }[]) => pts.reduce((a, p) => ({ x: a.x + p.x / pts.length, y: a.y + p.y / pts.length }), { x: 0, y: 0 });

/** Local (unplaced) plane height, flat face or axis of a reference, or null if it is gone. */
export function resolveRef(solids: SolidShape[], r: MateRef): { y?: number; plane?: Plane; axis?: { x: number; z: number }; radius?: number } | null {
  const body = allSolids(solids).get(r.body);
  if (!body) return null;
  const e = entitiesOf(body).get(r.feature);
  if (!e) return null;
  const flip = (pl: Plane): Plane => (r.flip ? { p: pl.p, n: [-pl.n[0], -pl.n[1], -pl.n[2]] } : pl);
  if (r.plane) return { plane: flip({ p: [...r.plane.p], n: unit(r.plane.n) }) };
  if (r.end) {
    const c = e.outline.length ? centroid(e.outline) : { x: e.axis?.x ?? 0, y: e.axis?.z ?? 0 };
    return { y: e[r.end], plane: flip({ p: [c.x, e[r.end], c.y], n: [0, r.end === 'y1' ? 1 : -1, 0] }) };
  }
  if (r.side !== undefined) {
    const f = facesOf(e)[r.side];
    return f ? { plane: flip(f.plane) } : null;
  }
  if (e.axis) return { axis: e.axis };
  if (e.outline.length < 3) return null;
  const c = centroid(e.outline);
  const radius = e.outline.reduce((a, p) => a + Math.hypot(p.x - c.x, p.y - c.y), 0) / e.outline.length;
  return { axis: { x: c.x, z: c.y }, radius };
}

/** Centre of a part before it is moved (pivot of its turn), as in rebuild's placeParts. */
export function partCentre(solids: SolidShape[], part: Part): V3 {
  const list = solids.filter((s) => part.bodies.includes(s.id));
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const s of list) {
    const b = solidBox(s);
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], b.min[k]);
      max[k] = Math.max(max[k], b.max[k]);
    }
  }
  return list.length ? ([0, 1, 2].map((k) => (min[k] + max[k]) / 2) as V3) : [0, 0, 0];
}

function matrixFor(doc: FormaDocument, solids: SolidShape[], body: string, moves: Map<string, V3>, turns?: Map<string, V3>): number[] | null {
  const part = doc.parts?.find((p) => p.bodies.includes(body));
  if (!part) return null;
  return placementMatrix({ move: moves.get(part.id) ?? part.move ?? [0, 0, 0], turn: turns?.get(part.id) ?? part.turn ?? [0, 0, 0], center: partCentre(solids, part) });
}

/** Direction (no shift) through a placement matrix (column-major, as three.js). */
function turnDir(m: number[] | null, v: V3): V3 {
  return m ? [m[0] * v[0] + m[4] * v[1] + m[8] * v[2], m[1] * v[0] + m[5] * v[1] + m[9] * v[2], m[2] * v[0] + m[6] * v[1] + m[10] * v[2]] : v;
}

function toWorld(m: number[] | null, x: number, y: number, z: number): V3 {
  return m ? applyToPoint(m, x, y, z) : [x, y, z];
}

/**
 * Applies all mates in order (twice, so chains settle) and returns the document with the parts' `move`
 * updated. Mates whose faces are gone are reported in `broken`.
 */
export function solveMates(doc: FormaDocument): { doc: FormaDocument; broken: string[] } {
  const mates = doc.mates ?? [];
  if (!mates.length || !doc.parts?.length) return { doc, broken: [] };
  const solids = rebuild({ ...doc, parts: doc.parts.map((p) => ({ ...p, move: undefined, turn: undefined })) }).solids;
  const moves = new Map<string, V3>(doc.parts.map((p) => [p.id, [...(p.move ?? [0, 0, 0])] as V3]));
  const turns = new Map<string, V3>(doc.parts.map((p) => [p.id, [...(p.turn ?? [0, 0, 0])] as V3]));
  const broken = new Set<string>();
  for (let pass = 0; pass < 2; pass++) {
    for (const m of mates) {
      const part = doc.parts.find((p) => p.id === m.part);
      const a = resolveRef(solids, m.a);
      const b = resolveRef(solids, m.b);
      if (!part || !a || !b || !part.bodies.includes(m.a.body)) {
        broken.add(m.id);
        continue;
      }
      const c = partCentre(solids, part);
      const ma = matrixFor(doc, solids, m.a.body, moves, turns);
      const mb = matrixFor(doc, solids, m.b.body, moves, turns);
      const mv = moves.get(part.id)!;
      if (m.kind === 'stack' && a.y !== undefined && b.y !== undefined) {
        const ya = toWorld(ma, c[0], a.y, c[2])[1];
        const yb = toWorld(mb, c[0], b.y, c[2])[1];
        mv[1] += yb + (m.offset ?? 0) - ya;
      } else if (m.kind === 'concentric' && a.axis && b.axis) {
        const pa = toWorld(ma, a.axis.x, c[1], a.axis.z);
        const pb = toWorld(mb, b.axis.x, c[1], b.axis.z);
        mv[0] += pb[0] - pa[0];
        mv[2] += pb[2] - pa[2];
      } else if (m.kind === 'flush' && a.plane && b.plane) {
        const pa = toWorld(ma, ...a.plane.p);
        const na = turnDir(ma, a.plane.n);
        const nb = unit(turnDir(mb, b.plane.n));
        const off = m.offset ?? 0;
        const pb = toWorld(mb, ...b.plane.p).map((v, i) => v + nb[i] * off) as V3;
        const r = mateFlush({ move: [...mv], turn: turns.get(part.id)!, center: c }, pa, na, pb, nb);
        mv.splice(0, 3, ...r.move);
        turns.set(part.id, r.turn);
      } else if (m.kind === 'angle' && a.plane && b.plane) {
        const pa = toWorld(ma, ...a.plane.p);
        const r = mateAngle({ move: [...mv], turn: turns.get(part.id)!, center: c }, pa, turnDir(ma, a.plane.n), turnDir(mb, b.plane.n), m.angle ?? 0);
        mv.splice(0, 3, ...r.move);
        turns.set(part.id, r.turn);
      } else broken.add(m.id);
    }
  }
  const round = (v: number) => Math.round(v * 1e9) / 1e9;
  const parts = doc.parts.map((p) => {
    const mv = moves.get(p.id)!;
    const tn = turns.get(p.id)!;
    const sameMove = mv.every((v, i) => Math.abs(v - (p.move?.[i] ?? 0)) < 1e-12);
    const sameTurn = tn.every((v, i) => Math.abs(v - (p.turn?.[i] ?? 0)) < 1e-9);
    if (sameMove && sameTurn) return p;
    return { ...p, ...(sameMove ? {} : { move: mv.map(round) as V3 }), ...(sameTurn ? {} : { turn: tn }) };
  });
  return { doc: { ...doc, parts }, broken: [...broken] };
}

/**
 * The reference under a picked point (world, as displayed) of a body: a level plane (end), a round
 * axis, a flat side face (prism side, roof slope …) or, for any other flat face, a fixed plane.
 */
export function refAt(doc: FormaDocument, body: string, point: V3, normal: V3): MateRef | null {
  const solids = rebuild({ ...doc, parts: (doc.parts ?? []).map((p) => ({ ...p, move: undefined, turn: undefined })) }).solids;
  const s = allSolids(solids).get(body);
  if (!s) return null;
  // back to local coordinates: undo the part's placement
  const m = matrixFor(doc, solids, body, new Map());
  let local = point;
  let n = unit(normal);
  if (m) {
    // inverse of a rigid transform: Rᵀ·(p − t)
    const t: V3 = [m[12], m[13], m[14]];
    const d: V3 = [point[0] - t[0], point[1] - t[1], point[2] - t[2]];
    local = [m[0] * d[0] + m[1] * d[1] + m[2] * d[2], m[4] * d[0] + m[5] * d[1] + m[6] * d[2], m[8] * d[0] + m[9] * d[1] + m[10] * d[2]];
    n = unit([m[0] * n[0] + m[1] * n[1] + m[2] * n[2], m[4] * n[0] + m[5] * n[1] + m[6] * n[2], m[8] * n[0] + m[9] * n[1] + m[10] * n[2]]);
  }
  const ents = [...entitiesOf(s).entries()];
  if (Math.abs(n[1]) > 0.999) {
    let best: MateRef | null = null;
    let bestD = Infinity;
    for (const [id, e] of ents)
      for (const end of ['y0', 'y1'] as const) {
        const dist = Math.abs(e[end] - local[1]);
        if (dist < bestD - 1e-9) {
          bestD = dist;
          best = { body, feature: id, end, ...((end === 'y1') !== n[1] > 0 ? { flip: true } : {}) };
        }
      }
    if (best && bestD < 1e-4) return best;
  }
  // flat side faces the point lies on
  const eps = 1e-6;
  let face: MateRef | null = null;
  let faceD = Infinity;
  for (const [id, e] of ents)
    facesOf(e).forEach((f, i) => {
      const along = dot(n, f.plane.n);
      if (Math.abs(along) < 0.999) return;
      const dist = Math.abs(dot(sub(local, f.plane.p), f.plane.n));
      if (dist > 1e-4 || dist >= faceD) return;
      if (f.at && f.e1 && f.e2) {
        const d = sub(local, f.at);
        const u = dot(d, f.e1) / (dot(f.e1, f.e1) || 1);
        const v = dot(d, f.e2) / (dot(f.e2, f.e2) || 1);
        if (u < -0.01 - eps || u > 1.01 + eps || v < -0.01 - eps || v > 1.01 + eps) return;
      }
      faceD = dist;
      face = { body, feature: id, side: i, ...(along < 0 ? { flip: true } : {}) };
    });
  if (face) return face;
  let best: MateRef | null = null;
  let bestD = Infinity;
  for (const [id] of ents) {
    const r = resolveRef(solids, { body, feature: id });
    if (!r?.axis) continue;
    const dist = Math.hypot(local[0] - r.axis.x, local[2] - r.axis.z);
    const off = r.radius !== undefined ? Math.abs(dist - r.radius) : dist;
    if (off < bestD) {
      bestD = off;
      best = { body, feature: id };
    }
  }
  if (best && bestD < 1e-3 && Math.abs(n[1]) < 0.3) return best;
  // any other flat face (a turned body's chamfer, a sweep …): a fixed plane of the body
  const r9 = (v: V3) => v.map((x) => Math.round(x * 1e9) / 1e9) as V3;
  return { body, feature: body, plane: { p: r9(local), n: r9(n) } };
}

const planar = (r: MateRef) => !!(r.end || r.side !== undefined || r.plane);

/** Kind of lasting mate for two references; `level`: both picked faces look straight up or down. */
export function mateKindFor(a: MateRef, b: MateRef, level = true): Mate['kind'] | null {
  if (a.end && b.end && level) return 'stack';
  if (planar(a) && planar(b)) return 'flush';
  if (!planar(a) && !planar(b)) return 'concentric';
  return null;
}

/** Current angle (degrees, 0 = face to face) between the two flat faces of a mate, as placed now; null if either is gone. */
export function currentMateAngle(doc: FormaDocument, m: Mate): number | null {
  const solids = rebuild({ ...doc, parts: (doc.parts ?? []).map((p) => ({ ...p, move: undefined, turn: undefined })) }).solids;
  const a = resolveRef(solids, m.a)?.plane;
  const b = resolveRef(solids, m.b)?.plane;
  if (!a || !b) return null;
  const moves = new Map<string, V3>();
  const na = turnDir(matrixFor(doc, solids, m.a.body, moves), a.n);
  const nb = turnDir(matrixFor(doc, solids, m.b.body, moves), b.n);
  return Math.round(faceAngle(na, nb) * 100) / 100;
}
