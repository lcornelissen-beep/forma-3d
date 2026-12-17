import type { FrameSpec, Vec2, Vec3 } from './model';
import { expandPolyline, signedArea } from './sketch';

/**
 * Weldments: steel sections (EN/DIN) laid along the straight pieces of a line, joined with mitre
 * or butt joints, and the cut list (lengths, saw angles, weight). All sizes in metres.
 */

export type SectionKind = 'shs' | 'rhs' | 'chs' | 'angle' | 'flat' | 'ipe' | 'upe';

export interface SectionDef {
  id: string;
  kind: SectionKind;
  /** standard of the size table */
  norm: string;
  /** sizes in mm: shs/rhs h, b, t; chs d, t; angle a, b, t; flat b, t; ipe/upe h, b, tw, tf, r */
  dims: number[];
}

const mm = (v: number) => v / 1000;

export const SECTIONS: SectionDef[] = [
  ...[[20, 2], [30, 2], [40, 3], [50, 3], [60, 4], [80, 4], [100, 5]].map(([a, t]) => ({ id: `shs-${a}x${a}x${t}`, kind: 'shs' as const, norm: 'EN 10219', dims: [a, a, t] })),
  ...[[40, 20, 2], [60, 40, 3], [80, 40, 3], [100, 50, 4], [120, 60, 4]].map(([h, b, t]) => ({ id: `rhs-${h}x${b}x${t}`, kind: 'rhs' as const, norm: 'EN 10219', dims: [h, b, t] })),
  ...[[21.3, 2], [33.7, 2.6], [42.4, 2.6], [48.3, 3.2], [60.3, 3.2], [76.1, 3.6]].map(([d, t]) => ({ id: `chs-${d}x${t}`, kind: 'chs' as const, norm: 'EN 10219', dims: [d, t] })),
  ...[[30, 3], [40, 4], [50, 5], [60, 6], [80, 8]].map(([a, t]) => ({ id: `l-${a}x${a}x${t}`, kind: 'angle' as const, norm: 'EN 10056', dims: [a, a, t] })),
  ...[[30, 5], [40, 5], [50, 8], [60, 10]].map(([b, t]) => ({ id: `fl-${b}x${t}`, kind: 'flat' as const, norm: 'EN 10058', dims: [b, t] })),
  ...[[80, 46, 3.8, 5.2, 5], [100, 55, 4.1, 5.7, 7], [120, 64, 4.4, 6.3, 7], [140, 73, 4.7, 6.9, 7], [160, 82, 5, 7.4, 9], [200, 100, 5.6, 8.5, 12]].map(([h, b, tw, tf, r]) => ({ id: `ipe-${h}`, kind: 'ipe' as const, norm: 'EN 10365', dims: [h, b, tw, tf, r] })),
  ...[[80, 50, 4, 7, 10], [100, 55, 4.5, 7.5, 10], [120, 60, 5, 8, 12], [140, 65, 5, 9, 12]].map(([h, b, tw, tf, r]) => ({ id: `upe-${h}`, kind: 'upe' as const, norm: 'EN 10365', dims: [h, b, tw, tf, r] })),
];

export const DEFAULT_SECTION = 'shs-40x40x3';
export const STEEL_DENSITY = 7850;

export function sectionById(id: string): SectionDef | undefined {
  return SECTIONS.find((s) => s.id === id);
}

const fmt = (v: number) => String(v).replace('.', ',');

/** Short name as on a cut list: "Quadratrohr 40×40×3", "IPE 120", "L 50×50×5". */
export function sectionLabel(s: SectionDef, lang: 'de' | 'en' = 'de'): string {
  const d = s.dims.map((v) => (lang === 'de' ? fmt(v) : String(v)));
  switch (s.kind) {
    case 'shs':
      return `${lang === 'de' ? 'Quadratrohr' : 'SHS'} ${d[0]}×${d[1]}×${d[2]}`;
    case 'rhs':
      return `${lang === 'de' ? 'Rechteckrohr' : 'RHS'} ${d[0]}×${d[1]}×${d[2]}`;
    case 'chs':
      return `${lang === 'de' ? 'Rundrohr' : 'CHS'} ${d[0]}×${d[1]}`;
    case 'angle':
      return `L ${d[0]}×${d[1]}×${d[2]}`;
    case 'flat':
      return `${lang === 'de' ? 'Flachstahl' : 'Flat bar'} ${d[0]}×${d[1]}`;
    case 'ipe':
      return `IPE ${d[0]}`;
    case 'upe':
      return `UPE ${d[0]}`;
  }
}

export interface Ring {
  points: Vec2[];
  bulges: number[];
}

/** Cross-section centred on its bounding box: outer ring, optional inner ring (tubes), width (local x) and height (local y). */
export interface Section {
  outer: Ring;
  inner?: Ring;
  /** round tubes: exact circles */
  circle?: { r: number; ri: number };
  w: number;
  h: number;
  /** cross-section area (m²) */
  area: number;
}

/** Closed polygon with a fillet radius per corner (0 = sharp): points + bulges (one per segment). */
export function filletPolygon(pts: Vec2[], radii: number[]): Ring {
  const n = pts.length;
  const outP: Vec2[] = [];
  const outB: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const r = radii[i] ?? 0;
    const a = pts[(i + n - 1) % n];
    const b = pts[(i + 1) % n];
    const d1 = norm2({ x: p.x - a.x, y: p.y - a.y });
    const d2 = norm2({ x: b.x - p.x, y: b.y - p.y });
    const cross = d1.x * d2.y - d1.y * d2.x;
    const turn = Math.atan2(cross, d1.x * d2.x + d1.y * d2.y);
    if (r <= 0 || Math.abs(turn) < 1e-9) {
      outP.push(p);
      outB.push(0);
      continue;
    }
    const trim = r * Math.tan(Math.abs(turn) / 2);
    outP.push({ x: p.x - d1.x * trim, y: p.y - d1.y * trim });
    outB.push(Math.tan(turn / 4));
    outP.push({ x: p.x + d2.x * trim, y: p.y + d2.y * trim });
    outB.push(0);
  }
  return { points: outP, bulges: outB };
}

function norm2(v: Vec2): Vec2 {
  const l = Math.hypot(v.x, v.y) || 1;
  return { x: v.x / l, y: v.y / l };
}

const ringArea = (r: Ring) => Math.abs(signedArea(expandPolyline(r.points, true, r.bulges)));

function rect(w: number, h: number, r: number): Ring {
  const x = w / 2;
  const y = h / 2;
  return filletPolygon([{ x: -x, y: -y }, { x, y: -y }, { x, y }, { x: -x, y }], [r, r, r, r]);
}

/** Cross-section of a standard section (EN 10219 tubes: outer radius 2t, inner t). */
export function sectionShape(s: SectionDef): Section {
  const d = s.dims.map(mm);
  switch (s.kind) {
    case 'shs':
    case 'rhs': {
      // h along local y (up), b along local x
      const [h, b, t] = d;
      const outer = rect(b, h, 2 * t);
      const inner = rect(b - 2 * t, h - 2 * t, t);
      return { outer, inner, w: b, h, area: ringArea(outer) - ringArea(inner) };
    }
    case 'chs': {
      const [dd, t] = d;
      const r = dd / 2;
      const ri = r - t;
      // ring as two half circles (bulge 1) for the preview and areas; the kernel uses exact circles
      const circ = (q: number): Ring => ({ points: [{ x: -q, y: 0 }, { x: q, y: 0 }], bulges: [1, 1] });
      return { outer: circ(r), inner: circ(ri), circle: { r, ri }, w: dd, h: dd, area: Math.PI * (r * r - ri * ri) };
    }
    case 'angle': {
      // legs along +x and +y from the heel, then centred on the bounding box; root radius ≈ t
      const [a, b, t] = d;
      const pts = [{ x: 0, y: 0 }, { x: b, y: 0 }, { x: b, y: t }, { x: t, y: t }, { x: t, y: a }, { x: 0, y: a }].map((p) => ({ x: p.x - b / 2, y: p.y - a / 2 }));
      const outer = filletPolygon(pts, [0, 0, 0, t, 0, 0]);
      return { outer, w: b, h: a, area: ringArea(outer) };
    }
    case 'flat': {
      const [b, t] = d;
      const outer = rect(t, b, 0);
      return { outer, w: t, h: b, area: b * t };
    }
    case 'ipe': {
      const [h, b, tw, tf, r] = d;
      const x = b / 2;
      const y = h / 2;
      const w = tw / 2;
      const pts = [
        { x: -x, y: -y }, { x, y: -y }, { x, y: -y + tf }, { x: w, y: -y + tf }, { x: w, y: y - tf }, { x, y: y - tf },
        { x, y }, { x: -x, y }, { x: -x, y: y - tf }, { x: -w, y: y - tf }, { x: -w, y: -y + tf }, { x: -x, y: -y + tf },
      ];
      const outer = filletPolygon(pts, [0, 0, 0, r, r, 0, 0, 0, 0, r, r, 0]);
      return { outer, w: b, h, area: ringArea(outer) };
    }
    case 'upe': {
      // web on the left, flanges to the right; centred on the bounding box
      const [h, b, tw, tf, r] = d;
      const pts = [{ x: 0, y: 0 }, { x: b, y: 0 }, { x: b, y: tf }, { x: tw, y: tf }, { x: tw, y: h - tf }, { x: b, y: h - tf }, { x: b, y: h }, { x: 0, y: h }].map((p) => ({ x: p.x - b / 2, y: p.y - h / 2 }));
      const outer = filletPolygon(pts, [0, 0, 0, r, r, 0, 0, 0]);
      return { outer, w: b, h, area: ringArea(outer) };
    }
  }
}

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const mul = (a: Vec3, k: number): Vec3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const len = (a: Vec3) => Math.hypot(a.x, a.y, a.z);
const unit = (a: Vec3): Vec3 => mul(a, 1 / (len(a) || 1));

/** End of a member: square, or cut by a plane through `point` with outward normal `normal`. */
export interface MemberEnd {
  point: Vec3;
  normal: Vec3;
  /** saw angle from square (degrees) */
  angle: number;
}

/** One straight member (world coordinates, y up): profile in (x, up) swept along dir. */
export interface Member {
  /** start of the prism (before any mitre extension) and unit axes: x × up = dir */
  start: Vec3;
  dir: Vec3;
  x: Vec3;
  up: Vec3;
  /** prism from −ext0 to length + ext1 along dir (mitres cut it back to the end planes) */
  length: number;
  ext0: number;
  ext1: number;
  cut0?: MemberEnd;
  cut1?: MemberEnd;
  /** long-point length for the saw */
  cutLength: number;
  /** length of the volume (along the centre line) */
  axisLength: number;
}

/** Fillet weld bead along one straight piece: triangle (root, leg on the incoming member, leg on the face) swept by `along`. */
export interface WeldBead {
  tri: [Vec3, Vec3, Vec3];
  along: Vec3;
}

export interface Frame {
  section: Section;
  def: SectionDef;
  members: Member[];
  /** fillet welds at the butt joints (spec.weld) */
  welds?: WeldBead[];
  /** total seam length (m) */
  weldLength?: number;
}

/** Half size of the section seen along a direction v (⊥ dir): bounding-box extent. */
function halfExtent(m: { x: Vec3; up: Vec3 }, s: Section, v: Vec3): number {
  return (Math.abs(dot(v, m.x)) * s.w) / 2 + (Math.abs(dot(v, m.up)) * s.h) / 2;
}

/**
 * Members along a polyline in world coordinates. `planeNormal` (world) is the normal of the sketch plane:
 * members lying in it keep the section's height in the plane (vertical members turn with it).
 */
export function frameMembers(points: Vec3[], closed: boolean, spec: FrameSpec, planeNormal: Vec3): Frame | null {
  const def = sectionById(spec.section);
  if (!def) return null;
  const s = sectionShape(def);
  const n = points.length;
  const segs = closed ? n : n - 1;
  if (segs < 1) return null;
  const roll = ((spec.roll ?? 0) * Math.PI) / 180;
  const base = Array.from({ length: segs }, (_, i) => {
    const a = points[i];
    const b = points[(i + 1) % n];
    const L = len(sub(b, a));
    const dir = unit(sub(b, a));
    // plan frames: the section stands upright (up = world up); frames in a vertical or sloped plane keep
    // the section's height in that plane (up across the member, x out of the plane)
    const Y = { x: 0, y: 1, z: 0 };
    let up0 = Math.abs(planeNormal.y) > 0.999 ? Y : cross(planeNormal, dir);
    if (len(up0) < 1e-9) up0 = Math.abs(dir.y) < 0.9 ? Y : { x: 1, y: 0, z: 0 };
    up0 = unit(sub(up0, mul(dir, dot(up0, dir))));
    const hz = cross(Y, planeNormal);
    if (up0.y < -1e-9 || (Math.abs(up0.y) <= 1e-9 && dot(up0, hz) < 0)) up0 = mul(up0, -1);
    const x0 = cross(up0, dir);
    const up = add(mul(up0, Math.cos(roll)), mul(x0, -Math.sin(roll)));
    const x = cross(up, dir);
    return { a, b, L, dir, up, x };
  });
  if (base.some((m) => m.L < 1e-6)) return null;
  const members: Member[] = base.map((m) => ({ start: m.a, dir: m.dir, x: m.x, up: m.up, length: m.L, ext0: 0, ext1: 0, cutLength: m.L, axisLength: m.L }));
  const butt = spec.corner === 'butt';
  const joints: [number, number][] = [];
  // corners: between member i (in) and i + 1 (out) at points[i + 1]
  const corners = closed ? segs : segs - 1;
  for (let k = 0; k < corners; k++) {
    const i = k;
    const j = (k + 1) % segs;
    const mi = members[i];
    const mj = members[j];
    const c = base[i].b;
    const cosT = Math.max(-1, Math.min(1, dot(mi.dir, mj.dir)));
    const theta = Math.acos(cosT);
    if (theta < 1e-6) continue;
    if (theta > Math.PI - 1e-3) return null;
    if (butt) {
      // member i runs through to the far face of member j; member j starts at the near face of member i
      const ei = halfExtent(mj, s, mi.dir);
      const ej = halfExtent(mi, s, mj.dir);
      mi.length += ei;
      mi.cutLength += ei;
      mi.axisLength += ei;
      mj.start = add(mj.start, mul(mj.dir, ej));
      mj.length -= ej;
      mj.cutLength -= ej;
      mj.axisLength -= ej;
      if (spec.weld && spec.weld > 0) joints.push([i, j]);
      continue;
    }
    // mitre: plane through the corner, normal along the bisector of both directions
    const nrm = unit(add(mi.dir, mj.dir));
    const tanHalf = Math.tan(theta / 2);
    const pi = unit(sub(mj.dir, mul(mi.dir, cosT)));
    const pj = unit(sub(mi.dir, mul(mj.dir, cosT)));
    const ei = halfExtent(mi, s, pi) * tanHalf;
    const ej = halfExtent(mj, s, pj) * tanHalf;
    const angle = (theta * 90) / Math.PI;
    mi.ext1 = ei;
    mi.cut1 = { point: c, normal: nrm, angle };
    mi.cutLength += ei;
    mj.ext0 = ej;
    mj.cut0 = { point: c, normal: mul(nrm, -1), angle };
    mj.cutLength += ej;
  }
  if (members.some((m) => m.length < 1e-6)) return null;
  if (!joints.length) return { section: s, def, members };
  const welds: WeldBead[] = [];
  let weldLength = 0;
  for (const [i, j] of joints) {
    const w = filletWelds(members[i], members[j], s, spec.weld!);
    welds.push(...w.beads);
    weldLength += w.length;
  }
  return { section: s, def, members, welds, weldLength };
}

/** Is a world point inside the member's prism (section bounding box, along the axis)? */
function insideMember(m: Member, s: Section, p: Vec3): boolean {
  const d = sub(p, m.start);
  const along = dot(d, m.dir);
  if (along < -m.ext0 - 1e-9 || along > m.length + m.ext1 + 1e-9) return false;
  return Math.abs(dot(d, m.x)) <= s.w / 2 + 1e-9 && Math.abs(dot(d, m.up)) <= s.h / 2 + 1e-9;
}

/**
 * Fillet welds where member `inc` butts against the side of member `run`: around the outline of the
 * incoming section, a triangular bead with legs z = a·√2 on both parts, only where the face of `run`
 * carries it (the outer side of an L corner gets none).
 */
export function filletWelds(run: Member, inc: Member, s: Section, a: number): { beads: WeldBead[]; length: number } {
  const z = a * Math.SQRT2;
  const ring = expandPolyline(s.outer.points, true, s.outer.bulges);
  const ccw = signedArea(ring) > 0;
  const at = (q: Vec2): Vec3 => add(add(inc.start, mul(inc.x, q.x)), mul(inc.up, q.y));
  const beads: WeldBead[] = [];
  let length = 0;
  for (let k = 0; k < ring.length; k++) {
    const p = ring[k];
    const q = ring[(k + 1) % ring.length];
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const l = Math.hypot(dx, dy);
    if (l < 1e-9) continue;
    // outward normal of the outline in the section plane
    const o2 = ccw ? { x: dy / l, y: -dx / l } : { x: -dy / l, y: dx / l };
    const o = unit(add(mul(inc.x, o2.x), mul(inc.up, o2.y)));
    const P = at(p);
    const Q = at(q);
    // the face leg must rest on the running member
    const mid = add(mul(add(P, Q), 0.5), add(mul(o, z * 0.999), mul(inc.dir, -Math.min(1e-4, z * 0.1))));
    if (!insideMember(run, s, mid)) continue;
    beads.push({ tri: [P, add(P, mul(inc.dir, z)), add(P, mul(o, z))], along: sub(Q, P) });
    length += l;
  }
  return { beads, length };
}

/**
 * Point of the prism (local x, y on the section, z along the axis from the start) moved onto the end
 * plane when it lies on a mitred end cap: the side walls are ruled along the axis, so this is exact.
 */
export function memberPoint(m: Member, x: number, y: number, z: number): Vec3 {
  const p = add(add(add(m.start, mul(m.x, x)), mul(m.up, y)), mul(m.dir, z));
  const end = z <= 1e-12 ? m.cut0 : z >= m.length - 1e-12 ? m.cut1 : undefined;
  if (!end) return p;
  // along dir until (p − point)·normal = 0
  const dn = dot(m.dir, end.normal);
  if (Math.abs(dn) < 1e-9) return p;
  return add(p, mul(m.dir, -dot(sub(p, end.point), end.normal) / dn));
}

export interface CutRow {
  section: string;
  qty: number;
  /** long-point length (m) */
  length: number;
  angles: [number, number];
  /** kg per piece */
  mass: number;
}

/** Cut list: equal pieces (same section, length to 0.1 mm and angles) counted together. */
export function cutList(frames: Frame[], lang: 'de' | 'en' = 'de'): CutRow[] {
  const rows = new Map<string, CutRow>();
  for (const f of frames) {
    const label = sectionLabel(f.def, lang);
    for (const m of f.members) {
      const angles: [number, number] = [Math.round((m.cut0?.angle ?? 0) * 10) / 10, Math.round((m.cut1?.angle ?? 0) * 10) / 10].sort((a, b) => a - b) as [number, number];
      const length = Math.round(m.cutLength * 1e4) / 1e4;
      const key = `${label}|${length}|${angles.join('/')}`;
      const mass = f.section.area * m.axisLength * STEEL_DENSITY;
      const row = rows.get(key);
      if (row) row.qty++;
      else rows.set(key, { section: label, qty: 1, length, angles, mass });
    }
  }
  return [...rows.values()].sort((a, b) => a.section.localeCompare(b.section) || b.length - a.length);
}

/** Cut list as CSV (semicolon, German decimal comma for DE). */
export function cutListCsv(rows: CutRow[], lang: 'de' | 'en'): string {
  const num = (v: number, dp: number) => (lang === 'de' ? v.toFixed(dp).replace('.', ',') : v.toFixed(dp));
  const head = lang === 'de' ? ['Pos', 'Profil', 'Anzahl', 'Länge mm', 'Gehrung', 'kg/Stück', 'kg gesamt'] : ['Item', 'Section', 'Qty', 'Length mm', 'Mitre', 'kg each', 'kg total'];
  const lines = rows.map((r, i) => [String(i + 1), r.section, String(r.qty), num(r.length * 1000, 1), r.angles.map((a) => `${num(a, 1)}°`).join(' / '), num(r.mass, 2), num(r.mass * r.qty, 2)]);
  return [head, ...lines].map((l) => l.join(';')).join('\n') + '\n';
}
