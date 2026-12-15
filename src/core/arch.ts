/**
 * Roofs and stairs. Both are built as a side profile in a vertical plane, extruded horizontally:
 * a gable roof is its triangle-shaped cross section swept along the ridge, a stair its step outline
 * swept across the stair width.
 */
import type { RoofFeature, StairFeature, Vec2, WallFeature } from './model';
import { expandChain, wallGeometry } from './walls';

/**
 * Profile in a vertical plane. The plane starts at `origin` (plan) and runs along the unit plan
 * vector `u`; point (x, y) of `points` sits at origin + x·u, world height y. The body extends from
 * the plane by `length` along w = (−u.y, u.x) (keeps the frame right handed: u × up = w).
 */
export interface SideProfile {
  origin: Vec2;
  u: Vec2;
  points: Vec2[];
  length: number;
}

export function sideW(u: Vec2): Vec2 {
  return { x: -u.y, y: u.x };
}

/** Plan footprint of a side profile (rectangle). */
export function sideFootprint(s: SideProfile): Vec2[] {
  const xs = s.points.map((p) => p.x);
  const a = Math.min(...xs);
  const b = Math.max(...xs);
  const w = sideW(s.u);
  const at = (x: number, l: number) => ({ x: s.origin.x + s.u.x * x + w.x * l, y: s.origin.y + s.u.y * x + w.y * l });
  return [at(a, 0), at(b, 0), at(b, s.length), at(a, s.length)];
}

export function sideHeights(s: SideProfile): { y0: number; y1: number } {
  const ys = s.points.map((p) => p.y);
  return { y0: Math.min(...ys), y1: Math.max(...ys) };
}

/** Roof over the bounding rectangle of the room (outer wall face plus overhang). */
export function roofProfile(roof: RoofFeature, wall: WallFeature): SideProfile | null {
  const g = wallGeometry(wall);
  if (!g || !wall.closed || !(roof.thickness > 0) || !(roof.overhang >= 0)) return null;
  const pts = expandChain(g.outer);
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const o = roof.overhang;
  const minX = Math.min(...xs) - o;
  const maxX = Math.max(...xs) + o;
  const minY = Math.min(...ys) - o;
  const maxY = Math.max(...ys) + o;
  // ridge along x: the profile spans plan y; ridge along y: it spans plan x
  const alongX = roof.ridge === 'x';
  const u: Vec2 = alongX ? { x: 0, y: -1 } : { x: 1, y: 0 };
  const origin: Vec2 = alongX ? { x: minX, y: maxY } : { x: minX, y: minY };
  const span = alongX ? maxY - minY : maxX - minX;
  const length = alongX ? maxX - minX : maxY - minY;
  const top = (wall.elevation ?? 0) + wall.height;
  const t = roof.thickness;
  if (roof.kind === 'flat') return { origin, u, length, points: [{ x: 0, y: top }, { x: span, y: top }, { x: span, y: top + t }, { x: 0, y: top + t }] };
  if (!(roof.pitch > 0 && roof.pitch < 80)) return null;
  const tan = Math.tan((roof.pitch * Math.PI) / 180);
  const tv = t / Math.cos((roof.pitch * Math.PI) / 180);
  // the underside meets the outer wall face at wall height; the eaves hang lower
  const b = top - o * tan;
  if (roof.kind === 'shed') {
    const r = span * tan;
    return { origin, u, length, points: [{ x: 0, y: b }, { x: span, y: b + r }, { x: span, y: b + r + tv }, { x: 0, y: b + tv }] };
  }
  const h = (span / 2) * tan;
  return {
    origin,
    u,
    length,
    points: [
      { x: 0, y: b },
      { x: span / 2, y: b + h },
      { x: span, y: b },
      { x: span, y: b + tv },
      { x: span / 2, y: b + h + tv },
      { x: 0, y: b + tv },
    ],
  };
}

/** Run length of a stair: one tread less than risers (the last step is the upper floor). */
export function stairRun(s: StairFeature): number {
  return Math.max(1, s.steps - 1) * s.going;
}

export function stairProfile(s: StairFeature): SideProfile | null {
  if (!(s.width > 0 && s.height > 0 && s.going > 0 && Number.isInteger(s.steps) && s.steps >= 2 && s.steps <= 60)) return null;
  const a = (s.angle * Math.PI) / 180;
  const u: Vec2 = { x: Math.cos(a), y: Math.sin(a) };
  const w = sideW(u);
  const origin: Vec2 = { x: s.start.x - (w.x * s.width) / 2, y: s.start.y - (w.y * s.width) / 2 };
  const e = s.elevation ?? 0;
  const r = s.height / s.steps;
  const run = stairRun(s);
  const points: Vec2[] = [{ x: 0, y: e }];
  for (let i = 0; i < s.steps - 1; i++) {
    points.push({ x: i * s.going, y: e + (i + 1) * r });
    points.push({ x: (i + 1) * s.going, y: e + (i + 1) * r });
  }
  // last riser up to the upper floor: a short landing of one tread depth at the top
  points.push({ x: run, y: e + s.height });
  points.push({ x: run + s.going, y: e + s.height });
  points.push({ x: run + s.going, y: e + s.height - r });
  // underside: a sloped waist instead of a massive block
  const waist = Math.max(0.15, r);
  points.push({ x: run, y: e + s.height - r - waist });
  points.push({ x: s.going, y: e });
  return { origin, u, length: s.width, points: dedupe(points) };
}

function dedupe(points: Vec2[]): Vec2[] {
  return points.filter((p, i) => {
    const q = points[(i + points.length - 1) % points.length];
    return Math.abs(p.x - q.x) > 1e-9 || Math.abs(p.y - q.y) > 1e-9;
  });
}

/** Rise per step and the step rule 2r + g (comfortable: 59–65 cm). */
export function stairComfort(s: StairFeature): { rise: number; rule: number; ok: boolean } {
  const rise = s.height / s.steps;
  const rule = 2 * rise + s.going;
  return { rise, rule, ok: rule >= 0.59 && rule <= 0.65 && rise <= 0.2 };
}

/** Stair with a comfortable number of steps for a storey height. */
export function defaultStair(height: number): { steps: number; going: number } {
  const steps = Math.max(2, Math.round(height / 0.175));
  const rise = height / steps;
  const going = Math.round((0.63 - 2 * rise) * 100) / 100;
  return { steps, going: Math.min(0.32, Math.max(0.23, going)) };
}

/**
 * Wall infills under a sloped roof: the gable triangles at both ends and, for a shed roof, the
 * strip on the high side. They close the room up to the roof underside; same thickness as the wall.
 */
export function roofInfills(roof: RoofFeature, wall: WallFeature): SideProfile[] {
  const main = roofProfile(roof, wall);
  if (!main || roof.kind === 'flat') return [];
  const o = roof.overhang;
  const tw = wall.thickness;
  const span = Math.max(...main.points.map((p) => p.x));
  const top = (wall.elevation ?? 0) + wall.height;
  const tan = Math.tan((roof.pitch * Math.PI) / 180);
  const under = (x: number) => (roof.kind === 'gable' ? top + (Math.min(x, span - x) - o) * tan : top + (x - o) * tan);
  const w = sideW(main.u);
  const shift = (d: number): Vec2 => ({ x: main.origin.x + w.x * d, y: main.origin.y + w.y * d });
  const a = o;
  const b = span - o;
  const end: Vec2[] =
    roof.kind === 'gable'
      ? [{ x: a, y: top }, { x: b, y: top }, { x: span / 2, y: under(span / 2) }]
      : [{ x: a, y: top }, { x: b, y: top }, { x: b, y: under(b) }];
  const out: SideProfile[] = [
    { origin: shift(o), u: main.u, length: tw, points: end },
    { origin: shift(main.length - o - tw), u: main.u, length: tw, points: end },
  ];
  if (roof.kind === 'shed') {
    out.push({
      origin: shift(o + tw),
      u: main.u,
      length: main.length - 2 * o - 2 * tw,
      points: [{ x: b - tw, y: top }, { x: b, y: top }, { x: b, y: under(b) }, { x: b - tw, y: under(b - tw) }],
    });
  }
  return out.filter((p) => p.length > 1e-6);
}
