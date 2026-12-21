/**
 * Design check before release (like the SolidWorks Design Checker / DFMXpress): rules a reviewer
 * would go through, each finding with a level, a text key and where it is in the model.
 * Sync rules run on the feature history; wall thickness and collisions need the CAD kernel and are
 * added by the command (see `wallFinding`, `collisionFinding`).
 */
import { translate, type Lang } from '../i18n';
import { liveParts } from './bom';
import { materialById, splitMaterial, type MaterialGroup } from './materials';
import { activeFeatures, type FormaDocument, type HoleFeature, type Vec2 } from './model';
import type { V3 } from './placement';
import type { RebuildError, SolidShape } from './rebuild';
import { METRIC_COARSE, nominalOf, threadsInWorld } from './threads';

export type CheckLevel = 'error' | 'warn' | 'info';

export type CheckCode =
  | 'feature-error'
  | 'no-material'
  | 'tap-drill'
  | 'thread-engagement'
  | 'deep-hole'
  | 'hole-edge'
  | 'hole-hole'
  | 'thread-orphan'
  | 'thread-long'
  | 'no-fixed'
  | 'part-free'
  | 'sharp-pocket'
  | 'suppressed'
  | 'thin-wall'
  | 'collision';

export interface Finding {
  /** stable within one check: code + object */
  id: string;
  level: CheckLevel;
  code: CheckCode;
  /** values for the text; numbers are millimetres unless the key says otherwise */
  vars: Record<string, string | number>;
  /** values that are themselves i18n keys (translated before they go into the text) */
  keys?: Record<string, string>;
  /** bodies or features to select when the user clicks "show" */
  select?: string[];
  /** world point to look at (m) */
  at?: V3;
}

/** Material groups for manufacturing rules. */
type MatGroup = 'steel' | 'cast' | 'aluminium' | 'copper' | 'plastic' | 'wood' | 'other';
const GROUP: Record<string, MatGroup> = {
  steel: 'steel', stainless: 'steel', machineBlue: 'steel', ral7035: 'steel', safetyYellow: 'steel',
  aluminium: 'aluminium', brass: 'copper', bronze: 'copper',
  pom: 'plastic', black: 'plastic', polycarbonate: 'plastic', signalRed: 'plastic', rubber: 'plastic',
  oak: 'wood', walnut: 'wood',
};
const OF_GROUP: Partial<Record<MaterialGroup, MatGroup>> = { structural: 'steel', qt: 'steel', case: 'steel', tool: 'steel', sheet: 'steel', stainless: 'steel', titanium: 'steel', cast: 'cast', zinc: 'cast', aluminium: 'aluminium', copper: 'copper', plastic: 'plastic', elastomer: 'plastic', wood: 'wood' };
export const matGroup = (m?: string): MatGroup => {
  const base = splitMaterial(m).base;
  if (!base) return 'steel';
  const g = materialById(base)?.group;
  return GROUP[base] ?? (g && OF_GROUP[g]) ?? 'other';
};

/**
 * Length of thread engagement in a tapped hole, as a multiple of d (rule of thumb for 8.8 screws,
 * in line with VDI 2230 / machine element textbooks): steel 1·d, cast iron 1.25·d, copper alloys 1.5·d,
 * aluminium 2·d, plastics 2.5·d.
 */
export const ENGAGEMENT: Record<MatGroup, number> = { steel: 1, cast: 1.25, copper: 1.5, aluminium: 2, plastic: 2.5, wood: 2.5, other: 1 };

/** Thinnest sensible wall (mm) for machined metal, moulded plastic and wood; others are not checked. */
export const MIN_WALL: Partial<Record<MatGroup, number>> = { steel: 0.8, cast: 3, aluminium: 0.8, copper: 0.8, plastic: 1, wood: 3 };

const mm = (m: number) => Math.round(m * 10000) / 10;
const PRODUCT_BODIES = new Set(['pushpull', 'revolve', 'loft', 'sweep']);

/** Distance from a point to the boundary of a closed polygon. */
function edgeDistance(p: Vec2, poly: Vec2[]): number {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy || 1e-18;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
    best = Math.min(best, Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy));
  }
  return best;
}

/** Corners sharper than ~10° turn in a closed outline (arcs are many small turns and do not count). */
function sharpCorners(poly: Vec2[]): number {
  let n = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[(i + poly.length - 1) % poly.length];
    const b = poly[i];
    const c = poly[(i + 1) % poly.length];
    const u = [b.x - a.x, b.y - a.y];
    const v = [c.x - b.x, c.y - b.y];
    const lu = Math.hypot(u[0], u[1]);
    const lv = Math.hypot(v[0], v[1]);
    if (lu < 1e-9 || lv < 1e-9) continue;
    const cos = (u[0] * v[0] + u[1] * v[1]) / (lu * lv);
    if (cos < Math.cos((10 * Math.PI) / 180)) n++;
  }
  return n;
}

/** Nominal diameter (m) of the screw that goes into / through a hole. */
function holeNominal(h: HoleFeature): number {
  if (h.thread && METRIC_COARSE[h.thread]) return nominalOf(h.thread) / 1000;
  return h.diameter;
}

export function designCheck(doc: FormaDocument, solids: SolidShape[], errors: RebuildError[], kernelErrors: Record<string, string> = {}): Finding[] {
  const out: Finding[] = [];
  const feats = activeFeatures(doc);
  const byId = new Map(doc.features.map((f) => [f.id, f]));
  const name = (id: string) => byId.get(id)?.name ?? id;
  const own = solids.filter((s) => !s.copyOf);
  const solidOf = new Map(own.map((s) => [s.id, s]));

  // 1. steps that do not build
  const seen = new Set<string>();
  for (const e of [...errors.map((e) => [e.featureId, e.code] as const), ...Object.entries(kernelErrors)]) {
    if (seen.has(e[0])) continue;
    seen.add(e[0]);
    out.push({ id: `err:${e[0]}`, level: 'error', code: 'feature-error', vars: { name: name(e[0]) }, keys: { reason: `error.${e[1]}` }, select: [e[0]] });
  }

  // 2. bodies without a material: mass, BOM and checks guess steel
  for (const s of own) {
    const f = byId.get(s.id);
    if (!f || !PRODUCT_BODIES.has(f.type) || s.material || s.imported) continue;
    out.push({ id: `mat:${s.id}`, level: 'info', code: 'no-material', vars: { name: name(s.id) }, select: [s.id] });
  }

  // 3. holes: tap drill, thread engagement, deep holes, edge and web distance
  const holes = feats.filter((f): f is HoleFeature => f.type === 'hole');
  for (const h of holes) {
    const body = solidOf.get(h.target);
    const at: V3 = [h.point.x, h.point.y, h.point.z];
    const mat = matGroup(body?.material);
    const P = h.thread ? METRIC_COARSE[h.thread] : undefined;
    if (h.kind === 'thread' && h.thread && P) {
      const d = nominalOf(h.thread);
      const tap = d - P;
      if (Math.abs(h.diameter * 1000 - tap) > Math.max(0.1, 0.03 * d)) {
        out.push({ id: `tap:${h.id}`, level: 'warn', code: 'tap-drill', vars: { name: h.name, size: h.thread, d: mm(h.diameter), tap: Math.round(tap * 10) / 10 }, select: [h.id], at });
      }
      if (h.depth !== undefined) {
        // usable thread: drill depth minus about 3 pitches for the tap's lead and the drill point
        const have = h.depth * 1000 - 3 * P;
        const need = ENGAGEMENT[mat] * d;
        if (have < need - 0.05) out.push({ id: `eng:${h.id}`, level: 'warn', code: 'thread-engagement', vars: { name: h.name, size: h.thread, have: Math.round(have * 10) / 10, need: Math.round((need + 3 * P) * 10) / 10 }, keys: { mat: `check.mat.${mat}` }, select: [h.id], at });
      }
    }
    if (h.depth !== undefined && h.depth > 10 * h.diameter) {
      out.push({ id: `deep:${h.id}`, level: 'info', code: 'deep-hole', vars: { name: h.name, ratio: Math.round(h.depth / h.diameter) }, select: [h.id], at });
    }
    if (body && !body.place && Math.abs(h.normal.y) > 0.99) {
      const c = { x: h.point.x, y: h.point.z };
      const dn = holeNominal(h);
      const rEff = (h.headDiameter ?? (h.kind === 'thread' ? dn : h.diameter)) / 2;
      const wall = edgeDistance(c, body.outline) - rEff;
      if (wall < 0.5 * dn) out.push({ id: `edge:${h.id}`, level: 'warn', code: 'hole-edge', vars: { name: h.name, wall: mm(Math.max(0, wall)), min: mm(0.5 * dn) }, select: [h.id], at });
    }
  }
  for (let i = 0; i < holes.length; i++) {
    for (let j = i + 1; j < holes.length; j++) {
      const a = holes[i];
      const b = holes[j];
      if (a.target !== b.target || Math.abs(a.normal.y) < 0.99 || Math.abs(b.normal.y) < 0.99) continue;
      const ra = (a.headDiameter ?? (a.kind === 'thread' ? holeNominal(a) : a.diameter)) / 2;
      const rb = (b.headDiameter ?? (b.kind === 'thread' ? holeNominal(b) : b.diameter)) / 2;
      const web = Math.hypot(a.point.x - b.point.x, a.point.z - b.point.z) - ra - rb;
      const min = 0.5 * Math.min(holeNominal(a), holeNominal(b));
      if (web < min) {
        out.push({ id: `web:${a.id}:${b.id}`, level: 'warn', code: 'hole-hole', vars: { a: a.name, b: b.name, web: mm(Math.max(0, web)), min: mm(min) }, select: [a.id, b.id], at: [(a.point.x + b.point.x) / 2, (a.point.y + b.point.y) / 2, (a.point.z + b.point.z) / 2] });
      }
    }
  }

  // 4. external threads: body gone, or longer than the body
  const placed = new Map(threadsInWorld(doc, solids).map((x) => [x.t.id, x]));
  for (const t of doc.threads ?? []) {
    const body = solidOf.get(t.body);
    if (!body) {
      out.push({ id: `tho:${t.id}`, level: 'warn', code: 'thread-orphan', vars: { size: t.size } });
      continue;
    }
    if (Math.abs(t.dir[1]) > 0.99) {
      const room = t.dir[1] > 0 ? body.y1 - t.start[1] : t.start[1] - body.y0;
      if (t.length > room + 1e-4) {
        const w = placed.get(t.id);
        out.push({ id: `thl:${t.id}`, level: 'warn', code: 'thread-long', vars: { name: name(t.body), size: t.size, len: mm(t.length), room: mm(room) }, select: [t.body], at: w?.start });
      }
    }
  }

  // 5. assemblies: something must be fixed, and parts should be held by mates or joints
  const parts = liveParts(doc, solids);
  if (parts.length >= 2) {
    if (!parts.some((p) => p.fixed)) out.push({ id: 'fixed', level: 'warn', code: 'no-fixed', vars: { n: parts.length } });
    const mated = new Set((doc.mates ?? []).map((m) => m.part));
    for (const p of parts) {
      if (p.fixed || p.joint || p.std || mated.has(p.id)) continue;
      out.push({ id: `free:${p.id}`, level: 'info', code: 'part-free', vars: { name: p.name }, select: p.bodies });
    }
  }

  // 6. milled pockets with sharp inside corners (a cutter leaves its radius there)
  for (const s of own) {
    const g = matGroup(s.material);
    if (g === 'wood' || g === 'other') continue;
    for (const c of s.cuts) {
      if (c.exact || c.outline.length < 3) continue;
      const n = sharpCorners(c.outline);
      if (n === 0) continue;
      const cx = c.outline.reduce((a, p) => a + p.x, 0) / c.outline.length;
      const cz = c.outline.reduce((a, p) => a + p.y, 0) / c.outline.length;
      out.push({ id: `pocket:${c.id}`, level: 'info', code: 'sharp-pocket', vars: { name: name(c.id), n }, select: [c.id], at: [cx, Math.min(c.y1, s.y1), cz] });
    }
  }

  // 7. suppressed steps are easy to forget before a release
  const sup = (doc.suppressed ?? []).filter((id) => byId.has(id));
  if (sup.length) out.push({ id: 'suppressed', level: 'info', code: 'suppressed', vars: { n: sup.length, names: sup.map(name).slice(0, 3).join(', ') }, select: sup });

  const rank: Record<CheckLevel, number> = { error: 0, warn: 1, info: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}

/**
 * Thinnest wall of a closed triangle mesh: from sample triangles a ray goes inwards (against the
 * normal) and the nearest hit on the far side is the local wall thickness. Returns metres and where.
 */
export function minWall(positions: ArrayLike<number>, indices: ArrayLike<number>, maxSamples = 400): { t: number; at: V3 } | null {
  const nTri = Math.floor(indices.length / 3);
  if (nTri < 4) return null;
  const P = (i: number): V3 => [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
  // bounding size: offsets scale with it
  let lo = [Infinity, Infinity, Infinity];
  let hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) for (let k = 0; k < 3; k++) {
    lo[k] = Math.min(lo[k], positions[i + k]);
    hi[k] = Math.max(hi[k], positions[i + k]);
  }
  const size = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  const eps = size * 1e-6;
  // samples: the biggest triangles plus an even spread
  const budget = Math.max(20, Math.min(maxSamples, Math.floor(6e6 / nTri)));
  const step = Math.max(1, Math.floor(nTri / budget));
  let best: { t: number; at: V3 } | null = null;
  for (let s = 0; s < nTri; s += step) {
    const a = P(indices[s * 3]);
    const b = P(indices[s * 3 + 1]);
    const c = P(indices[s * 3 + 2]);
    const e1: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const e2: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n: V3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const ln = Math.hypot(n[0], n[1], n[2]);
    if (ln < 1e-20) continue;
    const dir: V3 = [-n[0] / ln, -n[1] / ln, -n[2] / ln];
    const o: V3 = [(a[0] + b[0] + c[0]) / 3 + dir[0] * eps, (a[1] + b[1] + c[1]) / 3 + dir[1] * eps, (a[2] + b[2] + c[2]) / 3 + dir[2] * eps];
    const hit = nearestHit(o, dir, positions, indices, nTri, s);
    if (hit === null) continue;
    const t = hit + eps;
    if (!best || t < best.t) best = { t, at: [o[0] + (dir[0] * hit) / 2, o[1] + (dir[1] * hit) / 2, o[2] + (dir[2] * hit) / 2] };
  }
  return best;
}

/** Möller–Trumbore against every triangle; only hits on faces that look back at the ray (far side). */
function nearestHit(o: V3, d: V3, p: ArrayLike<number>, idx: ArrayLike<number>, nTri: number, skip: number): number | null {
  let best = Infinity;
  for (let t = 0; t < nTri; t++) {
    if (t === skip) continue;
    const i0 = idx[t * 3] * 3;
    const i1 = idx[t * 3 + 1] * 3;
    const i2 = idx[t * 3 + 2] * 3;
    const e1x = p[i1] - p[i0], e1y = p[i1 + 1] - p[i0 + 1], e1z = p[i1 + 2] - p[i0 + 2];
    const e2x = p[i2] - p[i0], e2y = p[i2 + 1] - p[i0 + 1], e2z = p[i2 + 2] - p[i0 + 2];
    // the far wall faces back towards the ray: its normal points along d
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    if (nx * d[0] + ny * d[1] + nz * d[2] <= 0) continue;
    const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-30) continue;
    const inv = 1 / det;
    const tx = o[0] - p[i0], ty = o[1] - p[i0 + 1], tz = o[2] - p[i0 + 2];
    const u = (tx * px + ty * py + tz * pz) * inv;
    if (u < 0 || u > 1) continue;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
    const v = (d[0] * qx + d[1] * qy + d[2] * qz) * inv;
    if (v < 0 || u + v > 1) continue;
    const dist = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (dist > 0 && dist < best) best = dist;
  }
  return best === Infinity ? null : best;
}

/** Finding for a wall thinner than the material allows (null when fine or not checked). */
export function wallFinding(bodyId: string, bodyName: string, material: string | undefined, wall: { t: number; at: V3 } | null): Finding | null {
  const min = MIN_WALL[matGroup(material)];
  if (!wall || min === undefined || wall.t * 1000 >= min - 1e-6) return null;
  return { id: `wall:${bodyId}`, level: 'warn', code: 'thin-wall', vars: { name: bodyName, t: mm(wall.t), min }, keys: { mat: `check.mat.${matGroup(material)}` }, select: [bodyId], at: wall.at };
}

export function collisionFinding(a: string, b: string, nameA: string, nameB: string, volume: number): Finding {
  return { id: `col:${a}:${b}`, level: 'error', code: 'collision', vars: { a: nameA, b: nameB, v: Math.round(volume * 1e9 * 10) / 10 }, select: [a, b] };
}

/** Text of a finding in a language (also for the assistant, which reads it in English). */
export function findingText(f: Finding, lang: Lang): string {
  const vars: Record<string, string | number> = { ...f.vars };
  for (const [k, key] of Object.entries(f.keys ?? {})) vars[k] = translate(lang, key);
  if (lang === 'de') for (const [k, v] of Object.entries(vars)) if (typeof v === 'number') vars[k] = String(v).replace('.', ',');
  return translate(lang, `check.${f.code}`, vars);
}
