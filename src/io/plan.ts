/**
 * Floor plan of one storey as SVG at scale 1:100 (1 m in the model = 10 mm on paper).
 * Horizontal section 1 m above the storey floor: cut walls are filled, doors get a swing arc,
 * windows the usual three lines, stairs their treads and walking line. Rooms show name and area.
 */
import { storeysOf, type FormaDocument, type OpeningFeature, type Vec2, type WallFeature } from '../core/model';
import { rebuild } from '../core/rebuild';
import { signedArea } from '../core/sketch';
import { expandChain, openingOutline, wallGeometry } from '../core/walls';
import { sideFootprint, stairParts } from '../core/arch';

export interface PlanLabels {
  title: string;
  storey: string;
  scale: string;
  date: string;
  area: (m2: string) => string;
  /** formats a length in meters for dimension texts */
  length: (m: number) => string;
}

const CUT = 1.0;
const SCALE_MM = 10; // mm per meter at 1:100
const LINE_THICK = 0.05; // 0.5 mm
const LINE_THIN = 0.025; // 0.25 mm
const TEXT = 0.3; // 3 mm

const n = (v: number) => (Math.round(v * 1000) / 1000).toString();
const pathOf = (pts: Vec2[]) => `M${pts.map((p) => `${n(p.x)} ${n(p.y)}`).join(' L')} Z`;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function grow(b: Box, pts: Vec2[]) {
  for (const p of pts) {
    b.minX = Math.min(b.minX, p.x);
    b.minY = Math.min(b.minY, p.y);
    b.maxX = Math.max(b.maxX, p.x);
    b.maxY = Math.max(b.maxY, p.y);
  }
}

function openingSymbol(w: WallFeature, o: OpeningFeature, room: Vec2[] | null): string {
  const r = openingOutline(w, o);
  if (!r) return '';
  const c = { x: (r[0].x + r[2].x) / 2, y: (r[0].y + r[2].y) / 2 };
  const ul = Math.hypot(r[1].x - r[0].x, r[1].y - r[0].y);
  const u = { x: (r[1].x - r[0].x) / ul, y: (r[1].y - r[0].y) / ul };
  const nl = Math.hypot(r[3].x - r[0].x, r[3].y - r[0].y);
  let rn = { x: (r[3].x - r[0].x) / nl, y: (r[3].y - r[0].y) / nl };
  const half = nl / 2 - 0.05; // openingOutline sticks out 5 cm on both faces
  const hw = o.width / 2;
  // doors swing into the room
  if (room && !inside({ x: c.x + rn.x * (half + 0.3), y: c.y + rn.y * (half + 0.3) }, room)) rn = { x: -rn.x, y: -rn.y };
  const at = (a: number, b: number) => ({ x: c.x + u.x * a + rn.x * b, y: c.y + u.y * a + rn.y * b });
  const hole = [at(-hw, -half), at(hw, -half), at(hw, half), at(-hw, half)];
  const line = (p: Vec2, q: Vec2, width = LINE_THIN) => `<line x1="${n(p.x)}" y1="${n(p.y)}" x2="${n(q.x)}" y2="${n(q.y)}" stroke-width="${width}"/>`;
  let out = `<path d="${pathOf(hole)}" fill="#fff" stroke="none"/>`;
  out += line(at(-hw, -half), at(-hw, half), LINE_THICK) + line(at(hw, -half), at(hw, half), LINE_THICK);
  if (o.kind === 'window') {
    out += line(at(-hw, -half), at(hw, -half)) + line(at(-hw, half), at(hw, half)) + line(at(-hw, 0), at(hw, 0));
  } else {
    // leaf hinged at one jamb, opening to the right side of the wall axis, with its swing arc
    const hinge = at(-hw, half);
    const open = { x: hinge.x + rn.x * o.width, y: hinge.y + rn.y * o.width };
    const closed = at(hw, half);
    const sweep = rn.x * u.y - rn.y * u.x > 0 ? 1 : 0;
    out += line(hinge, open);
    out += `<path d="M${n(open.x)} ${n(open.y)} A${n(o.width)} ${n(o.width)} 0 0 ${sweep} ${n(closed.x)} ${n(closed.y)}" fill="none" stroke-width="${LINE_THIN / 2}" stroke-dasharray="0.08 0.05"/>`;
  }
  return out;
}

function inside(p: Vec2, poly: Vec2[]): boolean {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) r = !r;
  }
  return r;
}

function dimension(a: Vec2, b: Vec2, off: Vec2, text: string): string {
  const p = { x: a.x + off.x, y: a.y + off.y };
  const q = { x: b.x + off.x, y: b.y + off.y };
  const tick = (t: Vec2) => `<line x1="${n(t.x - 0.08)}" y1="${n(t.y + 0.08)}" x2="${n(t.x + 0.08)}" y2="${n(t.y - 0.08)}" stroke-width="${LINE_THIN}"/>`;
  const vertical = Math.abs(a.x - b.x) < 1e-9;
  const m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
  const label = vertical
    ? `<text x="${n(m.x - 0.12)}" y="${n(m.y)}" transform="rotate(-90 ${n(m.x - 0.12)} ${n(m.y)})" text-anchor="middle">${esc(text)}</text>`
    : `<text x="${n(m.x)}" y="${n(m.y - 0.12)}" text-anchor="middle">${esc(text)}</text>`;
  return (
    `<line x1="${n(a.x)}" y1="${n(a.y)}" x2="${n(p.x + off.x * 0.15)}" y2="${n(p.y + off.y * 0.15)}" stroke-width="${LINE_THIN / 2}"/>` +
    `<line x1="${n(b.x)}" y1="${n(b.y)}" x2="${n(q.x + off.x * 0.15)}" y2="${n(q.y + off.y * 0.15)}" stroke-width="${LINE_THIN / 2}"/>` +
    `<line x1="${n(p.x)}" y1="${n(p.y)}" x2="${n(q.x)}" y2="${n(q.y)}" stroke-width="${LINE_THIN}"/>` +
    tick(p) +
    tick(q) +
    label
  );
}

export function exportPlanSvg(doc: FormaDocument, storeyId: string, labels: PlanLabels): string {
  const storeys = storeysOf(doc);
  const st = storeys.find((s) => s.id === storeyId) ?? storeys[0];
  const e0 = st.elevation;
  const e1 = st.elevation + st.height;
  const cut = e0 + Math.min(CUT, st.height / 2);
  const onStorey = (y: number) => y >= e0 - 1e-6 && y < e1 - 1e-6;
  const res = rebuild(doc);
  const box: Box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  const walls = doc.features.filter((f): f is WallFeature => f.type === 'wall' && onStorey(f.elevation ?? 0) && !res.errors.some((x) => x.featureId === f.id));
  const wallIds = new Set(walls.map((w) => w.id));

  let below = '';
  let cutLayer = '';
  let symbols = '';
  let texts = '';

  // other bodies on this storey (furniture, columns …): cut ones filled light, others as outlines
  for (const s of res.solids) {
    if (s.wall || s.side || !(s.y1 > e0 + 1e-6 && s.y0 < e1 - 1e-6)) continue;
    if (doc.features.find((f) => f.id === s.id)?.type === 'slab') continue;
    if (doc.features.find((f) => f.id === s.profileId)?.type === 'stair') continue; // drawn with treads below
    grow(box, s.outline);
    const isCut = s.y0 <= cut && s.y1 >= cut;
    below += `<path d="${pathOf(s.outline)}" fill="${isCut ? '#d9d9d9' : 'none'}" stroke-width="${isCut ? LINE_THICK : LINE_THIN}"/>`;
  }

  // stairs: outline, treads, walking line with arrow
  for (const f of doc.features) {
    if (f.type !== 'stair' || !onStorey(f.elevation ?? 0)) continue;
    const parts = stairParts(f);
    if (!parts) continue;
    for (const o of [...parts.sides.map(sideFootprint), ...parts.blocks.map((b) => b.outline)]) {
      grow(box, o);
      below += `<path d="${pathOf(o)}" fill="none" stroke-width="${LINE_THIN}"/>`;
    }
    for (const [a, b] of parts.treads) below += `<line x1="${n(a.x)}" y1="${n(a.y)}" x2="${n(b.x)}" y2="${n(b.y)}" stroke-width="${LINE_THIN / 2}"/>`;
    const wl = parts.walk;
    if (wl.length >= 2) {
      const s0 = wl[0];
      const s1 = wl[wl.length - 1];
      const prev = wl[wl.length - 2];
      const l = Math.hypot(s1.x - prev.x, s1.y - prev.y) || 1;
      const d = { x: (s1.x - prev.x) / l, y: (s1.y - prev.y) / l };
      const head = (k: number) => ({ x: s1.x - d.x * 0.2 - d.y * 0.1 * k, y: s1.y - d.y * 0.2 + d.x * 0.1 * k });
      symbols += `<circle cx="${n(s0.x)}" cy="${n(s0.y)}" r="0.05" fill="#000" stroke="none"/>`;
      symbols += `<path d="M${wl.map((q) => `${n(q.x)} ${n(q.y)}`).join(' L')} M${n(head(-1).x)} ${n(head(-1).y)} L${n(s1.x)} ${n(s1.y)} L${n(head(1).x)} ${n(head(1).y)}" fill="none" stroke-width="${LINE_THIN}"/>`;
    }
  }

  // walls: cut at 1 m, filled; openings cut out with their symbols
  for (const w of walls) {
    const g = wallGeometry(w);
    if (!g) continue;
    const outer = expandChain(g.outer);
    const inner = g.inner ? expandChain(g.inner) : null;
    grow(box, outer);
    cutLayer += `<path d="${pathOf(outer)}${inner ? ' ' + pathOf(inner) : ''}" fill="#3a3a3a" fill-rule="evenodd" stroke-width="${LINE_THICK}"/>`;
    for (const o of doc.features) {
      if (o.type !== 'opening' || o.target !== w.id) continue;
      const base = (w.elevation ?? 0) + o.sill;
      if (base > cut || base + o.height < cut) continue;
      symbols += openingSymbol(w, o, inner);
    }
    if (w.closed && inner) {
      const area = Math.abs(signedArea(inner));
      const c = inner.reduce((acc, p) => ({ x: acc.x + p.x / inner.length, y: acc.y + p.y / inner.length }), { x: 0, y: 0 });
      texts += `<text x="${n(c.x)}" y="${n(c.y - 0.1)}" text-anchor="middle" font-weight="600">${esc(w.name)}</text>`;
      texts += `<text x="${n(c.x)}" y="${n(c.y + 0.3)}" text-anchor="middle">${esc(labels.area(area.toFixed(2)))}</text>`;
    }
  }
  if (!Number.isFinite(box.minX)) grow(box, [{ x: 0, y: 0 }, { x: 10, y: 8 }]);

  // overall dimensions of the walls (below and right of the plan)
  let dims = '';
  if (wallIds.size) {
    const wb: Box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    for (const w of walls) {
      const g = wallGeometry(w);
      if (g) grow(wb, expandChain(g.outer));
    }
    dims += dimension({ x: wb.minX, y: wb.maxY }, { x: wb.maxX, y: wb.maxY }, { x: 0, y: 1.0 }, labels.length(wb.maxX - wb.minX));
    dims += dimension({ x: wb.maxX, y: wb.minY }, { x: wb.maxX, y: wb.maxY }, { x: 1.0, y: 0 }, labels.length(wb.maxY - wb.minY));
    grow(box, [{ x: wb.maxX + 1.4, y: wb.maxY + 1.4 }]);
  }

  // title block under the plan
  const margin = 1.5;
  const x0 = box.minX - margin;
  const y0 = box.minY - margin;
  const width = Math.max(box.maxX - box.minX + 2 * margin, 12);
  const tbY = box.maxY + margin;
  const height = tbY - y0 + 1.6;
  const title =
    `<rect x="${n(x0 + 0.5)}" y="${n(tbY)}" width="${n(width - 1)}" height="1.1" fill="none" stroke-width="${LINE_THIN}"/>` +
    `<text x="${n(x0 + 0.8)}" y="${n(tbY + 0.45)}" font-weight="600" font-size="${TEXT * 1.3}">${esc(labels.title)}</text>` +
    `<text x="${n(x0 + 0.8)}" y="${n(tbY + 0.9)}">${esc(labels.storey)} · ${esc(labels.date)}</text>` +
    `<text x="${n(x0 + width - 0.8)}" y="${n(tbY + 0.7)}" text-anchor="end" font-weight="600">${esc(labels.scale)}</text>`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${n(width * SCALE_MM)}mm" height="${n(height * SCALE_MM)}mm" viewBox="${n(x0)} ${n(y0)} ${n(width)} ${n(height)}">
<style>text { stroke: none; }</style>
<rect x="${n(x0)}" y="${n(y0)}" width="${n(width)}" height="${n(height)}" fill="#fff"/>
<g stroke="#000" stroke-linecap="round" stroke-linejoin="round" font-family="Helvetica, Arial, sans-serif" font-size="${TEXT}" fill="#000">
<g id="below">${below}</g>
<g id="walls">${cutLayer}</g>
<g id="symbols">${symbols}</g>
<g id="dimensions" stroke="#000">${dims}</g>
<g id="texts" stroke="none">${texts}</g>
<g id="title">${title}</g>
</g>
</svg>
`;
}
