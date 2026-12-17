import type { Vec2 } from './model';

/**
 * 2,5D milling (CAM): pocket, outside and inside contour of a closed plan sketch, in depth steps.
 * Pockets are cleared in a zigzag whose lines keep exactly the tool radius from every edge (each edge's
 * "capsule" is cut out of the scan line), then finished along the boundary offset by the tool radius.
 * Units: metres in the model, millimetres and mm/min in the G-code.
 */

export type CamKind = 'pocket' | 'outside' | 'inside';

export interface CamOp {
  id: string;
  name: string;
  kind: CamKind;
  /** closed sketch in the plan */
  target: string;
  /** tool diameter (m) */
  tool: number;
  /** total depth below the sketch (m) */
  depth: number;
  /** depth per pass (m) */
  stepdown: number;
  /** pocket: line distance as a share of the tool diameter */
  stepover: number;
  /** mm/min */
  feed: number;
  plunge: number;
  rpm: number;
}

export interface CamPath {
  /** depth below the top (m, positive) */
  z: number;
  pts: Vec2[];
  closed: boolean;
}

export interface CamResult {
  paths: CamPath[];
  error?: 'tool-too-big' | 'open-sketch' | 'empty';
  /** mm of cutting moves, mm of plunges */
  cutLength: number;
  plungeLength: number;
  /** estimated minutes */
  minutes: number;
}

export function signedArea(p: Vec2[]): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length];
    a += p[i].x * q.y - q.x * p[i].y;
  }
  return a / 2;
}

/** Drops repeated points and the closing duplicate. */
function clean(p: Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (const q of p) if (!out.length || Math.hypot(q.x - out[out.length - 1].x, q.y - out[out.length - 1].y) > 1e-9) out.push(q);
  if (out.length > 1 && Math.hypot(out[0].x - out[out.length - 1].x, out[0].y - out[out.length - 1].y) < 1e-9) out.pop();
  return out;
}

/**
 * Offset of a simple closed polygon by d (positive = outwards). Corners that open up get a round arc
 * around the corner (the tool rolls around it), corners that close get the meeting point of the shifted
 * edges. Returns null if the result crosses itself (the tool does not fit).
 */
export function offsetPolygon(poly: Vec2[], d: number): Vec2[] | null {
  let p = clean(poly);
  if (p.length < 3) return null;
  if (signedArea(p) < 0) p = [...p].reverse(); // counter-clockwise: outside is on the right of each edge
  if (Math.abs(d) < 1e-12) return p;
  const n = p.length;
  const normal = (a: Vec2, b: Vec2) => {
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: (b.y - a.y) / l, y: -(b.x - a.x) / l };
  };
  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const a = p[(i - 1 + n) % n], b = p[i], c = p[(i + 1) % n];
    const n1 = normal(a, b), n2 = normal(b, c);
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    // a left turn (convex corner of a CCW polygon) opens up when offsetting outwards
    const opens = d > 0 ? cross > 1e-15 : cross < -1e-15;
    if (opens) {
      // the normals turn with the edges (left turn: counter-clockwise); the arc follows them the short way
      const a1 = Math.atan2(n1.y, n1.x);
      let sweep = Math.atan2(n2.y, n2.x) - a1;
      while (sweep > Math.PI) sweep -= 2 * Math.PI;
      while (sweep <= -Math.PI) sweep += 2 * Math.PI;
      const steps = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 36)));
      for (let k = 0; k <= steps; k++) {
        const t = a1 + (sweep * k) / steps;
        out.push({ x: b.x + d * Math.cos(t), y: b.y + d * Math.sin(t) });
      }
    } else {
      // intersection of the two shifted edges (parallel: just the shifted corner)
      const p1 = { x: a.x + n1.x * d, y: a.y + n1.y * d }, q1 = { x: b.x + n1.x * d, y: b.y + n1.y * d };
      const p2 = { x: b.x + n2.x * d, y: b.y + n2.y * d }, q2 = { x: c.x + n2.x * d, y: c.y + n2.y * d };
      const r = { x: q1.x - p1.x, y: q1.y - p1.y }, s = { x: q2.x - p2.x, y: q2.y - p2.y };
      const den = r.x * s.y - r.y * s.x;
      if (Math.abs(den) < 1e-18) out.push(q1);
      else {
        const t = ((p2.x - p1.x) * s.y - (p2.y - p1.y) * s.x) / den;
        out.push({ x: p1.x + r.x * t, y: p1.y + r.y * t });
      }
    }
  }
  const res = clean(out);
  if (res.length < 3 || selfIntersects(res)) return null;
  // an inward offset that turned inside out
  if (d < 0 && signedArea(res) <= 0) return null;
  return res;
}

export function selfIntersects(p: Vec2[]): boolean {
  const n = p.length;
  const o = (a: Vec2, b: Vec2, c: Vec2) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  // grid buckets keep this fast for long tessellated outlines
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const q of p) {
    minX = Math.min(minX, q.x);
    minY = Math.min(minY, q.y);
    maxX = Math.max(maxX, q.x);
    maxY = Math.max(maxY, q.y);
  }
  const G = Math.max(1, Math.ceil(Math.sqrt(n)));
  const cw = (maxX - minX) / G || 1, ch = (maxY - minY) / G || 1;
  const cells = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const a = p[i], b = p[(i + 1) % n];
    const x0 = Math.floor((Math.min(a.x, b.x) - minX) / cw), x1 = Math.floor((Math.max(a.x, b.x) - minX) / cw);
    const y0 = Math.floor((Math.min(a.y, b.y) - minY) / ch), y1 = Math.floor((Math.max(a.y, b.y) - minY) / ch);
    for (let gx = x0; gx <= x1; gx++)
      for (let gy = y0; gy <= y1; gy++) {
        const k = gx * 100003 + gy;
        const list = cells.get(k);
        if (list) list.push(i);
        else cells.set(k, [i]);
      }
  }
  const seen = new Set<string>();
  for (const list of cells.values())
    for (let u = 0; u < list.length; u++)
      for (let v = u + 1; v < list.length; v++) {
        const i = Math.min(list[u], list[v]), j = Math.max(list[u], list[v]);
        if (j - i <= 1 || (i === 0 && j === n - 1)) continue;
        const key = `${i},${j}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const a = p[i], b = p[(i + 1) % n], c = p[j], d = p[(j + 1) % n];
        const d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d);
        if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
      }
  return false;
}

/** Intervals of the horizontal line y inside the polygon (even–odd). */
function insideIntervals(p: Vec2[], y: number): [number, number][] {
  const xs: number[] = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length];
    if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y)) xs.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
  }
  xs.sort((a, b) => a - b);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < xs.length; i += 2) out.push([xs[i], xs[i + 1]]);
  return out;
}

/** x-interval where the line y comes closer than r to segment a–b (its capsule), or null. */
function capsule(a: Vec2, b: Vec2, r: number, y: number): [number, number] | null {
  let lo = Infinity, hi = -Infinity;
  for (const c of [a, b]) {
    const dy = y - c.y;
    if (Math.abs(dy) < r) {
      const w = Math.sqrt(r * r - dy * dy);
      lo = Math.min(lo, c.x - w);
      hi = Math.max(hi, c.x + w);
    }
  }
  const l = Math.hypot(b.x - a.x, b.y - a.y);
  if (l > 1e-12) {
    const n = { x: (-(b.y - a.y) / l) * r, y: ((b.x - a.x) / l) * r };
    const quad = [
      { x: a.x + n.x, y: a.y + n.y },
      { x: b.x + n.x, y: b.y + n.y },
      { x: b.x - n.x, y: b.y - n.y },
      { x: a.x - n.x, y: a.y - n.y },
    ];
    for (let i = 0; i < 4; i++) {
      const p = quad[i], q = quad[(i + 1) % 4];
      if ((p.y <= y && q.y >= y) || (q.y <= y && p.y >= y)) {
        const x = Math.abs(q.y - p.y) < 1e-15 ? Math.min(p.x, q.x) : p.x + ((y - p.y) / (q.y - p.y)) * (q.x - p.x);
        lo = Math.min(lo, x, Math.abs(q.y - p.y) < 1e-15 ? Math.max(p.x, q.x) : x);
        hi = Math.max(hi, x, Math.abs(q.y - p.y) < 1e-15 ? Math.max(p.x, q.x) : x);
      }
    }
  }
  return lo < hi ? [lo, hi] : null;
}

/** Zigzag lines that clear the polygon with a tool of radius r, `step` apart. */
export function zigzag(poly: Vec2[], r: number, step: number): Vec2[][] {
  const p = clean(poly);
  const ys = p.map((q) => q.y);
  const y0 = Math.min(...ys) + r, y1 = Math.max(...ys) - r;
  if (!(y1 >= y0)) return [];
  const count = Math.max(1, Math.ceil((y1 - y0) / step - 1e-9));
  const lines: Vec2[][] = [];
  for (let k = 0; k <= count; k++) {
    // shrink the outermost lines a hair so they never touch the finish pass exactly
    const y = Math.min(y1 - 1e-7, Math.max(y0 + 1e-7, y0 + ((y1 - y0) * k) / count));
    let allowed = insideIntervals(p, y);
    for (let i = 0; i < p.length && allowed.length; i++) {
      const cap = capsule(p[i], p[(i + 1) % p.length], r, y);
      if (!cap) continue;
      const next: [number, number][] = [];
      for (const [a, b] of allowed) {
        if (cap[1] <= a || cap[0] >= b) next.push([a, b]);
        else {
          if (cap[0] > a) next.push([a, cap[0]]);
          if (cap[1] < b) next.push([cap[1], b]);
        }
      }
      allowed = next;
    }
    const segs = allowed.filter(([a, b]) => b - a > 1e-6);
    if (k % 2) segs.reverse();
    for (const [a, b] of segs) lines.push(k % 2 ? [{ x: b, y }, { x: a, y }] : [{ x: a, y }, { x: b, y }]);
  }
  return lines;
}

/** Depths of the passes: equal steps no deeper than `stepdown`, the last one at the full depth. */
export function passDepths(depth: number, stepdown: number): number[] {
  const n = Math.max(1, Math.ceil(depth / Math.max(stepdown, 1e-6) - 1e-9));
  return Array.from({ length: n }, (_, i) => (depth * (i + 1)) / n);
}

/** Toolpaths of one operation for a closed outline (plan coordinates, m). */
export function camPaths(op: CamOp, outline: Vec2[], closed = true): CamResult {
  const none = { paths: [], cutLength: 0, plungeLength: 0, minutes: 0 };
  if (!closed) return { ...none, error: 'open-sketch' };
  const r = op.tool / 2;
  const ccw = signedArea(outline) >= 0 ? clean(outline) : clean([...outline].reverse());
  const contour = offsetPolygon(ccw, op.kind === 'outside' ? r : -r);
  if (!contour) return { ...none, error: 'tool-too-big' };
  // climb milling with a clockwise spindle: outside clockwise, inside and pockets counter-clockwise
  const ring = op.kind === 'outside' ? [...contour].reverse() : contour;
  const paths: CamPath[] = [];
  for (const z of passDepths(op.depth, op.stepdown)) {
    if (op.kind === 'pocket') for (const l of zigzag(ccw, r, Math.max(0.05, Math.min(0.95, op.stepover)) * op.tool)) paths.push({ z, pts: l, closed: false });
    paths.push({ z, pts: ring, closed: true });
  }
  return { paths, ...camStats(op, paths) };
}

function camStats(op: CamOp, paths: CamPath[]): { cutLength: number; plungeLength: number; minutes: number } {
  let cut = 0, rapid = 0;
  for (const p of paths) {
    for (let i = 1; i < p.pts.length; i++) cut += Math.hypot(p.pts[i].x - p.pts[i - 1].x, p.pts[i].y - p.pts[i - 1].y);
    if (p.closed) cut += Math.hypot(p.pts[0].x - p.pts[p.pts.length - 1].x, p.pts[0].y - p.pts[p.pts.length - 1].y);
  }
  for (let i = 1; i < paths.length; i++) {
    const a = paths[i - 1], b = paths[i];
    const end = a.closed ? a.pts[0] : a.pts[a.pts.length - 1];
    rapid += Math.hypot(b.pts[0].x - end.x, b.pts[0].y - end.y);
  }
  const plunge = paths.reduce((s, p) => s + p.z + CLEAR, 0);
  const cutMm = cut * 1000, plungeMm = plunge * 1000;
  const minutes = cutMm / op.feed + plungeMm / op.plunge + (rapid * 1000 + paths.length * 2 * (SAFE + CLEAR) * 1000) / 5000;
  return { cutLength: cutMm, plungeLength: plungeMm, minutes };
}

/** retract between moves (m above the top), and the safe height at start and end */
const CLEAR = 0.001;
const SAFE = 0.005;

const f3 = (v: number) => {
  const s = (Math.round(v * 1000) / 1000).toFixed(3).replace(/\.?0+$/, '');
  return s === '-0' ? '0' : s;
};

/**
 * G-code (ISO / GRBL, mm, absolute). Origin X0 Y0 at the front left corner of the outline's box,
 * Z0 on the top of the stock; plan y grows away from the viewer, as Y.
 */
export function camGcode(ops: { op: CamOp; res: CamResult }[], title = 'FORMA'): string {
  const all = ops.flatMap((o) => o.res.paths.flatMap((p) => p.pts));
  const minX = Math.min(...all.map((q) => q.x));
  const maxY = Math.max(...all.map((q) => q.y));
  // the plan's y axis points towards the viewer (south); machine Y points away from the operator
  const X = (q: Vec2) => f3((q.x - minX) * 1000);
  const Y = (q: Vec2) => f3((maxY - q.y) * 1000);
  const L: string[] = [];
  L.push(`(${title.replace(/[()]/g, '')})`);
  L.push('(FORMA CAM – mm, X0 Y0 front left, Z0 stock top)');
  L.push('G21 G90 G17 G94');
  L.push(`G0 Z${f3(SAFE * 1000)}`);
  let rpm = -1;
  for (const { op, res } of ops) {
    L.push(`(${op.name.replace(/[()]/g, '')}: ${op.kind}, tool D${f3(op.tool * 1000)})`);
    if (op.rpm !== rpm) {
      L.push(`S${Math.round(op.rpm)} M3`);
      rpm = op.rpm;
    }
    for (const p of res.paths) {
      L.push(`G0 Z${f3(CLEAR * 1000)}`);
      L.push(`G0 X${X(p.pts[0])} Y${Y(p.pts[0])}`);
      L.push(`G1 Z${f3(-p.z * 1000)} F${Math.round(op.plunge)}`);
      L.push(`G1 X${X(p.pts[1] ?? p.pts[0])} Y${Y(p.pts[1] ?? p.pts[0])} F${Math.round(op.feed)}`);
      for (let i = 2; i < p.pts.length; i++) L.push(`G1 X${X(p.pts[i])} Y${Y(p.pts[i])}`);
      if (p.closed) L.push(`G1 X${X(p.pts[0])} Y${Y(p.pts[0])}`);
    }
  }
  L.push(`G0 Z${f3(SAFE * 1000)}`);
  L.push('M5');
  L.push('G0 X0 Y0');
  L.push('M30');
  return L.join('\n') + '\n';
}
