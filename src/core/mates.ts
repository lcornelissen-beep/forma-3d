/**
 * Lasting assembly mates. A mate refers to faces and axes by the feature that made them (see MateRef),
 * so after any change the planes and axes are found again and the moving part is shifted to match:
 * "stack" puts two horizontal planes together (plus a gap), "concentric" lines up two vertical axes.
 * Parts keep their own turn; mates only change `move`.
 */
import type { FormaDocument, Mate, MateRef, Part } from './model';
import { rebuild, type SolidShape } from './rebuild';
import { solidBox } from './bom';
import { applyToPoint, placementMatrix, type V3 } from './placement';

type Entity = { y0: number; y1: number; outline: { x: number; y: number }[]; axis?: { x: number; z: number } };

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
    out.set(b.id, { y0: b.y0, y1: b.y1, outline: b.outline });
    for (const c of b.cuts) out.set(c.id, { y0: c.y0, y1: c.y1, outline: c.outline });
    for (const h of b.holes ?? []) out.set(h.id, { y0: h.point.y, y1: h.point.y, outline: [], axis: { x: h.point.x, z: h.point.z } });
    for (const t of b.booleans) {
      walk(t.tool);
      out.set(t.feature.id, { y0: t.tool.y0, y1: t.tool.y1, outline: t.tool.outline });
    }
  };
  walk(s);
  return out;
}

const centroid = (pts: { x: number; y: number }[]) => pts.reduce((a, p) => ({ x: a.x + p.x / pts.length, y: a.y + p.y / pts.length }), { x: 0, y: 0 });

/** Local (unplaced) plane height or axis of a reference, or null if it is gone. */
export function resolveRef(solids: SolidShape[], r: MateRef): { y?: number; axis?: { x: number; z: number }; radius?: number } | null {
  const body = allSolids(solids).get(r.body);
  if (!body) return null;
  const e = entitiesOf(body).get(r.feature);
  if (!e) return null;
  if (r.end) return { y: e[r.end] };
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

function matrixFor(doc: FormaDocument, solids: SolidShape[], body: string, moves: Map<string, V3>): number[] | null {
  const part = doc.parts?.find((p) => p.bodies.includes(body));
  if (!part) return null;
  return placementMatrix({ move: moves.get(part.id) ?? part.move ?? [0, 0, 0], turn: part.turn ?? [0, 0, 0], center: partCentre(solids, part) });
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
      const ma = matrixFor(doc, solids, m.a.body, moves);
      const mb = matrixFor(doc, solids, m.b.body, moves);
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
      } else broken.add(m.id);
    }
  }
  const round = (v: number) => Math.round(v * 1e9) / 1e9;
  const parts = doc.parts.map((p) => {
    const mv = moves.get(p.id)!;
    const same = mv.every((v, i) => Math.abs(v - (p.move?.[i] ?? 0)) < 1e-12);
    return same ? p : { ...p, move: mv.map(round) as V3 };
  });
  return { doc: { ...doc, parts }, broken: [...broken] };
}

/**
 * The reference under a picked point (world, as displayed) of a body: a horizontal plane if the face
 * is flat and level, else the nearest round axis.
 */
export function refAt(doc: FormaDocument, body: string, point: V3, normal: V3): MateRef | null {
  const solids = rebuild({ ...doc, parts: (doc.parts ?? []).map((p) => ({ ...p, move: undefined, turn: undefined })) }).solids;
  const s = allSolids(solids).get(body);
  if (!s) return null;
  // back to local coordinates: undo the part's placement
  const m = matrixFor(doc, solids, body, new Map());
  let local = point;
  let n = normal;
  if (m) {
    // inverse of a rigid transform: Rᵀ·(p − t)
    const t: V3 = [m[12], m[13], m[14]];
    const d: V3 = [point[0] - t[0], point[1] - t[1], point[2] - t[2]];
    local = [m[0] * d[0] + m[1] * d[1] + m[2] * d[2], m[4] * d[0] + m[5] * d[1] + m[6] * d[2], m[8] * d[0] + m[9] * d[1] + m[10] * d[2]];
    n = [m[0] * normal[0] + m[1] * normal[1] + m[2] * normal[2], m[4] * normal[0] + m[5] * normal[1] + m[6] * normal[2], m[8] * normal[0] + m[9] * normal[1] + m[10] * normal[2]];
  }
  const ents = [...entitiesOf(s).entries()];
  if (Math.abs(n[1]) > 0.95) {
    let best: MateRef | null = null;
    let bestD = Infinity;
    for (const [id, e] of ents)
      for (const end of ['y0', 'y1'] as const) {
        const dist = Math.abs(e[end] - local[1]);
        if (dist < bestD - 1e-9) {
          bestD = dist;
          best = { body, feature: id, end };
        }
      }
    return bestD < 1e-4 ? best : null;
  }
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
  return best && bestD < 1e-3 ? best : null;
}

export function mateKindFor(a: MateRef, b: MateRef): Mate['kind'] | null {
  if (a.end && b.end) return 'stack';
  if (!a.end && !b.end) return 'concentric';
  return null;
}
