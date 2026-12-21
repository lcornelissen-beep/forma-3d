/**
 * Turned part (lathe part, flange, hub, shaft, bush) from a drawing-like description in millimetres:
 * stacked outer diameters, a stepped bore, 45° chamfers and hole patterns on pitch circles. The code
 * works out every world position, so holes always start on the right face and point into the material.
 *
 * Axis: vertical (world y) through plan point `at`; z = 0 is the bottom face, heights go up.
 * Angles: as seen from above in the top view, 0° = +x, counter-clockwise (90° = −z, "up" in the top view),
 * the same as in the circle view of a drawing that looks at the top face.
 */
import { newId, type Feature, type HoleFeature, type Vec2 } from './model';
import { METRIC_COARSE } from './threads';
import { PartBuilder } from './toolbox/build';

export interface TurnedHoleSpec {
  /** drill Ø mm (threads: tap drill, default nominal − pitch) */
  d?: number;
  thread?: string;
  /** drill depth mm; missing = through */
  depth?: number;
  /** face the drill starts from (default top); the code finds that face at the hole's radius */
  from?: 'top' | 'bottom';
  /** height of that face (mm) when there are several at the same radius; default: the outermost one */
  z?: number;
  /** pitch circle Ø mm (0 or missing = on the axis) */
  pcd?: number;
  count?: number;
  start_deg?: number;
  /** explicit angles instead of count/start_deg */
  angles?: number[];
  /** the pattern repeats around each of these centres (e.g. 4 groups of 6× M4 on Ø34) */
  around?: { pcd: number; count?: number; start_deg?: number; angles?: number[] };
  /** radial hole at height z (mm), drilled from the outer surface towards the axis */
  radial?: boolean;
  /** counterbore [Ø, depth] or countersink Ø (90°) */
  cbore?: [number, number];
  csk?: number;
  name?: string;
}

export interface TurnedPartSpec {
  name: string;
  /** plan position of the axis in m (default 0, 0) */
  at?: { x: number; z: number };
  material?: string;
  /** outer diameters from the bottom up: [Ø mm, length mm] */
  outer?: [number, number][];
  /** bore from the bottom up: [Ø mm, length mm], Ø 0 = solid; the rest of the length is solid */
  bore?: [number, number][];
  /** instead of outer/bore: closed profile [r mm, z mm] */
  profile?: [number, number][];
  /** 45° chamfers: [Ø at the corner, z of the corner, size mm] */
  chamfers?: [number, number, number][];
  holes?: TurnedHoleSpec[];
}

export interface TurnedPartResult {
  features: Feature[];
  /** what was made and where, for the AI to check against the drawing */
  notes: string[];
  error?: string;
}

const r5 = (v: number) => Math.round(v * 1e5) / 1e5;
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);

/** Closed (r, z) profile from stacked outer diameters and a stepped bore (bottom to top). */
export function stepProfile(outer: [number, number][], bore: [number, number][] = []): [number, number][] {
  const H = outer.reduce((s, [, l]) => s + l, 0);
  const pts: [number, number][] = [];
  // inner side, top to bottom; then outer side bottom to top
  const inner: [number, number][] = [];
  let z = 0;
  const steps = bore.filter(([, l]) => l > 0);
  const used = steps.reduce((s, [, l]) => s + l, 0);
  const all: [number, number][] = used < H - 1e-9 ? [...steps, [0, H - used]] : steps;
  for (const [d, l] of all) {
    inner.push([d / 2, z], [d / 2, z + l]);
    z += l;
  }
  z = 0;
  const outerPts: [number, number][] = [];
  for (const [d, l] of outer) {
    outerPts.push([d / 2, z], [d / 2, z + l]);
    z += l;
  }
  pts.push(...inner.slice().reverse(), ...outerPts);
  // drop repeated points and points on a straight line
  const clean: [number, number][] = [];
  for (const p of pts) {
    const q = clean[clean.length - 1];
    if (q && Math.abs(q[0] - p[0]) < 1e-9 && Math.abs(q[1] - p[1]) < 1e-9) continue;
    clean.push(p);
  }
  const out: [number, number][] = [];
  for (let i = 0; i < clean.length; i++) {
    const a = clean[(i - 1 + clean.length) % clean.length];
    const b = clean[i];
    const c = clean[(i + 1) % clean.length];
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cross) > 1e-9) out.push(b);
  }
  return out;
}

/** Cuts a 45° chamfer of `size` into the profile corner nearest to (r, z). */
export function chamferCorner(profile: [number, number][], r: number, z: number, size: number): [number, number][] | null {
  let best = -1;
  let bd = Infinity;
  profile.forEach(([pr, pz], i) => {
    const d = Math.hypot(pr - r, pz - z);
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  if (best < 0 || bd > 0.6) return null;
  const n = profile.length;
  const p = profile[best];
  const a = profile[(best - 1 + n) % n];
  const b = profile[(best + 1) % n];
  const towards = (q: [number, number]): [number, number] | null => {
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len <= size + 1e-6) return null;
    return [p[0] + ((q[0] - p[0]) / len) * size, p[1] + ((q[1] - p[1]) / len) * size];
  };
  const pa = towards(a);
  const pb = towards(b);
  if (!pa || !pb || p[0] < 1e-9) return null;
  return [...profile.slice(0, best), pa, pb, ...profile.slice(best + 1)];
}

/** Heights where the vertical line at radius r crosses the profile, sorted. */
function crossings(profile: [number, number][], r: number): number[] {
  const zs: number[] = [];
  for (let i = 0; i < profile.length; i++) {
    const [r1, z1] = profile[i];
    const [r2, z2] = profile[(i + 1) % profile.length];
    if ((r1 <= r && r < r2) || (r2 <= r && r < r1)) zs.push(z1 + ((r - r1) / (r2 - r1)) * (z2 - z1));
  }
  return zs.sort((x, y) => x - y);
}

/** Outer radius of the profile at height z (largest r where the horizontal line crosses). */
function outerRadiusAt(profile: [number, number][], z: number): number {
  let best = 0;
  for (let i = 0; i < profile.length; i++) {
    const [r1, z1] = profile[i];
    const [r2, z2] = profile[(i + 1) % profile.length];
    if ((z1 <= z && z < z2) || (z2 <= z && z < z1)) best = Math.max(best, r1 + ((z - z1) / (z2 - z1)) * (r2 - r1));
  }
  return best;
}

function insideProfile(profile: [number, number][], r: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = profile.length - 1; i < profile.length; j = i++) {
    const [ri, zi] = profile[i];
    const [rj, zj] = profile[j];
    if (zi > z !== zj > z && r < ((rj - ri) * (z - zi)) / (zj - zi) + ri) inside = !inside;
  }
  return inside;
}

const anglesOf = (o: { count?: number; start_deg?: number; angles?: number[] }): number[] =>
  Array.isArray(o.angles) && o.angles.length ? o.angles.filter(num) : Array.from({ length: Math.max(1, Math.round(o.count ?? 1)) }, (_, i) => (o.start_deg ?? 0) + (360 / Math.max(1, Math.round(o.count ?? 1))) * i);

/** Plan offset (mm) for radius r at angle a (degrees, CCW seen from above, 0° = +x, 90° = −z). */
const polar = (r: number, a: number): Vec2 => ({ x: r * Math.cos((a * Math.PI) / 180), y: -r * Math.sin((a * Math.PI) / 180) });

export function buildTurnedPart(spec: TurnedPartSpec, id: (prefix: string) => string = newId): TurnedPartResult {
  const fail = (error: string): TurnedPartResult => ({ features: [], notes: [], error });
  if (!spec || typeof spec.name !== 'string') return fail('turned_part needs a name.');
  let profile: [number, number][];
  if (Array.isArray(spec.profile) && spec.profile.length >= 3) {
    if (!spec.profile.every((p) => Array.isArray(p) && num(p[0]) && num(p[1]) && p[0] >= 0)) return fail('profile: [[r mm ≥ 0, z mm], …].');
    profile = spec.profile.map(([r, z]) => [r, z]);
  } else {
    if (!Array.isArray(spec.outer) || !spec.outer.length || !spec.outer.every((s) => Array.isArray(s) && num(s[0]) && num(s[1]) && s[0] > 0 && s[1] > 0)) return fail('outer: [[Ø mm, length mm], …] from the bottom up.');
    const bore = (spec.bore ?? []).filter((s) => Array.isArray(s) && num(s[0]) && num(s[1]) && s[0] >= 0 && s[1] > 0);
    const H = spec.outer.reduce((s, [, l]) => s + l, 0);
    if (bore.reduce((s, [, l]) => s + l, 0) > H + 1e-6) return fail(`bore is longer than the part (${H} mm).`);
    // the bore must stay inside the outer contour everywhere it runs
    let bz = 0;
    for (const [d, l] of bore) {
      let oz = 0;
      for (const [od, ol] of spec.outer) {
        if (d > 0 && oz < bz + l - 1e-9 && oz + ol > bz + 1e-9 && d >= od) return fail(`bore Ø${d} at z ${bz}–${bz + l} is not smaller than the outer Ø${od} there.`);
        oz += ol;
      }
      bz += l;
    }
    profile = stepProfile(spec.outer, bore);
  }
  const notes: string[] = [];
  for (const c of spec.chamfers ?? []) {
    if (!Array.isArray(c) || !c.every(num)) continue;
    const next = chamferCorner(profile, c[0] / 2, c[1], c[2]);
    if (next) profile = next;
    else notes.push(`chamfer at Ø${c[0]} z ${c[1]} not applied (no corner there or too big)`);
  }
  const at = spec.at && num(spec.at.x) && num(spec.at.z) ? { x: spec.at.x, y: spec.at.z } : { x: 0, y: 0 };
  const pb = new PartBuilder(id, spec.name, at, spec.material ?? 'steel');
  pb.revolve(profile);
  const { features, body } = pb.result();
  const zMax = Math.max(...profile.map((p) => p[1]));
  const rMax = Math.max(...profile.map((p) => p[0]));
  notes.push(`${spec.name}: Ø${r5(rMax * 2)} × ${r5(zMax - Math.min(...profile.map((p) => p[1])))} mm, axis vertical at x ${at.x} m, z ${at.y} m`);
  const holes: HoleFeature[] = [];
  for (const [hi, h] of (spec.holes ?? []).entries()) {
    if (!h || typeof h !== 'object') continue;
    const pitch = h.thread ? METRIC_COARSE[h.thread] : undefined;
    if (h.thread && !pitch) return fail(`holes[${hi}]: unknown thread ${h.thread} (metric coarse M3–M30).`);
    const d = num(h.d) ? h.d! : h.thread && pitch ? Number(h.thread.slice(1)) - pitch : NaN;
    if (!(d > 0)) return fail(`holes[${hi}]: needs d (drill Ø mm) or thread.`);
    const centres = h.around ? anglesOf(h.around).map((a) => polar(h.around!.pcd / 2, a)) : [{ x: 0, y: 0 }];
    const own = anglesOf(h).map((a) => polar((h.pcd ?? 0) / 2, a));
    const label = h.name ?? (h.thread ? `Gewinde ${h.thread}` : `Bohrung Ø${r5(d)}`);
    const kind = h.thread ? 'thread' : h.cbore ? 'counterbore' : h.csk ? 'countersink' : 'simple';
    let n = 0;
    for (const c of centres)
      for (const o of h.radial ? [{ x: 0, y: 0 }] : own) {
        const p = { x: c.x + o.x, y: c.y + o.y };
        let point: { x: number; y: number; z: number };
        let normal: { x: number; y: number; z: number };
        if (h.radial) {
          if (!num(h.z)) return fail(`holes[${hi}]: a radial hole needs z (height mm).`);
          for (const a of anglesOf(h)) {
            const R = outerRadiusAt(profile, h.z!);
            if (!(R > 0)) return fail(`holes[${hi}]: no outer surface at z ${h.z} mm.`);
            const dir = polar(1, a);
            holes.push(hole(`${label} #${++n}`, { x: at.x + (dir.x * R) / 1000, y: h.z! / 1000, z: at.y + (dir.y * R) / 1000 }, { x: dir.x, y: 0, z: dir.y }));
          }
          continue;
        }
        const r = Math.hypot(p.x, p.y);
        const zs = crossings(profile, r);
        if (!zs.length) return fail(`holes[${hi}]: at radius ${r5(r)} mm (Ø${r5(2 * r)}) there is no material — check pcd/around against the outer Ø${r5(rMax * 2)}.`);
        const up = h.from === 'bottom';
        // faces met from that side: the entry heights where drilling goes into material
        const faces = zs.filter((z) => insideProfile(profile, r, z + (up ? 0.05 : -0.05)));
        const face = num(h.z) ? faces.reduce((b, z) => (Math.abs(z - h.z!) < Math.abs(b - h.z!) ? z : b), faces[0] ?? NaN) : up ? Math.min(...faces) : Math.max(...faces);
        if (!num(face)) return fail(`holes[${hi}]: no ${up ? 'bottom' : 'top'} face at radius ${r5(r)} mm.`);
        if (num(h.z) && Math.abs(face - h.z!) > 0.5) notes.push(`${label}: no face at z ${h.z} for radius ${r5(r)}, used z ${r5(face)}`);
        point = { x: r5(at.x + p.x / 1000), y: r5(face / 1000), z: r5(at.y + p.y / 1000) };
        normal = { x: 0, y: up ? -1 : 1, z: 0 };
        holes.push(hole(`${label} #${++n}`, point, normal));
      }
    const where = h.radial ? `radial at z ${h.z} mm` : `${h.around ? `${anglesOf(h.around).length} groups on Ø${h.around.pcd}, each ` : ''}${own.length}× on Ø${h.pcd ?? 0} from the ${h.from === 'bottom' ? 'bottom' : 'top'}`;
    notes.push(`${n}× ${label} ${where}${h.depth ? `, ${h.depth} mm deep` : ', through'}`);

    function hole(name: string, pt: { x: number; y: number; z: number }, nm: { x: number; y: number; z: number }): HoleFeature {
      return {
        id: id('hole'),
        type: 'hole',
        name,
        target: body,
        point: { x: r5(pt.x), y: r5(pt.y), z: r5(pt.z) },
        normal: { x: r5(nm.x), y: r5(nm.y), z: r5(nm.z) },
        kind,
        diameter: r5(d / 1000),
        ...(num(h.depth) && h.depth! > 0 ? { depth: r5(h.depth! / 1000) } : {}),
        ...(h.thread ? { thread: h.thread } : {}),
        ...(kind === 'counterbore' && h.cbore ? { headDiameter: r5(h.cbore[0] / 1000), headDepth: r5(h.cbore[1] / 1000) } : {}),
        ...(kind === 'countersink' && h.csk ? { headDiameter: r5(h.csk / 1000), angle: 90 } : {}),
      };
    }
  }
  return { features: [...features, ...holes], notes };
}
