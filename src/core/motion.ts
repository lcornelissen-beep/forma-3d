/**
 * Motion study: parts with a joint turn or slide while the study plays. Pure math (no three.js), so the
 * viewport, the tests and the AI summary agree. Matrices are 4×4, column-major (like three.js).
 */
import type { FormaDocument, Joint, Part } from './model';

export type M4 = number[];

export const IDENTITY: M4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

export function mul(a: M4, b: M4): M4 {
  const r = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let row = 0; row < 4; row++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + row] * b[c * 4 + k];
    r[c * 4 + row] = s;
  }
  return r;
}

const translation = (x: number, y: number, z: number): M4 => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];

/** Rotation by `a` radians about the unit axis (x, y, z) through the origin. */
function rotation(x: number, y: number, z: number, a: number): M4 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const t = 1 - c;
  return [t * x * x + c, t * x * y + s * z, t * x * z - s * y, 0, t * x * y - s * z, t * y * y + c, t * y * z + s * x, 0, t * x * z + s * y, t * y * z - s * x, t * z * z + c, 0, 0, 0, 0, 1];
}

/** Applies a matrix to a point. */
export function apply(m: M4, p: [number, number, number]): [number, number, number] {
  return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
}

const unit = (v: [number, number, number]): [number, number, number] => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

export interface MotionOptions {
  /** run the sequence: parts listed in steps move only during their steps */
  sequence?: boolean;
  /** show fast turning slower (rev/min) so it does not flicker backwards on screen */
  maxRpm?: number;
}

/** Length of one cycle of the sequence (s), 0 without steps. */
export function cycleTime(doc: FormaDocument): number {
  return Math.max(0, ...(doc.motionSteps ?? []).map((s) => s.start + s.duration));
}

/** Joint value at time t (s): radians for revolute joints, meters for sliders. */
export function jointValue(doc: FormaDocument, part: Part, t: number, opts: MotionOptions = {}, depth = 0): number {
  const j = part.joint;
  if (!j || depth > 8) return 0;
  if (j.follows) {
    const other = (doc.parts ?? []).find((p) => p.id === j.follows!.part || p.name === j.follows!.part);
    return other && other !== part ? jointValue(doc, other, t, opts, depth + 1) * j.follows.ratio : 0;
  }
  const d = j.drive;
  if (!d) return 0;
  const deg = (v: number) => (j.kind === 'revolute' ? (v * Math.PI) / 180 : v);
  if (d.mode === 'path') return deg(pathValue(d.keys, t, d.period));
  const steps = opts.sequence ? (doc.motionSteps ?? []).filter((s) => s.parts.includes(part.id)) : [];
  if (d.mode === 'turn') {
    const rpm = opts.maxRpm ? Math.sign(d.rpm) * Math.min(Math.abs(d.rpm), opts.maxRpm) : d.rpm;
    let time = t;
    if (steps.length) {
      // turning time so far: the active parts of all steps up to now
      const cyc = cycleTime(doc) || 1;
      const n = Math.floor(t / cyc);
      const tc = t - n * cyc;
      const per = steps.reduce((a, s) => a + s.duration, 0);
      time = n * per + steps.reduce((a, s) => a + Math.max(0, Math.min(s.duration, tc - s.start)), 0);
    }
    return (rpm / 60) * 2 * Math.PI * time;
  }
  let w: number;
  if (steps.length) {
    // a stroke or swing runs once out and back inside its step
    const cyc = cycleTime(doc) || 1;
    const tc = t - Math.floor(t / cyc) * cyc;
    const s = steps.find((x) => tc >= x.start && tc <= x.start + x.duration);
    if (!s) return 0;
    w = (2 * Math.PI * (tc - s.start)) / Math.max(0.05, s.duration);
    return deg(d.mode === 'swing' ? d.amp * Math.sin(w) : (d.amp * (1 - Math.cos(w))) / 2);
  }
  w = (2 * Math.PI * t) / Math.max(0.05, d.period) + (d.phase ?? 0);
  return deg(d.mode === 'swing' ? d.amp * Math.sin(w) : (d.amp * (1 - Math.cos(w))) / 2);
}

/** Value of a taught path at time t: keys [t, v] inside one period, eased (cosine) between keys, held after the last. */
export function pathValue(keys: [number, number][], t: number, period: number): number {
  if (!keys.length) return 0;
  const per = Math.max(0.05, period);
  const tc = t - Math.floor(t / per) * per;
  if (tc <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1] = keys[i];
    if (tc <= t1) {
      const [t0, v0] = keys[i - 1];
      const s = t1 > t0 ? (tc - t0) / (t1 - t0) : 1;
      return v0 + ((v1 - v0) * (1 - Math.cos(Math.PI * s))) / 2;
    }
  }
  return keys[keys.length - 1][1];
}

/** Inverse of a rigid transform (rotation + translation). */
export function invRigid(m: M4): M4 {
  const r = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, 0, 0, 0, 1];
  const t = [m[12], m[13], m[14]];
  r[12] = -(r[0] * t[0] + r[4] * t[1] + r[8] * t[2]);
  r[13] = -(r[1] * t[0] + r[5] * t[1] + r[9] * t[2]);
  r[14] = -(r[2] * t[0] + r[6] * t[1] + r[10] * t[2]);
  return r;
}

/** Matrix of one joint at a value (radians or meters). */
export function jointMatrix(j: Joint, v: number): M4 {
  const [ax, ay, az] = unit(j.axis);
  if (j.kind === 'slider') return translation(ax * v, ay * v, az * v);
  const [ox, oy, oz] = j.origin;
  return mul(translation(ox, oy, oz), mul(rotation(ax, ay, az, v), translation(-ox, -oy, -oz)));
}

/** Where a part is moved by the motion study at time t, carried along by the parts it sits `on`. */
export function motionMatrix(doc: FormaDocument, part: Part, t: number, opts: MotionOptions = {}, depth = 0): M4 {
  const j = part.joint;
  if (!j || depth > 8) return IDENTITY;
  if (j.carry) {
    // picked up, carried and put down: each finished span moves the part by what the gripper did in it
    const holder = (doc.parts ?? []).find((p) => p.id === j.carry!.on || p.name === j.carry!.on);
    if (!holder || holder === part) return IDENTITY;
    const per = Math.max(0.05, j.carry.period);
    const n = Math.floor(t / per) * per;
    const tc = t - n;
    let m = IDENTITY;
    for (const [a, b] of j.carry.spans) {
      if (tc <= a) break;
      const e = Math.min(tc, b);
      m = mul(mul(motionMatrix(doc, holder, n + e, opts, depth + 1), invRigid(motionMatrix(doc, holder, n + a, opts, depth + 1))), m);
    }
    return m;
  }
  const own = jointMatrix(j, jointValue(doc, part, t, opts));
  const parent = j.on ? (doc.parts ?? []).find((p) => p.id === j.on || p.name === j.on) : undefined;
  return parent && parent !== part ? mul(motionMatrix(doc, parent, t, opts, depth + 1), own) : own;
}

/** Parts that move in the study (a joint with a drive, a coupling or a moving parent). */
export function movingParts(doc: FormaDocument): Part[] {
  return (doc.parts ?? []).filter((p) => !!p.joint && (!!p.joint.drive || !!p.joint.follows || !!p.joint.on || !!p.joint.carry));
}

/** Short text of a joint's drive for lists: "120 U/min", "±8°", "Hub 80 mm". */
export function driveText(doc: FormaDocument, part: Part, lang: 'de' | 'en'): string {
  const j = part.joint;
  if (!j) return '';
  if (j.carry) return lang === 'de' ? 'wird gegriffen' : 'carried by the gripper';
  if (j.follows) {
    const other = (doc.parts ?? []).find((p) => p.id === j.follows!.part || p.name === j.follows!.part);
    return `${lang === 'de' ? 'folgt' : 'follows'} ${other?.name ?? '?'} × ${String(Math.round(j.follows.ratio * 100) / 100).replace('.', lang === 'de' ? ',' : '.')}`;
  }
  const d = j.drive;
  if (!d) return lang === 'de' ? 'frei' : 'free';
  const n = (v: number) => String(Math.round(v * 10) / 10).replace('.', lang === 'de' ? ',' : '.');
  if (d.mode === 'turn') return `${n(d.rpm)} ${lang === 'de' ? 'U/min' : 'rpm'}`;
  if (d.mode === 'path') return `${lang === 'de' ? 'Programm' : 'program'} ${n(d.period)} s`;
  if (d.mode === 'swing') return `±${n(d.amp)}°`;
  return `${lang === 'de' ? 'Hub' : 'stroke'} ${n(d.amp * 1000)} mm`;
}
