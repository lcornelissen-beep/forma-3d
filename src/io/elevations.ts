import type { ProjectedView, SectionCut } from '../kernel/occ';
import { dimension, dimText, esc, f, scaleLabel, size, viewGroup } from './drawing';

/**
 * Architectural sheet (A3 landscape): the four elevations (south, east, north, west), section A-A,
 * a key plan with the section line and a north arrow, height marks (±0,00 and storey levels) and a
 * title block. Model views come in model millimeters (see projectBodies).
 */

export interface ArchSheetMeta {
  title: string;
  date: string;
  lang: 'de' | 'en';
  /** storey floor levels in meters (0 = ground floor) */
  levels: number[];
  cut: SectionCut;
}

export interface ArchSheetResult {
  svg: string;
  scale: number;
  scaleLabel: string;
}

const W = 420;
const H = 297;
const FRAME = { x0: 20, y0: 10, x1: 410, y1: 287 };
/** 3 × 2 cells for tall or small buildings, 2 × 3 for long ones (whichever gives the larger scale) */
const GRIDS = [
  { cols: 3, rows: 2 },
  { cols: 2, rows: 3 },
];
const PAD = { l: 21, r: 5, t: 12, b: 12 };
const TITLE_H = 36;
const SCALES = [1 / 20, 1 / 50, 1 / 100, 1 / 200, 1 / 500, 1 / 1000];

const L = {
  de: { front: 'Ansicht Süd', right: 'Ansicht Ost', back: 'Ansicht Nord', left: 'Ansicht West', section: 'Schnitt A-A', key: 'Lageplan mit Schnittführung', title: 'Benennung', kind: 'Ansichten und Schnitt', scale: 'Maßstab', date: 'Datum', units: 'Höhen in m', made: 'Erstellt mit FORMA', north: 'N' },
  en: { front: 'South elevation', right: 'East elevation', back: 'North elevation', left: 'West elevation', section: 'Section A-A', key: 'Key plan with section line', title: 'Title', kind: 'Elevations and section', scale: 'Scale', date: 'Date', units: 'Levels in m', made: 'Made with FORMA', north: 'N' },
};

/** Level text like ±0,00 / +2,75 / −0,50 (meters, two decimals). */
export function levelText(m: number, lang: 'de' | 'en'): string {
  const v = Math.round(m * 100) / 100;
  if (Math.abs(v) < 0.005) return '±0,00'.replace(',', lang === 'de' ? ',' : '.');
  const s = Math.abs(v).toFixed(2);
  return (v > 0 ? '+' : '−') + (lang === 'de' ? s.replace('.', ',') : s);
}

/** Height mark: triangle on a short line left of a view, with the level written above. */
function levelMark(x: number, y: number, text: string): string {
  return (
    `<g class="level" stroke="#000" stroke-width="0.25" fill="none">` +
    `<path d="M ${f(x - 16)} ${f(y)} H ${f(x - 2)}"/>` +
    `<path d="M ${f(x - 6)} ${f(y)} L ${f(x - 7.8)} ${f(y - 2.6)} H ${f(x - 4.2)} Z" fill="#000"/>` +
    `<text x="${f(x - 9)} " y="${f(y - 1.2)}" text-anchor="end" class="small" data-level="${esc(text)}">${esc(text)}</text>` +
    `</g>`
  );
}

function cutGroup(v: ProjectedView, s: number, ox: number, oy: number): string {
  if (!v.cut?.length) return '';
  const tx = ox - v.box[0] * s;
  const ty = oy - v.box[1] * s;
  return (
    `<g transform="translate(${f(tx)} ${f(ty)}) scale(${s})" fill="none" stroke="#000" stroke-width="${f(0.9 / s)}" stroke-linecap="round" stroke-linejoin="round" class="cut">` +
    v.cut.map((d) => `<path d="${d}"/>`).join('') +
    `</g>`
  );
}

export function buildArchSheet(views: ProjectedView[], meta: ArchSheetMeta): ArchSheetResult {
  const t = L[meta.lang];
  // building elevations show visible edges only
  const get = (n: ProjectedView['view']): ProjectedView | undefined => {
    const v = views.find((x) => x.view === n);
    return v && { ...v, hidden: [] };
  };
  const order: ProjectedView['view'][] = ['front', 'right', 'section', 'back', 'left'];
  const elev = order.map(get).filter((v): v is ProjectedView => !!v && size(v).w > 0);
  const top = get('top');
  if (!elev.length) throw new Error('missing views');
  // every elevation shares one height range so that the levels line up in a row
  const gTop = Math.min(...elev.map((v) => v.box[1]));
  const gBot = Math.max(...elev.map((v) => v.box[3]));
  const maxW = Math.max(...elev.map((v) => size(v).w));
  const fit = (g: (typeof GRIDS)[number]) => {
    const cell = { w: (FRAME.x1 - FRAME.x0) / g.cols, h: (FRAME.y1 - FRAME.y0) / g.rows };
    const availW = cell.w - PAD.l - PAD.r;
    const availH = cell.h - PAD.t - PAD.b;
    const scale = SCALES.find((s) => maxW * s <= availW + 0.5 && (gBot - gTop) * s <= availH + 0.5) ?? SCALES[SCALES.length - 1];
    return { g, cell, availW, availH, scale };
  };
  const best = GRIDS.map(fit).reduce((a, b) => (b.scale > a.scale ? b : a));
  const { cell: CELL, availW, availH, scale } = best;
  const COLS = best.g.cols;
  const parts: string[] = [];
  const levels = [...new Set([0, ...meta.levels.map((l) => Math.round(l * 1000) / 1000), Math.round((-gTop / 1000) * 1000) / 1000])].sort((a, b) => a - b);
  const anchors: Record<string, { x: number; y: number }> = {};
  order.forEach((name, i) => {
    const v = get(name);
    if (!v || size(v).w <= 0) return;
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    const cx = FRAME.x0 + col * CELL.w;
    const cy = FRAME.y0 + row * CELL.h;
    const w = size(v).w * scale;
    const ox = cx + PAD.l + (availW - w) / 2;
    const oy = cy + PAD.t + (v.box[1] - gTop) * scale + (availH - (gBot - gTop) * scale) / 2;
    const label = t[name as keyof typeof t] as string;
    parts.push(viewGroup(v, scale, ox, oy, ''));
    parts.push(cutGroup(v, scale, ox, oy));
    const groundY = oy - v.box[1] * scale;
    const baseY = Math.min(cy + CELL.h - 4, oy + size(v).h * scale + 14);
    parts.push(`<text x="${f(ox + w / 2)}" y="${f(baseY)}" text-anchor="middle" class="label" data-sheet-view="${name}">${esc(label)}</text>`);
    // ground line (heavier) across the view
    if (v.box[3] >= -1 && v.box[1] <= 1) parts.push(`<path d="M ${f(ox - 4)} ${f(groundY)} H ${f(ox + w + 4)}" stroke="#000" stroke-width="0.7" class="ground"/>`);
    for (const l of levels) parts.push(levelMark(ox, groundY - l * 1000 * scale, levelText(l, meta.lang)));
    // overall width below the view
    parts.push(dimension(ox, oy + size(v).h * scale, ox + w, oy + size(v).h * scale, 5, dimText(size(v).w, meta.lang), false));
    anchors[name] = { x: ox, y: oy };
  });
  // key plan with the section line and a north arrow in the free cell above the title block
  if (top && size(top).w > 0) {
    const cx = FRAME.x1 - CELL.w;
    const cy = FRAME.y1 - CELL.h;
    const room = { w: CELL.w - 34, h: CELL.h - TITLE_H - 32 };
    const tp = size(top);
    const s = Math.min(room.w / tp.w, room.h / tp.h, scale);
    const ox = cx + 10 + (room.w - tp.w * s) / 2;
    const oy = cy + 8 + (room.h - tp.h * s) / 2;
    parts.push(viewGroup(top, s, ox, oy, ''));
    parts.push(`<text x="${f(cx + CELL.w / 2)}" y="${f(cy + CELL.h - TITLE_H - 5)}" text-anchor="middle" class="small">${esc(t.key)}</text>`);
    // plan: svg x = model x, svg y = plan y (north up); the viewer of section A-A stands south of / east of the line
    const px = (mm: number) => ox + (mm - top.box[0]) * s;
    const py = (mm: number) => oy + (mm - top.box[1]) * s;
    const p = meta.cut.pos * 1000;
    const ext = 6;
    let line: string;
    let a1: [number, number];
    let a2: [number, number];
    let dir: [number, number];
    if (meta.cut.axis === 'z') {
      const y = py(p);
      line = `M ${f(px(top.box[0]) - ext)} ${f(y)} H ${f(px(top.box[2]) + ext)}`;
      a1 = [px(top.box[0]) - ext, y];
      a2 = [px(top.box[2]) + ext, y];
      dir = [0, -1];
    } else {
      const x = px(p);
      line = `M ${f(x)} ${f(py(top.box[1]) - ext)} V ${f(py(top.box[3]) + ext)}`;
      a1 = [x, py(top.box[1]) - ext];
      a2 = [x, py(top.box[3]) + ext];
      dir = [-1, 0];
    }
    const arrow = ([x, y]: [number, number]) => {
      const tipX = x + dir[0] * 4;
      const tipY = y + dir[1] * 4;
      const nx = -dir[1] * 1.2;
      const ny = dir[0] * 1.2;
      return `<path d="M ${f(x)} ${f(y)} L ${f(tipX)} ${f(tipY)}" stroke-width="0.5"/><path d="M ${f(tipX + dir[0] * 1.5)} ${f(tipY + dir[1] * 1.5)} L ${f(tipX + nx)} ${f(tipY + ny)} L ${f(tipX - nx)} ${f(tipY - ny)} Z" fill="#000"/><text x="${f(x - dir[0] * 2.5 + (dir[0] ? 0 : -2.5))}" y="${f(y - dir[1] * 3.5 + 1.2)}" text-anchor="middle" class="mid" stroke="none">A</text>`;
    };
    parts.push(`<g class="section-line" stroke="#000" fill="none" data-axis="${meta.cut.axis}"><path d="${line}" stroke-width="0.5" stroke-dasharray="6 1.5 1 1.5"/>${arrow(a1)}${arrow(a2)}</g>`);
    // north arrow
    const nx = cx + CELL.w - 10;
    const ny = cy + 12;
    parts.push(`<g class="north" stroke="#000" stroke-width="0.35"><circle cx="${f(nx)}" cy="${f(ny)}" r="5" fill="none"/><path d="M ${f(nx)} ${f(ny - 5)} L ${f(nx + 2)} ${f(ny + 3)} L ${f(nx)} ${f(ny + 1.5)} L ${f(nx - 2)} ${f(ny + 3)} Z" fill="#000"/><text x="${f(nx)}" y="${f(ny - 6.5)}" text-anchor="middle" class="small" stroke="none">${t.north}</text></g>`);
  }
  // title block in the bottom right corner
  const tbw = Math.min(CELL.w, 150);
  const tbx = FRAME.x1 - tbw;
  const tby = FRAME.y1 - TITLE_H;
  const title =
    `<g class="titleblock" stroke="#000" fill="none">` +
    `<rect x="${f(tbx)}" y="${tby}" width="${f(tbw)}" height="${TITLE_H}" stroke-width="0.5"/>` +
    `<path d="M ${f(tbx)} ${tby + 14} H ${FRAME.x1} M ${f(tbx)} ${tby + 25} H ${FRAME.x1} M ${f(tbx + 40)} ${tby + 14} V ${tby + 25} M ${f(tbx + 85)} ${tby + 14} V ${tby + 25}" stroke-width="0.25"/>` +
    `</g>` +
    `<g class="titletext">` +
    `<text x="${f(tbx + 2)}" y="${tby + 4}" class="small">${esc(t.title)}</text>` +
    `<text x="${f(tbx + 2)}" y="${tby + 11}" class="big" data-testid="sheet-title">${esc(meta.title)}</text>` +
    `<text x="${f(tbx + 2)}" y="${tby + 18}" class="small">${esc(t.scale)}</text>` +
    `<text x="${f(tbx + 2)}" y="${tby + 23}" class="mid" data-scale="${esc(scaleLabel(scale))}">${esc(scaleLabel(scale))}</text>` +
    `<text x="${f(tbx + 42)}" y="${tby + 18}" class="small">${esc(t.date)}</text>` +
    `<text x="${f(tbx + 42)}" y="${tby + 23}" class="mid">${esc(meta.date)}</text>` +
    `<text x="${f(tbx + 87)}" y="${tby + 18}" class="small">${esc(t.units)}</text>` +
    `<text x="${f(tbx + 87)}" y="${tby + 23}" class="mid">A3</text>` +
    `<text x="${f(tbx + 2)}" y="${tby + 31}" class="mid">${esc(t.kind)}</text>` +
    `<text x="${f(FRAME.x1 - 2)}" y="${tby + 31}" text-anchor="end" class="small">${esc(t.made)}</text>` +
    `</g>`;
  const marks = `<path d="M ${W / 2} 0 V 5 M ${W / 2} ${H} V ${H - 5} M 0 ${H / 2} H 5 M ${W} ${H / 2} H ${W - 5}" stroke="#000" stroke-width="0.5"/>`;
  const svg =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}" data-scale="${esc(scaleLabel(scale))}" data-kind="arch">` +
    `<style>text{font-family:"Helvetica Neue",Arial,sans-serif;fill:#000;stroke:none}.label{font-size:3.5px}.dim{font-size:3px}.small{font-size:2.5px}.mid{font-size:3.5px}.big{font-size:5px;font-weight:600}</style>` +
    `<rect width="${W}" height="${H}" fill="#fff"/>` +
    `<rect x="${FRAME.x0}" y="${FRAME.y0}" width="${FRAME.x1 - FRAME.x0}" height="${FRAME.y1 - FRAME.y0}" fill="none" stroke="#000" stroke-width="0.7"/>` +
    marks +
    parts.join('') +
    title +
    `</svg>`;
  return { svg, scale, scaleLabel: scaleLabel(scale) };
}
