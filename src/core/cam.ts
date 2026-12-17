import type { Vec2 } from './model';

/**
 * 2,5D milling (CAM): pocket, outside and inside contour of a closed plan sketch, in depth steps.
 * Pockets are cleared in a zigzag whose lines keep exactly the tool radius from every edge (each edge's
 * "capsule" is cut out of the scan line), then finished along the boundary offset by the tool radius.
 * Contours can keep holding tabs so a cut-out part stays in the sheet; drilling runs as a canned cycle
 * (G81, G83 with pecks) or as plain moves for controllers without cycles (GRBL).
 * Units: metres in the model, millimetres and mm/min in the G-code.
 */

export type CamKind = 'pocket' | 'outside' | 'inside' | 'drill';

/** Holding tabs on a contour: material left standing at the bottom so the part does not come loose. */
export interface CamTabs {
  count: number;
  /** width of the bridge that stays (m), measured on the part's edge */
  width: number;
  /** height of the bridge above the bottom of the cut (m) */
  height: number;
}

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
  /** outside and inside contours: holding tabs */
  tabs?: CamTabs;
  /** drilling: depth per peck (m); none = in one go */
  peck?: number;
  /** drilling: also every other circle of the same size at the same height (default on) */
  allSame?: boolean;
  /** drilling: canned cycles G81/G83 (default on); off writes plain moves (GRBL) */
  cycles?: boolean;
}

export interface CamPath {
  /** depth below the top (m, positive); the deepest point if `zs` is set */
  z: number;
  pts: Vec2[];
  closed: boolean;
  /** depth of each point (holding tabs lift the tool) */
  zs?: number[];
  /** a drilled hole at pts[0] */
  drill?: boolean;
}

export interface CamResult {
  paths: CamPath[];
  error?: 'tool-too-big' | 'open-sketch' | 'empty' | 'not-circle';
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
  const tabs = op.kind !== 'pocket' && op.tabs && op.tabs.count > 0 && op.tabs.height > 0 ? op.tabs : undefined;
  const tabZ = tabs ? Math.max(0, op.depth - tabs.height) : Infinity;
  for (const z of passDepths(op.depth, op.stepdown)) {
    if (op.kind === 'pocket') for (const l of zigzag(ccw, r, Math.max(0.05, Math.min(0.95, op.stepover)) * op.tool)) paths.push({ z, pts: l, closed: false });
    if (tabs && z > tabZ + 1e-9) {
      const t = tabbedRing(ring, z, tabZ, tabs.count, tabs.width + op.tool);
      paths.push({ z, pts: t.pts, zs: t.zs, closed: false });
    } else paths.push({ z, pts: ring, closed: true });
  }
  return { paths, ...camStats(op, paths) };
}

/**
 * A closed ring as an open path (back to its start) whose depth rises to `tabZ` over `count` evenly
 * spread stretches of length `span` (tab width plus the tool diameter, so the bridge keeps its width).
 */
export function tabbedRing(ring: Vec2[], z: number, tabZ: number, count: number, span: number): { pts: Vec2[]; zs: number[] } {
  const pts = [...ring, ring[0]];
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const L = cum[cum.length - 1];
  const n = Math.max(1, Math.round(count));
  const w = Math.min(span, (L / n) * 0.8);
  const tabs = Array.from({ length: n }, (_, i) => [((i + 0.5) * L) / n - w / 2, ((i + 0.5) * L) / n + w / 2] as const);
  const inTab = (s: number) => tabs.some(([a, b]) => s > a && s < b);
  const at = (s: number): Vec2 => {
    let i = 1;
    while (i < cum.length - 1 && cum[i] < s) i++;
    const f = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
    return { x: pts[i - 1].x + f * (pts[i].x - pts[i - 1].x), y: pts[i - 1].y + f * (pts[i].y - pts[i - 1].y) };
  };
  const ev: { s: number; brk: boolean }[] = [...cum.map((s) => ({ s, brk: false })), ...tabs.flatMap(([a, b]) => [{ s: a, brk: true }, { s: b, brk: true }])].sort((a, b) => a.s - b.s);
  const out: Vec2[] = [];
  const zs: number[] = [];
  const eps = 1e-9;
  for (const e of ev) {
    const p = e.brk ? at(e.s) : pts[cum.indexOf(e.s)];
    const z0 = inTab(e.s - eps) ? tabZ : z;
    const z1 = inTab(e.s + eps) ? tabZ : z;
    const last = out.length - 1;
    if (last >= 0 && Math.hypot(out[last].x - p.x, out[last].y - p.y) < 1e-9) {
      if (zs[last] !== z1) {
        out.push(p);
        zs.push(z1);
      }
      continue;
    }
    out.push(p);
    zs.push(z0);
    if (z1 !== z0 && e.s < L) {
      out.push(p);
      zs.push(z1);
    }
  }
  return { pts: out, zs };
}

/** Drilled holes at the given centres (nearest-neighbour order, starting at the front left). */
export function drillPaths(op: CamOp, centres: Vec2[]): CamResult {
  const none = { paths: [], cutLength: 0, plungeLength: 0, minutes: 0 };
  if (!centres.length) return { ...none, error: 'empty' };
  const left = [...centres];
  left.sort((a, b) => a.x - b.x || b.y - a.y);
  const order: Vec2[] = [left.shift()!];
  while (left.length) {
    const c = order[order.length - 1];
    let k = 0;
    for (let i = 1; i < left.length; i++) if (Math.hypot(left[i].x - c.x, left[i].y - c.y) < Math.hypot(left[k].x - c.x, left[k].y - c.y)) k = i;
    order.push(left.splice(k, 1)[0]);
  }
  const paths: CamPath[] = order.map((c) => ({ z: op.depth, pts: [c], closed: false, drill: true }));
  return { paths, ...camStats(op, paths) };
}

/** Peck depths of one hole: every `peck` down to the full depth. */
export function peckDepths(depth: number, peck?: number): number[] {
  return peck && peck > 0 && peck < depth ? passDepths(depth, peck) : [depth];
}

function camStats(op: CamOp, paths: CamPath[]): { cutLength: number; plungeLength: number; minutes: number } {
  let cut = 0, rapid = 0, extra = 0;
  for (const p of paths) {
    for (let i = 1; i < p.pts.length; i++) cut += Math.hypot(p.pts[i].x - p.pts[i - 1].x, p.pts[i].y - p.pts[i - 1].y);
    if (p.closed) cut += Math.hypot(p.pts[0].x - p.pts[p.pts.length - 1].x, p.pts[0].y - p.pts[p.pts.length - 1].y);
    // pecks: back out and in again for every peck but the last
    if (p.drill) extra += peckDepths(p.z, op.peck).slice(0, -1).reduce((a, d) => a + 2 * (d + CLEAR), 0);
  }
  for (let i = 1; i < paths.length; i++) {
    const a = paths[i - 1], b = paths[i];
    const end = a.closed ? a.pts[0] : a.pts[a.pts.length - 1];
    rapid += Math.hypot(b.pts[0].x - end.x, b.pts[0].y - end.y);
  }
  const plunge = paths.reduce((s, p) => s + p.z + CLEAR, 0) + extra;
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
    if (op.kind === 'drill') {
      drillGcode(L, op, res.paths, X, Y);
      continue;
    }
    for (const p of res.paths) {
      const zAt = (i: number) => -(p.zs?.[i] ?? p.z) * 1000;
      L.push(`G0 Z${f3(CLEAR * 1000)}`);
      L.push(`G0 X${X(p.pts[0])} Y${Y(p.pts[0])}`);
      L.push(`G1 Z${f3(zAt(0))} F${Math.round(op.plunge)}`);
      let feed = ` F${Math.round(op.feed)}`;
      for (let i = 1; i < p.pts.length; i++) {
        const sameXY = X(p.pts[i]) === X(p.pts[i - 1]) && Y(p.pts[i]) === Y(p.pts[i - 1]);
        const dz = f3(zAt(i)) !== f3(zAt(i - 1));
        if (sameXY && !dz) continue;
        // up onto a tab and down again at the plunge feed
        if (sameXY) L.push(`G1 Z${f3(zAt(i))} F${Math.round(op.plunge)}`), (feed = ` F${Math.round(op.feed)}`);
        else {
          L.push(`G1 X${X(p.pts[i])} Y${Y(p.pts[i])}${dz ? ` Z${f3(zAt(i))}` : ''}${feed}`);
          feed = '';
        }
      }
      if (p.closed) L.push(`G1 X${X(p.pts[0])} Y${Y(p.pts[0])}${feed}`);
    }
  }
  L.push(`G0 Z${f3(SAFE * 1000)}`);
  L.push('M5');
  L.push('G0 X0 Y0');
  L.push('M30');
  return L.join('\n') + '\n';
}

/** Holes: canned cycle (G81 straight, G83 with pecks; R plane 1 mm above the top) or plain moves. */
function drillGcode(L: string[], op: CamOp, paths: CamPath[], X: (q: Vec2) => string, Y: (q: Vec2) => string) {
  const r = f3(CLEAR * 1000);
  const pecked = !!op.peck && op.peck > 0 && op.peck < op.depth;
  if (op.cycles !== false) {
    L.push(`G0 Z${f3(SAFE * 1000)}`);
    paths.forEach((p, i) => {
      const xy = `X${X(p.pts[0])} Y${Y(p.pts[0])}`;
      if (i === 0) L.push(pecked ? `G99 G83 ${xy} Z${f3(-p.z * 1000)} R${r} Q${f3(op.peck! * 1000)} F${Math.round(op.plunge)}` : `G99 G81 ${xy} Z${f3(-p.z * 1000)} R${r} F${Math.round(op.plunge)}`);
      else L.push(xy);
    });
    L.push('G80');
    return;
  }
  for (const p of paths) {
    L.push(`G0 Z${r}`);
    L.push(`G0 X${X(p.pts[0])} Y${Y(p.pts[0])}`);
    const steps = peckDepths(p.z, op.peck);
    steps.forEach((d, k) => {
      // after a peck: rapid back down to just above the last depth
      if (k > 0) L.push(`G0 Z${f3(-steps[k - 1] * 1000 + CLEAR * 1000)}`);
      L.push(`G1 Z${f3(-d * 1000)} F${Math.round(op.plunge)}`);
      L.push(`G0 Z${r}`);
    });
  }
}

