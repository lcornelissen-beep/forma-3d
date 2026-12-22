/**
 * Machine kit: standard machine components and whole machines built the way a machine designer would,
 * as normal FORMA features (sketch + push/pull) grouped into named parts with materials, fixed in place,
 * with joints for the motion study.
 *
 * World coordinates: x along the machine (material flow), height up, z = plan y (towards the viewer in the
 * front view). The operator side of a machine is +z, the drive side −z.
 */
import type { Feature, FormaDocument, Joint, Part, Vec2 } from './model';
import { newId } from './model';
import { beltDrive, flangeBearing, gearMotorUnit, iso15552, jawCoupling, linearAxis, operatorPanel, pillowBlock, profileGuard, proxSensor, stackLight, steppedShaft, weldFrame } from './machineElements';
import { conveyorDetailed, driveUnit, pickPlaceStation, type PickPlaceParams } from './machineAssemblies';
import { designAxis, designCylinder } from './machineDesign';

export type V3 = [number, number, number];
type Lang = 'de' | 'en';

export interface KitPart {
  name: string;
  bodies: string[];
  material?: string;
  qty?: number;
  joint?: Joint;
  /** default true: nothing is dragged by accident, motion only through joints */
  fixed?: boolean;
  /** keys of the sequence steps in which this part moves */
  steps?: string[];
  /** more pieces of the same shape (bolts, feet): offsets from the original */
  copies?: { move: V3; turn: V3 }[];
}

export interface KitStep {
  key: string;
  name: string;
  start: number;
  duration: number;
}

export interface KitResult {
  features: Feature[];
  parts: KitPart[];
  /** what was designed and why: numbers, rules, standards (shown in the chat / dialog) */
  notes: string[];
  /** machine sequence (motion study) */
  steps?: KitStep[];
}

const r3 = (v: number) => Math.round(v * 1e6) / 1e6;

/** Collects features and parts; every primitive is one sketch plus one push/pull. */
export class Kit {
  features: Feature[] = [];
  parts: KitPart[] = [];
  notes: string[] = [];
  steps: KitStep[] = [];
  constructor(public lang: Lang = 'de') {}

  L(de: string, en: string) {
    return this.lang === 'de' ? de : en;
  }

  private push(sketch: Feature, name: string, distance: number, material?: string): string {
    const pp = newId('pushpull');
    this.features.push(sketch, { id: pp, type: 'pushpull', name, target: sketch.id, distance: r3(distance), ...(material ? { material } : {}) } as Feature);
    return pp;
  }

  /** Axis-aligned box from its minimum corner (x, height, z) and size. */
  box(name: string, min: V3, size: V3, material?: string): string {
    const id = newId('rect');
    return this.push({ id, type: 'rect', name: `${name} ${this.L('Skizze', 'sketch')}`, x: r3(min[0]), y: r3(min[2]), w: r3(size[0]), h: r3(size[2]), ...(min[1] ? { elevation: r3(min[1]) } : {}) } as Feature, name, size[1], material);
  }

  /** Upright cylinder: centre of the bottom (x, height, z), radius, height. */
  cylY(name: string, c: V3, r: number, h: number, material?: string): string {
    const id = newId('circle');
    return this.push({ id, type: 'circle', name: `${name} ${this.L('Skizze', 'sketch')}`, cx: r3(c[0]), cy: r3(c[2]), r: r3(r), ...(c[1] ? { elevation: r3(c[1]) } : {}) } as Feature, name, h, material);
  }

  /** Cylinder lying along +x from `start` (centre of the left end). */
  cylX(name: string, start: V3, r: number, len: number, material?: string): string {
    const id = newId('circle');
    // sketch on a vertical plane facing +x: sketch x runs along −z, sketch y is the height
    return this.push({ id, type: 'circle', name: `${name} ${this.L('Skizze', 'sketch')}`, cx: r3(-start[2]), cy: r3(start[1]), r: r3(r), face: { origin: { x: r3(start[0]), y: 0 }, u: { x: 0, y: -1 } } } as Feature, name, len, material);
  }

  /** Cylinder lying along +z (across the machine) from `start` (centre of the back end). */
  cylZ(name: string, start: V3, r: number, len: number, material?: string): string {
    const id = newId('circle');
    // sketch on a vertical plane facing +z: sketch x = world x, sketch y = height
    return this.push({ id, type: 'circle', name: `${name} ${this.L('Skizze', 'sketch')}`, cx: r3(start[0]), cy: r3(start[1]), r: r3(r), face: { origin: { x: 0, y: r3(start[2]) }, u: { x: 1, y: 0 } } } as Feature, name, len, material);
  }

  /** Plate with any outline in the x/height plane, `thick` deep along +z from z0. */
  profileXY(name: string, pts: Vec2[], z0: number, thick: number, material?: string, bulges?: number[]): string {
    const id = newId('polyline');
    return this.push({ id, type: 'polyline', name: `${name} ${this.L('Skizze', 'sketch')}`, points: pts.map((p) => ({ x: r3(p.x), y: r3(p.y) })), closed: true, ...(bulges ? { bulges } : {}), face: { origin: { x: 0, y: r3(z0) }, u: { x: 1, y: 0 } } } as Feature, name, thick, material);
  }

  /** Plate with any outline in the z/height plane (points: x = world z, y = height), `len` long along +x from x0. */
  profileZY(name: string, pts: Vec2[], x0: number, len: number, material?: string, bulges?: number[]): string {
    const id = newId('polyline');
    // sketch on a vertical plane facing +x: sketch x runs along −z (as in cylX), so the outline is mirrored
    return this.push({ id, type: 'polyline', name: `${name} ${this.L('Skizze', 'sketch')}`, points: pts.map((p) => ({ x: r3(-p.x), y: r3(p.y) })), closed: true, ...(bulges ? { bulges: bulges.map((b) => -b) } : {}), face: { origin: { x: r3(x0), y: 0 }, u: { x: 0, y: -1 } } } as Feature, name, len, material);
  }

  /** Flat shape lying on a level (plan polygon x/z), `h` high. */
  plan(name: string, pts: Vec2[], y0: number, h: number, material?: string, bulges?: number[]): string {
    const id = newId('polyline');
    return this.push({ id, type: 'polyline', name: `${name} ${this.L('Skizze', 'sketch')}`, points: pts.map((p) => ({ x: r3(p.x), y: r3(p.y) })), closed: true, ...(bulges ? { bulges } : {}), ...(y0 ? { elevation: r3(y0) } : {}) } as Feature, name, h, material);
  }

  /**
   * Lathe part (turned profile) whose axis starts at `start` and runs along +x, +y (up) or +z: profile
   * points (a along the axis from 0, r from the axis), e.g. a shaft with chamfers, undercuts and centre
   * holes. Lying parts are drawn as a lathe mesh (no kernel needed) and exported exactly.
   */
  lathe(name: string, start: V3, axis: 'x' | 'y' | 'z', prof: [number, number][], material?: string): string {
    const id = newId('polyline');
    const rv = newId('revolve');
    // the revolve turns about the left edge minus the gap: with the gap = smallest radius the axis is at start.x
    const rmin = Math.min(...prof.map((p) => p[1]));
    this.features.push(
      { id, type: 'polyline', name: `${name} ${this.L('Profil', 'profile')}`, points: prof.map(([a, r]) => ({ x: r3(start[0] + r), y: r3(start[2] - a) })), closed: true, ...(start[1] ? { elevation: r3(start[1]) } : {}) } as Feature,
      { id: rv, type: 'revolve', name, target: id, angle: 360, axisEdge: 'left', ...(rmin > 1e-9 ? { axisGap: r3(rmin) } : {}), ...(axis !== 'y' ? { lie: axis } : {}), ...(material ? { material } : {}) } as Feature,
    );
    return rv;
  }

  /**
   * Weldment from steel sections (frames.ts) along a straight line: plan points at a height, or points
   * (x, height) on the vertical plane z = `onZ`. Gives the real section, mitres and the cut list.
   */
  weld(name: string, pts: Vec2[], closed: boolean, section: string, at: { y?: number; onZ?: number }, material = 's235+ral5015'): string {
    const id = newId('polyline');
    const pp = newId('pushpull');
    const sk = { id, type: 'polyline', name: `${name} ${this.L('Linie', 'line')}`, points: pts.map((p) => ({ x: r3(p.x), y: r3(p.y) })), closed, ...(at.onZ !== undefined ? { face: { origin: { x: 0, y: r3(at.onZ) }, u: { x: 1, y: 0 } } } : at.y ? { elevation: r3(at.y) } : {}) } as Feature;
    this.features.push(sk, { id: pp, type: 'pushpull', name, target: id, distance: 0.001, frame: { section, corner: 'miter' }, material } as Feature);
    return pp;
  }

  part(name: string, bodies: string[], opts: Omit<KitPart, 'name' | 'bodies'> = {}) {
    this.parts.push({ name, bodies, fixed: true, ...opts });
  }

  result(): KitResult {
    return { features: this.features, parts: this.parts, notes: this.notes, ...(this.steps.length ? { steps: this.steps } : {}) };
  }
}

// ---------------------------------------------------------------- standard components

/**
 * A roller (or shaft with a roll) across the machine between two side frames, with UCF flange bearings
 * bolted to the outside of both frames (their own fixed part) and a visible clamping lug so the turning
 * shows. Returns the bodies that turn.
 */
export function roller(k: Kit, o: { name: string; x: number; y: number; z?: number; r: number; face: number; inner: number; frameT: number; shaft?: number; material?: string; lug?: boolean }): string[] {
  const shaft = o.shaft ?? Math.max(0.02, Math.min(0.05, o.r * 0.45));
  const zc = o.z ?? 0;
  const zi = o.inner / 2;
  const zo = zi + o.frameT;
  const ids: string[] = [];
  ids.push(k.cylZ(o.name, [o.x, o.y, zc - o.face / 2], o.r, o.face, o.material ?? 'aluminium'));
  ids.push(k.cylZ(`${o.name} – ${k.L('Welle', 'shaft')}`, [o.x, o.y, zc - zo - 0.1], shaft, 2 * zo + 0.2, 'c45+ground'));
  // flange bearings outside the side frames (none on rollers that hang on arms)
  if (o.frameT > 0.005) {
    const bodies: string[] = [];
    let code = '';
    for (const s of [-1, 1] as const) {
      const fb = flangeBearing(k, [o.x, o.y, zc + s * zo], 'z', s, shaft * 1000);
      code = fb.code;
      bodies.push(...fb.bodies);
    }
    k.part(`${o.name} – ${k.L('Flanschlager', 'flange bearings')} ${code} (2×)`, bodies, { material: 's235+ral5015' });
  }
  if (o.lug !== false) ids.push(k.box(`${o.name} – ${k.L('Mitnehmer', 'driver lug')}`, [o.x + shaft * 0.6, o.y - shaft * 0.3, zc + zo + 0.1], [shaft * 1.6, shaft * 0.6, 0.012], 'signalRed'));
  return ids;
}

/**
 * Gear motor flange-mounted on the drive side: output shaft end at (x, y, z), the unit lies behind it
 * towards −z. Helical gear unit and IEC motor (or servo) in detail, sized by the power.
 */
export function gearMotor(k: Kit, name: string, x: number, y: number, z: number, kw: number, opts: { servo?: boolean; torque?: number } = {}): string[] {
  return gearMotorUnit(k, name, [x, y, z], 'z', -1, { kw, mount: 'flange', ...opts }).bodies;
}

/** Pneumatic cylinder (ISO 15552) along an axis: barrel part fixed, rod part as slider. Bore and stroke in m. */
export function pneumaticCylinder(k: Kit, name: string, base: V3, dir: 'x' | 'y' | 'z', bore: number, stroke: number, period = 4, steps?: string[], sign: 1 | -1 = 1): void {
  const c = iso15552(k, name, base, dir, sign, bore * 1000, stroke * 1000, dir === 'y' ? 'none' : 'foot');
  const axis: V3 = dir === 'x' ? [sign, 0, 0] : dir === 'z' ? [0, 0, sign] : [0, sign, 0];
  k.part(`${name} (${k.L('Zylinder', 'cylinder')} ISO 15552 Ø${c.bore}×${Math.round(stroke * 1000)})`, c.barrel, { material: 'aluminium' });
  k.part(`${name} – ${k.L('Kolbenstange', 'rod')}`, c.rod, { material: 'steel', ...(steps ? { steps } : {}), joint: { kind: 'slider', origin: c.tip, axis, drive: { mode: 'stroke', amp: stroke, period } } });
  k.notes.push(k.L(`${name}: ISO 15552 Ø${c.bore}, Kraft bei 6 bar ca. ${Math.round(c.force6)} N.`, `${name}: ISO 15552 Ø${c.bore}, force at 6 bar about ${Math.round(c.force6)} N.`));
}

/** Emergency stop (ISO 13850): yellow box with red mushroom button, facing +z or −z, at height h. */
export function emergencyStop(k: Kit, x: number, y: number, z: number, facing: 1 | -1): string[] {
  const box = k.box(k.L('NOT-HALT Gehäuse', 'e-stop box'), [x - 0.04, y - 0.04, facing > 0 ? z : z - 0.07], [0.08, 0.08, 0.07], 'safetyYellow');
  const btn = k.cylZ(k.L('NOT-HALT Taster', 'e-stop button'), [x, y, facing > 0 ? z + 0.07 : z - 0.1], 0.02, 0.03, 'signalRed');
  return [box, btn];
}

/**
 * Safety fence (ISO 14120) along a closed plan path: posts every ≤ 1.5 m, mesh panels 150 mm above the
 * floor, height `h`. A door gap of `door` m is left on the segment with the index `doorSeg`.
 */
export function fence(k: Kit, path: Vec2[], h: number, door?: { seg: number; width: number }): { posts: string[]; panels: string[]; door?: string } {
  const posts: string[] = [];
  const panels: string[] = [];
  let doorId: string | undefined;
  const post = 0.06;
  const gap = 0.15;
  for (let i = 0; i < path.length; i++) {
    const a = path[i];
    const b = path[(i + 1) % path.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 0.1) continue;
    const ux = (b.x - a.x) / len;
    const uy = (b.y - a.y) / len;
    const n = Math.max(1, Math.ceil(len / 1.5));
    const cut = door && door.seg === i ? { from: len / 2 - door.width / 2, to: len / 2 + door.width / 2 } : null;
    const stops = Array.from({ length: n + 1 }, (_, j) => (j * len) / n);
    if (cut) stops.push(cut.from, cut.to);
    stops.sort((p, q) => p - q);
    for (const s of stops) {
      if (i > 0 && s === 0) continue;
      posts.push(k.box(k.L('Zaunpfosten', 'fence post'), [a.x + ux * s - post / 2, 0, a.y + uy * s - post / 2], [post, h, post], 'safetyYellow'));
    }
    for (let j = 0; j + 1 < stops.length; j++) {
      const s0 = stops[j];
      const s1 = stops[j + 1];
      if (s1 - s0 < 0.05) continue;
      const isDoor = cut && Math.abs(s0 - cut.from) < 1e-6;
      const t = 0.02;
      const x0 = a.x + ux * s0;
      const z0 = a.y + uy * s0;
      const x1 = a.x + ux * s1;
      const z1 = a.y + uy * s1;
      const pts: Vec2[] = [
        { x: x0 - uy * t / 2, y: z0 + ux * t / 2 },
        { x: x1 - uy * t / 2, y: z1 + ux * t / 2 },
        { x: x1 + uy * t / 2, y: z1 - ux * t / 2 },
        { x: x0 + uy * t / 2, y: z0 - ux * t / 2 },
      ];
      const id = k.plan(isDoor ? k.L('Schutztür (verriegelt, ISO 14119)', 'guard door (interlocked, ISO 14119)') : k.L('Schutzgitter 20×100', 'mesh panel 20×100'), pts, gap, h - gap - 0.05, 'mesh');
      if (isDoor) doorId = id;
      else panels.push(id);
    }
  }
  return { posts, panels, door: doorId };
}

/** Floor marking (ASR A1.3 / A1.8): yellow lines 50 mm wide around a rectangle on the floor. */
export function floorFrame(k: Kit, name: string, x0: number, z0: number, x1: number, z1: number, material = 'safetyYellow'): string[] {
  const w = 0.05;
  const t = 0.004;
  return [
    k.box(name, [x0, 0, z0], [x1 - x0, t, w], material),
    k.box(name, [x0, 0, z1 - w], [x1 - x0, t, w], material),
    k.box(name, [x0, 0, z0 + w], [w, t, z1 - z0 - 2 * w], material),
    k.box(name, [x1 - w, 0, z0 + w], [w, t, z1 - z0 - 2 * w], material),
  ];
}

/** Flat arrow on the floor from a to b (plan x/z): material flow (blue in, green out, orange internal). */
export function flowArrow(k: Kit, name: string, a: Vec2, b: Vec2, material = 'flowBlue', width = 0.3): string {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  const nx = -uy;
  const ny = ux;
  const head = Math.min(len * 0.4, width * 1.6);
  const s = len - head;
  const p = (along: number, side: number): Vec2 => ({ x: a.x + ux * along + nx * side, y: a.y + uy * along + ny * side });
  return k.plan(name, [p(0, -width / 4), p(s, -width / 4), p(s, -width / 2), p(len, 0), p(s, width / 2), p(s, width / 4), p(0, width / 4)], 0.004, 0.004, material);
}

/** Euro pallet EPAL 1200 × 800 × 144 mm with its feet, at (x, z) = corner, long side along x. */
export function euroPallet(k: Kit, x: number, z: number, y = 0): string[] {
  const ids: string[] = [];
  for (const dz of [0, 0.355, 0.705]) for (const dx of [0, 0.55, 1.055]) ids.push(k.box(k.L('Palettenklotz', 'pallet block'), [x + dx, y, z + dz], [0.145, 0.078, 0.095], 'oak'));
  ids.push(k.box(k.L('Palettendeck', 'pallet deck'), [x, y + 0.078, z], [1.2, 0.066, 0.8], 'oak'));
  return ids;
}

/** Belt conveyor along x in detail (see conveyorDetailed); belt speed in m/min. */
export function beltConveyor(k: Kit, name: string, x0: number, z: number, len: number, width: number, h: number, speed: number, steps: string[] = ['unload']) {
  conveyorDetailed(k, { name, x0, z, len, width, h, speed, steps });
}

// ---------------------------------------------------------------- slitter rewinder

export interface SlitterParams {
  /** jumbo (web) width, m */
  webWidth: number;
  /** jumbo roll outer diameter, m */
  jumboDia: number;
  /** finished roll: core inner diameter (76 mm = 3"), outer diameter, width, m */
  coreDia: number;
  rollDia: number;
  slitWidth: number;
  /** web speed m/min */
  speed: number;
  /** where the machine starts (plan x, plan y of its centre line) */
  at?: Vec2;
  /** fence and floor markings around it */
  guarding?: boolean;
}

export const SLITTER_DEFAULTS: SlitterParams = { webWidth: 1.0, jumboDia: 0.8, coreDia: 0.076, rollDia: 0.11, slitWidth: 0.05, speed: 200, guarding: true };

const fmt = (v: number, lang: Lang, digits = 1) => {
  const f = 10 ** digits;
  return String(Math.round(v * f) / f).replace('.', lang === 'de' ? ',' : '.');
};

/**
 * Slitter rewinder for adhesive tape: jumbo roll in, finished rolls out. Process: unwind with brake →
 * idler → dancer (tension) → edge guide → shear slitting (upper knives on a knife shaft against a grooved
 * bottom shaft) with edge trim suction → spreader → two rewind shafts (alternating lanes) with lay-on
 * rollers → push-off and unload table → conveyor to packing. Guards: interlocked knife hood, perimeter
 * fence with interlocked door, light curtain at the unload opening, e-stops, control cabinet outside.
 */
export function slitterRewinder(k: Kit, input: Partial<SlitterParams> = {}): KitResult {
  const p = { ...SLITTER_DEFAULTS, ...input };
  const ox = p.at?.x ?? 0;
  const oz = p.at?.y ?? 0;
  const W = p.webWidth;
  const v = p.speed / 60; // m/s
  const inner = W + 0.3; // clear width between side frames: chucks and trim
  const t = 0.04; // side frame plates, S355, 40 mm
  const zi = inner / 2;
  const L = 3.9;
  const R = p.jumboDia / 2;
  const hU = R + 0.22; // unwind axis: the full jumbo clears the base frame
  const X = (x: number) => ox + x;
  const Z = (z: number) => oz + z;

  // --- base frame: two longitudinal rectangular tubes 200×100 under the side frames, cross members, feet
  const base: string[] = [];
  for (const s of [-1, 1]) base.push(k.box(k.L('Grundrahmen Längsträger', 'base frame beam'), [X(-0.05), 0.05, Z(s > 0 ? zi - 0.03 : -zi - t - 0.07)], [L + 0.1, 0.1, t + 0.1], 's235+ral5015'));
  for (const x of [0.15, 1.6, 3.0, L - 0.15]) base.push(k.box(k.L('Grundrahmen Querträger', 'base frame cross member'), [X(x - 0.05), 0.05, Z(-zi + 0.07)], [0.1, 0.1, inner - 0.14], 's235+ral5015'));
  for (const x of [0.05, L / 2, L - 0.05]) for (const s of [-1, 1]) base.push(k.cylY(k.L('Stellfuß M24', 'levelling foot M24'), [X(x), 0, Z(s * (zi + t / 2))], 0.04, 0.05, 'black'));
  k.part(k.L('Grundrahmen (geschweißt, S355)', 'base frame (welded, S355)'), base, { material: 's355+ral5015' });

  // --- side frames: shaped plates (low at the unwind, high at slitting and rewind)
  const H = Math.max(1.75, hU + R + 0.35);
  const frameOutline: Vec2[] = [
    { x: X(0), y: 0.15 },
    { x: X(L), y: 0.15 },
    { x: X(L), y: H },
    { x: X(2.1), y: H },
    { x: X(1.5), y: hU + 0.45 },
    { x: X(0), y: hU + 0.45 },
  ];
  for (const s of [-1, 1]) {
    const id = k.profileXY(s > 0 ? k.L('Seitenwand Bedienseite', 'side frame operator side') : k.L('Seitenwand Antriebsseite', 'side frame drive side'), frameOutline, Z(s > 0 ? zi : -zi - t), t, 's235+ral5015');
    k.part(s > 0 ? k.L('Seitenwand Bedienseite (S355, 40 mm)', 'side frame operator side (S355, 40 mm)') : k.L('Seitenwand Antriebsseite (S355, 40 mm)', 'side frame drive side (S355, 40 mm)'), [id], { material: 's355+ral5015' });
  }
  const ties = [
    [0.25, hU + 0.3],
    [3.7, 0.4],
    [3.7, H - 0.15],
    [2.25, H - 0.12],
  ].map(([x, y]) => k.cylZ(k.L('Traverse Ø80', 'tie bar Ø80'), [X(x), y, Z(-zi)], 0.04, inner, 'c45+ground'));
  k.part(k.L('Traversen Ø80 (4 Stück, verschraubt)', 'tie bars Ø80 (4, bolted)'), ties, { material: 'c45+ground' });

  // --- unwind: air shaft with jumbo roll, safety chucks, pneumatic brake
  const unwindX = X(0.75);
  const jumboMass = (Math.PI / 4) * (p.jumboDia ** 2 - 0.152 ** 2) * W * 1100;
  const rpmU = (p.speed / (Math.PI * p.jumboDia)) * 1;
  const jumbo = [
    k.cylZ(k.L('Jumborolle Klebeband', 'jumbo roll of tape'), [unwindX, hU, Z(-W / 2)], R, W, 'tape'),
    k.cylZ(k.L('Jumbo-Hülse 152 mm', 'jumbo core 152 mm'), [unwindX, hU, Z(-W / 2 - 0.01)], 0.076 + 0.01, W + 0.02, 'cardboard'),
    k.cylZ(k.L('Expansionswelle (Luftwelle) 6"', 'air shaft 6"'), [unwindX, hU, Z(-zi - t - 0.06)], 0.035, inner + 2 * t + 0.12, 'c45+hard-chrome'),
    k.box(k.L('Abwickelwelle – Mitnehmer', 'unwind shaft – driver lug'), [unwindX + 0.03, hU - 0.01, Z(zi + t + 0.06)], [0.05, 0.02, 0.012], 'signalRed'),
  ];
  k.part(k.L('Abwicklung: Jumborolle auf Luftwelle', 'unwind: jumbo roll on air shaft'), jumbo, { material: 'tape', steps: ['wind'], joint: { kind: 'revolute', origin: [unwindX, hU, Z(0)], axis: [0, 0, -1], drive: { mode: 'turn', rpm: rpmU } } });
  const chucks = [-1, 1].map((s) => k.box(k.L('Sicherheitsspannkopf', 'safety chuck'), [unwindX - 0.09, hU - 0.09, Z(s > 0 ? zi + t : -zi - t - 0.1)], [0.18, 0.18, 0.1], 's235+ral5015'));
  k.part(k.L('Sicherheitsspannköpfe (2)', 'safety chucks (2)'), chucks, { material: 's235+ral5015', qty: 1 });
  const brake = k.cylZ(k.L('Pneumatische Scheibenbremse', 'pneumatic disc brake'), [unwindX, hU, Z(-zi - t - 0.1 - 0.07)], 0.12, 0.07, 'signalRed');
  k.part(k.L('Abwickelbremse (pneumatisch, Bahnzugregelung)', 'unwind brake (pneumatic, tension control)'), [brake], { material: 'signalRed' });

  // --- web path: idler → dancer → idler → edge guide → slitting → spreader → rewind
  const rI = 0.05;
  const idlers: [number, number][] = [
    [1.45, hU + R + 0.15],
    [2.35, H - 0.45],
  ];
  idlers.forEach(([x, y], i) => {
    const ids = roller(k, { name: `${k.L('Umlenkwalze', 'idler roller')} ${i + 1}`, x: X(x), y, r: rI, face: W + 0.1, inner, frameT: t });
    k.part(`${k.L('Umlenkwalze', 'idler roller')} ${i + 1} (Ø100, ${k.L('Alu eloxiert', 'anodised aluminium')})`, ids, { material: '6060+anodized', steps: ['wind'], joint: { kind: 'revolute', origin: [X(x), y, Z(0)], axis: [0, 0, -1], drive: { mode: 'turn', rpm: (p.speed / (Math.PI * 2 * rI)) } } });
  });
  // dancer: arm pivots on a shaft, the roll hangs in the loop; a cylinder sets the tension
  const pivot: V3 = [X(1.65), hU + 0.2, Z(0)];
  const armLen = 0.45;
  const dancerX = pivot[0] + armLen;
  const dancerY = pivot[1] - 0.05;
  const arms = [-1, 1].map((s) => k.box(k.L('Tänzerarm', 'dancer arm'), [pivot[0] - 0.03, pivot[1] - 0.04, Z(s > 0 ? zi - 0.03 : -zi + 0.005)], [armLen + 0.06, 0.06, 0.025], 's235+ral5015'));
  const dancerPivot = k.cylZ(k.L('Tänzer-Drehachse', 'dancer pivot shaft'), [pivot[0], pivot[1], Z(-zi - t - 0.04)], 0.025, inner + 2 * t + 0.08, 'c45+ground');
  k.part(k.L('Tänzerarm (Bahnzug-Ausgleich)', 'dancer arm (tension buffer)'), [...arms, dancerPivot], { material: 's235+ral5015', steps: ['wind'], joint: { kind: 'revolute', origin: pivot, axis: [0, 0, 1], drive: { mode: 'swing', amp: 6, period: 3 } } });
  const dancer = roller(k, { name: k.L('Tänzerwalze', 'dancer roller'), x: dancerX, y: dancerY, r: rI, face: W + 0.1, inner: inner - 0.06, frameT: 0.001, lug: true });
  k.part(k.L('Tänzerwalze Ø100', 'dancer roller Ø100'), dancer, { material: '6060+anodized', steps: ['wind'], joint: { kind: 'revolute', origin: [dancerX, dancerY, Z(0)], axis: [0, 0, -1], on: k.L('Tänzerarm (Bahnzug-Ausgleich)', 'dancer arm (tension buffer)'), drive: { mode: 'turn', rpm: (p.speed / (Math.PI * 2 * rI)) } } });
  const edge = k.box(k.L('Bahnkantensensor (Ultraschall)', 'web edge sensor (ultrasonic)'), [X(2.0), H - 0.55, Z(-W / 2 - 0.06)], [0.06, 0.1, 0.12], 'ral7035');
  k.part(k.L('Bahnkantensteuerung', 'web edge guide'), [edge], { material: 'ral7035' });

  // slitting: knife shaft with circular upper knives against a grooved bottom knife shaft (shear cut)
  const lanes = Math.max(1, Math.floor((W - 0.02) / p.slitWidth));
  const used = lanes * p.slitWidth;
  const trim = (W - used) / 2;
  const sx = X(2.75);
  const sy = H - 0.3;
  const bottom = roller(k, { name: k.L('Untermesserwelle (genutet)', 'bottom knife shaft (grooved)'), x: sx, y: sy - 0.07, r: 0.06, face: W + 0.1, inner, frameT: t, material: '42crmo4+ground' });
  k.part(k.L('Untermesserwelle Ø120 (gehärtet)', 'bottom knife shaft Ø120 (hardened)'), bottom, { material: '42crmo4+ground', steps: ['wind'], joint: { kind: 'revolute', origin: [sx, sy - 0.07, Z(0)], axis: [0, 0, -1], drive: { mode: 'turn', rpm: (p.speed * 1.03) / (Math.PI * 0.12) } } });
  const knives: string[] = [k.cylZ(k.L('Messerwelle', 'knife shaft'), [sx, sy + 0.04, Z(-zi - t - 0.05)], 0.025, inner + 2 * t + 0.1, '42crmo4+ground')];
  for (let i = 0; i <= lanes; i++) knives.push(k.cylZ(k.L('Obermesser Ø130', 'upper knife Ø130'), [sx, sy + 0.04, Z(-W / 2 + trim + i * p.slitWidth - 0.0015)], 0.065, 0.003, '1.2379+ground'));
  knives.push(k.box(k.L('Messerwelle – Mitnehmer', 'knife shaft – driver lug'), [sx + 0.02, sy + 0.03, Z(zi + t + 0.05)], [0.04, 0.02, 0.012], 'signalRed'));
  k.part(`${k.L('Messerwelle mit', 'knife shaft with')} ${lanes + 1} ${k.L('Obermessern (Scherenschnitt)', 'upper knives (shear cut)')}`, knives, { material: '1.2379+ground', steps: ['wind'], joint: { kind: 'revolute', origin: [sx, sy + 0.04, Z(0)], axis: [0, 0, -1], drive: { mode: 'turn', rpm: (p.speed * 1.03) / (Math.PI * 0.13) } } });
  const trimDuct = [
    k.cylX(k.L('Randstreifen-Absaugrohr', 'edge trim suction pipe'), [sx + 0.12, sy - 0.15, Z(-W / 2 - 0.03)], 0.035, 0.6, 'aluminium'),
    k.cylX(k.L('Randstreifen-Absaugrohr', 'edge trim suction pipe'), [sx + 0.12, sy - 0.15, Z(W / 2 + 0.03)], 0.035, 0.6, 'aluminium'),
  ];
  k.part(k.L('Randstreifenabsaugung (2× DN70)', 'edge trim suction (2× DN70)'), trimDuct, { material: 'aluminium' });
  const spreader = roller(k, { name: k.L('Breitstreckwalze', 'spreader roller'), x: X(3.05), y: sy - 0.12, r: 0.045, face: W + 0.1, inner, frameT: t, material: 'rubber' });
  k.part(k.L('Breitstreckwalze (Bogenwalze)', 'spreader roller (bowed roller)'), spreader, { material: 'rubber', steps: ['wind'], joint: { kind: 'revolute', origin: [X(3.05), sy - 0.12, Z(0)], axis: [0, 0, -1], drive: { mode: 'turn', rpm: (p.speed / (Math.PI * 0.09)) } } });

  // rewind: two shafts, lanes alternate (no interleaving of the narrow tapes)
  const rw = p.rollDia / 2;
  const shafts: { x: number; y: number; name: string }[] = [
    { x: X(3.45), y: sy + 0.08, name: k.L('Aufwickelwelle oben', 'upper rewind shaft') },
    { x: X(3.45), y: 0.55 + rw, name: k.L('Aufwickelwelle unten', 'lower rewind shaft') },
  ];
  const rpmR = p.speed / (Math.PI * p.rollDia);
  shafts.forEach((s, si) => {
    const bodies: string[] = [k.cylZ(`${s.name} (${k.L('Friktionswelle', 'friction shaft')} 3")`, [s.x, s.y, Z(-zi - t - 0.08)], p.coreDia / 2 - 0.004, inner + 2 * t + 0.16, 'steel')];
    for (let i = si; i < lanes; i += 2) {
      const z0 = Z(-W / 2 + trim + i * p.slitWidth + 0.001);
      bodies.push(k.cylZ(k.L('Fertigrolle Klebeband', 'finished tape roll'), [s.x, s.y, z0], rw, p.slitWidth - 0.002, 'tape'));
      bodies.push(k.cylZ(k.L('Papphülse 76 mm', 'paper core 76 mm'), [s.x, s.y, z0 - 0.0005], p.coreDia / 2 + 0.006, p.slitWidth - 0.001, 'cardboard'));
    }
    bodies.push(k.box(`${s.name} – ${k.L('Mitnehmer', 'driver lug')}`, [s.x + 0.02, s.y - 0.01, Z(zi + t + 0.08)], [0.05, 0.02, 0.012], 'signalRed'));
    k.part(`${s.name} ${k.L('mit Fertigrollen', 'with finished rolls')}`, bodies, { material: 'tape', steps: ['wind'], joint: { kind: 'revolute', origin: [s.x, s.y, Z(0)], axis: [0, 0, -1], drive: { mode: 'turn', rpm: rpmR } } });
    const mot = gearMotor(k, `${k.L('Wickelantrieb', 'rewind drive')} ${si + 1}`, s.x, s.y, Z(-zi - t - 0.08), 1.1, { servo: true });
    k.part(`${k.L('Wickelantrieb', 'rewind drive')} ${si + 1} (${k.L('Servo-Getriebemotor', 'servo gear motor')} 1,1 kW)`, mot, { material: 's235+ral5015' });
    // lay-on roller presses the tape onto the growing roll (no air, straight edges)
    const lay = roller(k, { name: `${k.L('Andrückwalze', 'lay-on roller')} ${si + 1}`, x: s.x - rw - 0.05, y: s.y + (si ? 0.02 : -0.02), r: 0.04, face: W + 0.05, inner: inner - 0.06, frameT: 0.001, material: 'rubber' });
    k.part(`${k.L('Andrückwalze', 'lay-on roller')} ${si + 1} (${k.L('gummiert', 'rubber covered')})`, lay, { material: 'rubber', steps: ['wind'], joint: { kind: 'revolute', origin: [s.x - rw - 0.05, s.y + (si ? 0.02 : -0.02), Z(0)], axis: [0, 0, 1], drive: { mode: 'turn', rpm: (p.speed / (Math.PI * 0.08)) } } });
  });

  // web: thin ribbon through the path (seen from the operator side), splits to both rewind shafts
  const web = (pts: Vec2[], name: string) => {
    const th = 0.003;
    const fw: Vec2[] = [];
    const bw: Vec2[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const n = { x: -(b.y - a.y) / l, y: (b.x - a.x) / l };
      fw.push({ x: pts[i].x + n.x * th, y: pts[i].y + n.y * th });
      bw.push({ x: pts[i].x - n.x * th, y: pts[i].y - n.y * th });
    }
    return k.profileXY(name, [...fw, ...bw.reverse()], Z(-W / 2), W, 'tape');
  };
  const webIn = web(
    [
      { x: unwindX, y: hU + R },
      { x: X(idlers[0][0]), y: idlers[0][1] + rI },
      { x: X(idlers[0][0]) + rI, y: idlers[0][1] },
      { x: dancerX, y: dancerY - rI },
      { x: X(idlers[1][0]) - rI, y: idlers[1][1] },
      { x: X(idlers[1][0]), y: idlers[1][1] + rI },
      { x: sx, y: sy - 0.01 },
      { x: X(3.05), y: sy - 0.12 + 0.045 },
    ],
    k.L('Materialbahn (Jumbo → Schneiden)', 'web (jumbo → slitting)'),
  );
  const webUp = web([{ x: X(3.05), y: sy - 0.12 + 0.045 }, { x: shafts[0].x - rw * 0.7, y: shafts[0].y + rw * 0.7 }], k.L('Bahn oben', 'upper web'));
  const webDown = web([{ x: X(3.05) + 0.03, y: sy - 0.12 - 0.035 }, { x: shafts[1].x - rw * 0.8, y: shafts[1].y + rw * 0.6 }], k.L('Bahn unten', 'lower web'));
  k.part(k.L('Materialbahn (Klebeband)', 'web (adhesive tape)'), [webIn, webUp, webDown], { material: 'tape' });

  // main drive: knife shaft and bottom shaft, servo with belt under a cover on the drive side
  const main = gearMotor(k, k.L('Hauptantrieb', 'main drive'), sx, sy - 0.07, Z(-zi - t - 0.06), 2.2, { servo: true });
  const belt = k.box(k.L('Riemenschutz', 'belt guard'), [sx - 0.12, sy - 0.2, Z(-zi - t - 0.06)], [0.24, 0.34, 0.05], 'safetyYellow');
  k.part(k.L('Hauptantrieb Messer (Servo 2,2 kW + Zahnriemen)', 'knife main drive (servo 2.2 kW + toothed belt)'), [...main, belt], { material: 's235+ral5015' });

  // guards: knife hood (interlocked, opens about the back edge), drive side covers
  const hoodHinge: V3 = [sx - 0.25, H + 0.02, Z(-zi)];
  const hood = [
    k.box(k.L('Messerschutzhaube (Polycarbonat 6 mm)', 'knife hood (polycarbonate 6 mm)'), [sx - 0.25, H, Z(-zi)], [0.75, 0.006, inner], 'polycarbonate'),
    k.box(k.L('Haube Front', 'hood front'), [sx + 0.494, sy - 0.25, Z(-zi)], [0.006, H - sy + 0.256, inner], 'polycarbonate'),
    k.box(k.L('Haubengriff', 'hood handle'), [sx + 0.5, H - 0.12, Z(-0.2)], [0.03, 0.03, 0.4], 'black'),
  ];
  k.part(k.L('Messerschutzhaube, verriegelt (ISO 14119, Zuhaltung)', 'knife hood, interlocked (ISO 14119, guard locking)'), hood, { material: 'polycarbonate', steps: ['thread'], joint: { kind: 'revolute', origin: hoodHinge, axis: [0, 0, -1], drive: { mode: 'stroke', amp: -55, period: 8, phase: Math.PI } } });
  const lock = k.box(k.L('Sicherheitszuhaltung', 'safety guard lock'), [sx - 0.3, H - 0.08, Z(zi + t)], [0.04, 0.08, 0.04], 'safetyYellow');
  k.part(k.L('Sicherheitszuhaltung Haube (PL d)', 'hood guard lock (PL d)'), [lock], { material: 'safetyYellow' });
  const cover = k.box(k.L('Antriebsabdeckung', 'drive cover'), [X(2.3), 0.2, Z(-zi - t - 0.42)], [1.45, H - 0.25, 0.4], 'polycarbonate');
  k.part(k.L('Antriebsabdeckung (feststehend, Werkzeug zum Öffnen)', 'drive cover (fixed, opened with a tool)'), [cover], { material: 'polycarbonate' });

  // operator side: HMI on a swivel arm, e-stops at both ends
  const hmi = [
    k.box(k.L('Bedienpanel-Säule', 'HMI column'), [X(2.2), 0.15, Z(zi + t + 0.25)], [0.06, 1.0, 0.06], 'dc01+ral7035'),
    k.box(k.L('Bedienpanel 15" Touch', 'HMI 15" touch'), [X(1.98), 1.15, Z(zi + t + 0.3)], [0.5, 0.36, 0.08], 'dc01+ral7035'),
    ...emergencyStop(k, X(2.48), 1.2, Z(zi + t + 0.38), 1),
  ];
  k.part(k.L('Bedienpult mit NOT-HALT (Bedienseite)', 'operator panel with e-stop (operator side)'), hmi, { material: 'dc01+ral7035' });
  const estops = [...emergencyStop(k, X(0.2), 1.1, Z(zi + t), 1), ...emergencyStop(k, X(L - 0.2), 1.1, Z(zi + t), 1), ...emergencyStop(k, X(0.2), 1.1, Z(-zi - t), -1)];
  k.part(k.L('NOT-HALT-Taster (ISO 13850, 3 Stück)', 'emergency stop buttons (ISO 13850, 3)'), estops, { material: 'signalRed' });

  // unloading: push-off plate on a pneumatic cylinder, unload table, conveyor to packing
  pneumaticCylinder(k, k.L('Abschieber Fertigrollen', 'roll push-off'), [X(3.45) + 0.12, 0.35, Z(-zi + 0.05)], 'z', 0.05, 0.25, 6, ['push']);
  const table = [k.box(k.L('Entnahmetisch', 'unload table'), [X(3.2), 0.85, Z(zi + t + 0.15)], [0.8, 0.03, 0.7], 'aluminium'), k.box(k.L('Tischbein', 'table leg'), [X(3.25), 0, Z(zi + t + 0.2)], [0.05, 0.85, 0.05], 'aluminium'), k.box(k.L('Tischbein', 'table leg'), [X(3.9), 0, Z(zi + t + 0.75)], [0.05, 0.85, 0.05], 'aluminium')];
  k.part(k.L('Entnahmetisch (Arbeitshöhe 880 mm)', 'unload table (working height 880 mm)'), table, { material: 'aluminium' });
  beltConveyor(k, k.L('Bandförderer zur Verpackung', 'belt conveyor to packing'), X(4.05), Z(zi + t + 0.5), 2.6, 0.4, 0.88, 12);

  // jumbo loading: cart with the next jumbo roll and pneumatic lifting arms
  const cartX = X(-1.25);
  const cart = [
    k.box(k.L('Jumbowagen Rahmen', 'jumbo cart frame'), [cartX - 0.45, 0.12, Z(-0.55)], [0.9, 0.08, 1.1], 's235+ral5015'),
    k.box(k.L('Prismenauflage', 'V-cradle'), [cartX - 0.3, 0.2, Z(-0.45)], [0.6, 0.12, 0.08], 's235+ral5015'),
    k.box(k.L('Prismenauflage', 'V-cradle'), [cartX - 0.3, 0.2, Z(0.37)], [0.6, 0.12, 0.08], 's235+ral5015'),
    ...[-1, 1].flatMap((sx2) => [-1, 1].map((sz) => k.cylZ(k.L('Lenkrolle', 'castor'), [cartX + sx2 * 0.35, 0.06, Z(sz * 0.5 - 0.025)], 0.06, 0.05, 'black'))),
    k.cylZ(k.L('Nächste Jumborolle', 'next jumbo roll'), [cartX, 0.2 + R * 0.95, Z(-W / 2)], R, W, 'tape'),
    k.box(k.L('Schiebebügel', 'push handle'), [cartX - 0.5, 0.2, Z(-0.5)], [0.04, 0.9, 1.0], 's235+ral5015'),
  ];
  k.part(k.L('Jumbowagen mit nächster Rolle (Rüsten ohne Kran)', 'jumbo cart with next roll (changeover without crane)'), cart, { material: 's235+ral5015' });
  const liftPivot: V3 = [X(0.15), 0.35, Z(0)];
  const liftArms = [-1, 1].map((s) => k.box(k.L('Hubarm', 'lifting arm'), [X(0.15) - 0.04, 0.31, Z(s > 0 ? zi - 0.07 : -zi + 0.02)], [0.7, 0.08, 0.05], 's235+ral5015'));
  k.part(k.L('Jumbo-Hubarme (pneumatisch, Beladen vom Wagen)', 'jumbo lifting arms (pneumatic, loading from the cart)'), liftArms, { material: 's235+ral5015', steps: ['load'], joint: { kind: 'revolute', origin: liftPivot, axis: [0, 0, 1], drive: { mode: 'stroke', amp: 25, period: 10 } } });

  // control cabinet outside the guarded area, cable duct along the floor
  const cabX = X(L + 0.2);
  const cab = [k.box(k.L('Schaltschrank', 'control cabinet'), [cabX, 0.1, Z(-zi - 1.55)], [1.2, 2.0, 0.5], 'dc01+ral7035'), k.box(k.L('Sockel', 'plinth'), [cabX, 0, Z(-zi - 1.55)], [1.2, 0.1, 0.5], 'black'), k.box(k.L('Hauptschalter', 'main switch'), [cabX + 1.0, 1.5, Z(-zi - 1.05)], [0.1, 0.1, 0.05], 'signalRed')];
  k.part(k.L('Schaltschrank 1200×2000×500 (EN 60204-1, IP54)', 'control cabinet 1200×2000×500 (EN 60204-1, IP54)'), cab, { material: 'dc01+ral7035' });

  // perimeter fence with an interlocked door at the operator side, light curtain at the unload opening
  if (p.guarding !== false) {
    const gx0 = X(-0.35);
    const gx1 = X(L + 0.05);
    const gz0 = Z(-zi - t - 0.95);
    const gz1 = Z(zi + t + 0.85);
    // operator side stays open between the posts of the door; the fence closes the back and the ends
    const f = fence(k, [{ x: gx0, y: gz1 }, { x: gx0, y: gz0 }, { x: gx1, y: gz0 }, { x: gx1, y: gz1 }], 2.0, { seg: 1, width: 1.0 });
    k.part(k.L('Schutzzaun 2,0 m (ISO 14120, Gitter 20×100)', 'safety fence 2.0 m (ISO 14120, mesh 20×100)'), [...f.posts, ...f.panels], { material: 'mesh' });
    if (f.door) k.part(k.L('Wartungstür Antriebsseite (verriegelt)', 'maintenance door drive side (interlocked)'), [f.door], { material: 'mesh' });
    const lc = [k.box(k.L('Lichtvorhang Sender', 'light curtain emitter'), [X(3.15), 0.3, Z(zi + t + 0.08)], [0.04, 1.5, 0.04], 'safetyYellow'), k.box(k.L('Lichtvorhang Empfänger', 'light curtain receiver'), [X(L + 0.0), 0.3, Z(zi + t + 0.08)], [0.04, 1.5, 0.04], 'safetyYellow')];
    k.part(k.L('Sicherheits-Lichtvorhang Entnahme (Typ 4, 14 mm)', 'safety light curtain unload (type 4, 14 mm)'), lc, { material: 'safetyYellow' });
    const marks = [
      ...floorFrame(k, k.L('Bodenmarkierung Bedienbereich', 'floor marking operator area'), X(-0.35), Z(zi + t + 0.85), X(L + 0.05), Z(zi + t + 2.05)),
      ...floorFrame(k, k.L('Bodenmarkierung Rüstplatz Jumbo', 'floor marking jumbo set-up area'), X(-1.85), Z(-0.75), X(-0.6), Z(0.75)),
    ];
    k.part(k.L('Bodenmarkierungen (gelb, 50 mm)', 'floor markings (yellow, 50 mm)'), marks, { material: 'safetyYellow' });
    const arrows = [
      flowArrow(k, k.L('Materialfluss rein: Jumbo', 'material in: jumbo'), { x: X(-2.4), y: Z(0) }, { x: X(-1.8), y: Z(0) }, 'flowBlue', 0.4),
      flowArrow(k, k.L('Materialfluss raus: Fertigrollen', 'material out: finished rolls'), { x: X(L + 2.75), y: Z(zi + t + 0.5) }, { x: X(L + 3.5), y: Z(zi + t + 0.5) }, 'flowGreen', 0.4),
    ];
    k.part(k.L('Materialfluss-Pfeile', 'material flow arrows'), arrows, { material: 'flowBlue' });
  }

  // --- sequence (like a GRAFCET / Gantt chart): times from the process
  const lang = k.lang;
  const rollLen = ((Math.PI / 4) * (p.rollDia ** 2 - (p.coreDia + 0.012) ** 2)) / 0.00005;
  const windTime = Math.round(rollLen / v + 4);
  k.steps.push(
    { key: 'load', name: k.L('1 Jumbo vom Wagen auf die Luftwelle heben', '1 lift the jumbo from the cart onto the air shaft'), start: 0, duration: 10 },
    { key: 'thread', name: k.L('2 Haube auf, Bahn einziehen, Haube zu', '2 open hood, thread the web, close hood'), start: 10, duration: 12 },
    { key: 'wind', name: k.L(`3 Schneiden und Wickeln (${fmt(rollLen, lang, 0)} m je Rolle)`, `3 slit and wind (${fmt(rollLen, lang, 0)} m per roll)`), start: 22, duration: windTime },
    { key: 'push', name: k.L('4 Fertigrollen abschieben', '4 push off the finished rolls'), start: 22 + windTime, duration: 5 },
    { key: 'unload', name: k.L('5 Entnehmen, neue Hülsen, Band zur Verpackung', '5 unload, new cores, conveyor to packing'), start: 27 + windTime, duration: 25 },
  );
  const perJumboChange = Math.round(windTime + 5 + 25);
  k.notes.push(
    k.L(
      `Ablauf: Wickelzeit ${windTime} s je Satz (${lanes} Rollen), Wechsel 30 s → Takt ≈ ${perJumboChange} s, also ≈ ${fmt((3600 / perJumboChange) * lanes, lang, 0)} Rollen pro Stunde (Jumbowechsel alle ≈ ${Math.max(1, Math.floor(rollsPerJumboFor(p, lanes) / lanes))} Sätze).`,
      `Sequence: winding ${windTime} s per set (${lanes} rolls), change 30 s → cycle ≈ ${perJumboChange} s, so ≈ ${fmt((3600 / perJumboChange) * lanes, lang, 0)} rolls per hour (jumbo change every ≈ ${Math.max(1, Math.floor(rollsPerJumboFor(p, lanes) / lanes))} sets).`,
    ),
  );

  // --- design notes: the numbers behind the choices
  const tension = 60 * W; // N, ~60 N per metre web width for filmic tape
  const pw = (tension * v) / 1000; // kW at the web
  const rollsPerJumbo = rollsPerJumboFor(p, lanes);
  const tapeLen = ((Math.PI / 4) * (p.jumboDia ** 2 - 0.152 ** 2)) / 0.00005; // 50 µm total thickness
  const S = 1600 * (0.02 + 0.3); // ISO 13855, K = 1600 mm/s after the first check, t = sensor + stop time
  k.notes.push(
    k.L(
      `Prozess: Jumborolle Ø${fmt(p.jumboDia * 1000, lang, 0)} mm × ${fmt(W * 1000, lang, 0)} mm (≈ ${fmt(jumboMass, lang, 0)} kg) wird vom Jumbowagen mit pneumatischen Hubarmen auf die Luftwelle gehoben, abgewickelt (Scheibenbremse regelt den Bahnzug), über Tänzer und Bahnkantensteuerung geführt, im Scherenschnitt in ${lanes} Bahnen à ${fmt(p.slitWidth * 1000, lang, 0)} mm geschnitten (Randstreifen ${fmt(trim * 1000, lang, 0)} mm je Seite werden abgesaugt) und abwechselnd auf zwei Friktionswellen zu Fertigrollen Ø${fmt(p.rollDia * 1000, lang, 0)} mm auf 76-mm-Hülsen gewickelt.`,
      `Process: jumbo roll Ø${fmt(p.jumboDia * 1000, lang, 0)} mm × ${fmt(W * 1000, lang, 0)} mm (≈ ${fmt(jumboMass, lang, 0)} kg) is lifted from the cart onto the air shaft by pneumatic arms, unwound (disc brake controls tension), led over dancer and edge guide, shear-slit into ${lanes} lanes of ${fmt(p.slitWidth * 1000, lang, 0)} mm (edge trim ${fmt(trim * 1000, lang, 0)} mm per side is sucked away) and wound alternately on two friction shafts to finished rolls Ø${fmt(p.rollDia * 1000, lang, 0)} mm on 76 mm cores.`,
    ),
    k.L(
      `Auslegung: Bahngeschwindigkeit ${fmt(p.speed, lang, 0)} m/min = ${fmt(v, lang, 2)} m/s; Jumbo ${fmt(rpmU, lang, 0)} U/min voll, Fertigrolle ${fmt(rpmR, lang, 0)} U/min voll (Hülse bis ${fmt(p.speed / (Math.PI * (p.coreDia + 0.012)), lang, 0)} U/min). Bahnzug ≈ 60 N/m → ${fmt(tension, lang, 0)} N, Leistung an der Bahn ${fmt(pw, lang, 2)} kW; Wickelantriebe je 1,1 kW, Hauptantrieb 2,2 kW (Reserve für Beschleunigen und Reibung). Etwa ${rollsPerJumbo} Fertigrollen je Jumbo, Bahnlänge ≈ ${fmt(tapeLen, lang, 0)} m bei 50 µm.`,
      `Sizing: web speed ${fmt(p.speed, lang, 0)} m/min = ${fmt(v, lang, 2)} m/s; jumbo ${fmt(rpmU, lang, 0)} rpm full, finished roll ${fmt(rpmR, lang, 0)} rpm full (core up to ${fmt(p.speed / (Math.PI * (p.coreDia + 0.012)), lang, 0)} rpm). Web tension ≈ 60 N/m → ${fmt(tension, lang, 0)} N, power at the web ${fmt(pw, lang, 2)} kW; rewind drives 1.1 kW each, main drive 2.2 kW (reserve for acceleration and friction). About ${rollsPerJumbo} finished rolls per jumbo, web length ≈ ${fmt(tapeLen, lang, 0)} m at 50 µm.`,
    ),
    k.L(
      `Sicherheit (Risikobeurteilung nach DIN EN ISO 12100): Einzugsstellen an Walzen und Messern hinter verriegelter Messerhaube (Zuhaltung, DIN EN ISO 14119) und fester Antriebsabdeckung; Schutzzaun 2,0 m mit Gitter 20×100 mm (Mindestabstand 120 mm nach DIN EN ISO 13857) und verriegelter Wartungstür; Entnahmeöffnung mit Lichtvorhang Typ 4, Mindestabstand S = K·T = 1600 mm/s · 0,32 s ≈ ${fmt(S, lang, 0)} mm (DIN EN ISO 13855); NOT-HALT an beiden Enden und am Pult (DIN EN ISO 13850), Steuerung PL d (DIN EN ISO 13849-1), Elektrik nach DIN EN 60204-1. Die Jumborolle (> 25 kg) wird nie von Hand gehoben: Wagen und Hubarme.`,
      `Safety (risk assessment to EN ISO 12100): nip points at rollers and knives behind an interlocked knife hood (guard locking, EN ISO 14119) and a fixed drive cover; perimeter fence 2.0 m with mesh 20×100 mm (minimum distance 120 mm to EN ISO 13857) and interlocked maintenance door; unload opening with a type 4 light curtain, minimum distance S = K·T = 1600 mm/s · 0.32 s ≈ ${fmt(S, lang, 0)} mm (EN ISO 13855); emergency stops at both ends and on the panel (EN ISO 13850), control PL d (EN ISO 13849-1), electrics to EN 60204-1. The jumbo roll (> 25 kg) is never lifted by hand: cart and lifting arms.`,
    ),
    k.L(
      `Ergonomie und Wege: Bedienseite vorn (+z) mit markiertem Bedienbereich 1,2 m, Entnahmetisch auf 880 mm Arbeitshöhe, Bandförderer zur Verpackung; Jumbo kommt von links (blauer Pfeil), Fertigrollen gehen rechts raus (grüner Pfeil); Schaltschrank außerhalb des Zauns. Entwurf: Ein Konstrukteur muss Festigkeit, Lager und Sicherheitsfunktionen nachweisen, bevor gebaut wird.`,
      `Ergonomics and paths: operator side at the front (+z) with a marked operator area of 1.2 m, unload table at 880 mm working height, belt conveyor to packing; the jumbo comes in from the left (blue arrow), finished rolls leave on the right (green arrow); control cabinet outside the fence. Draft: a design engineer must verify strength, bearings and safety functions before building.`,
    ),
  );
  return k.result();
}

function rollsPerJumboFor(p: SlitterParams, lanes: number) {
  return Math.floor(((p.jumboDia ** 2 - 0.152 ** 2) / (p.rollDia ** 2 - (p.coreDia + 0.012) ** 2)) * lanes);
}

// ---------------------------------------------------------------- whole tape production line (layout)

/**
 * Hall layout of an adhesive tape plant: goods in → coating line (unwind, coating head, drying tunnel,
 * cooling, laminating, jumbo rewind) → jumbo buffer → slitter rewinder (in detail) → packing → pallets and
 * shipping. Forklift aisle and walkways marked, material flow as arrows on the floor.
 */
export function tapeLine(k: Kit, input: Partial<SlitterParams> = {}): KitResult {
  const p = { ...SLITTER_DEFAULTS, ...input };
  const W = p.webWidth;
  const aisleZ0 = 4.0; // forklift aisle along x, between stations (back) and walkway (front)
  const aisleW = 3.5;
  const st = (name: string, x: number, z: number, w: number, d: number, h: number, material = 'ral7035') => k.box(name, [x, 0, z], [w, h, d], material);

  // goods in: film jumbos on pallets, adhesive drums
  const gi: string[] = [];
  for (let i = 0; i < 3; i++) {
    gi.push(...euroPallet(k, 0.3 + i * 1.5, -3.2));
    gi.push(k.cylZ(k.L('Trägerfolie Jumbo (BOPP)', 'carrier film jumbo (BOPP)'), [0.9 + i * 1.5, 0.144 + 0.42, -3.2 + 0.05], 0.4, W * 0.7, 'film'));
  }
  for (let i = 0; i < 4; i++) gi.push(k.cylY(k.L('Klebstoff-Fass 200 l', 'adhesive drum 200 l'), [0.6 + i * 0.7, 0, -0.9], 0.29, 0.88, 'flowBlue'));
  k.part(k.L('1 Wareneingang: Folie und Klebstoff', '1 goods in: film and adhesive'), gi, { material: 'oak' });

  // coating line
  const cx = 6.0;
  const coat: string[] = [];
  coat.push(st(k.L('Abwickler Trägerfolie', 'film unwinder'), cx, -2.2, 1.2, 1.6, 1.6, 's235+ral5015'));
  coat.push(st(k.L('Auftragswerk (Hotmelt/Acrylat)', 'coating head (hotmelt/acrylic)'), cx + 1.6, -2.3, 1.4, 1.8, 2.0, 's235+ral5015'));
  coat.push(st(k.L('Trockenkanal 3 Zonen', 'drying tunnel 3 zones'), cx + 3.4, -2.1, 9.0, 1.4, 1.5, 'ral7035'));
  coat.push(st(k.L('Kühlwalzenstation', 'chill roll station'), cx + 12.8, -2.2, 1.2, 1.6, 1.6, 's235+ral5015'));
  coat.push(st(k.L('Kaschierwerk Liner', 'liner laminator'), cx + 14.4, -2.2, 1.2, 1.6, 1.8, 's235+ral5015'));
  coat.push(st(k.L('Jumbo-Aufwickler (Wendewickler)', 'jumbo turret rewinder'), cx + 16.0, -2.4, 1.8, 2.0, 2.2, 's235+ral5015'));
  coat.push(k.cylZ(k.L('Fertiger Jumbo', 'finished jumbo'), [cx + 16.9, 1.15, -2.4 + 1.0 - W / 2], p.jumboDia / 2, W, 'tape'));
  k.part(k.L('2 Beschichtungsanlage (Auftrag, Trocknen, Kaschieren, Aufwickeln)', '2 coating line (coat, dry, laminate, wind)'), coat, { material: 's235+ral5015' });
  const coatFence = fence(k, [{ x: cx - 0.6, y: -0.1 }, { x: cx - 0.6, y: -3.0 }, { x: cx + 18.4, y: -3.0 }, { x: cx + 18.4, y: -0.1 }], 2.0, { seg: 1, width: 1.2 });
  k.part(k.L('Schutzzaun Beschichtung', 'fence coating line'), [...coatFence.posts, ...coatFence.panels, ...(coatFence.door ? [coatFence.door] : [])], { material: 'mesh' });

  // jumbo buffer: cradle rack
  const bx = 26.0;
  const buf: string[] = [];
  for (let i = 0; i < 3; i++) {
    buf.push(k.box(k.L('Jumbo-Lagerbock', 'jumbo cradle'), [bx + i * 1.1, 0, -2.6], [0.9, 0.25, 1.4], 's235+ral5015'));
    buf.push(k.cylZ(k.L('Jumbo im Puffer', 'jumbo in buffer'), [bx + 0.45 + i * 1.1, 0.25 + p.jumboDia / 2, -2.6 + 0.7 - W / 2], p.jumboDia / 2, W, 'tape'));
  }
  k.part(k.L('3 Jumbo-Puffer (3 Plätze)', '3 jumbo buffer (3 places)'), buf, { material: 's235+ral5015' });

  // slitter rewinder in detail, operator side towards the aisle
  slitterRewinder(k, { ...p, at: { x: 31.0, y: -1.2 }, guarding: true });

  // packing and shipping
  const px = 41.5;
  const pack: string[] = [];
  pack.push(st(k.L('Packtisch', 'packing table'), px, -1.4, 1.6, 0.8, 0.9, 'aluminium'));
  pack.push(st(k.L('Schrumpftunnel', 'shrink tunnel'), px + 2.0, -1.6, 1.8, 1.0, 1.4, 'ral7035'));
  pack.push(st(k.L('Kartonaufrichter/-verschließer', 'case erector/sealer'), px + 4.2, -1.8, 1.6, 1.4, 1.7, 's235+ral5015'));
  k.part(k.L('5 Verpackung (Schrumpfen, Kartonieren)', '5 packing (shrink, case packing)'), pack, { material: 'ral7035' });
  const ship: string[] = [];
  for (let i = 0; i < 2; i++) {
    ship.push(...euroPallet(k, px + 6.5 + i * 1.5, -2.6));
    ship.push(k.box(k.L('Kartons auf Palette', 'cartons on pallet'), [px + 6.55 + i * 1.5, 0.144, -2.55], [1.1, 1.0, 0.7], 'cardboard'));
  }
  ship.push(k.cylY(k.L('Stretchwickler', 'stretch wrapper'), [px + 10.2, 0, -2.2], 0.9, 0.06, 'ral7035'));
  ship.push(k.box(k.L('Wickelsäule', 'wrapper mast'), [px + 11.15, 0, -2.3], [0.2, 2.4, 0.2], 'ral7035'));
  k.part(k.L('6 Palettieren und Versand', '6 palletising and shipping'), ship, { material: 'oak' });

  // aisle, walkways, flow
  const x1 = px + 12.0;
  const marks = [
    ...floorFrame(k, k.L('Staplerweg 3,5 m', 'forklift aisle 3.5 m'), -0.5, aisleZ0, x1, aisleZ0 + aisleW),
    ...floorFrame(k, k.L('Gehweg 1,2 m', 'walkway 1.2 m'), -0.5, aisleZ0 + aisleW + 0.3, x1, aisleZ0 + aisleW + 1.5),
  ];
  k.part(k.L('Verkehrswege (ASR A1.8)', 'traffic routes (ASR A1.8)'), marks, { material: 'safetyYellow' });
  const flow: [number, number, number, number, string][] = [
    [4.4, -1.5, 5.6, -1.5, 'flowBlue'],
    [cx + 18.0, -1.0, bx - 0.2, -1.0, 'flowOrange'],
    [bx + 3.3, -1.0, 29.4, -1.0, 'flowOrange'],
    [38.5, 0.6, px - 0.2, -0.8, 'flowOrange'],
    [px + 1.7, -1.0, px + 1.9, -1.0, 'flowOrange'],
    [px + 5.9, -1.0, px + 6.4, -1.0, 'flowOrange'],
    [px + 10.5, -0.6, x1 - 0.3, aisleZ0 + 1.0, 'flowGreen'],
  ];
  const arrows = flow.map(([ax, az, bx2, bz, m], i) => flowArrow(k, `${k.L('Materialfluss', 'material flow')} ${i + 1}`, { x: ax, y: az }, { x: bx2, y: bz }, m, 0.5));
  k.part(k.L('Materialfluss Hallenlayout', 'material flow hall layout'), arrows, { material: 'flowOrange' });

  k.notes.unshift(
    k.L(
      `Linie von A bis Z: 1 Wareneingang (Trägerfolie BOPP auf Paletten, Klebstoff in Fässern) → 2 Beschichtungsanlage (Abwickeln, Kleber auftragen, im 9-m-Trockenkanal trocknen, kühlen, Liner kaschieren, zum Jumbo aufwickeln) → 3 Jumbo-Puffer → 4 Rollenschneider (Detail unten) → 5 Verpackung → 6 Palettieren und Versand. Staplerweg 3,5 m (Staplerbreite 1,2 m + 2 × 0,5 m Sicherheitsabstand + Begegnung) und Gehweg 1,2 m getrennt markiert (ASR A1.8), Materialfluss als Pfeile: blau rein, orange intern, grün raus.`,
      `Line from A to Z: 1 goods in (BOPP carrier film on pallets, adhesive in drums) → 2 coating line (unwind, apply adhesive, dry in a 9 m tunnel, chill, laminate liner, wind to jumbo) → 3 jumbo buffer → 4 slitter rewinder (detail below) → 5 packing → 6 palletising and shipping. Forklift aisle 3.5 m (truck 1.2 m + 2 × 0.5 m clearance + passing) and walkway 1.2 m marked separately (ASR A1.8); material flow as arrows: blue in, orange internal, green out.`,
    ),
  );
  return k.result();
}

// ---------------------------------------------------------------- into the document

/** Appends a kit result to a document: features, parts (fixed, with joints), part names unique. */
export function addKit(doc: FormaDocument, res: KitResult): FormaDocument {
  const parts = [...(doc.parts ?? [])];
  const names = new Set(parts.map((p) => p.name));
  const byName = new Map<string, string>();
  const added: Part[] = [];
  for (const kp of res.parts) {
    let name = kp.name;
    for (let i = 2; names.has(name); i++) name = `${kp.name} (${i})`;
    names.add(name);
    const id = newId('part');
    byName.set(kp.name, id);
    added.push({ id, name, bodies: kp.bodies, ...(kp.qty ? { qty: kp.qty } : {}), ...(kp.copies?.length ? { copies: kp.copies.map((c) => ({ move: c.move.map(r3) as V3, turn: c.turn })) } : {}), ...(kp.fixed !== false ? { fixed: true } : {}), ...(kp.joint ? { joint: kp.joint } : {}) });
  }
  // couplings and parents name parts by their kit names: store ids
  for (const p of added) {
    const j = p.joint;
    if (!j) continue;
    if (j.on) p.joint = { ...j, on: byName.get(j.on) ?? j.on };
    if (j.follows) p.joint = { ...p.joint!, follows: { ...j.follows, part: byName.get(j.follows.part) ?? j.follows.part } };
    if (j.carry) p.joint = { ...p.joint!, carry: { ...j.carry, on: byName.get(j.carry.on) ?? j.carry.on } };
  }
  // sequence: kit step keys → part ids
  const steps = (res.steps ?? []).map((st) => ({
    id: newId('step'),
    name: st.name,
    start: st.start,
    duration: st.duration,
    parts: res.parts.flatMap((kp, i) => (kp.steps?.includes(st.key) ? [added[i].id] : [])),
  }));
  const material = new Map<string, string>();
  for (const kp of res.parts) if (kp.material) for (const b of kp.bodies) material.set(b, kp.material);
  const features = res.features.map((f) => (f.type === 'pushpull' && !f.material && material.has(f.id) ? { ...f, material: material.get(f.id) } : f));
  return { ...doc, features: [...doc.features, ...features], parts: [...parts, ...added], ...(steps.length ? { motionSteps: [...(doc.motionSteps ?? []), ...steps] } : {}) };
}

export type MachineTemplate = 'slitter_rewinder' | 'tape_line' | 'pick_place';

export function buildMachine(template: MachineTemplate, params: Partial<SlitterParams> & Partial<PickPlaceParams>, lang: Lang): KitResult {
  const k = new Kit(lang);
  if (template === 'pick_place') {
    pickPlaceStation(k, params);
    return k.result();
  }
  return template === 'tape_line' ? tapeLine(k, params) : slitterRewinder(k, params);
}

// ---------------------------------------------------------------- single components (for the assistant)

/** One component the assistant places; sizes in m, positions in world x, height, z. */
export interface ComponentSpec {
  type:
    | 'box'
    | 'cylinder'
    | 'roller'
    | 'gear_motor'
    | 'pneumatic_cylinder'
    | 'belt_conveyor'
    | 'fence'
    | 'estop'
    | 'euro_pallet'
    | 'floor_marking'
    | 'flow_arrow'
    | 'drive_unit'
    | 'pillow_block'
    | 'flange_bearing'
    | 'shaft'
    | 'coupling'
    | 'belt_drive'
    | 'linear_axis'
    | 'machine_frame'
    | 'guard'
    | 'stack_light'
    | 'operator_panel'
    | 'sensor';
  name?: string;
  material?: string;
  /** box: min corner; cylinder/roller/gear_motor/cylinder base: start point; estop/pallet: position */
  at?: number[];
  /** box size [x, height, z] */
  size?: number[];
  /** cylinder: axis direction and length; roller: length across the machine (z) */
  axis?: 'x' | 'y' | 'z';
  length?: number;
  /** cylinder/roller radius */
  radius?: number;
  /** roller: clear width between the side frames and their thickness */
  inner?: number;
  frame?: number;
  /** turning speed (rpm) for rollers and motors; stroke (m) and bore (m) for pneumatic cylinders */
  rpm?: number;
  stroke?: number;
  bore?: number;
  kw?: number;
  /** conveyor: width, height, speed m/min */
  width?: number;
  height?: number;
  speed?: number;
  /** fence/marking/arrow: plan points [[x, z], …] */
  points?: number[][];
  /** part name of the step(s) in the sequence that move this part */
  steps?: string[];
  /** estop facing +z (1) or −z (−1); gear motor: side of the motor; bearings: outward side */
  facing?: number;
  /** drive_unit: what is driven and the load */
  drive?: 'conveyor' | 'roller' | 'lift' | 'turntable';
  load_kg?: number;
  torque?: number;
  span?: number;
  drum?: number;
  face?: number;
  base_y?: number;
  /** standard element sizes (mm) */
  shaft_mm?: number;
  d1_mm?: number;
  d2_mm?: number;
  width_mm?: number;
  segments?: number[][];
  keys?: number[][];
  mount?: 'foot' | 'flange';
  servo?: boolean;
  /** pneumatic cylinder sized from a force (N) */
  force?: number;
  /** linear axis: time per stroke (s), rail size */
  time?: number;
  rail?: number;
  section?: string;
  plate?: number;
  door?: boolean;
  roof?: boolean;
  /** sensor thread M12 / M18 */
  thread_mm?: number;
}

const v3of = (a: number[] | undefined, d: V3 = [0, 0, 0]): V3 => (Array.isArray(a) && a.length === 3 && a.every((x) => typeof x === 'number' && Number.isFinite(x)) ? [a[0], a[1], a[2]] : d);

/** Builds the listed components; unknown or incomplete ones are reported, not built. */
export function components(k: Kit, list: ComponentSpec[]): { result: KitResult; errors: string[] } {
  const errors: string[] = [];
  list.forEach((c, i) => {
    const name = (c.name ?? '').trim() || `${c.type} ${i + 1}`;
    const steps = Array.isArray(c.steps) ? c.steps.filter((x) => typeof x === 'string') : undefined;
    const pos = v3of(c.at);
    const pos2 = (q: unknown): Vec2 | null => (Array.isArray(q) && q.length === 2 && q.every((x) => typeof x === 'number') ? { x: q[0] as number, y: q[1] as number } : null);
    switch (c.type) {
      case 'box': {
        const sz = v3of(c.size);
        if (sz.some((x) => x <= 0)) return errors.push(`${name}: size [x, height, z] > 0 needed`);
        k.part(name, [k.box(name, pos, sz, c.material ?? 's235+ral5015')], { material: c.material ?? 's235+ral5015', ...(steps ? { steps } : {}) });
        return;
      }
      case 'cylinder': {
        const r = c.radius ?? 0;
        const len = c.length ?? 0;
        if (!(r > 0 && len > 0)) return errors.push(`${name}: radius and length > 0 needed`);
        const ax = c.axis ?? 'y';
        const id = ax === 'x' ? k.cylX(name, pos, r, len, c.material) : ax === 'z' ? k.cylZ(name, pos, r, len, c.material) : k.cylY(name, pos, r, len, c.material);
        const axis: V3 = ax === 'x' ? [1, 0, 0] : ax === 'z' ? [0, 0, 1] : [0, 1, 0];
        k.part(name, [id], { material: c.material ?? 'steel', ...(steps ? { steps } : {}), ...(c.rpm ? { joint: { kind: 'revolute', origin: pos, axis, drive: { mode: 'turn', rpm: c.rpm } } } : {}) });
        return;
      }
      case 'roller': {
        const r = c.radius ?? 0.05;
        const inner = c.inner ?? (c.length ?? 1) + 0.2;
        const frameT = c.frame ?? 0.03;
        const ids = roller(k, { name, x: pos[0], y: pos[1], z: pos[2], r, face: c.length ?? inner - 0.1, inner, frameT, material: c.material });
        k.part(name, ids, { material: c.material ?? 'aluminium', ...(steps ? { steps } : {}), joint: { kind: 'revolute', origin: pos, axis: [0, 0, -1], ...(c.rpm ? { drive: { mode: 'turn', rpm: c.rpm } } : {}) } });
        return;
      }
      case 'gear_motor': {
        const gm = gearMotorUnit(k, name, pos, c.axis === 'x' ? 'x' : 'z', (c.facing ?? -1) >= 0 ? 1 : -1, { kw: c.kw ?? 0.75, ...(c.torque ? { torque: c.torque } : {}), mount: c.mount === 'foot' ? 'foot' : 'flange', servo: !!c.servo });
        k.part(`${name} (${c.servo ? k.L('Servo', 'servo') : `IEC ${gm.frame}`} ${fmt(c.kw ?? 0.75, k.lang, 2)} kW)`, gm.bodies, { material: 's235+ral5015' });
        return;
      }
      case 'pneumatic_cylinder': {
        const ax = c.axis ?? 'x';
        let bore = c.bore ?? 0.05;
        const stroke = c.stroke ?? 0.1;
        if (c.force && c.force > 0) {
          const des = designCylinder({ force: c.force, stroke: stroke * 1000, lift: ax === 'y' }, k.lang);
          bore = des.bore / 1000;
          k.notes.push(...des.notes);
        }
        pneumaticCylinder(k, name, pos, ax, bore, stroke, c.time ? c.time * 2 : 4, steps, (c.facing ?? 1) >= 0 ? 1 : -1);
        return;
      }
      case 'belt_conveyor': {
        if (!(c.length && c.length > 0.2)) return errors.push(`${name}: length > 0.2 needed`);
        conveyorDetailed(k, { name, x0: pos[0], z: pos[2], len: c.length, width: c.width ?? 0.4, h: c.height ?? 0.85, speed: c.speed ?? 15, ...(c.load_kg ? { load: c.load_kg } : {}), ...(steps ? { steps } : {}) });
        return;
      }
      case 'fence': {
        const pts = (c.points ?? []).map(pos2).filter((x): x is Vec2 => !!x);
        if (pts.length < 2) return errors.push(`${name}: points [[x, z], …] needed`);
        const f = fence(k, pts, c.height ?? 2.0);
        k.part(name, [...f.posts, ...f.panels], { material: 'mesh' });
        return;
      }
      case 'estop': {
        k.part(name, emergencyStop(k, pos[0], pos[1] || 1.1, pos[2], (c.facing ?? 1) >= 0 ? 1 : -1), { material: 'signalRed' });
        return;
      }
      case 'euro_pallet': {
        k.part(name, euroPallet(k, pos[0], pos[2], pos[1]), { material: 'oak' });
        return;
      }
      case 'floor_marking': {
        const pts = (c.points ?? []).map(pos2).filter((x): x is Vec2 => !!x);
        if (pts.length !== 2) return errors.push(`${name}: two corner points [[x0, z0], [x1, z1]] needed`);
        k.part(name, floorFrame(k, name, Math.min(pts[0].x, pts[1].x), Math.min(pts[0].y, pts[1].y), Math.max(pts[0].x, pts[1].x), Math.max(pts[0].y, pts[1].y)), { material: 'safetyYellow' });
        return;
      }
      case 'flow_arrow': {
        const pts = (c.points ?? []).map(pos2).filter((x): x is Vec2 => !!x);
        if (pts.length !== 2) return errors.push(`${name}: from and to points needed`);
        k.part(name, [flowArrow(k, name, pts[0], pts[1], c.material ?? 'flowBlue', c.width ?? 0.4)], { material: c.material ?? 'flowBlue' });
        return;
      }
      case 'drive_unit': {
        const ax = c.axis === 'x' ? 'x' : 'z';
        const drive = c.drive ?? (c.torque && c.rpm ? 'roller' : 'conveyor');
        if (!(c.torque && c.rpm) && !(c.load_kg && c.load_kg > 0)) return errors.push(`${name}: load_kg (+ speed m/s, drum m) or torque + rpm needed`);
        driveUnit(k, {
          name,
          at: pos,
          axis: ax,
          ...(c.span ? { span: c.span } : {}),
          load: { kind: drive, ...(c.load_kg ? { mass: c.load_kg } : {}), ...(c.speed ? { speed: c.speed } : {}), ...(c.drum ? { drum: c.drum } : {}), ...(c.torque ? { torque: c.torque } : {}), ...(c.rpm ? { rpm: c.rpm } : {}) },
          ...(c.drum && c.face ? { drum: { dia: c.drum, face: c.face, ...(c.material ? { material: c.material } : {}) } } : {}),
          motorSide: (c.facing ?? 1) >= 0 ? 1 : -1,
          ...(c.base_y !== undefined ? { baseY: c.base_y } : {}),
          ...(steps ? { steps } : {}),
        });
        return;
      }
      case 'pillow_block': {
        const pb = pillowBlock(k, pos, c.axis === 'x' ? 'x' : 'z', c.shaft_mm ?? 30);
        k.part(`${name} (${pb.code})`, pb.bodies, { material: 's235+ral5015' });
        return;
      }
      case 'flange_bearing': {
        const fb = flangeBearing(k, pos, c.axis === 'x' ? 'x' : 'z', (c.facing ?? 1) >= 0 ? 1 : -1, c.shaft_mm ?? 30);
        k.part(`${name} (${fb.code})`, fb.bodies, { material: 's235+ral5015' });
        return;
      }
      case 'shaft': {
        const segs = (c.segments ?? []).filter((q) => Array.isArray(q) && q.length === 2 && q[0] > 0 && q[1] > 0).map((q) => [q[0], q[1]] as [number, number]);
        if (!segs.length) return errors.push(`${name}: segments [[d_mm, length_mm], …] needed`);
        const keys = (c.keys ?? []).filter((q) => Array.isArray(q) && q.length === 3).map((q) => [q[0], q[1], q[2]] as [number, number, number]);
        const ax = c.axis ?? 'z';
        const sign = (c.facing ?? 1) >= 0 ? 1 : -1;
        const ids = steppedShaft(k, name, pos, ax, segs, keys, sign);
        const axis: V3 = ax === 'x' ? [sign, 0, 0] : ax === 'y' ? [0, sign, 0] : [0, 0, sign];
        k.part(`${name} (C45E)`, ids, { material: 'steel', ...(steps ? { steps } : {}), ...(c.rpm ? { joint: { kind: 'revolute', origin: pos, axis, drive: { mode: 'turn', rpm: c.rpm } } } : {}) });
        return;
      }
      case 'coupling': {
        k.part(name, jawCoupling(k, pos, c.axis ?? 'z', c.shaft_mm ?? 25), { material: 'aluminium' });
        return;
      }
      case 'belt_drive': {
        const pts = (c.points ?? []).map(pos2).filter((x): x is Vec2 => !!x);
        if (pts.length !== 2) return errors.push(`${name}: points = two shaft centres [[x, height], [x, height]] needed`);
        const bd = beltDrive(k, name, pts[0], pts[1], c.d1_mm ?? 80, c.d2_mm ?? c.d1_mm ?? 80, pos[2], c.width_mm ?? 30);
        const turn = (p: Vec2, ids: string[], rpm: number | undefined, label: string) => k.part(`${name} – ${label}`, ids, { material: 'aluminium', ...(steps ? { steps } : {}), ...(rpm ? { joint: { kind: 'revolute', origin: [p.x, p.y, pos[2]], axis: [0, 0, -1], drive: { mode: 'turn', rpm } } } : {}) });
        turn(pts[0], bd.pulleyA, c.rpm, k.L('Antriebsscheibe', 'driving pulley'));
        turn(pts[1], bd.pulleyB, c.rpm ? c.rpm / bd.ratio : undefined, k.L('Abtriebsscheibe', 'driven pulley'));
        k.part(`${name} – ${k.L('Zahnriemen', 'toothed belt')}`, bd.belt, { material: 'rubber' });
        k.part(`${name} – ${k.L('Riemenschutz', 'belt guard')}`, bd.guard, { material: 'safetyYellow' });
        k.notes.push(k.L(`${name}: Übersetzung i = ${fmt(bd.ratio, k.lang, 2)} (Zahnscheiben Ø${c.d1_mm ?? 80}/Ø${c.d2_mm ?? c.d1_mm ?? 80}), schlupffrei, fester Riemenschutz.`, `${name}: ratio i = ${fmt(bd.ratio, k.lang, 2)} (pulleys Ø${c.d1_mm ?? 80}/Ø${c.d2_mm ?? c.d1_mm ?? 80}), no slip, fixed belt guard.`));
        return;
      }
      case 'linear_axis': {
        const len = c.length ?? 1;
        const stroke = c.stroke ?? len * 0.6;
        const des = designAxis({ mass: c.load_kg ?? 10, stroke: stroke * 1000, time: c.time ?? 1.5 }, k.lang);
        const la = linearAxis(k, { name, start: pos, axis: c.axis === 'z' ? 'z' : 'x', length: len, stroke, rail: (c.rail as 15 | 20 | 25 | 30) ?? des.rail, screw: des.screw, lead: des.lead, period: (c.time ?? 1.5) * 2 });
        k.part(`${name} (${k.L('Kugelgewindeachse', 'ball screw axis')})`, la.fixed, { material: 'aluminium' });
        k.part(`${name} – ${k.L('Schlitten', 'carriage')}`, la.carriage, { material: 'aluminium', ...(steps ? { steps } : {}), joint: { kind: 'slider', origin: la.joint.origin, axis: la.joint.axis, drive: { mode: 'stroke', amp: la.joint.amp, period: la.joint.period } } });
        k.notes.push(...des.notes, k.L(`${name}: Oberkante Schlitten auf ${fmt(la.top, k.lang, 3)} m.`, `${name}: top of the carriage at ${fmt(la.top, k.lang, 3)} m.`));
        return;
      }
      case 'machine_frame': {
        const pts = (c.points ?? []).map(pos2).filter((x): x is Vec2 => !!x);
        if (pts.length !== 2) return errors.push(`${name}: two corner points [[x0, z0], [x1, z1]] needed`);
        const wf = weldFrame(k, { name, x0: Math.min(pts[0].x, pts[1].x), z0: Math.min(pts[0].y, pts[1].y), x1: Math.max(pts[0].x, pts[1].x), z1: Math.max(pts[0].y, pts[1].y), height: c.height ?? 0.85, ...(c.section ? { section: c.section } : {}), ...(c.plate !== undefined ? { plate: c.plate } : { plate: 0.02 }), ...(c.material ? { plateMaterial: c.material } : {}), ...(c.load_kg ? { load: c.load_kg } : {}) });
        k.notes.push(...wf.notes, k.L(`${name}: Oberkante Aufspannplatte ${fmt(wf.top, k.lang, 3)} m.`, `${name}: top of the bed plate ${fmt(wf.top, k.lang, 3)} m.`));
        return;
      }
      case 'guard': {
        const pts = (c.points ?? []).map(pos2).filter((x): x is Vec2 => !!x);
        if (pts.length !== 2) return errors.push(`${name}: two corner points [[x0, z0], [x1, z1]] needed`);
        const y0 = pos[1];
        const g = profileGuard(k, { name, x0: Math.min(pts[0].x, pts[1].x), z0: Math.min(pts[0].y, pts[1].y), x1: Math.max(pts[0].x, pts[1].x), z1: Math.max(pts[0].y, pts[1].y), y0, y1: y0 + (c.height ?? 1.2), door: c.door !== false, roof: !!c.roof });
        k.notes.push(...g.notes);
        return;
      }
      case 'stack_light': {
        k.part(name, stackLight(k, pos), { material: 'black' });
        return;
      }
      case 'operator_panel': {
        k.part(name, operatorPanel(k, pos[0], pos[2], (c.facing ?? 1) >= 0 ? 1 : -1, c.height ?? 1.45), { material: 'dc01+ral7035' });
        return;
      }
      case 'sensor': {
        k.part(`${name} (M${c.thread_mm ?? 12})`, proxSensor(k, pos, c.axis ?? 'y', (c.facing ?? 1) >= 0 ? 1 : -1, c.thread_mm ?? 12), { material: 'stainless' });
        return;
      }
      default:
        errors.push(`${name}: unknown type ${String((c as { type?: unknown }).type)}`);
    }
  });
  return { result: k.result(), errors };
}
