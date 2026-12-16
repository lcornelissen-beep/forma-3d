/**
 * DXF exchange for 2D plans. Export writes AutoCAD R12 (readable by every CAD program):
 * circles as CIRCLE, rectangles and polylines as POLYLINE with bulges. Import reads LINE, ARC,
 * CIRCLE, LWPOLYLINE and POLYLINE; touching lines and arcs are joined into polylines.
 *
 * FORMA plan coordinates are meters with y pointing "down" in the top view; DXF uses y up.
 * Export: x_dxf = x · s, y_dxf = −y · s. Mirroring flips the orientation, so bulges change sign.
 */
import { elevationOf, isSketch, type CircleFeature, type FormaDocument, type PolylineFeature, type Vec2 } from '../core/model';
import { chainOf } from '../core/sketch';

const UNIT_SCALE: Record<number, number> = { 1: 0.0254, 2: 0.3048, 4: 0.001, 5: 0.01, 6: 1 };

function num(v: number): string {
  return Number.isInteger(v) ? v.toFixed(1) : String(Math.round(v * 1e6) / 1e6);
}

export function exportDxf(doc: FormaDocument): string {
  const s = 1000; // meters → millimeters
  const out: string[] = [];
  const g = (code: number, value: string | number) => out.push(String(code), typeof value === 'number' ? num(value) : value);
  g(0, 'SECTION');
  g(2, 'HEADER');
  g(9, '$ACADVER');
  g(1, 'AC1009');
  g(9, '$INSUNITS');
  g(70, '4');
  g(0, 'ENDSEC');
  g(0, 'SECTION');
  g(2, 'ENTITIES');
  for (const f of doc.features) {
    if (f.type === 'polyline' && f.construction) continue; // construction lines are drawing aids only
    if (!isSketch(f) || f.face) continue; // sketches on side faces are not plan geometry
    const z = elevationOf(f) * s;
    if (f.type === 'circle') {
      g(0, 'CIRCLE');
      g(8, 'FORMA');
      g(10, f.cx * s);
      g(20, -f.cy * s);
      g(30, z);
      g(40, f.r * s);
      continue;
    }
    const c = chainOf(f);
    g(0, 'POLYLINE');
    g(8, 'FORMA');
    g(66, '1');
    g(10, 0);
    g(20, 0);
    g(30, z);
    g(70, c.closed ? '1' : '0');
    c.points.forEach((p, i) => {
      g(0, 'VERTEX');
      g(8, 'FORMA');
      g(10, p.x * s);
      g(20, -p.y * s);
      g(30, z);
      const b = c.bulges[i] ?? 0;
      if (Math.abs(b) > 1e-12) g(42, -b);
    });
    g(0, 'SEQEND');
    g(8, 'FORMA');
  }
  g(0, 'ENDSEC');
  g(0, 'EOF');
  return out.join('\n') + '\n';
}

export type ImportedSketch = Omit<PolylineFeature, 'id' | 'name'> | Omit<CircleFeature, 'id' | 'name'>;

interface Seg {
  a: Vec2;
  b: Vec2;
  bulge: number;
}

/** Parses DXF text into FORMA sketches (meters, plan coordinates). Throws Error('error.dxf') on garbage. */
export function importDxf(text: string): ImportedSketch[] {
  const lines = text.split(/\r?\n/);
  const pairs: [number, string][] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number(lines[i].trim());
    if (!Number.isInteger(code)) throw new Error('error.dxf');
    pairs.push([code, lines[i + 1].trim()]);
  }
  if (!pairs.some(([c, v]) => c === 0 && v === 'SECTION')) throw new Error('error.dxf');

  let scale = 0.001; // DXF without units: assume millimeters (most common in CAD)
  const insIdx = pairs.findIndex(([c, v]) => c === 9 && v === '$INSUNITS');
  if (insIdx >= 0) scale = UNIT_SCALE[Number(pairs[insIdx + 1]?.[1])] ?? scale;

  const start = pairs.findIndex(([c, v], i) => c === 2 && v === 'ENTITIES' && pairs[i - 1]?.[1] === 'SECTION');
  if (start < 0) return [];
  // split into entities
  const entities: { type: string; data: [number, string][] }[] = [];
  for (let i = start + 1; i < pairs.length; i++) {
    const [c, v] = pairs[i];
    if (c === 0) {
      if (v === 'ENDSEC') break;
      entities.push({ type: v, data: [] });
    } else entities.at(-1)?.data.push([c, v]);
  }
  const P = (x: number, y: number): Vec2 => ({ x: x * scale, y: -y * scale });
  const first = (d: [number, string][], code: number, def = 0) => {
    const e = d.find(([c]) => c === code);
    return e ? Number(e[1]) : def;
  };

  const out: ImportedSketch[] = [];
  const segs: Seg[] = [];
  const pushPoly = (pts: Vec2[], bulges: number[], closed: boolean, elevation: number) => {
    if (pts.length < 2) return;
    const hasArc = bulges.some((b) => Math.abs(b) > 1e-12);
    out.push({ type: 'polyline', points: pts, closed, ...(hasArc ? { bulges } : {}), ...(elevation ? { elevation } : {}) });
  };

  for (let i = 0; i < entities.length; i++) {
    const { type, data } = entities[i];
    if (type === 'LINE') segs.push({ a: P(first(data, 10), first(data, 20)), b: P(first(data, 11), first(data, 21)), bulge: 0 });
    else if (type === 'CIRCLE') {
      const c = P(first(data, 10), first(data, 20));
      out.push({ type: 'circle', cx: c.x, cy: c.y, r: first(data, 40) * scale });
    } else if (type === 'ARC') {
      const [cx, cy, r] = [first(data, 10), first(data, 20), first(data, 40)];
      const a0 = (first(data, 50) * Math.PI) / 180;
      let a1 = (first(data, 51) * Math.PI) / 180;
      if (a1 <= a0) a1 += Math.PI * 2;
      const sweep = a1 - a0;
      segs.push({ a: P(cx + r * Math.cos(a0), cy + r * Math.sin(a0)), b: P(cx + r * Math.cos(a1), cy + r * Math.sin(a1)), bulge: -Math.tan(sweep / 4) });
    } else if (type === 'LWPOLYLINE') {
      const pts: Vec2[] = [];
      const bulges: number[] = [];
      for (const [c, v] of data) {
        if (c === 10) {
          pts.push({ x: Number(v), y: 0 });
          bulges.push(0);
        } else if (c === 20 && pts.length) pts[pts.length - 1].y = Number(v);
        else if (c === 42 && pts.length) bulges[bulges.length - 1] = -Number(v);
      }
      pushPoly(pts.map((p) => P(p.x, p.y)), bulges, (first(data, 70) & 1) === 1, first(data, 38) * scale);
    } else if (type === 'POLYLINE') {
      const closed = (first(data, 70) & 1) === 1;
      const pts: Vec2[] = [];
      const bulges: number[] = [];
      let elev = 0;
      while (entities[i + 1]?.type === 'VERTEX') {
        i++;
        const d = entities[i].data;
        pts.push(P(first(d, 10), first(d, 20)));
        bulges.push(-first(d, 42));
        elev = first(d, 30) * scale;
      }
      if (entities[i + 1]?.type === 'SEQEND') i++;
      pushPoly(pts, bulges, closed, elev);
    }
  }

  // join lines and arcs that touch into polylines
  const tol = 1e-6;
  const same = (p: Vec2, q: Vec2) => Math.abs(p.x - q.x) < tol && Math.abs(p.y - q.y) < tol;
  const used = new Array(segs.length).fill(false);
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    const pts = [segs[i].a, segs[i].b];
    const bulges = [segs[i].bulge];
    let grew = true;
    while (grew) {
      grew = false;
      for (let j = 0; j < segs.length; j++) {
        if (used[j]) continue;
        const end = pts[pts.length - 1];
        const s = segs[j];
        if (same(s.a, end) || same(s.b, end)) {
          const fwd = same(s.a, end);
          pts.push(fwd ? s.b : s.a);
          bulges.push(fwd ? s.bulge : -s.bulge);
          used[j] = true;
          grew = true;
        }
      }
    }
    const closed = pts.length >= 3 && same(pts[0], pts[pts.length - 1]);
    if (closed) pts.pop();
    else bulges.push(0);
    pushPoly(pts, bulges, closed, 0);
  }
  return out;
}
