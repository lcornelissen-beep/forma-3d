import type { ProjectedView } from '../kernel/occ';
import type { BomRow } from '../core/bom';
import { hatchPattern, sectionFill } from './hatch';

/** Axis of a round feature (hole, pocket, cylinder) for centerlines; world meters (x, y up, z = plan y). */
export interface DrawingAxis {
  center: [number, number, number];
  dir: 'x' | 'y' | 'z';
  r: number;
  /** extent along the axis (world coordinate along dir) */
  from: number;
  to: number;
}

/**
 * Technical drawing sheet (DIN EN ISO 5457 A3 landscape, first-angle projection per ISO 5456-2):
 * front view, top view below it, view from the left to its right, isometric view, overall dimensions
 * and a title block. Everything in paper millimeters; the model views come in model millimeters.
 */

export interface SheetMeta {
  title: string;
  date: string;
  lang: 'de' | 'en';
  /** bodies left out (e.g. smoothed SubD meshes) */
  skipped?: number;
  /** parts list printed above the title block */
  bom?: BomRow[];
  materialName?: (id: string) => string;
  /** front view as section A-A through plan y = pos (m), viewed from the front */
  section?: { pos: number };
  /** centerlines of holes and round bodies */
  axes?: DrawingAxis[];
}

export interface SheetResult {
  svg: string;
  /** paper : model, e.g. 1/20 */
  scale: number;
  scaleLabel: string;
}

const W = 420;
const H = 297;
const FRAME = { x0: 20, y0: 10, x1: 410, y1: 287 };
const TITLE = { w: 180, h: 36 };
const GAP = 28;
const SCALES = [10, 5, 2, 1, 1 / 2, 1 / 5, 1 / 10, 1 / 20, 1 / 50, 1 / 100, 1 / 200, 1 / 500, 1 / 1000];

const L = {
  de: { section: 'Schnitt A-A', front: 'Vorderansicht', top: 'Draufsicht', left: 'Seitenansicht von links', iso: 'Isometrie', title: 'Benennung', scale: 'Maßstab', date: 'Datum', units: 'Maße in mm', sheet: 'Blatt 1/1', made: 'Erstellt mit FORMA', projection: 'Projektionsmethode 1', skipped: '{n} geglättete Körper nicht dargestellt', pos: 'Pos.', qty: 'Menge', name: 'Benennung', material: 'Werkstoff', mass: 'Masse kg' },
  en: { section: 'Section A-A', front: 'Front view', top: 'Top view', left: 'Left view', iso: 'Isometric', title: 'Title', scale: 'Scale', date: 'Date', units: 'Dimensions in mm', sheet: 'Sheet 1/1', made: 'Made with FORMA', projection: 'First-angle projection', skipped: '{n} smoothed bodies not shown', pos: 'Item', qty: 'Qty', name: 'Name', material: 'Material', mass: 'Mass kg' },
};

export function scaleLabel(s: number): string {
  return s >= 1 ? `${Math.round(s)}:1` : `1:${Math.round(1 / s)}`;
}

export const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const f = (n: number) => (Math.round(n * 100) / 100).toString();

/** Dimension value in mm, German decimal comma when asked. */
export function dimText(mm: number, lang: 'de' | 'en'): string {
  const v = Math.round(mm * 10) / 10;
  const s = Number.isInteger(v) ? String(v) : v.toFixed(1);
  return lang === 'de' ? s.replace('.', ',') : s;
}

export const size = (v: ProjectedView) => ({ w: v.box[2] - v.box[0], h: v.box[3] - v.box[1] });

/** Places a view: paper origin (ox, oy) = top-left of its box. */
export function viewGroup(v: ProjectedView, s: number, ox: number, oy: number, label: string): string {
  const tx = ox - v.box[0] * s;
  const ty = oy - v.box[1] * s;
  const sw = (mm: number) => f(mm / s);
  const hidden = v.hidden.map((d) => `<path d="${d}"/>`).join('');
  const visible = v.visible.map((d) => `<path d="${d}"/>`).join('');
  return (
    `<g data-view="${v.view}">` +
    `<g transform="translate(${f(tx)} ${f(ty)}) scale(${s})" fill="none" stroke-linecap="round" stroke-linejoin="round">` +
    `<g stroke="#000" stroke-width="${sw(0.25)}" stroke-dasharray="${sw(3)} ${sw(1.5)}" class="hidden">${hidden}</g>` +
    `<g stroke="#000" stroke-width="${sw(0.5)}" class="visible">${visible}</g>` +
    `</g>` +
    `<text x="${f(ox + ((v.box[2] - v.box[0]) * s) / 2)}" y="${f(oy + (v.box[3] - v.box[1]) * s + 7)}" text-anchor="middle" class="label">${esc(label)}</text>` +
    `</g>`
  );
}

/** Model-millimeter content drawn with the same transform as a placed view. */
function under(v: ProjectedView, s: number, ox: number, oy: number, inner: string): string {
  return `<g transform="translate(${f(ox - v.box[0] * s)} ${f(oy - v.box[1] * s)}) scale(${s})">${inner}</g>`;
}

/**
 * Centerlines of round features in one view (model mm, SVG orientation): a cross where the axis points
 * at the viewer, a line along the axis where it lies in the view plane. They stick out 2.5 mm (paper).
 */
export function centerlines(v: ProjectedView, axes: DrawingAxis[], s: number): string {
  const ext = 2.5 / s;
  const out: string[] = [];
  // view → (horizontal, vertical) SVG coordinates of a world point, and the world axis seen end-on
  const map: Record<string, { p: (x: number, y: number, z: number) => [number, number]; eye: 'x' | 'y' | 'z' }> = {
    front: { p: (x, y) => [x * 1000, -y * 1000], eye: 'z' },
    section: { p: (x, y) => [x * 1000, -y * 1000], eye: 'z' },
    top: { p: (x, _y, z) => [x * 1000, z * 1000], eye: 'y' },
    left: { p: (_x, y, z) => [z * 1000, -y * 1000], eye: 'x' },
  };
  const m = map[v.view];
  if (!m) return '';
  const L = (a: [number, number], b: [number, number]) => `<path d="M ${f(a[0])} ${f(a[1])} L ${f(b[0])} ${f(b[1])}"/>`;
  for (const ax of axes) {
    const [cx, cy, cz] = ax.center;
    const rr = ax.r * 1000;
    if (ax.dir === m.eye) {
      const [u, w] = m.p(cx, cy, cz);
      out.push(L([u - rr - ext, w], [u + rr + ext, w]), L([u, w - rr - ext], [u, w + rr + ext]));
    } else {
      const at = (t: number): [number, number] => (ax.dir === 'x' ? m.p(t, cy, cz) : ax.dir === 'y' ? m.p(cx, t, cz) : m.p(cx, cy, t));
      const a = at(Math.min(ax.from, ax.to));
      const b = at(Math.max(ax.from, ax.to));
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const d = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      out.push(L([a[0] - d[0] * ext, a[1] - d[1] * ext], [b[0] + d[0] * ext, b[1] + d[1] * ext]));
    }
  }
  return out.join('');
}

/** ISO 129 style dimension between two paper points, offset to one side. */
export function dimension(x1: number, y1: number, x2: number, y2: number, offset: number, text: string, vertical: boolean): string {
  // dimension line position
  const out: string[] = [];
  const arrow = (x: number, y: number, dx: number, dy: number) => {
    const l = 2.5;
    const w = 0.8;
    const px = -dy;
    const py = dx;
    return `<path d="M ${f(x)} ${f(y)} L ${f(x + dx * l + px * w)} ${f(y + dy * l + py * w)} L ${f(x + dx * l - px * w)} ${f(y + dy * l - py * w)} Z" fill="#000" stroke="none"/>`;
  };
  if (!vertical) {
    const y = y1 + offset;
    const dir = Math.sign(offset) || -1;
    out.push(`<path d="M ${f(x1)} ${f(y1 + dir * 1)} L ${f(x1)} ${f(y + dir * 2)} M ${f(x2)} ${f(y2 + dir * 1)} L ${f(x2)} ${f(y + dir * 2)}"/>`);
    out.push(`<path d="M ${f(x1)} ${f(y)} L ${f(x2)} ${f(y)}"/>`);
    out.push(arrow(x1, y, 1, 0), arrow(x2, y, -1, 0));
    out.push(`<text x="${f((x1 + x2) / 2)}" y="${f(y - 1.2)}" text-anchor="middle" class="dim">${esc(text)}</text>`);
  } else {
    const x = x1 + offset;
    const dir = Math.sign(offset) || -1;
    out.push(`<path d="M ${f(x1 + dir * 1)} ${f(y1)} L ${f(x + dir * 2)} ${f(y1)} M ${f(x2 + dir * 1)} ${f(y2)} L ${f(x + dir * 2)} ${f(y2)}"/>`);
    out.push(`<path d="M ${f(x)} ${f(y1)} L ${f(x)} ${f(y2)}"/>`);
    out.push(arrow(x, y1, 0, 1), arrow(x, y2, 0, -1));
    const cy = (y1 + y2) / 2;
    out.push(`<text x="${f(x - 1.2)}" y="${f(cy)}" text-anchor="middle" transform="rotate(-90 ${f(x - 1.2)} ${f(cy)})" class="dim">${esc(text)}</text>`);
  }
  return `<g class="dimension" stroke="#000" stroke-width="0.25" fill="none">${out.join('')}</g>`;
}

/** ISO first-angle projection symbol (truncated cone). */
function projectionSymbol(x: number, y: number): string {
  return (
    `<g stroke="#000" stroke-width="0.35" fill="none">` +
    `<path d="M ${x} ${y + 1} L ${x + 8} ${y + 3} L ${x + 8} ${y + 7} L ${x} ${y + 9} Z"/>` +
    `<circle cx="${x + 15}" cy="${y + 5}" r="4"/><circle cx="${x + 15}" cy="${y + 5}" r="2"/>` +
    `<path d="M ${x - 1} ${y + 5} L ${x + 20} ${y + 5}" stroke-width="0.18" stroke-dasharray="3 1 0.5 1"/>` +
    `</g>`
  );
}

export function buildSheet(views: ProjectedView[], meta: SheetMeta): SheetResult {
  const t = L[meta.lang];
  const get = (n: ProjectedView['view']) => views.find((v) => v.view === n);
  const front = get('front') ?? get('section');
  const top = get('top');
  const left = get('left');
  const iso = get('iso');
  if (!front || !top || !left) throw new Error('missing views');
  const fr = size(front);
  const tp = size(top);
  const lf = size(left);
  const col1 = Math.max(fr.w, tp.w);
  const row1 = Math.max(fr.h, lf.h);
  // room for dimensions and labels around the views
  const availW = FRAME.x1 - FRAME.x0 - 3 * GAP;
  const availH = FRAME.y1 - FRAME.y0 - TITLE.h - 3 * GAP;
  const scale = SCALES.find((s) => (col1 + lf.w) * s <= availW && (row1 + tp.h) * s <= availH) ?? SCALES[SCALES.length - 1];
  const totalW = (col1 + lf.w) * scale + GAP;
  const x0 = FRAME.x0 + GAP + Math.max(0, (availW - totalW + GAP) / 2) * 0.5;
  const y0 = FRAME.y0 + GAP;
  // first-angle: top view below the front view, left view to the right of the front view
  const fx = x0 + ((col1 - fr.w) * scale) / 2;
  const frontBottom = y0 + row1 * scale;
  const tx = x0 + ((col1 - tp.w) * scale) / 2;
  const ty = frontBottom + GAP;
  const lx = x0 + col1 * scale + GAP;
  const ly = y0 + (row1 - lf.h) * scale;
  // front and left view stand on the same ground line
  const fyAligned = y0 + (row1 - fr.h) * scale;
  const parts: string[] = [];
  parts.push(viewGroup(front, scale, fx, fyAligned, front.view === 'section' ? t.section : t.front));
  if (front.view === 'section' && front.cut?.length) parts.push(under(front, scale, fx, fyAligned, sectionFill(front.cut, scale, 'hatch')));
  // centerlines (DIN ISO 128: long dash, short dash) in all three views
  for (const [v, x, y] of [[front, fx, fyAligned], [top, tx, ty], [left, lx, ly]] as const) {
    const lines = centerlines(v, meta.axes ?? [], scale);
    if (lines) parts.push(under(v, scale, x, y, `<g fill="none" stroke="#000" stroke-width="${f(0.25 / scale)}" stroke-dasharray="${f(8 / scale)} ${f(1.5 / scale)} ${f(1 / scale)} ${f(1.5 / scale)}" class="centerlines">${lines}</g>`));
  }
  // section line A-A in the top view: the viewer stands in front (south) and looks back
  if (front.view === 'section' && meta.section) {
    const y = ty + (meta.section.pos * 1000 - top.box[1]) * scale;
    const x0 = tx - 6;
    const x1 = tx + tp.w * scale + 6;
    const arrow = (x: number) =>
      `<path d="M ${f(x)} ${f(y)} V ${f(y - 4)}" stroke-width="0.5"/><path d="M ${f(x)} ${f(y - 5.5)} L ${f(x - 1.2)} ${f(y - 3.5)} L ${f(x + 1.2)} ${f(y - 3.5)} Z" fill="#000"/><text x="${f(x)}" y="${f(y + 4.5)}" text-anchor="middle" class="mid" stroke="none">A</text>`;
    parts.push(`<g class="section-line" stroke="#000" fill="none"><path d="M ${f(x0)} ${f(y)} H ${f(x1)}" stroke-width="0.35" stroke-dasharray="8 1.5 1 1.5"/><path d="M ${f(x0)} ${f(y)} h 4 M ${f(x1)} ${f(y)} h -4" stroke-width="0.7"/>${arrow(x0)}${arrow(x1)}</g>`);
  }
  parts.push(viewGroup(top, scale, tx, ty, t.top));
  parts.push(viewGroup(left, scale, lx, ly, t.left));
  // overall dimensions: width and height on the front view, depth on the left view
  const fw = fr.w * scale;
  const fh = fr.h * scale;
  parts.push(dimension(fx, fyAligned, fx + fw, fyAligned, -9, dimText(fr.w, meta.lang), false));
  parts.push(dimension(fx, fyAligned, fx, fyAligned + fh, -9, dimText(fr.h, meta.lang), true));
  parts.push(dimension(lx, ly, lx + lf.w * scale, ly, -9, dimText(lf.w, meta.lang), false));
  // parts list (DIN EN ISO 7200 style) directly above the title block, item 1 at the bottom
  const bomRows = (meta.bom ?? []).slice(0, 14);
  const rowH = 5;
  const bomH = bomRows.length ? (bomRows.length + 1) * rowH : 0;
  if (bomRows.length) {
    const bx = FRAME.x1 - TITLE.w;
    const by = FRAME.y1 - TITLE.h - bomH;
    const cols = [0, 12, 26, 96, 150, TITLE.w];
    const cell = (i: number, y: number, text: string, cls = 'mid') => `<text x="${f(bx + cols[i] + 1.5)}" y="${f(y + 3.7)}" class="${cls}">${esc(text)}</text>`;
    const out: string[] = [`<g class="bom"><rect x="${bx}" y="${f(by)}" width="${TITLE.w}" height="${f(bomH)}" fill="none" stroke="#000" stroke-width="0.5"/>`];
    for (let i = 1; i <= bomRows.length; i++) out.push(`<path d="M ${bx} ${f(by + i * rowH)} H ${FRAME.x1}" stroke="#000" stroke-width="0.25"/>`);
    for (const c of cols.slice(1, -1)) out.push(`<path d="M ${bx + c} ${f(by)} V ${f(by + bomH)}" stroke="#000" stroke-width="0.25"/>`);
    const headY = by + bomRows.length * rowH;
    [t.pos, t.qty, t.name, t.material, t.mass].forEach((h, i) => out.push(cell(i, headY, h, 'small')));
    bomRows.forEach((r, k) => {
      const y = headY - (k + 1) * rowH;
      const mat = r.materials.map((m) => meta.materialName?.(m) ?? m).join(', ');
      const mass = r.mass === null ? '–' : dimText(r.mass, meta.lang);
      [String(r.pos), String(r.qty), r.name, mat, mass].forEach((v, i) => out.push(cell(i, y, v.length > 30 ? v.slice(0, 29) + '…' : v)));
    });
    out.push('</g>');
    parts.push(out.join(''));
  }
  // isometric view in the free corner above the title block, scaled to fit
  if (iso && size(iso).w > 0) {
    const is = size(iso);
    const ax0 = lx;
    const ax1 = FRAME.x1 - 8;
    const ay0 = ty + 4;
    const ay1 = FRAME.y1 - TITLE.h - bomH - 14;
    const room = { w: ax1 - ax0, h: ay1 - ay0 };
    if (room.w > 30 && room.h > 30) {
      const s = Math.min(room.w / is.w, room.h / is.h, scale * 1.5);
      parts.push(viewGroup(iso, s, ax0 + (room.w - is.w * s) / 2, ay0 + (room.h - is.h * s) / 2, t.iso));
    }
  }
  // frame, folding marks and title block
  const tbx = FRAME.x1 - TITLE.w;
  const tby = FRAME.y1 - TITLE.h;
  const title =
    `<g class="titleblock" stroke="#000" fill="none">` +
    `<rect x="${tbx}" y="${tby}" width="${TITLE.w}" height="${TITLE.h}" stroke-width="0.5"/>` +
    `<path d="M ${tbx} ${tby + 14} H ${FRAME.x1} M ${tbx} ${tby + 25} H ${FRAME.x1} M ${tbx + 60} ${tby + 14} V ${FRAME.y1} M ${tbx + 105} ${tby + 14} V ${FRAME.y1} M ${tbx + 140} ${tby + 14} V ${FRAME.y1}" stroke-width="0.25"/>` +
    `</g>` +
    `<g class="titletext">` +
    `<text x="${tbx + 2}" y="${tby + 4}" class="small">${esc(t.title)}</text>` +
    `<text x="${tbx + 2}" y="${tby + 11}" class="big" data-testid="sheet-title">${esc(meta.title)}</text>` +
    `<text x="${tbx + 2}" y="${tby + 18}" class="small">${esc(t.scale)}</text>` +
    `<text x="${tbx + 2}" y="${tby + 23}" class="mid" data-scale="${esc(scaleLabel(scale))}">${esc(scaleLabel(scale))}</text>` +
    `<text x="${tbx + 62}" y="${tby + 18}" class="small">${esc(t.date)}</text>` +
    `<text x="${tbx + 62}" y="${tby + 23}" class="mid">${esc(meta.date)}</text>` +
    `<text x="${tbx + 107}" y="${tby + 18}" class="small">${esc(t.units)}</text>` +
    `<text x="${tbx + 107}" y="${tby + 23}" class="mid">A3</text>` +
    `<text x="${tbx + 142}" y="${tby + 23}" class="mid">${esc(t.sheet)}</text>` +
    `<text x="${tbx + 2}" y="${tby + 33}" class="small">${esc(t.made)}</text>` +
    `<text x="${tbx + 62}" y="${tby + 33}" class="small">${esc(t.projection)}</text>` +
    `</g>` +
    projectionSymbol(tbx + 150, tby + 26);
  const marks = `<path d="M ${W / 2} 0 V 5 M ${W / 2} ${H} V ${H - 5} M 0 ${H / 2} H 5 M ${W} ${H / 2} H ${W - 5}" stroke="#000" stroke-width="0.5"/>`;
  const note = meta.skipped ? `<text x="${FRAME.x0 + 4}" y="${FRAME.y1 - 4}" class="small">${esc(t.skipped.replace('{n}', String(meta.skipped)))}</text>` : '';
  const svg =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}" data-scale="${esc(scaleLabel(scale))}">` +
    `<style>text{font-family:"Helvetica Neue",Arial,sans-serif;fill:#000;stroke:none}.label{font-size:3.5px}.dim{font-size:3.5px}.small{font-size:2.5px}.mid{font-size:3.5px}.big{font-size:5px;font-weight:600}</style>` +
    `<defs>${hatchPattern('hatch', scale)}</defs>` +
    `<rect width="${W}" height="${H}" fill="#fff"/>` +
    `<rect x="${FRAME.x0}" y="${FRAME.y0}" width="${FRAME.x1 - FRAME.x0}" height="${FRAME.y1 - FRAME.y0}" fill="none" stroke="#000" stroke-width="0.7"/>` +
    marks +
    parts.join('') +
    title +
    note +
    `</svg>`;
  return { svg, scale, scaleLabel: scaleLabel(scale) };
}
