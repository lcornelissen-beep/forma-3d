/**
 * Technical drawing sheet as DXF (AutoCAD R12, paper millimetres): the same lines and texts as the
 * SVG sheet, sorted into layers (visible and hidden edges, centrelines, cut faces, dimensions, texts,
 * frame) with the matching line types, so the workshop or a CAD program can open and edit it.
 * Reads only the SVG that FORMA itself writes (paths, rects, circles, texts, translate/scale/rotate).
 */

type M = [number, number, number, number, number, number]; // a b c d e f (SVG matrix)
const ID: M = [1, 0, 0, 1, 0, 0];
const mul = (p: M, q: M): M => [p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1], p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3], p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5]];
const apply = (m: M, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

function parseTransform(t: string | undefined): M {
  let m: M = ID;
  if (!t) return m;
  for (const [, fn, args] of t.matchAll(/(\w+)\(([^)]*)\)/g)) {
    const a = args.split(/[\s,]+/).filter(Boolean).map(Number);
    if (fn === 'translate') m = mul(m, [1, 0, 0, 1, a[0] ?? 0, a[1] ?? 0]);
    else if (fn === 'scale') m = mul(m, [a[0], 0, 0, a[1] ?? a[0], 0, 0]);
    else if (fn === 'rotate') {
      const r = ((a[0] ?? 0) * Math.PI) / 180;
      const [cx, cy] = [a[1] ?? 0, a[2] ?? 0];
      m = mul(mul(mul(m, [1, 0, 0, 1, cx, cy]), [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]), [1, 0, 0, 1, -cx, -cy]);
    }
  }
  return m;
}

function attrs(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [, k, v] of s.matchAll(/([\w:-]+)="([^"]*)"/g)) out[k] = v;
  return out;
}

const unesc = (t: string) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

/** SVG path → polylines (arcs sampled), in path coordinates. */
export function pathPolylines(d: string): { pts: [number, number][]; closed: boolean }[] {
  const tok = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) ?? [];
  const out: { pts: [number, number][]; closed: boolean }[] = [];
  let cur: [number, number][] = [];
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  let cmd = '';
  let i = 0;
  const n = () => Number(tok[i++]);
  const flush = (closed: boolean) => {
    if (cur.length > 1) out.push({ pts: cur, closed });
    cur = [];
  };
  while (i < tok.length) {
    if (/[a-zA-Z]/.test(tok[i])) cmd = tok[i++];
    const rel = cmd === cmd.toLowerCase();
    const c = cmd.toUpperCase();
    if (c === 'Z') {
      x = sx;
      y = sy;
      flush(true);
      cur = [[x, y]];
      continue;
    }
    if (c === 'M') {
      flush(false);
      x = (rel ? x : 0) + n();
      y = (rel ? y : 0) + n();
      sx = x;
      sy = y;
      cur = [[x, y]];
      cmd = rel ? 'l' : 'L';
    } else if (c === 'L') {
      x = (rel ? x : 0) + n();
      y = (rel ? y : 0) + n();
      cur.push([x, y]);
    } else if (c === 'H') {
      x = (rel ? x : 0) + n();
      cur.push([x, y]);
    } else if (c === 'V') {
      y = (rel ? y : 0) + n();
      cur.push([x, y]);
    } else if (c === 'A') {
      const rx0 = Math.abs(n());
      const ry0 = Math.abs(n());
      const phi = (n() * Math.PI) / 180;
      const large = n() !== 0;
      const sweep = n() !== 0;
      const x2 = (rel ? x : 0) + n();
      const y2 = (rel ? y : 0) + n();
      cur.push(...arcPoints(x, y, rx0, ry0, phi, large, sweep, x2, y2));
      x = x2;
      y = y2;
    } else if (c === 'C' || c === 'Q') {
      const k = c === 'C' ? 3 : 2;
      const p: [number, number][] = [[x, y]];
      for (let j = 0; j < k; j++) p.push([(rel ? x : 0) + n(), (rel ? y : 0) + n()]);
      for (let s = 1; s <= 12; s++) {
        const t = s / 12;
        let q = p.map((v) => [...v] as [number, number]);
        while (q.length > 1) q = q.slice(1).map((v, j) => [q[j][0] + (v[0] - q[j][0]) * t, q[j][1] + (v[1] - q[j][1]) * t]);
        cur.push(q[0]);
      }
      [x, y] = p[k];
    } else i++; // unknown: skip a token
  }
  flush(false);
  return out;
}

/** Points along an SVG elliptic arc (endpoint form, SVG spec F.6.5), without the start point. */
function arcPoints(x1: number, y1: number, rx: number, ry: number, phi: number, large: boolean, sweep: boolean, x2: number, y2: number): [number, number][] {
  if (!rx || !ry) return [[x2, y2]];
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const xp = cos * dx + sin * dy;
  const yp = -sin * dx + cos * dy;
  const lam = (xp * xp) / (rx * rx) + (yp * yp) / (ry * ry);
  if (lam > 1) {
    rx *= Math.sqrt(lam);
    ry *= Math.sqrt(lam);
  }
  const num = rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp;
  const den = rx * rx * yp * yp + ry * ry * xp * xp;
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
  const cxp = (k * rx * yp) / ry;
  const cyp = (-k * ry * xp) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2;
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const t1 = ang(1, 0, (xp - cxp) / rx, (yp - cyp) / ry);
  let dt = ang((xp - cxp) / rx, (yp - cyp) / ry, (-xp - cxp) / rx, (-yp - cyp) / ry);
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  if (sweep && dt < 0) dt += 2 * Math.PI;
  const steps = Math.max(4, Math.ceil((Math.abs(dt) / (Math.PI / 2)) * 8));
  const out: [number, number][] = [];
  for (let s = 1; s <= steps; s++) {
    const t = t1 + (dt * s) / steps;
    out.push([cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin, cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos]);
  }
  out[out.length - 1] = [x2, y2];
  return out;
}

/** Pieces of a polyline inside a circle [cx, cy, r] (segments split where they cross it). */
export function clipToCircle(pts: [number, number][], [cx, cy, r]: [number, number, number]): [number, number][][] {
  const inside = (p: [number, number]) => Math.hypot(p[0] - cx, p[1] - cy) <= r + 1e-9;
  const out: [number, number][][] = [];
  let run: [number, number][] = [];
  const end = () => {
    if (run.length > 1) out.push(run);
    run = [];
  };
  for (let i = 0; i + 1 < pts.length; i++) {
    const p = pts[i];
    const q = pts[i + 1];
    const dx = q[0] - p[0];
    const dy = q[1] - p[1];
    const fx = p[0] - cx;
    const fy = p[1] - cy;
    const A = dx * dx + dy * dy;
    const B = 2 * (fx * dx + fy * dy);
    const C = fx * fx + fy * fy - r * r;
    const ts = [0, 1];
    const disc = B * B - 4 * A * C;
    if (A > 1e-18 && disc > 0) for (const t of [(-B - Math.sqrt(disc)) / (2 * A), (-B + Math.sqrt(disc)) / (2 * A)]) if (t > 0 && t < 1) ts.push(t);
    ts.sort((a, b) => a - b);
    for (let k = 0; k + 1 < ts.length; k++) {
      const at = (t: number): [number, number] => [p[0] + dx * t, p[1] + dy * t];
      const a0 = at(ts[k]);
      const a1 = at(ts[k + 1]);
      if (inside(at((ts[k] + ts[k + 1]) / 2))) {
        if (!run.length) run.push(a0);
        run.push(a1);
      } else end();
    }
  }
  end();
  return out;
}

const LAYERS: Record<string, { color: number; ltype: string }> = {
  VISIBLE: { color: 7, ltype: 'CONTINUOUS' },
  HIDDEN: { color: 8, ltype: 'DASHED' },
  CENTER: { color: 1, ltype: 'CENTER' },
  BEND: { color: 4, ltype: 'CENTER' },
  CUT: { color: 7, ltype: 'CONTINUOUS' },
  DIM: { color: 3, ltype: 'CONTINUOUS' },
  TEXT: { color: 7, ltype: 'CONTINUOUS' },
  FRAME: { color: 7, ltype: 'CONTINUOUS' },
};

function layerOf(classes: string[]): string {
  if (classes.includes('bend')) return 'BEND';
  if (classes.includes('hidden')) return 'HIDDEN';
  if (classes.includes('centerlines') || classes.includes('section-line')) return 'CENTER';
  if (classes.includes('cut')) return 'CUT';
  if (classes.includes('dimension') || classes.includes('callout') || classes.includes('surface')) return 'DIM';
  if (classes.includes('visible')) return 'VISIBLE';
  return 'FRAME';
}

/** The characters Windows-1252 keeps in 0x80…0x9F (dashes, quotes, €, …) with their byte. */
const CP1252 = new Map([...'€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ'].map((c, i) => [c, 0x80 + i] as const).filter(([c]) => c.charCodeAt(0) > 0xff));

/**
 * R12 text is 8-bit (code page ANSI_1252): Ø ° ± as the AutoCAD control codes %%c %%d %%p, the minus
 * sign as "-", other Latin-1 / Windows-1252 letters (ä ö ü ß × µ – „ €) stay, anything else as \U+XXXX.
 */
export const dxfText = (s: string) =>
  s
    .replace(/Ø/g, '%%c')
    .replace(/°/g, '%%d')
    .replace(/±/g, '%%p')
    .replace(/−/g, '-')
    .replace(/[^\x20-\x7e\xa0-\xff]/g, (c) => (CP1252.has(c) ? c : `\\U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`));

/** The DXF text as ANSI_1252 bytes for the file (all characters are below 256 after dxfText). */
export function dxfBytes(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    out[i] = c < 256 ? c : (CP1252.get(text[i]) ?? 63);
  }
  return out;
}

const FONT: Record<string, number> = { label: 3.5, dim: 3.5, small: 2.5, mid: 3.5, big: 5 };

/** Converts a FORMA drawing sheet (SVG in paper mm) to DXF R12 in millimetres. */
export function sheetToDxf(svg: string): string {
  const H = Number(/viewBox="0 0 [\d.]+ ([\d.]+)"/.exec(svg)?.[1] ?? 297);
  const out: string[] = [];
  const g = (code: number, v: string | number) => out.push(String(code), typeof v === 'number' ? String(Math.round(v * 1e4) / 1e4) : v);
  const P = (m: M, x: number, y: number): [number, number] => {
    const [u, w] = apply(m, x, y);
    return [u, H - w];
  };
  const entities: string[] = [];
  const e = (code: number, v: string | number) => entities.push(String(code), typeof v === 'number' ? String(Math.round(v * 1e4) / 1e4) : v);
  const poly = (layer: string, pts: [number, number][], closed: boolean) => {
    if (pts.length === 2) {
      e(0, 'LINE');
      e(8, layer);
      e(10, pts[0][0]);
      e(20, pts[0][1]);
      e(11, pts[1][0]);
      e(21, pts[1][1]);
      return;
    }
    e(0, 'POLYLINE');
    e(8, layer);
    e(66, '1');
    e(10, 0);
    e(20, 0);
    e(70, closed ? '1' : '0');
    for (const [x, y] of pts) {
      e(0, 'VERTEX');
      e(8, layer);
      e(10, x);
      e(20, y);
    }
    e(0, 'SEQEND');
    e(8, layer);
  };
  // walk the tags with a stack of transforms and classes
  const stack: { m: M; cls: string[]; skip: boolean; clip?: [number, number, number] }[] = [{ m: ID, cls: [], skip: false }];
  const re = /<(\/?)([\w:]+)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>|([^<]+)/g;
  let text: { m: M; cls: string[]; a: Record<string, string>; s: string } | null = null;
  for (const t of svg.matchAll(re)) {
    const [, close, tag, attrStr, self, chars] = t;
    const top = stack[stack.length - 1];
    if (chars !== undefined) {
      if (text) text.s += chars;
      continue;
    }
    if (close) {
      if (tag === 'text' && text) {
        const s = unesc(text.s).trim();
        if (s) {
          const x = Number(text.a.x ?? 0);
          const y = Number(text.a.y ?? 0);
          const [px, py] = P(text.m, x, y);
          const cls = (text.a.class ?? '').split(/\s+/);
          const size = (Number(text.a['font-size']) || Math.max(...cls.map((c) => FONT[c] ?? 0), 2.5)) * Math.hypot(text.m[0], text.m[1]);
          const rot = (Math.atan2(-text.m[1], text.m[0]) * 180) / Math.PI;
          const anchor = text.a['text-anchor'];
          e(0, 'TEXT');
          e(8, text.cls.some((c) => c === 'dimension' || c === 'callout' || c === 'surface') || cls.includes('dim') ? 'DIM' : 'TEXT');
          e(10, px);
          e(20, py);
          e(40, size * 0.72); // cap height of the sans font
          e(1, dxfText(s));
          if (Math.abs(rot) > 0.01) e(50, rot);
          if (anchor === 'middle' || anchor === 'end') {
            e(72, anchor === 'middle' ? '1' : '2');
            e(11, px);
            e(21, py);
          }
        }
        text = null;
      }
      if (tag === 'g' || tag === 'defs' || tag === 'text' || tag === 'pattern' || tag === 'style' || tag === 'clipPath') stack.pop();
      continue;
    }
    const a = attrs(attrStr ?? '');
    const m = mul(top.m, parseTransform(a.transform));
    const cls = [...top.cls, ...(a.class ?? '').split(/\s+/).filter(Boolean)];
    const skip = top.skip || tag === 'defs' || tag === 'style' || tag === 'pattern' || tag === 'clipPath' || cls.includes('hatch');
    // a detail view: geometry is kept only inside its circle (sheet coordinates)
    const clipAttr = a['data-clip']?.split(' ').map(Number) as [number, number, number] | undefined;
    const clip = clipAttr && clipAttr.length === 3 && clipAttr.every(Number.isFinite) ? clipAttr : top.clip;
    if (!self && (tag === 'g' || tag === 'defs' || tag === 'text' || tag === 'pattern' || tag === 'style' || tag === 'clipPath')) stack.push({ m, cls, skip, clip });
    if (skip) continue;
    if (tag === 'text') text = { m, cls, a, s: '' };
    else if (tag === 'path' && a.d) {
      const layer = layerOf(cls);
      for (const pl of pathPolylines(a.d)) {
        if (!clip) {
          poly(layer, pl.pts.map(([x, y]) => P(m, x, y)), pl.closed);
          continue;
        }
        const sheetPts = pl.pts.map(([x, y]) => apply(m, x, y));
        for (const run of clipToCircle(pl.closed ? [...sheetPts, sheetPts[0]] : sheetPts, clip)) poly(layer, run.map(([x, y]) => [x, H - y]), false);
      }
    } else if (tag === 'rect' && a.fill !== '#fff') {
      const x = Number(a.x ?? 0);
      const y = Number(a.y ?? 0);
      const w = Number(a.width ?? 0);
      const h = Number(a.height ?? 0);
      poly(layerOf(cls), [P(m, x, y), P(m, x + w, y), P(m, x + w, y + h), P(m, x, y + h)], true);
    } else if (tag === 'circle') {
      const [cx, cy] = P(m, Number(a.cx ?? 0), Number(a.cy ?? 0));
      e(0, 'CIRCLE');
      e(8, layerOf(cls) === 'FRAME' ? 'DIM' : layerOf(cls));
      e(10, cx);
      e(20, cy);
      e(40, Number(a.r ?? 0) * Math.hypot(m[0], m[1]));
    }
  }
  g(0, 'SECTION');
  g(2, 'HEADER');
  g(9, '$ACADVER');
  g(1, 'AC1009');
  g(9, '$DWGCODEPAGE');
  g(3, 'ANSI_1252');
  g(9, '$INSUNITS');
  g(70, '4');
  g(9, '$LTSCALE');
  g(40, 1);
  g(0, 'ENDSEC');
  g(0, 'SECTION');
  g(2, 'TABLES');
  g(0, 'TABLE');
  g(2, 'LTYPE');
  g(70, '3');
  for (const [name, desc, dashes] of [
    ['CONTINUOUS', 'Solid line', []],
    ['DASHED', '__ __ __', [3, -1.5]],
    ['CENTER', '____ _ ____', [8, -1.5, 1, -1.5]],
  ] as [string, string, number[]][]) {
    g(0, 'LTYPE');
    g(2, name);
    g(70, '0');
    g(3, desc);
    g(72, '65');
    g(73, String(dashes.length));
    g(40, dashes.reduce((s, d) => s + Math.abs(d), 0));
    for (const d of dashes) g(49, d);
  }
  g(0, 'ENDTAB');
  g(0, 'TABLE');
  g(2, 'LAYER');
  g(70, String(Object.keys(LAYERS).length));
  for (const [name, l] of Object.entries(LAYERS)) {
    g(0, 'LAYER');
    g(2, name);
    g(70, '0');
    g(62, String(l.color));
    g(6, l.ltype);
  }
  g(0, 'ENDTAB');
  g(0, 'ENDSEC');
  g(0, 'SECTION');
  g(2, 'ENTITIES');
  out.push(...entities);
  g(0, 'ENDSEC');
  g(0, 'EOF');
  return out.join('\n') + '\n';
}
