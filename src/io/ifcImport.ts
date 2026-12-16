/**
 * IFC import: web-ifc (WASM) turns every building element into triangles; FORMA then rebuilds
 * native, editable elements from them: walls (axis, thickness, height, joined into rooms),
 * doors and windows as openings in their wall, slabs as outlines with a thickness, pitched or flat
 * roofs over closed rooms, and prism-like parts (columns, beams, proxies) as extruded outlines.
 * Coordinates: web-ifc delivers Y-up meters, which is FORMA world (x, y up, z = plan y).
 */
import type { Feature, Vec2, WallFeature } from '../core/model';
import { chainWalls, joinCorners, type DetectedWall } from './pdfplan';

export type IfcKind = 'wall' | 'slab' | 'roof' | 'door' | 'window' | 'prism' | 'other';

/** storey derived from the base levels of the walls */
export interface StoreyLike {
  elevation: number;
  height: number;
}

export interface IfcElement {
  kind: IfcKind;
  ifcType: string;
  name: string;
  /** FORMA world coordinates x, y, z per vertex */
  positions: number[];
  indices: number[];
}

export interface IfcImportResult {
  features: Feature[];
  storeys: StoreyLike[];
  counts: { walls: number; openings: number; slabs: number; roofs: number; parts: number; skipped: number };
}

const PRISM_TYPES = new Set(['IFCCOLUMN', 'IFCBEAM', 'IFCFOOTING', 'IFCBUILDINGELEMENTPROXY', 'IFCMEMBER', 'IFCPLATE', 'IFCCHIMNEY', 'IFCSTAIR', 'IFCSTAIRFLIGHT', 'IFCRAMP', 'IFCRAMPFLIGHT', 'IFCCOVERING']);
const IGNORED = new Set(['IFCSPACE', 'IFCOPENINGELEMENT', 'IFCANNOTATION', 'IFCSITE', 'IFCGRID', 'IFCVIRTUALELEMENT']);

/** Element class from the IFC entity name (and slab type). */
export function kindOf(ifcType: string, predefined?: string): IfcKind | null {
  const t = ifcType.toUpperCase();
  if (IGNORED.has(t)) return null;
  if (t.startsWith('IFCWALL')) return 'wall';
  if (t === 'IFCSLAB' || t === 'IFCSLABSTANDARDCASE' || t === 'IFCSLABELEMENTEDCASE') return predefined === 'ROOF' ? 'roof' : 'slab';
  if (t === 'IFCROOF') return 'roof';
  if (t === 'IFCDOOR' || t === 'IFCDOORSTANDARDCASE') return 'door';
  if (t === 'IFCWINDOW' || t === 'IFCWINDOWSTANDARDCASE') return 'window';
  if (PRISM_TYPES.has(t)) return 'prism';
  return 'other';
}

type V3 = [number, number, number];

function vertex(el: IfcElement, i: number): V3 {
  return [el.positions[i * 3], el.positions[i * 3 + 1], el.positions[i * 3 + 2]];
}

function yRange(el: IfcElement): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 1; i < el.positions.length; i += 3) {
    lo = Math.min(lo, el.positions[i]);
    hi = Math.max(hi, el.positions[i]);
  }
  return [lo, hi];
}

function triNormal(a: V3, b: V3, c: V3): V3 {
  const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const l = Math.hypot(...n) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
}

function area(p: Vec2[]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length];
    s += p[i].x * q.y - q.x * p[i].y;
  }
  return s / 2;
}

/** Drops points on a straight line between their neighbours. */
export function simplify(p: Vec2[], tol = 0.002): Vec2[] {
  let pts = p;
  for (let changed = true; changed && pts.length > 3; ) {
    changed = false;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i + pts.length - 1) % pts.length];
      const b = pts[i];
      const c = pts[(i + 1) % pts.length];
      const l = Math.hypot(c.x - a.x, c.y - a.y);
      const d = l < 1e-9 ? 0 : Math.abs((c.x - a.x) * (a.y - b.y) - (a.x - b.x) * (c.y - a.y)) / l;
      if (d < tol || Math.hypot(b.x - a.x, b.y - a.y) < tol) {
        pts = pts.filter((_, k) => k !== i);
        changed = true;
        break;
      }
    }
  }
  return pts;
}

/** Plan outline of the top face: the largest loop of {@link topLoops}. */
export function topOutline(el: IfcElement): Vec2[] | null {
  return topLoops(el)[0] ?? null;
}

/**
 * Loops of the top face (horizontal triangles at the highest level): boundary edges of those
 * triangles chained into loops, counter-clockwise, largest first (a ring wall has an outer and an inner one).
 */
export function topLoops(el: IfcElement, side: 'top' | 'bottom' = 'top'): Vec2[][] {
  const [low, high] = yRange(el);
  const top = side === 'top' ? high : low;
  const key = (p: V3) => `${Math.round(p[0] * 1000)},${Math.round(p[2] * 1000)}`;
  const pt = new Map<string, Vec2>();
  const edges = new Map<string, [string, string, number]>();
  for (let i = 0; i + 2 < el.indices.length; i += 3) {
    const tri = [vertex(el, el.indices[i]), vertex(el, el.indices[i + 1]), vertex(el, el.indices[i + 2])];
    if (tri.some((v) => Math.abs(v[1] - top) > 0.003)) continue;
    const n = triNormal(tri[0], tri[1], tri[2]);
    if (Math.abs(n[1]) < 0.9) continue;
    const ks = tri.map(key);
    if (ks[0] === ks[1] || ks[1] === ks[2] || ks[0] === ks[2]) continue;
    tri.forEach((v, k) => pt.set(ks[k], { x: v[0], y: v[2] }));
    for (let k = 0; k < 3; k++) {
      const a = ks[k];
      const b = ks[(k + 1) % 3];
      const id = a < b ? `${a}|${b}` : `${b}|${a}`;
      const e = edges.get(id);
      if (e) e[2]++;
      else edges.set(id, [a, b, 1]);
    }
  }
  const boundary = [...edges.values()].filter((e) => e[2] === 1);
  if (boundary.length < 3) return [];
  const next = new Map<string, string[]>();
  for (const [a, b] of boundary) {
    next.set(a, [...(next.get(a) ?? []), b]);
    next.set(b, [...(next.get(b) ?? []), a]);
  }
  const used = new Set<string>();
  const loops: Vec2[][] = [];
  for (const [a, b] of boundary) {
    const id = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (used.has(id)) continue;
    const loop = [a];
    let prev = a;
    let cur = b;
    used.add(id);
    while (cur !== a && loop.length < 10000) {
      loop.push(cur);
      const cand = (next.get(cur) ?? []).find((n) => n !== prev && !used.has(n < cur ? `${n}|${cur}` : `${cur}|${n}`));
      if (!cand) break;
      used.add(cand < cur ? `${cand}|${cur}` : `${cur}|${cand}`);
      prev = cur;
      cur = cand;
    }
    if (cur !== a) continue;
    const poly = simplify(loop.map((k) => pt.get(k)!));
    if (poly.length >= 3) loops.push(area(poly) < 0 ? poly.reverse() : poly);
  }
  return loops.sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)));
}

/** Closed wall from a ring footprint (outer and inner loop with matching corners): axis through the middle. */
export function ringWall(outer: Vec2[], inner: Vec2[]): { points: Vec2[]; thickness: number } | null {
  if (outer.length !== inner.length || outer.length < 3) return null;
  const points: Vec2[] = [];
  for (const p of outer) {
    let q = inner[0];
    for (const c of inner) if (Math.hypot(c.x - p.x, c.y - p.y) < Math.hypot(q.x - p.x, q.y - p.y)) q = c;
    points.push({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
  }
  // thickness: distance of the inner corners from the outer edges they run along
  const dists: number[] = [];
  for (let i = 0; i < outer.length; i++) {
    const a = outer[i];
    const b = outer[(i + 1) % outer.length];
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    const d = Math.min(...inner.map((c) => Math.abs((b.x - a.x) * (a.y - c.y) - (a.x - c.x) * (b.y - a.y)) / l));
    dists.push(d);
  }
  const thickness = dists.reduce((s, d) => s + d, 0) / dists.length;
  if (thickness < 0.03 || thickness > 1.5 || dists.some((d) => Math.abs(d - thickness) > 0.01)) return null;
  return { points, thickness };
}

/** Lowest of the highest points above each footprint corner (the eaves of a gable wall). */
function eaveHeight(el: IfcElement, corners: Vec2[]): number {
  const [, high] = yRange(el);
  if (!corners.length) return high;
  let h = Infinity;
  for (const c of corners) {
    let top = -Infinity;
    for (let i = 0; i < el.positions.length; i += 3) if (Math.abs(el.positions[i] - c.x) < 0.003 && Math.abs(el.positions[i + 2] - c.y) < 0.003) top = Math.max(top, el.positions[i + 1]);
    if (top > -Infinity) h = Math.min(h, top);
  }
  return Number.isFinite(h) ? h : high;
}

/** Enclosed volume of a closed triangle mesh. */
function meshVolume(el: IfcElement): number {
  let v = 0;
  for (let i = 0; i + 2 < el.indices.length; i += 3) {
    const a = vertex(el, el.indices[i]);
    const b = vertex(el, el.indices[i + 1]);
    const c = vertex(el, el.indices[i + 2]);
    v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  return Math.abs(v);
}

/** Straight wall from a (near) rectangular footprint: axis along the longest edge direction. */
export function wallFromOutline(o: Vec2[]): DetectedWall | null {
  if (o.length < 4 || o.length > 6) return null;
  let d = { x: 1, y: 0 };
  let longest = 0;
  for (let i = 0; i < o.length; i++) {
    const q = o[(i + 1) % o.length];
    const l = Math.hypot(q.x - o[i].x, q.y - o[i].y);
    if (l > longest) {
      longest = l;
      d = { x: (q.x - o[i].x) / l, y: (q.y - o[i].y) / l };
    }
  }
  const n = { x: -d.y, y: d.x };
  const along = o.map((p) => p.x * d.x + p.y * d.y);
  const across = o.map((p) => p.x * n.x + p.y * n.y);
  const t0 = Math.min(...along);
  const t1 = Math.max(...along);
  const s0 = Math.min(...across);
  const s1 = Math.max(...across);
  const thickness = s1 - s0;
  if (thickness < 0.03 || thickness > 1.5 || t1 - t0 < thickness) return null;
  // the footprint must fill its bounding rectangle (mitred ends allowed)
  if (Math.abs(area(o)) < 0.8 * (t1 - t0) * thickness) return null;
  const m = (s0 + s1) / 2;
  const at = (t: number) => ({ x: d.x * t + n.x * m, y: d.y * t + n.y * m });
  return { a: at(t0), b: at(t1), thickness };
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;

export interface ImportNames {
  newId: (prefix: string) => string;
  name: (key: 'wall' | 'slab' | 'roof' | 'door' | 'window' | 'part' | 'sketch', n: number) => string;
}

export function featuresFromIfc(elements: IfcElement[], names: ImportNames): IfcImportResult {
  const counts = { walls: 0, openings: 0, slabs: 0, roofs: 0, parts: 0, skipped: 0 };
  // move the building next to the origin (plan only; heights stay)
  let minX = Infinity;
  let minZ = Infinity;
  for (const el of elements)
    for (let i = 0; i < el.positions.length; i += 3) {
      minX = Math.min(minX, el.positions[i]);
      minZ = Math.min(minZ, el.positions[i + 2]);
    }
  if (!Number.isFinite(minX)) return { features: [], storeys: [], counts };
  const els = elements.map((el) => ({ ...el, positions: el.positions.map((v, i) => (i % 3 === 0 ? v - minX : i % 3 === 2 ? v - minZ : v)) }));
  const features: Feature[] = [];
  const n = { wall: 0, slab: 0, roof: 0, door: 0, window: 0, part: 0, sketch: 0 };
  const extrude = (el: IfcElement, key: 'slab' | 'part', material?: string): boolean => {
    const loops = topLoops(el);
    const o = loops[0];
    const [y0, y1] = yRange(el);
    if (!o || o.length < 3 || y1 - y0 < 0.005) return false;
    // only prisms: the mesh volume matches outline × height (holes in it are left out of the import)
    const vol = meshVolume(el);
    const net = (Math.abs(area(o)) - loops.slice(1).reduce((sum, l) => sum + Math.abs(area(l)), 0)) * (y1 - y0);
    if (net <= 0 || Math.abs(vol - net) > 0.12 * net) return false;
    const pid = names.newId('poly');
    features.push({ id: pid, type: 'polyline', name: names.name('sketch', ++n.sketch), points: o.map((p) => ({ x: r3(p.x), y: r3(p.y) })), closed: true, ...(Math.abs(y0) > 1e-4 ? { elevation: r3(y0) } : {}) } as Feature);
    features.push({ id: names.newId('pp'), type: 'pushpull', name: names.name(key, ++n[key]), target: pid, distance: r3(y1 - y0), ...(material ? { material } : {}) } as Feature);
    return true;
  };

  // walls: straight pieces grouped by base level and height, joined at corners and chained into rooms
  const groups = new Map<string, { y0: number; h: number; walls: DetectedWall[] }>();
  const rings: { y0: number; h: number; points: Vec2[]; thickness: number }[] = [];
  for (const el of els.filter((e) => e.kind === 'wall')) {
    // the footprint from below: tops can be sloped (gable walls); the height is the lowest top corner (eaves)
    const top = topLoops(el);
    const bottom = topLoops(el, 'bottom');
    const size = (l: Vec2[][]) => (l[0] ? Math.abs(area(l[0])) : 0);
    const fromTop = size(top) >= 0.95 * size(bottom);
    const loops = fromTop ? top : bottom;
    const o = loops[0] ?? null;
    const [y0, high] = yRange(el);
    const y1 = fromTop ? high : eaveHeight(el, o ?? []);
    // triangular gable infill: the roof over the room below builds it again
    if (y1 - y0 < 0.05) continue;
    if (loops.length === 2) {
      const ring = ringWall(loops[0], loops[1]);
      if (ring) {
        rings.push({ y0, h: y1 - y0, ...ring });
        continue;
      }
    }
    const w = o && wallFromOutline(o);
    if (!w) {
      if (extrude(el, 'part')) counts.parts++;
      else counts.skipped++;
      continue;
    }
    const k = `${Math.round(y0 * 100)}:${Math.round((y1 - y0) * 100)}`;
    const g = groups.get(k) ?? { y0, h: y1 - y0, walls: [] };
    g.walls.push(w);
    groups.set(k, g);
  }
  const wallFeatures: WallFeature[] = [];
  for (const ring of rings) {
    const f: WallFeature = {
      id: names.newId('wall'),
      type: 'wall',
      name: names.name('wall', ++n.wall),
      points: ring.points.map((p) => ({ x: r3(p.x), y: r3(p.y) })),
      closed: true,
      thickness: r3(ring.thickness),
      height: r3(ring.h),
      justify: 'center',
      ...(Math.abs(ring.y0) > 1e-4 ? { elevation: r3(ring.y0) } : {}),
    };
    wallFeatures.push(f);
    features.push(f as Feature);
    counts.walls++;
    const k = `${Math.round(ring.y0 * 100)}:${Math.round(ring.h * 100)}`;
    if (!groups.has(k)) groups.set(k, { y0: ring.y0, h: ring.h, walls: [] });
  }
  for (const g of groups.values()) {
    for (const c of chainWalls(joinCorners(g.walls))) {
      const f: WallFeature = {
        id: names.newId('wall'),
        type: 'wall',
        name: names.name('wall', ++n.wall),
        points: c.points.map((p) => ({ x: r3(p.x), y: r3(p.y) })),
        closed: c.closed,
        thickness: r3(c.thickness),
        height: r3(g.h),
        justify: 'center',
        ...(Math.abs(g.y0) > 1e-4 ? { elevation: r3(g.y0) } : {}),
      };
      wallFeatures.push(f);
      features.push(f as Feature);
      counts.walls++;
    }
  }

  // doors and windows: openings in the wall segment they sit in
  for (const el of els.filter((e) => e.kind === 'door' || e.kind === 'window')) {
    const [y0, y1] = yRange(el);
    const pts: Vec2[] = [];
    for (let i = 0; i < el.positions.length; i += 3) pts.push({ x: el.positions[i], y: el.positions[i + 2] });
    const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
    const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    let best: { w: WallFeature; seg: number; t0: number; t1: number; dist: number } | null = null;
    for (const w of wallFeatures) {
      const base = w.elevation ?? 0;
      if (y1 < base - 0.05 || y0 > base + w.height + 0.05) continue;
      const segs = w.closed ? w.points.length : w.points.length - 1;
      for (let s = 0; s < segs; s++) {
        const a = w.points[s];
        const b = w.points[(s + 1) % w.points.length];
        const l = Math.hypot(b.x - a.x, b.y - a.y);
        if (l < 1e-6) continue;
        const d = { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
        const tc = (cx - a.x) * d.x + (cy - a.y) * d.y;
        const dist = Math.abs((cx - a.x) * -d.y + (cy - a.y) * d.x);
        if (tc < 0 || tc > l || dist > w.thickness / 2 + 0.15) continue;
        const ts = pts.map((p) => (p.x - a.x) * d.x + (p.y - a.y) * d.y);
        const t0 = Math.max(0.01, Math.min(...ts));
        const t1 = Math.min(l - 0.01, Math.max(...ts));
        if (!best || dist < best.dist) best = { w, seg: s, t0, t1, dist };
      }
    }
    if (!best || best.t1 - best.t0 < 0.1) {
      counts.skipped++;
      continue;
    }
    const base = best.w.elevation ?? 0;
    const kind = el.kind as 'door' | 'window';
    const sill = Math.max(0, y0 - base);
    features.push({
      id: names.newId('opening'),
      type: 'opening',
      name: names.name(kind, ++n[kind]),
      target: best.w.id,
      kind,
      segment: best.seg,
      offset: r3((best.t0 + best.t1) / 2),
      width: r3(best.t1 - best.t0),
      height: r3(Math.min(y1, base + best.w.height) - Math.max(y0, base)),
      sill: kind === 'door' && sill < 0.05 ? 0 : r3(sill),
    } as Feature);
    counts.openings++;
  }

  // slabs: outline and thickness
  for (const el of els.filter((e) => e.kind === 'slab')) {
    if (extrude(el, 'slab', 'concrete')) counts.slabs++;
    else counts.skipped++;
  }

  // roofs: all roof triangles above a closed room become a FORMA roof (flat, shed or gable)
  const roofEls = els.filter((e) => e.kind === 'roof');
  const rooms = wallFeatures.filter((w) => w.closed);
  const usedRoof = new Set<IfcElement>();
  // every roof element goes to the closed room it covers
  const owner = new Map<IfcElement, WallFeature>();
  for (const el of roofEls) {
    const [y0, y1] = yRange(el);
    let sx = 0;
    let sz = 0;
    const k = el.positions.length / 3;
    for (let i = 0; i < el.positions.length; i += 3) {
      sx += el.positions[i];
      sz += el.positions[i + 2];
    }
    let best: { room: WallFeature; top: number } | null = null;
    for (const room of rooms) {
      const xs = room.points.map((p) => p.x);
      const ys = room.points.map((p) => p.y);
      const inside = sx / k > Math.min(...xs) - 0.2 && sx / k < Math.max(...xs) + 0.2 && sz / k > Math.min(...ys) - 0.2 && sz / k < Math.max(...ys) + 0.2;
      const top = (room.elevation ?? 0) + room.height;
      // the highest room whose top lies between just below the eaves and the ridge (knee walls win over the storey below)
      if (inside && top > y0 - 1 && top < y1 && (!best || top > best.top)) best = { room, top };
    }
    if (best) owner.set(el, best.room);
  }
  for (const room of rooms) {
    const xs = room.points.map((p) => p.x);
    const ys = room.points.map((p) => p.y);
    const mine = roofEls.filter((el) => owner.get(el) === room);
    if (!mine.length) continue;
    mine.forEach((el) => usedRoof.add(el));
    // slopes of the upper faces, grouped by their downhill direction
    const dirs: { ang: number; pitch: number; area: number }[] = [];
    let rx0 = Infinity;
    let rx1 = -Infinity;
    let rz0 = Infinity;
    let rz1 = -Infinity;
    for (const el of mine) {
      for (let i = 0; i < el.positions.length; i += 3) {
        rx0 = Math.min(rx0, el.positions[i]);
        rx1 = Math.max(rx1, el.positions[i]);
        rz0 = Math.min(rz0, el.positions[i + 2]);
        rz1 = Math.max(rz1, el.positions[i + 2]);
      }
      for (let i = 0; i + 2 < el.indices.length; i += 3) {
        const a = vertex(el, el.indices[i]);
        const b = vertex(el, el.indices[i + 1]);
        const c = vertex(el, el.indices[i + 2]);
        const nn = triNormal(a, b, c);
        if (nn[1] < 0.2) continue;
        const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const v: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const ar = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
        dirs.push({ ang: Math.atan2(nn[2], nn[0]), pitch: (Math.acos(Math.min(1, nn[1])) * 180) / Math.PI, area: ar });
      }
    }
    const sloped = dirs.filter((d) => d.pitch > 2);
    const total = dirs.reduce((s, d) => s + d.area, 0) || 1;
    const slopedArea = sloped.reduce((s, d) => s + d.area, 0);
    let kind: 'flat' | 'shed' | 'gable' = 'flat';
    let pitch = 0;
    let ridge: 'x' | 'y' = Math.max(...xs) - Math.min(...xs) >= Math.max(...ys) - Math.min(...ys) ? 'x' : 'y';
    if (slopedArea > 0.5 * total) {
      pitch = sloped.reduce((s, d) => s + d.pitch * d.area, 0) / slopedArea;
      // downhill along ±plan y → ridge along x
      const alongY = sloped.filter((d) => Math.abs(Math.sin(d.ang)) > 0.7).reduce((s, d) => s + d.area, 0);
      ridge = alongY >= slopedArea / 2 ? 'x' : 'y';
      const pos = sloped.filter((d) => (ridge === 'x' ? Math.sin(d.ang) : Math.cos(d.ang)) > 0).reduce((s, d) => s + d.area, 0);
      kind = pos > 0.15 * slopedArea && pos < 0.85 * slopedArea ? 'gable' : 'shed';
    }
    const half = room.thickness / 2;
    const over = ridge === 'x' ? (rz1 - rz0 - (Math.max(...ys) - Math.min(...ys)) - 2 * half) / 2 : (rx1 - rx0 - (Math.max(...xs) - Math.min(...xs)) - 2 * half) / 2;
    features.push({
      id: names.newId('roof'),
      type: 'roof',
      name: names.name('roof', ++n.roof),
      target: room.id,
      kind,
      pitch: Math.round(pitch * 10) / 10,
      overhang: r3(Math.min(1.5, Math.max(0, over))),
      thickness: 0.2,
      ridge,
    } as Feature);
    counts.roofs++;
  }
  // roofs that do not sit on a closed room: extrude if they are flat slabs, otherwise skip
  for (const el of roofEls) {
    if (usedRoof.has(el)) continue;
    if (extrude(el, 'slab', 'concrete')) counts.slabs++;
    else counts.skipped++;
  }

  for (const el of els.filter((e) => e.kind === 'prism')) {
    if (extrude(el, 'part')) counts.parts++;
    else counts.skipped++;
  }
  counts.skipped += els.filter((e) => e.kind === 'other').length;
  // storeys from the wall base levels (only when there is more than one)
  const levels = [...groups.values()].map((g) => ({ y0: Math.round(g.y0 * 100) / 100, h: g.h })).sort((a, b) => a.y0 - b.y0);
  const distinct = levels.filter((l, i) => i === 0 || l.y0 - levels[i - 1].y0 > 0.5);
  const storeys: StoreyLike[] =
    distinct.length > 1 ? distinct.map((l, i) => ({ elevation: l.y0, height: r3(i + 1 < distinct.length ? distinct[i + 1].y0 - l.y0 : Math.max(2.5, ...levels.filter((x) => Math.abs(x.y0 - l.y0) < 0.5).map((x) => x.h))) })) : [];
  return { features, storeys, counts };
}

/** Reads an IFC file with web-ifc (loaded on demand) into triangle meshes per element. */
export async function readIfc(data: Uint8Array, wasm?: { path?: string; absolute?: boolean; url?: string }): Promise<IfcElement[]> {
  const WebIFC = await import('web-ifc');
  const api = new WebIFC.IfcAPI();
  if (wasm?.path) api.SetWasmPath(wasm.path, wasm.absolute);
  await api.Init(wasm?.url ? () => wasm.url! : undefined, true);
  const model = api.OpenModel(data);
  const elements = new Map<number, IfcElement>();
  try {
    api.StreamAllMeshes(model, (mesh) => {
      const id = mesh.expressID;
      let el = elements.get(id);
      if (!el) {
        const ifcType = api.GetNameFromTypeCode(api.GetLineType(model, id)) ?? '';
        let predefined: string | undefined;
        let name = '';
        try {
          const line = api.GetLine(model, id);
          predefined = line?.PredefinedType?.value;
          name = line?.Name?.value ?? '';
        } catch {
          /* no attributes */
        }
        const kind = kindOf(ifcType, predefined);
        if (!kind) return;
        el = { kind, ifcType, name, positions: [], indices: [] };
        elements.set(id, el);
      }
      const geoms = mesh.geometries;
      for (let g = 0; g < geoms.size(); g++) {
        const pg = geoms.get(g);
        const geo = api.GetGeometry(model, pg.geometryExpressID);
        const verts = api.GetVertexArray(geo.GetVertexData(), geo.GetVertexDataSize());
        const idx = api.GetIndexArray(geo.GetIndexData(), geo.GetIndexDataSize());
        const m = pg.flatTransformation;
        const base = el.positions.length / 3;
        for (let i = 0; i + 5 < verts.length; i += 6) {
          const x = verts[i];
          const y = verts[i + 1];
          const z = verts[i + 2];
          el.positions.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]);
        }
        for (const k of idx) el.indices.push(base + k);
        geo.delete();
      }
    });
    return [...elements.values()].filter((e) => e.indices.length >= 3);
  } finally {
    api.CloseModel(model);
  }
}
