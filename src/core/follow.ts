/**
 * Holes, picked edges, sketches on faces, threads, tolerances and hand-set drawing dimensions keep world
 * coordinates. When the body under them gets another size they would stay behind; `followBodies` moves them along:
 * what sits on a face stays on it, what sits on an edge stays on it, and in the face
 * - something in the middle stays in the middle,
 * - anything else keeps its distance to the nearer edge,
 * - an evenly spaced row keeps its spacing and moves as one,
 * - on round bodies the position relative to the axis stays.
 */
import { faceNormal, isSketch, type Feature, type FormaDocument, type HoleFeature, type SheetDim, type SketchFace, type SketchFeature, type Vec2, type Vec3 } from './model';
import { rebuild, type SolidShape } from './rebuild';
import { outlineOf, signedArea } from './sketch';

/** typed points are rounded to 0.01 mm */
const TOL = 2e-5;

/** A prism standing on the plan: a body from a sketch, or a pocket cut into one. */
interface Host {
  id: string;
  cut: boolean;
  outline: Vec2[];
  circle?: { cx: number; cy: number; r: number };
  y0: number;
  y1: number;
  x: [number, number];
  z: [number, number];
  area: number;
}
type Hosts = Map<string, Host>;

const near = (a: number, b: number) => Math.abs(a - b) < TOL;

const cache = new WeakMap<FormaDocument, Hosts>();
/** cached: while dragging, every frame starts from the same document */
function hostsOf(doc: FormaDocument): Hosts {
  let h = cache.get(doc);
  if (!h) cache.set(doc, (h = findHosts(doc)));
  return h;
}

function findHosts(doc: FormaDocument): Hosts {
  const byId = new Map(doc.features.map((f) => [f.id, f]));
  const out: Hosts = new Map();
  const add = (id: string, profileId: string, y0: number, y1: number, cut: boolean) => {
    const sk = byId.get(profileId);
    if (!sk || !isSketch(sk) || sk.face) return;
    const outline = outlineOf(sk).points;
    if (outline.length < 3) return;
    const xs = outline.map((p) => p.x);
    const zs = outline.map((p) => p.y);
    out.set(id, {
      id, cut, outline, y0, y1,
      ...(sk.type === 'circle' ? { circle: { cx: sk.cx, cy: sk.cy, r: sk.r } } : {}),
      x: [Math.min(...xs), Math.max(...xs)],
      z: [Math.min(...zs), Math.max(...zs)],
      area: Math.abs(signedArea(outline)),
    });
  };
  const visit = (s: SolidShape) => {
    const f = byId.get(s.id);
    if (f?.type === 'pushpull' && !s.copyOf && !s.side && !s.sheet && !s.frame) add(s.id, s.profileId, s.y0, s.y1, false);
    for (const c of s.cuts) if (!c.exact) add(c.id, c.profileId, c.y0, c.y1, true);
    for (const b of s.booleans) visit(b.tool);
  };
  rebuild(doc).solids.forEach(visit);
  return out;
}

const sameHost = (a: Host, b: Host) =>
  a.y0 === b.y0 && a.y1 === b.y1 && a.outline.length === b.outline.length && a.outline.every((p, i) => p.x === b.outline[i].x && p.y === b.outline[i].y);

/** How far a block [v0, v1] moves when the span it sits in changes from [lo, hi] to [nlo, nhi]. */
function shift1(v0: number, v1: number, [lo, hi]: [number, number], [nlo, nhi]: [number, number]): number {
  if (near((v0 + v1) / 2, (lo + hi) / 2)) return (nlo + nhi - lo - hi) / 2;
  return v0 - lo <= hi - v1 ? nlo - lo : nhi - hi;
}

function inside(outline: Vec2[], p: Vec2): boolean {
  let c = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const a = outline[i];
    const b = outline[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}

/** Outline segment the plan point lies on, with the distance along it. */
function segmentAt(h: Host, p: Vec2): { i: number; s: number; len: number } | null {
  for (let i = 0; i < h.outline.length; i++) {
    const a = h.outline[i];
    const b = h.outline[(i + 1) % h.outline.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1e-9) continue;
    const s = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / len;
    const d = Math.abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) / len;
    if (d < TOL && s > -TOL && s < len + TOL) return { i, s, len };
  }
  return null;
}

const onWall = (h: Host, p: Vec2) => (h.circle ? Math.abs(Math.hypot(p.x - h.circle.cx, p.y - h.circle.cy) - h.circle.r) < TOL * 5 : !!segmentAt(h, p));

/** A plan point on the wall of a body, on the same wall of the changed body. */
function alongWall(a: Host, b: Host, p: Vec2): Vec2 | null {
  if (a.circle && b.circle) {
    const k = b.circle.r / a.circle.r;
    return { x: b.circle.cx + (p.x - a.circle.cx) * k, y: b.circle.cy + (p.y - a.circle.cy) * k };
  }
  const at = segmentAt(a, p);
  if (!at || a.outline.length !== b.outline.length) return null;
  const q0 = b.outline[at.i];
  const q1 = b.outline[(at.i + 1) % b.outline.length];
  const len = Math.hypot(q1.x - q0.x, q1.y - q0.y);
  if (len < 1e-9) return null;
  const s = at.s + shift1(at.s, at.s, [0, at.len], [0, len]);
  return { x: q0.x + ((q1.x - q0.x) * s) / len, y: q0.y + ((q1.y - q0.y) * s) / len };
}

/** Shift of a plan block (bounding box) that sits on the top or bottom of a body. */
function onTop(a: Host, b: Host, x: [number, number], z: [number, number]): Vec2 {
  if (a.circle && b.circle) return { x: b.circle.cx - a.circle.cx, y: b.circle.cy - a.circle.cy };
  return { x: shift1(x[0], x[1], a.x, b.x), y: shift1(z[0], z[1], a.z, b.z) };
}

const smallest = (list: Host[]) => list.reduce<Host | undefined>((m, h) => (!m || h.area < m.area ? h : m), undefined);

interface Found {
  level?: { host: Host; end: 'y0' | 'y1' };
  wall?: Host;
  face?: Host;
}

/** What a point sits on: a level face, a wall, or both (an edge). */
function find(hosts: Hosts, p: Vec3): Found {
  const q = { x: p.x, y: p.z };
  const all = [...hosts.values()];
  const level = (h: Host) => (near(p.y, h.y0) ? 'y0' : near(p.y, h.y1) ? 'y1' : null);
  const wall = smallest(all.filter((h) => p.y > h.y0 - TOL && p.y < h.y1 + TOL && onWall(h, q)));
  // the mouth of a pocket lies in the face of the body, not in the pocket
  const faces = all.filter((h) => level(h) && !(h.cut && level(h) === 'y1') && inside(h.outline, q) && !onWall(h, q));
  const face = smallest(faces);
  const lv = wall && level(wall) ? wall : face;
  return { ...(lv ? { level: { host: lv, end: level(lv)! } } : {}), ...(wall ? { wall } : {}), ...(face ? { face } : {}) };
}

/** Positions of an evenly spaced row (three or more), else the value alone. */
function rowOf(v: number, all: number[]): [number, number] {
  const u = [...all].sort((a, b) => a - b).filter((x, i, s) => i === 0 || !near(x, s[i - 1]));
  if (u.length < 3) return [v, v];
  const step = u[1] - u[0];
  return u.every((x, i) => i === 0 || Math.abs(x - u[i - 1] - step) < 2 * TOL) ? [u[0], u[u.length - 1]] : [v, v];
}

/** New position of a point on a body, null when it sits on nothing known. `row`: points that belong together. */
function mapPoint(prev: Hosts, next: Hosts, p: Vec3, row: Vec3[] = [p], level = false): Vec3 | null {
  const f = find(prev, p);
  if (!f.level && !f.wall) return null;
  const to = (h: Host) => next.get(h.id);
  let { x, y, z } = p;
  if (f.level) {
    const n = to(f.level.host);
    if (n) y = n[f.level.end];
  } else if (f.wall) {
    const n = to(f.wall);
    if (n) y += shift1(p.y, p.y, [f.wall.y0, f.wall.y1], [n.y0, n.y1]);
  }
  if (f.wall && !level) {
    const n = to(f.wall);
    const q = n && alongWall(f.wall, n, { x: p.x, y: p.z });
    if (q) [x, z] = [q.x, q.y];
  } else {
    const h = f.face ?? f.level?.host;
    const n = h && to(h);
    if (h && n) {
      const d = onTop(h, n, rowOf(p.x, row.map((q) => q.x)), rowOf(p.z, row.map((q) => q.z)));
      x += d.x;
      z += d.y;
    }
  }
  return { x, y, z };
}

/** Like `mapPoint`, but a point on a hole (its rim, a thread or a tolerance in it) goes with that hole. */
function mapWithHoles(prev: Hosts, next: Hosts, before: FormaDocument, after: FormaDocument, p: Vec3, level = false): Vec3 | null {
  const own = mapPoint(prev, next, p, undefined, level);
  for (const h of before.features) {
    if (h.type !== 'hole') continue;
    const g = after.features.find((f) => f.id === h.id);
    if (g?.type !== 'hole') continue;
    const n = h.normal;
    const v = { x: p.x - h.point.x, y: p.y - h.point.y, z: p.z - h.point.z };
    const along = v.x * n.x + v.y * n.y + v.z * n.z;
    const off = Math.hypot(v.x - along * n.x, v.y - along * n.y, v.z - along * n.z);
    if (along > TOL || (h.depth !== undefined && -along > h.depth + h.diameter) || off > Math.max(h.diameter, h.headDiameter ?? 0) / 2 + 1e-4) continue;
    const d = { x: g.point.x - h.point.x, y: g.point.y - h.point.y, z: g.point.z - h.point.z };
    // the far end of a through hole stays on the far face
    if (h.depth === undefined && along < -TOL && own) {
      const extra = (own.x - p.x - d.x) * n.x + (own.y - p.y - d.y) * n.y + (own.z - p.z - d.z) * n.z;
      return { x: p.x + d.x + extra * n.x, y: p.y + d.y + extra * n.y, z: p.z + d.z + extra * n.z };
    }
    return { x: p.x + d.x, y: p.y + d.y, z: p.z + d.z };
  }
  return own;
}

const round = (v: number) => Math.round(v * 1e9) / 1e9;
const moved = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > 1e-8;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const rounded = (p: Vec3): Vec3 => ({ x: round(p.x), y: round(p.y), z: round(p.z) });

/** Moves a sketch in its plane; fields driven by a formula keep it. */
function moveSketch(f: SketchFeature, d: Vec2): Partial<SketchFeature> {
  if (Math.hypot(d.x, d.y) < 1e-8) return {};
  const free = (k: string) => !f.params?.[k];
  if (f.type === 'rect') return { ...(free('x') ? { x: round(f.x + d.x) } : {}), ...(free('y') ? { y: round(f.y + d.y) } : {}) };
  if (f.type === 'circle') return { ...(free('cx') ? { cx: round(f.cx + d.x) } : {}), ...(free('cy') ? { cy: round(f.cy + d.y) } : {}) };
  const add = (p: Vec2) => ({ x: round(p.x + d.x), y: round(p.y + d.y) });
  return {
    points: f.points.map(add),
    ...(f.ellipse ? { ellipse: { ...f.ellipse, cx: f.ellipse.cx + d.x, cy: f.ellipse.cy + d.y } } : {}),
    ...(f.constraints ? { constraints: f.constraints.map((c) => (c.type === 'fix' ? { ...c, at: add(c.at) } : c)) } : {}),
  };
}

/** Old → new position of lines a distance dimension can refer to, along one sketch axis. */
type Lines = [number, number][];

/**
 * Moves a sketch along; a distance placed on it (Smart Dimension) keeps its value: its reference line goes with the
 * body, and the sketch goes with that line instead of the nearer edge.
 */
function moveDimensioned(f: SketchFeature, d: Vec2, lines: { x: Lines; y: Lines }): Partial<SketchFeature> {
  const by = { ...d };
  const set = { x: false, y: false };
  const dims = f.dims?.map((m) => {
    if (m.kind !== 'dist') return m;
    const line = lines[m.axis].find(([from]) => near(from, m.to));
    if (!line) return m;
    if (!set[m.axis]) by[m.axis] = line[1] - line[0];
    set[m.axis] = true;
    return Math.abs(line[1] - line[0]) > 1e-8 ? { ...m, to: round(m.to + line[1] - line[0]) } : m;
  });
  return { ...moveSketch(f, by), ...(dims && !same(dims, f.dims) ? { dims } : {}) } as Partial<SketchFeature>;
}

const boxOf = (f: SketchFeature): { x: [number, number]; y: [number, number] } => {
  const pts = outlineOf(f).points;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  return { x: [Math.min(...xs), Math.max(...xs)], y: [Math.min(...ys), Math.max(...ys)] };
};

/** The body a pushed/pulled sketch belongs to: cut into it or merged with it. */
function joined(doc: FormaDocument, sketchId: string, cuts: Map<string, string>): string | undefined {
  const pp = doc.features.find((f) => f.type === 'pushpull' && f.target === sketchId);
  if (!pp) return undefined;
  const cut = cuts.get(pp.id);
  if (cut) return cut;
  const b = doc.features.find((f) => f.type === 'boolean' && f.tool === pp.id);
  return b?.type === 'boolean' ? b.target : undefined;
}

function followSketch(f: SketchFeature, prev: Hosts, next: Hosts, doc: FormaDocument, cuts: Map<string, string>, order: Map<string, number>): Partial<SketchFeature> {
  const box = boxOf(f);
  if (f.face) {
    // sketch on a side face: the face moves with its wall, the sketch keeps its place in it
    const face: SketchFace = f.face;
    if (face.tilt || !face.host) return {};
    const n = faceNormal(face);
    const plane = n.x * face.origin.x + n.y * face.origin.y;
    const along = (p: Vec2) => (p.x - face.origin.x) * face.u.x + (p.y - face.origin.y) * face.u.y;
    const mid = { x: (box.x[0] + box.x[1]) / 2, y: (box.y[0] + box.y[1]) / 2 };
    for (const a of prev.values()) {
      const b = next.get(a.id);
      if (!b || a.cut || a.circle || a.outline.length !== b.outline.length || mid.y < a.y0 || mid.y > a.y1) continue;
      for (let i = 0; i < a.outline.length; i++) {
        const j = (i + 1) % a.outline.length;
        const [p, q, P, Q] = [a.outline[i], a.outline[j], b.outline[i], b.outline[j]];
        const off = (v: Vec2) => n.x * v.x + n.y * v.y;
        if (!near(off(p), plane) || !near(off(q), plane) || !near(off(P), off(Q))) continue;
        const span = (u: Vec2, v: Vec2): [number, number] => [Math.min(along(u), along(v)), Math.max(along(u), along(v))];
        const s = span(p, q);
        if (mid.x < s[0] || mid.x > s[1]) continue;
        const by = off(P) - plane;
        const d = { x: shift1(box.x[0], box.x[1], s, span(P, Q)), y: shift1(box.y[0], box.y[1], [a.y0, a.y1], [b.y0, b.y1]) };
        return {
          ...(Math.abs(by) > 1e-8 ? { face: { ...face, origin: { x: round(face.origin.x + n.x * by), y: round(face.origin.y + n.y * by) } } } : {}),
          ...moveDimensioned(f, d, { x: [[along(p), along(P)], [along(q), along(Q)]], y: [[a.y0, b.y0], [a.y1, b.y1]] }),
        } as Partial<SketchFeature>;
      }
    }
    return {};
  }
  const e = f.elevation ?? 0;
  const mid = { x: (box.x[0] + box.x[1]) / 2, y: (box.y[0] + box.y[1]) / 2 };
  const before = (h: Host) => (order.get(h.id) ?? Infinity) < (order.get(f.id) ?? 0);
  // on top of a body, or on the floor of a pocket
  const host = smallest([...prev.values()].filter((h) => before(h) && near(e, h.cut ? h.y0 : h.y1) && inside(h.outline, mid)));
  const n = host && next.get(host.id);
  if (!host || !n) return {};
  const y = host.cut ? n.y0 : n.y1;
  const up = !near(y, e) && !f.params?.elevation ? { elevation: round(y) } : {};
  const lines: { x: Lines; y: Lines } = { x: [], y: [] };
  for (const a of prev.values()) {
    const b = next.get(a.id);
    if (!b || a.outline.length !== b.outline.length) continue;
    const pairs: [Vec2, Vec2][] = a.circle && b.circle ? [[{ x: a.circle.cx, y: a.circle.cy }, { x: b.circle.cx, y: b.circle.cy }]] : a.outline.map((p, i) => [p, b.outline[i]]);
    // the body the sketch lies on comes first
    lines.x[a === host ? 'unshift' : 'push'](...pairs.map(([p, q]): [number, number] => [p.x, q.x]));
    lines.y[a === host ? 'unshift' : 'push'](...pairs.map(([p, q]): [number, number] => [p.y, q.y]));
  }
  return { ...up, ...moveDimensioned(f, joined(doc, f.id, cuts) ? onTop(host, n, box.x, box.y) : { x: 0, y: 0 }, lines) } as Partial<SketchFeature>;
}

const holeRow = (doc: FormaDocument, h: HoleFeature) =>
  doc.features.filter((f): f is HoleFeature => f.type === 'hole' && f.target === h.target && f.diameter === h.diameter && near(f.point.y, h.point.y) && same(f.normal, h.normal)).map((f) => f.point);

/** Drawing points of a model that hand-set dimensions can lie on, by what makes them. */
function drawingRefs(doc: FormaDocument, hosts: Hosts): Map<string, Vec3> {
  const out = new Map<string, Vec3>();
  const ring = (key: string, cx: number, cz: number, r: number, y: number) =>
    [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, b], i) => out.set(`${key}/${i}`, { x: cx + a * r, y, z: cz + b * r }));
  for (const h of hosts.values())
    for (const end of ['y0', 'y1'] as const) {
      if (h.circle) ring(`${h.id}/${end}`, h.circle.cx, h.circle.cy, h.circle.r, h[end]);
      else h.outline.forEach((p, i) => out.set(`${h.id}/${end}/${i}`, { x: p.x, y: h[end], z: p.y }));
    }
  for (const f of doc.features) {
    if (f.type !== 'hole') continue;
    const { x, y, z } = f.point;
    const r = f.diameter / 2;
    if (Math.abs(f.normal.y) > 0.999) {
      ring(f.id, x, z, r, y);
      if (f.depth) ring(`${f.id}/end`, x, z, r, y - f.normal.y * f.depth);
    } else {
      const u = Math.abs(f.normal.x) > 0.999 ? { x: 0, z: 1 } : { x: 1, z: 0 };
      [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, b], i) => out.set(`${f.id}/${i}`, { x: x + u.x * a * r, y: y + b * r, z: z + u.z * a * r }));
    }
  }
  return out;
}

/** First-angle views in mm, as projected by the kernel (SVG: y down). */
const VIEW: Record<SheetDim['view'], (p: Vec3) => [number, number]> = {
  front: (p) => [p.x * 1000, -p.y * 1000],
  top: (p) => [p.x * 1000, p.z * 1000],
  left: (p) => [p.z * 1000, -p.y * 1000],
};

function followSheet(prev: FormaDocument, next: FormaDocument, ph: Hosts, nh: Hosts): FormaDocument {
  const sheet = next.sheet;
  if (!sheet?.dims?.length && !sheet?.notes?.length) return next;
  const a = drawingRefs(prev, ph);
  const b = drawingRefs(next, nh);
  const map = (view: SheetDim['view'], p: [number, number]): [number, number] => {
    const votes = new Map<string, { n: number; at: [number, number] }>();
    for (const [key, w] of a) {
      const v = VIEW[view](w);
      const to = b.get(key);
      if (!to || Math.abs(v[0] - p[0]) > 0.03 || Math.abs(v[1] - p[1]) > 0.03) continue;
      const q = VIEW[view](to).map((x) => Math.round(x * 1e4) / 1e4) as [number, number];
      const k = q.join();
      votes.set(k, { n: (votes.get(k)?.n ?? 0) + 1, at: q });
    }
    const best = [...votes.values()].sort((x, y) => y.n - x.n)[0];
    return best && Math.hypot(best.at[0] - p[0], best.at[1] - p[1]) > 0.05 ? best.at : p;
  };
  const dims = sheet.dims?.map((d) => ({ ...d, a: map(d.view, d.a), b: map(d.view, d.b) }));
  const notes = sheet.notes?.map((n) => ({ ...n, p: map(n.view, n.p) }));
  if (same(dims, sheet.dims) && same(notes, sheet.notes)) return next;
  return { ...next, sheet: { ...sheet, ...(dims ? { dims } : {}), ...(notes ? { notes } : {}) } };
}

/** Moves everything that sits on changed bodies along. `count`: how many features moved. */
export function followBodies(prev: FormaDocument, edited: FormaDocument): { doc: FormaDocument; count: number } {
  const old = new Map(prev.features.map((f) => [f.id, f]));
  if (prev.features.length === edited.features.length && edited.features.every((f) => old.get(f.id) === f)) return { doc: edited, count: 0 };
  const ph = hostsOf(prev);
  let nh = hostsOf(edited);
  if ([...ph.values()].every((h) => !nh.has(h.id) || sameHost(h, nh.get(h.id)!))) return { doc: edited, count: 0 };

  // only what this edit left alone
  const own = (f: Feature): boolean => {
    const o = old.get(f.id);
    if (!o || o.type !== f.type) return false;
    if (f.type === 'hole' || f.type === 'moveface') return same(o, f);
    if (f.type === 'fillet') return f.edges === 'picked' && same((o as typeof f).points, f.points);
    return isSketch(f) && same(o, f);
  };
  const free = new Set(edited.features.filter(own).map((f) => f.id));
  const order = new Map(prev.features.map((f, i) => [f.id, i]));
  const cuts = new Map<string, string>();
  const visit = (s: SolidShape) => {
    for (const c of s.cuts) cuts.set(c.id, s.id);
    s.booleans.forEach((b) => visit(b.tool));
  };
  rebuild(prev).solids.forEach(visit);

  let doc = edited;
  const touched = new Set<string>();
  // a sketch on a moved body moves its own body, so go on until nothing changes (one round per storey of the part)
  for (let round_ = 0; round_ < 8; round_++) {
    let changed = false;
    const features = doc.features.map((f) => {
      if (!free.has(f.id)) return f;
      const o = old.get(f.id)!;
      let patch: object = {};
      if (o.type === 'hole') {
        const p = mapPoint(ph, nh, o.point, holeRow(prev, o), Math.abs(o.normal.y) > 0.999);
        if (p && moved(p, o.point)) patch = { point: rounded(p) };
      } else if (o.type === 'moveface') {
        const p = mapPoint(ph, nh, o.point);
        if (p && moved(p, o.point)) patch = { point: rounded(p) };
      } else if (o.type === 'fillet') {
        const points = (o.points ?? []).map((q) => mapWithHoles(ph, nh, prev, doc, q) ?? q);
        if (points.some((q, i) => moved(q, o.points![i]))) patch = { points: points.map(rounded) };
      } else if (isSketch(o)) patch = followSketch(o, ph, nh, prev, cuts, order);
      const g = Object.keys(patch).length ? ({ ...f, ...o, ...patch } as Feature) : f;
      if (same(g, f)) return f;
      changed = true;
      touched.add(f.id);
      return g;
    });
    if (!changed) break;
    doc = { ...doc, features };
    nh = hostsOf(doc);
  }

  const threads = doc.threads?.map((t) => {
    if (!same(prev.threads?.find((x) => x.id === t.id), t)) return t;
    const [x, y, z] = t.start;
    const p = mapWithHoles(ph, nh, prev, doc, { x, y, z }, true);
    return p && moved(p, { x, y, z }) ? { ...t, start: [round(p.x), round(p.y), round(p.z)] as [number, number, number] } : t;
  });
  const pmi = doc.pmi?.map((n) => {
    if (!same(prev.pmi?.find((x) => x.id === n.id), n)) return n;
    const [x, y, z] = n.p;
    const p = mapWithHoles(ph, nh, prev, doc, { x, y, z }, Math.abs(n.n[1]) > 0.999);
    if (!p || !moved(p, { x, y, z })) return n;
    const q: [number, number, number] = [round(p.x), round(p.y), round(p.z)];
    const cyl = 'cyl' in n && n.cyl ? { cyl: { ...n.cyl, c: n.cyl.c.map((v, i) => v + q[i] - n.p[i]) as [number, number, number] } } : {};
    return { ...n, p: q, ...cyl };
  });
  doc = { ...doc, ...(threads ? { threads } : {}), ...(pmi ? { pmi } : {}) };
  return { doc: followSheet(prev, doc, ph, nh), count: touched.size };
}
