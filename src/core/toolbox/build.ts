/**
 * Builder for standard parts: turns simple shapes in millimetres (lathe profiles, prisms, cylinders)
 * into ordinary FORMA features (sketch + push/pull or revolve, joined by booleans), so every
 * standard part stays editable like a body the user drew. Every shape stands upright at plan point `at`.
 */
import type { ExtThread, Feature, Vec2 } from '../model';

const r7 = (v: number) => Math.round(v * 1e7) / 1e7;

export interface ShapeOpts {
  /** subtract instead of add */
  cut?: boolean;
  /** step name (added to the part name) */
  label?: string;
  /** material of this piece (default: the part's) */
  material?: string;
}

export class PartBuilder {
  readonly features: Feature[] = [];
  /** the body that collects everything (first added shape) */
  body: string | undefined;
  /** extra bodies of the same part (e.g. the balls of a bearing) */
  readonly extra: string[] = [];
  /** external threads on the main body: size, start height (mm), length (mm), up (+1) or down (−1) */
  readonly threads: { size: string; z0: number; len: number; up: 1 | -1 }[] = [];

  constructor(
    readonly id: (prefix: string) => string,
    readonly name: string,
    readonly at: Vec2,
    readonly material: string,
  ) {}

  private p(x: number, y: number): Vec2 {
    return { x: r7(this.at.x + x / 1000), y: r7(this.at.y + y / 1000) };
  }

  private join(bodyId: string, o: ShapeOpts, separate = false) {
    if (separate) {
      this.extra.push(bodyId);
      return;
    }
    if (!this.body) {
      if (o.cut) throw new Error('first shape cannot be a cut');
      this.body = bodyId;
      return;
    }
    this.features.push({ id: this.id('boolean'), type: 'boolean', name: `${this.name}${o.label ? ` ${o.label}` : ''}`, op: o.cut ? 'subtract' : 'union', target: this.body, tool: bodyId });
  }

  private stepName(o: ShapeOpts) {
    return `${this.name}${o.label ? ` ${o.label}` : ''}`;
  }

  /**
   * Lathe body around the vertical axis through `at`: profile points (radius, height) in mm,
   * closed, counter-clockwise or clockwise. `bulges` per segment (arcs) in the (r, h) plane.
   * Profiles that do not touch the axis make rings. `angle` < 360 makes a part ring (elbows).
   */
  revolve(profile: [number, number][], o: ShapeOpts & { angle?: number; bulges?: number[]; z0?: number; separate?: boolean } = {}): string {
    const rmin = Math.min(...profile.map((q) => q[0]));
    const hmin = Math.min(...profile.map((q) => q[1]));
    const sk = this.id('poly');
    const bodyId = this.id('revolve');
    // plan: x = radius, y = −height (top of the screen = top of the body); the revolve maps it back
    this.features.push({
      id: sk,
      type: 'polyline',
      name: this.stepName(o),
      points: profile.map(([r, h]) => this.p(r, -(h - hmin))),
      closed: true,
      ...(o.bulges ? { bulges: o.bulges.map((b) => -b) } : {}),
      elevation: r7(((o.z0 ?? 0) + hmin) / 1000),
    });
    this.features.push({ id: bodyId, type: 'revolve', name: this.stepName(o), target: sk, angle: o.angle ?? 360, axisEdge: 'left', ...(rmin > 1e-9 ? { axisGap: r7(rmin / 1000) } : {}), material: o.material ?? this.material });
    this.join(bodyId, o, o.separate);
    return bodyId;
  }

  /** Ring (torus) of a round cross-section with radius `r` whose centre runs on radius `R`, centre height `hc`. */
  torus(R: number, r: number, hc: number, o: ShapeOpts & { angle?: number; separate?: boolean } = {}): string {
    const sk = this.id('circle');
    const bodyId = this.id('revolve');
    // circle left edge at R − r: the axis sits `gap` = R − r further left, at the top of the circle
    // the revolve axis is at the circle's lowest plan point (maxY = cy + r): put that on at.y
    this.features.push({ id: sk, type: 'circle', name: this.stepName(o), cx: r7(this.at.x + R / 1000), cy: r7(this.at.y - r / 1000), r: r7(r / 1000), elevation: r7((hc - r) / 1000) });
    this.features.push({ id: bodyId, type: 'revolve', name: this.stepName(o), target: sk, angle: o.angle ?? 360, axisEdge: 'left', axisGap: r7((R - r) / 1000), material: o.material ?? this.material });
    this.join(bodyId, o, o.separate);
    return bodyId;
  }

  /** Prism from a plan polygon (mm, relative to `at`), from height z0 up by h (mm). */
  prism(points: [number, number][], h: number, z0 = 0, o: ShapeOpts & { bulges?: number[]; separate?: boolean } = {}): string {
    const sk = this.id('poly');
    const bodyId = this.id('pushpull');
    this.features.push({ id: sk, type: 'polyline', name: this.stepName(o), points: points.map(([x, y]) => this.p(x, y)), closed: true, ...(o.bulges ? { bulges: o.bulges } : {}), elevation: r7(z0 / 1000) });
    this.features.push({ id: bodyId, type: 'pushpull', name: this.stepName(o), target: sk, distance: r7(h / 1000), ...(o.cut ? {} : { material: o.material ?? this.material }) });
    this.join(bodyId, o, o.separate);
    return bodyId;
  }

  /** Upright cylinder of radius r (mm) at offset (dx, dy) from `at`, from z0 up by h. */
  cylinder(r: number, h: number, z0 = 0, o: ShapeOpts & { dx?: number; dy?: number; separate?: boolean } = {}): string {
    const sk = this.id('circle');
    const bodyId = this.id('pushpull');
    this.features.push({ id: sk, type: 'circle', name: this.stepName(o), cx: r7(this.at.x + (o.dx ?? 0) / 1000), cy: r7(this.at.y + (o.dy ?? 0) / 1000), r: r7(r / 1000), elevation: r7(z0 / 1000) });
    this.features.push({ id: bodyId, type: 'pushpull', name: this.stepName(o), target: sk, distance: r7(h / 1000), ...(o.cut ? {} : { material: o.material ?? this.material }) });
    this.join(bodyId, o, o.separate);
    return bodyId;
  }

  /** Steel section bar along plan x (weldment member), length L mm, lying at height z0. */
  frameBar(section: string, L: number, z0 = 0, o: ShapeOpts = {}): string {
    const sk = this.id('poly');
    const bodyId = this.id('pushpull');
    this.features.push({ id: sk, type: 'polyline', name: this.stepName(o), points: [this.p(0, 0), this.p(L, 0)], closed: false, elevation: r7(z0 / 1000) });
    this.features.push({ id: bodyId, type: 'pushpull', name: this.stepName(o), target: sk, distance: 0.001, frame: { section, corner: 'miter' }, material: o.material ?? this.material });
    this.join(bodyId, o);
    return bodyId;
  }

  /** External metric thread on the axis through `at`, from height z0 (mm) for len mm, up or down. */
  thread(size: string, z0: number, len: number, up: 1 | -1 = 1) {
    if (len > 0) this.threads.push({ size, z0, len, up });
  }

  result(): { features: Feature[]; body: string; bodies: string[]; threads: Omit<ExtThread, 'id'>[] } {
    if (!this.body) throw new Error('empty part');
    const body = this.body;
    const threads = this.threads.map((t) => ({ body, size: t.size, start: [this.at.x, r7(t.z0 / 1000), this.at.y] as [number, number, number], dir: [0, t.up, 0] as [number, number, number], length: r7(t.len / 1000) }));
    return { features: this.features, body, bodies: [body, ...this.extra], threads };
  }
}

/** Regular hexagon (across flats s), corners on ±x. */
export function hexagon(s: number, rot = 0): [number, number][] {
  const r = s / Math.sqrt(3);
  return Array.from({ length: 6 }, (_, i) => [r * Math.cos((Math.PI / 3) * i + rot), r * Math.sin((Math.PI / 3) * i + rot)] as [number, number]);
}

/** Polygon around the centre with n corners on radius r. */
export function ngon(n: number, r: number, rot = 0): [number, number][] {
  return Array.from({ length: n }, (_, i) => [r * Math.cos((2 * Math.PI * i) / n + rot), r * Math.sin((2 * Math.PI * i) / n + rot)] as [number, number]);
}

/** Rectangle centred on (cx, cy). */
export function rectPts(w: number, h: number, cx = 0, cy = 0): [number, number][] {
  return [
    [cx - w / 2, cy - h / 2],
    [cx + w / 2, cy - h / 2],
    [cx + w / 2, cy + h / 2],
    [cx - w / 2, cy + h / 2],
  ];
}

/** Involute of a circle: tan α − α. */
const inv = (a: number) => Math.tan(a) - a;

/**
 * Outline of a spur gear (ISO 53 basic rack, pressure angle 20°, addendum m, dedendum 1.25 m),
 * involute flanks sampled, root as a short arc. Plan polygon in mm around (0, 0).
 */
export function spurGearOutline(m: number, z: number, x = 0): [number, number][] {
  const alpha = (20 * Math.PI) / 180;
  const r = (m * z) / 2;
  const rb = r * Math.cos(alpha);
  const ra = r + m * (1 + x);
  const rf = r - m * (1.25 - x);
  const psi = Math.PI / (2 * z) + (2 * x * Math.tan(alpha)) / z;
  const rs = Math.max(rb, rf);
  const beta = (rho: number) => psi + inv(alpha) - inv(Math.acos(Math.min(1, rb / rho)));
  const pts: [number, number][] = [];
  const at = (rho: number, th: number) => pts.push([rho * Math.cos(th), rho * Math.sin(th)]);
  const n = 6;
  for (let k = 0; k < z; k++) {
    const th = (2 * Math.PI * k) / z;
    const bStart = beta(rs);
    if (rf < rs - 1e-6) at(rf, th - bStart);
    for (let i = 0; i <= n; i++) {
      const rho = rs + ((ra - rs) * i) / n;
      at(rho, th - beta(rho));
    }
    for (let i = n; i >= 0; i--) {
      const rho = rs + ((ra - rs) * i) / n;
      at(rho, th + beta(rho));
    }
    if (rf < rs - 1e-6) at(rf, th + bStart);
    // root arc to the next tooth
    const next = (2 * Math.PI * (k + 1)) / z - bStart;
    const from = th + bStart;
    for (let i = 1; i <= 2; i++) at(rf, from + ((next - from) * i) / 3);
  }
  return pts;
}

/**
 * Sprocket outline (ISO 606 roller chain): pitch circle d = p / sin(180°/z), a seating arc for each
 * roller and straight flanks up to the tip circle. Simplified tooth form for drawings and layouts.
 */
export function sprocketOutline(p: number, d1: number, z: number): [number, number][] {
  const d = p / Math.sin(Math.PI / z);
  const ri = 0.505 * d1 + 0.069 * Math.cbrt(d1);
  const ra = (p * (0.54 + 1 / Math.tan(Math.PI / z))) / 2;
  const pts: [number, number][] = [];
  for (let k = 0; k < z; k++) {
    const th = (2 * Math.PI * k) / z;
    const cx = (d / 2) * Math.cos(th);
    const cy = (d / 2) * Math.sin(th);
    // seating arc: centred on the pitch point, open towards the outside, about ±60° around the inward direction
    for (let i = 0; i <= 6; i++) {
      const phi = th + Math.PI + (Math.PI / 180) * (62 - (124 * i) / 6);
      pts.push([cx + ri * Math.cos(phi), cy + ri * Math.sin(phi)]);
    }
    // tip between this roller and the next
    const tm = th + Math.PI / z;
    const tw = (Math.PI / z) * 0.28;
    pts.push([ra * Math.cos(tm - tw), ra * Math.sin(tm - tw)]);
    pts.push([ra * Math.cos(tm + tw), ra * Math.sin(tm + tw)]);
  }
  return pts;
}

/** Toothed belt pulley outline (HTD): round grooves of radius rg and depth hg on the outside diameter. */
export function htdPulleyOutline(z: number, pitch: number, u: number, hg: number, rg: number): [number, number][] {
  const ro = (z * pitch) / Math.PI / 2 - u;
  const pts: [number, number][] = [];
  const half = Math.asin(Math.min(0.95, rg / ro));
  for (let k = 0; k < z; k++) {
    const th = (2 * Math.PI * k) / z;
    // middle of the land before the groove
    pts.push([ro * Math.cos(th - Math.PI / z), ro * Math.sin(th - Math.PI / z)]);
    // groove centred at angle th + 0 (after the land)
    const gc = th;
    const cr = ro - hg + rg;
    pts.push([ro * Math.cos(gc - half), ro * Math.sin(gc - half)]);
    for (let i = 1; i < 6; i++) {
      const phi = gc - Math.PI / 2 - (Math.PI * i) / 6;
      // groove bottom: semicircle centred inside the outer circle
      pts.push([cr * Math.cos(gc) + rg * Math.cos(phi), cr * Math.sin(gc) + rg * Math.sin(phi)]);
    }
    pts.push([ro * Math.cos(gc + half), ro * Math.sin(gc + half)]);
  }
  return pts;
}
