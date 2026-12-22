import type { ProjectedView } from '../kernel/occ';
import type { BomRow } from '../core/bom';
import { hatchPattern, sectionFill } from './hatch';
import { deviationText, fitDeviations } from '../core/fits';
import type { GdtSym, SheetDim, SheetNote } from '../core/model';
import { pathPolylines } from './sheetDxf';

/** Axis of a round feature (hole, pocket, cylinder) for centerlines; world meters (x, y up, z = plan y). */
export interface DrawingAxis {
  center: [number, number, number];
  dir: 'x' | 'y' | 'z';
  r: number;
  /** extent along the axis (world coordinate along dir) */
  from: number;
  to: number;
  /** what the drawing writes at it (hole callout / diameter of a round body) */
  note?: AxisNote;
}

/** Callout of a round feature; sizes in mm. */
export interface AxisNote {
  d: number;
  fit?: import('../core/fits').Fit;
  /** blind depth */
  depth?: number;
  thread?: string;
  head?: { kind: 'countersink' | 'counterbore'; d: number; depth?: number; angle?: number };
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
  /** title block fields, general tolerance, surface, revisions */
  info?: import('../core/model').SheetInfo;
  /** multi-sheet drawing: this sheet's index (0 = first) and the number of sheets */
  page?: { index: number; of: number };
  /** tolerances set on the 3D model: frames, datums and surfaces placed on the views */
  pmi?: import('../core/pmi').PmiSheetNote[];
}

export interface SheetResult {
  svg: string;
  /** points to snap hand-set dimensions to: paper position and the point in its view (view mm) */
  snaps?: { view: SheetDim['view']; x: number; y: number; vx: number; vy: number }[];
  /** paper : model, e.g. 1/20 */
  scale: number;
  scaleLabel: string;
  /** hand-set dimensions whose edge or hole is gone (drawn red) */
  lostDims?: number;
}

const W = 420;
const H = 297;
const FRAME = { x0: 20, y0: 10, x1: 410, y1: 287 };
const TITLE = { w: 180, h: 44 };
const SCALES = [10, 5, 2, 1, 1 / 2, 1 / 5, 1 / 10, 1 / 20, 1 / 50, 1 / 100, 1 / 200, 1 / 500, 1 / 1000];

const L = {
  de: { section: 'Schnitt A-A', front: 'Vorderansicht', top: 'Draufsicht', left: 'Seitenansicht von links', iso: 'Isometrie', title: 'Benennung', scale: 'Maßstab', date: 'Datum', units: 'Maße in mm', sheet: 'Blatt {n}/{of}', made: 'Erstellt mit FORMA', projection: 'Projektionsmethode 1', skipped: '{n} geglättete Körper nicht dargestellt', pos: 'Pos.', qty: 'Menge', name: 'Benennung', material: 'Werkstoff', mass: 'Masse kg', number: 'Zeichnungsnummer', drawn: 'Gezeichnet', checked: 'Geprüft', tol: 'Allgemeintoleranz', surface: 'Oberfläche', change: 'Änderung', index: 'Index', by: 'Name', rev: 'Index' },
  en: { section: 'Section A-A', front: 'Front view', top: 'Top view', left: 'Left view', iso: 'Isometric', title: 'Title', scale: 'Scale', date: 'Date', units: 'Dimensions in mm', sheet: 'Sheet {n}/{of}', made: 'Made with FORMA', projection: 'First-angle projection', skipped: '{n} smoothed bodies not shown', pos: 'Item', qty: 'Qty', name: 'Name', material: 'Material', mass: 'Mass kg', number: 'Drawing number', drawn: 'Drawn', checked: 'Checked', tol: 'General tolerance', surface: 'Surface', change: 'Change', index: 'Rev.', by: 'Name', rev: 'Rev.' },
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

/** Tolerance values: up to three decimals, trailing zeros dropped (0,02 / 0,005). */
export function tolText(mm: number, lang: 'de' | 'en'): string {
  const s = String(Math.round(mm * 1000) / 1000);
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

const NOTE = {
  de: { deep: 'tief', cbore: 'Flachsenkung', csk: 'Senkung' },
  en: { deep: 'deep', cbore: "C'bore", csk: 'CSK' },
};

/** Callout text of a hole or round body, e.g. "Ø8 H7 (+0,015/0) × 10 tief", "M8", "Ø9 Flachsenkung Ø15 × 9 tief". */
export function noteText(n: AxisNote, lang: 'de' | 'en'): string {
  const w = NOTE[lang];
  const num = (v: number) => dimText(v, lang);
  let t = n.thread ? n.thread : `Ø${num(n.d)}`;
  if (n.fit && !n.thread) {
    const dev = fitDeviations(n.fit, n.d);
    t += ` ${n.fit}` + (dev ? ` (${deviationText(dev.upper, lang)}/${deviationText(dev.lower, lang)})` : '');
  }
  if (n.depth) t += ` × ${num(n.depth)} ${w.deep}`;
  if (n.head?.kind === 'counterbore') t += `, ${w.cbore} Ø${num(n.head.d)}${n.head.depth ? ` × ${num(n.head.depth)} ${w.deep}` : ''}`;
  if (n.head?.kind === 'countersink') t += `, ${w.csk} ${Math.round(n.head.angle ?? 90)}° Ø${num(n.head.d)}`;
  return t;
}

/**
 * Detail view (ISO 128-3 "Einzelheit"): the smallest hole seen end-on in the view, when it is drawn
 * smaller than 4 mm, gets a thin circle and the letter Z in the view, and the region is repeated
 * enlarged (standard scale) in the free room below, clipped to a circle, with its diameter.
 */
export function detailView(
  v: ProjectedView,
  axes: DrawingAxis[],
  s: number,
  ox: number,
  oy: number,
  room: { x0: number; x1: number; y0: number; y1: number },
  lang: 'de' | 'en',
): string {
  const map: Record<string, { p: (x: number, y: number, z: number) => [number, number]; eye: 'x' | 'y' | 'z' }> = {
    top: { p: (x, _y, z) => [x * 1000, z * 1000], eye: 'y' },
    front: { p: (x, y) => [x * 1000, -y * 1000], eye: 'z' },
  };
  const m = map[v.view];
  if (!m) return '';
  const seen = axes.filter((a) => a.dir === m.eye && a.note).sort((a, b) => a.r - b.r);
  const a = seen[0];
  if (!a || 2 * a.r * 1000 * s >= 4) return '';
  const [u, w] = m.p(...a.center);
  const rModel = a.r * 1000 * 2.4;
  const roomW = room.x1 - room.x0;
  const roomH = room.y1 - room.y0 - 10;
  if (roomW < 30 || roomH < 30) return '';
  const ds = [50, 20, 10, 5, 2].map((k) => k * s).find((d) => d <= 20 && 2 * rModel * d <= Math.min(roomW, roomH, 90) && d >= 2 * s);
  if (!ds) return '';
  const R = rModel * ds;
  const cx = (room.x0 + room.x1) / 2;
  const cy = room.y0 + R + 2;
  // marker in the view
  const px = ox + (u - v.box[0]) * s;
  const py = oy + (w - v.box[1]) * s;
  const rp = rModel * s;
  const label = `Z (${scaleLabel(ds)})`;
  const hidden = v.hidden.map((d) => `<path d="${d}"/>`).join('');
  const visible = v.visible.map((d) => `<path d="${d}"/>`).join('');
  const sw = (mm: number) => f(mm / ds);
  const tx = cx - u * ds;
  const ty = cy - w * ds;
  const cl = centerlines(v, [a], ds);
  const d = a.r * 1000 * 2 * ds;
  const dia = `Ø${dimText(a.r * 2000, lang)}`;
  // diameter dimension just below the hole, text under its line, inside the detail circle
  const dy = Math.min(cy + d / 2 + 2.5, cy + R - 6);
  return (
    `<g class="detail-mark" fill="none" stroke="#000" stroke-width="0.25"><circle cx="${f(px)}" cy="${f(py)}" r="${f(rp)}"/></g>` +
    `<text x="${f(px - rp * 0.75 - 1)}" y="${f(py + rp * 0.75 + 3.5)}" text-anchor="end" class="mid">Z</text>` +
    `<g class="detail" data-clip="${f(cx)} ${f(cy)} ${f(R)}">` +
    `<defs><clipPath id="detail-z"><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(R)}"/></clipPath></defs>` +
    `<g clip-path="url(#detail-z)"><g transform="translate(${f(tx)} ${f(ty)}) scale(${ds})" fill="none" stroke-linecap="round" stroke-linejoin="round">` +
    `<g stroke="#000" stroke-width="${sw(0.25)}" stroke-dasharray="${sw(3)} ${sw(1.5)}" class="hidden">${hidden}</g>` +
    `<g stroke="#000" stroke-width="${sw(0.5)}" class="visible">${visible}</g>` +
    `<g stroke="#000" stroke-width="${sw(0.25)}" stroke-dasharray="${sw(8)} ${sw(1.5)} ${sw(1)} ${sw(1.5)}" class="centerlines">${cl}</g>` +
    `</g></g></g>` +
    `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(R)}" fill="none" stroke="#000" stroke-width="0.25" class="detail-frame"/>` +
    `<g class="dimension" stroke="#000" stroke-width="0.25" fill="none"><path d="M ${f(cx - d / 2)} ${f(dy)} H ${f(cx + d / 2)}"/>` +
    `<path d="M ${f(cx - d / 2)} ${f(cy + 1)} V ${f(dy + 1.5)} M ${f(cx + d / 2)} ${f(cy + 1)} V ${f(dy + 1.5)}"/>` +
    arrowHead(cx - d / 2, dy, 1, 0) +
    arrowHead(cx + d / 2, dy, -1, 0) +
    `<text x="${f(cx)}" y="${f(dy + 4.2)}" text-anchor="middle" class="dim" stroke="none">${esc(dia)}</text></g>` +
    `<text x="${f(cx)}" y="${f(cy + R + 7)}" text-anchor="middle" class="label" data-detail="${esc(label)}">${esc(label)}</text>`
  );
}

/** Filled arrow head with its tip at (x, y), pointing against the unit direction (dx, dy). */
function arrowHead(x: number, y: number, dx: number, dy: number): string {
  const l = 2.5;
  const w = 0.8;
  return `<path d="M ${f(x)} ${f(y)} L ${f(x + dx * l - dy * w)} ${f(y + dy * l + dx * w)} L ${f(x + dx * l + dy * w)} ${f(y + dy * l - dx * w)} Z" fill="#000" stroke="none"/>`;
}

/** Where the hole dimensions of a view go: horizontal ones above it, vertical ones left or right. */
export interface NoteLayout {
  /** first offset above the view (negative, paper mm) */
  above: number;
  side: 'left' | 'right';
  /** vertical positions measured from the top or the bottom edge of the view */
  from: 'top' | 'bottom';
  /** paper boxes the callouts keep clear of (other views' texts) */
  avoid?: [number, number, number, number][];
}

/**
 * Hole callouts and hole positions for the round features seen end-on in a view: one leader per
 * kind of hole ("4× Ø8"), and baseline dimensions from the view's left and top/bottom edge to the
 * centres (each distinct position once). Paper mm.
 */
export function holeAnnotations(v: ProjectedView, axes: DrawingAxis[], s: number, ox: number, oy: number, layout: NoteLayout, lang: 'de' | 'en'): string {
  const map: Record<string, { p: (x: number, y: number, z: number) => [number, number]; eye: 'x' | 'y' | 'z' }> = {
    front: { p: (x, y) => [x * 1000, -y * 1000], eye: 'z' },
    section: { p: (x, y) => [x * 1000, -y * 1000], eye: 'z' },
    top: { p: (x, _y, z) => [x * 1000, z * 1000], eye: 'y' },
    left: { p: (_x, y, z) => [z * 1000, -y * 1000], eye: 'x' },
  };
  const m = map[v.view];
  if (!m) return '';
  const paper = (u: number, w: number): [number, number] => [ox + (u - v.box[0]) * s, oy + (w - v.box[1]) * s];
  const vw = v.box[2] - v.box[0];
  const vh = v.box[3] - v.box[1];
  const seen = axes.filter((a) => a.dir === m.eye && a.note).map((a) => ({ a, c: m.p(...a.center) }));
  // inside the view only (sections can cut some away)
  const inside = seen.filter(({ c }) => c[0] >= v.box[0] - 1e-3 && c[0] <= v.box[2] + 1e-3 && c[1] >= v.box[1] - 1e-3 && c[1] <= v.box[3] + 1e-3);
  if (!inside.length) return '';
  const out: string[] = [];
  // callouts, grouped by text; each leader goes where its text hits no hole, no other text and stays on the sheet
  const groups = new Map<string, { a: DrawingAxis; c: [number, number] }[]>();
  for (const it of inside) {
    const key = noteText(it.a.note!, lang);
    groups.set(key, [...(groups.get(key) ?? []), it]);
  }
  type Box = [number, number, number, number];
  const hit = (p: Box, q: Box) => p[0] < q[2] && q[0] < p[2] && p[1] < q[3] && q[1] < p[3];
  const holes: Box[] = inside.map(({ a, c }) => {
    const [px, py] = paper(...c);
    const r = a.r * 1000 * s + 0.5;
    return [px - r, py - r, px + r, py + r];
  });
  const view: Box = [ox, oy, ox + vw * s, oy + vh * s];
  const taken: Box[] = [...(layout.avoid ?? [])];
  // the running dimensions of this view: a strip above it and one at its side
  taken.push([ox - 3, oy + layout.above - 9, ox + vw * s, oy]);
  taken.push(layout.side === 'left' ? [ox - 18, oy - 3, ox, oy + vh * s] : [ox + vw * s, oy - 3, ox + vw * s + 18, oy + vh * s]);
  for (const [text, list] of groups) {
    const label = (list.length > 1 ? `${list.length}× ` : '') + text;
    const tw = label.length * 1.85;
    let best: { score: number; draw: string; box: Box } | null = null;
    for (const it of list) {
      const [px, py] = paper(...it.c);
      const rp = it.a.r * 1000 * s;
      for (const [dx, dy] of [[1, -1], [-1, -1], [1, 1], [-1, 1]]) {
        for (const len of [6, 10, 15, 21]) {
          const sx = px + dx * rp * Math.SQRT1_2;
          const sy = py + dy * rp * Math.SQRT1_2;
          const ex = sx + dx * len * Math.SQRT1_2;
          const ey = sy + dy * len * Math.SQRT1_2;
          const hx = ex + dx * (tw + 1.6);
          const box: Box = [Math.min(ex, hx), ey - 4.4, Math.max(ex, hx), ey + 0.3];
          let score = len * 0.05;
          for (const h of holes) if (hit(box, h)) score += 10;
          for (const tb of taken) if (hit(box, tb)) score += 12;
          if (box[0] < FRAME.x0 + 2 || box[2] > FRAME.x1 - 2 || box[1] < FRAME.y0 + 2 || box[3] > FRAME.y1 - TITLE.h - 2) score += 20;
          if (hit(box, view)) score += 0.5; // inside the part outline is fine, outside a bit nicer
          if (best && best.score <= score) continue;
          const draw =
            `<g class="callout"><path d="M ${f(sx)} ${f(sy)} L ${f(ex)} ${f(ey)} L ${f(hx)} ${f(ey)}" fill="none" stroke="#000" stroke-width="0.25"/>` +
            arrowHead(sx, sy, (ex - sx) / len, (ey - sy) / len) +
            `<text x="${f(dx > 0 ? ex + 0.8 : ex - 0.8)}" y="${f(ey - 1)}" text-anchor="${dx > 0 ? 'start' : 'end'}" class="dim" data-note="${esc(label)}">${esc(label)}</text></g>`;
          best = { score, draw, box };
        }
      }
    }
    if (best) {
      out.push(best.draw);
      taken.push(best.box);
    }
  }
  // positions as superimposed running dimensions (ISO 129-1): one line per direction, origin circle at the edge
  const placed = inside.filter(({ a }) => !(2 * a.r * 1000 >= Math.min(vw, vh) - 1e-3));
  const distinct = (vals: number[]) => vals.sort((a, b) => a - b).filter((x, i, arr) => i === 0 || Math.abs(x - arr[i - 1]) > 0.01);
  const us = distinct(placed.map(({ c }) => c[0] - v.box[0]).filter((d) => d > 0.01 && d < vw - 0.01));
  const ref = layout.from === 'top' ? v.box[1] : v.box[3];
  const ws = distinct(placed.map(({ c }) => Math.abs(c[1] - ref)).filter((d) => d > 0.01 && d < vh - 0.01));
  const dims: string[] = [];
  if (us.length) {
    const y = oy + layout.above;
    const xs = us.map((d) => ox + d * s);
    dims.push(`<path d="M ${f(ox)} ${f(oy - 1)} V ${f(y - 2)}"/>`, `<circle cx="${f(ox)}" cy="${f(y)}" r="0.9"/>`, `<path d="M ${f(ox + 0.9)} ${f(y)} H ${f(xs[xs.length - 1])}"/>`);
    us.forEach((d, i) => {
      const x = xs[i];
      dims.push(`<path d="M ${f(x)} ${f(oy - 1)} V ${f(y - 2)}"/>`, arrowHead(x, y, -1, 0));
      dims.push(`<text x="${f(x - 0.8)}" y="${f(y - 1.5)}" transform="rotate(-90 ${f(x - 0.8)} ${f(y - 1.5)})" class="dim" stroke="none">${esc(dimText(d, lang))}</text>`);
    });
  }
  if (ws.length) {
    const left = layout.side === 'left';
    const ex = left ? ox : ox + vw * s;
    const x = ex + (left ? -6 : 6);
    const yr = layout.from === 'top' ? oy : oy + vh * s;
    const sign = layout.from === 'top' ? 1 : -1;
    const ys = ws.map((d) => yr + sign * d * s);
    dims.push(`<path d="M ${f(ex + (left ? -1 : 1))} ${f(yr)} H ${f(x + (left ? -2 : 2))}"/>`, `<circle cx="${f(x)}" cy="${f(yr)}" r="0.9"/>`, `<path d="M ${f(x)} ${f(yr + sign * 0.9)} V ${f(ys[ys.length - 1])}"/>`);
    ws.forEach((d, i) => {
      const y = ys[i];
      dims.push(`<path d="M ${f(ex + (left ? -1 : 1))} ${f(y)} H ${f(x + (left ? -2 : 2))}"/>`, arrowHead(x, y, 0, -sign));
      dims.push(`<text x="${f(left ? x - 1.5 : x + 1.5)}" y="${f(y - 0.8)}" text-anchor="${left ? 'end' : 'start'}" class="dim" stroke="none">${esc(dimText(d, lang))}</text>`);
    });
  }
  if (dims.length) out.push(`<g class="dimension running" stroke="#000" stroke-width="0.25" fill="none">${dims.join('')}</g>`);
  return `<g class="hole-notes">${out.join('')}</g>`;
}

/**
 * Item balloons (ISO 6433) in the isometric view: a numbered circle per parts-list row, with a leader
 * to the middle of the part. Balloons stand in a column left or right of the view (the side the part
 * is on), sorted by height and at least 8 mm apart, so leaders do not cross.
 */
export function itemBalloons(v: ProjectedView, s: number, ox: number, oy: number, rows: BomRow[]): string {
  const R = 3.5;
  const paper = ([u, w]: [number, number]): [number, number] => [ox + (u - v.box[0]) * s, oy + (w - v.box[1]) * s];
  const w = (v.box[2] - v.box[0]) * s;
  const h = (v.box[3] - v.box[1]) * s;
  const midX = ox + w / 2;
  const items = rows.flatMap((r) => {
    const a = r.bodies.map((b) => v.anchors?.[b]).find((x): x is [number, number] => !!x);
    return a ? [{ pos: r.pos, at: paper(a) }] : [];
  });
  const out: string[] = [];
  for (const side of ['left', 'right'] as const) {
    const list = items.filter((it) => (side === 'left' ? it.at[0] < midX : it.at[0] >= midX)).sort((a, b) => a.at[1] - b.at[1]);
    if (!list.length) continue;
    const x = side === 'left' ? ox - 10 : ox + w + 10;
    // spread the heights: at least 2·R + 1 apart, kept inside the view's height where possible
    const ys = list.map((it) => it.at[1]);
    for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] + 2 * R + 1);
    const over = ys[ys.length - 1] - (oy + h);
    if (over > 0) for (let i = ys.length - 1; i >= 0; i--) ys[i] = Math.max(oy, ys[i] - over);
    for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] + 2 * R + 1);
    list.forEach((it, i) => {
      const [px, py] = it.at;
      const y = ys[i];
      const dx = px - x;
      const dy = py - y;
      const len = Math.hypot(dx, dy) || 1;
      const ex = x + (dx / len) * R;
      const ey = y + (dy / len) * R;
      out.push(
        `<g class="balloon" data-item="${it.pos}"><path d="M ${f(ex)} ${f(ey)} L ${f(px)} ${f(py)}" fill="none" stroke="#000" stroke-width="0.25"/>` +
          `<circle cx="${f(px)}" cy="${f(py)}" r="0.6" fill="#000"/>` +
          `<circle cx="${f(x)}" cy="${f(y)}" r="${R}" fill="#fff" stroke="#000" stroke-width="0.35"/>` +
          `<text x="${f(x)}" y="${f(y + 1.25)}" text-anchor="middle" class="mid">${it.pos}</text></g>`,
      );
    });
  }
  return out.join('');
}

/** ISO 1302 general surface texture symbol (material removal required) with the Ra value, followed by "(√)". */
function surfaceSymbol(x: number, y: number, text: string): string {
  const tick = (x0: number, y0: number, k: number) => `M ${f(x0)} ${f(y0 - 3 * k)} L ${f(x0 + 1.7 * k)} ${f(y0)} L ${f(x0 + 5 * k)} ${f(y0 - 7 * k)}`;
  return (
    `<g class="surface" data-ra="${esc(text)}"><path d="${tick(x, y, 1)} H ${f(x + 18)} M ${f(x)} ${f(y - 3)} H ${f(x + 3.4)}" fill="none" stroke="#000" stroke-width="0.35"/>` +
    `<text x="${f(x + 6)}" y="${f(y - 8)}" class="mid">${esc(text)}</text>` +
    `<text x="${f(x + 20)}" y="${f(y - 1)}" class="mid">(</text><path d="${tick(x + 22, y - 1, 0.55)}" fill="none" stroke="#000" stroke-width="0.3"/><text x="${f(x + 25.5)}" y="${f(y - 1)}" class="mid">)</text></g>`
  );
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

function circumcentre(a: [number, number], b: [number, number], c: [number, number]): [number, number] | null {
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
  if (Math.abs(d) < 1e-12) return null;
  const a2 = a[0] * a[0] + a[1] * a[1];
  const b2 = b[0] * b[0] + b[1] * b[1];
  const c2 = c[0] * c[0] + c[1] * c[1];
  return [(a2 * (b[1] - c[1]) + b2 * (c[1] - a[1]) + c2 * (a[1] - b[1])) / d, (a2 * (c[0] - b[0]) + b2 * (a[0] - c[0]) + c2 * (b[0] - a[0])) / d];
}

/**
 * Points of a view that dimensions snap to (view mm): ends of lines, corners where the outline turns,
 * and centres of circles.
 */
export function viewSnaps(v: ProjectedView): [number, number][] {
  const out: [number, number][] = [];
  const seen = new Set<string>();
  const add = (p: [number, number]) => {
    const k = `${Math.round(p[0] * 100)},${Math.round(p[1] * 100)}`;
    if (!seen.has(k)) {
      seen.add(k);
      out.push(p);
    }
  };
  for (const d of [...v.visible, ...v.hidden])
    for (const pl of pathPolylines(d)) {
      const pts = pl.pts;
      if (pts.length < 2) continue;
      // an arc or a circle (sampled): its centre, through the first, middle and last point
      if (pts.length >= 6) {
        const c = circumcentre(pts[0], pts[Math.floor(pts.length / 3)], pts[Math.floor((2 * pts.length) / 3)]);
        if (c) {
          const r = Math.hypot(pts[0][0] - c[0], pts[0][1] - c[1]);
          if (pts.every((p) => Math.abs(Math.hypot(p[0] - c[0], p[1] - c[1]) - r) < r * 0.01)) {
            add(c);
            add(pts[0]);
            add(pts[pts.length - 1]);
            continue;
          }
        }
      }
      if (!pl.closed) {
        add(pts[0]);
        add(pts[pts.length - 1]);
      }
      for (let i = pl.closed ? 0 : 1; i < (pl.closed ? pts.length : pts.length - 1); i++) {
        const p = pts[(i + pts.length - 1) % pts.length];
        const q = pts[i];
        const r = pts[(i + 1) % pts.length];
        const a1 = Math.atan2(q[1] - p[1], q[0] - p[0]);
        const a2 = Math.atan2(r[1] - q[1], r[0] - q[0]);
        let d = Math.abs(a2 - a1);
        if (d > Math.PI) d = 2 * Math.PI - d;
        if (d > (25 * Math.PI) / 180) add(q);
      }
    }
  return out;
}

/** ISO 1101 symbol drawn as lines in a 6 mm cell around (cx, cy). */
function gdtSymbol(sym: GdtSym, cx: number, cy: number): string {
  const c = (r: number) => `<circle cx="${f(cx)}" cy="${f(cy)}" r="${r}"/>`;
  const p = (d: string) => `<path d="${d}"/>`;
  const X = (d: number) => f(cx + d);
  const Y = (d: number) => f(cy + d);
  switch (sym) {
    case 'flatness': return p(`M ${X(-2.2)} ${Y(1)} L ${X(-1)} ${Y(-1)} L ${X(2.2)} ${Y(-1)} L ${X(1)} ${Y(1)} Z`);
    case 'straightness': return p(`M ${X(-2.2)} ${Y(0)} H ${X(2.2)}`);
    case 'circularity': return c(1.8);
    case 'cylindricity': return c(1.4) + p(`M ${X(-2.4)} ${Y(2)} L ${X(-0.6)} ${Y(-2)} M ${X(0.6)} ${Y(2)} L ${X(2.4)} ${Y(-2)}`);
    case 'parallelism': return p(`M ${X(-1.8)} ${Y(2)} L ${X(-0.6)} ${Y(-2)} M ${X(0.6)} ${Y(2)} L ${X(1.8)} ${Y(-2)}`);
    case 'perpendicularity': return p(`M ${X(-2.2)} ${Y(2)} H ${X(2.2)} M ${X(0)} ${Y(2)} V ${Y(-2.2)}`);
    case 'position': return c(1.4) + p(`M ${X(-2.3)} ${Y(0)} H ${X(2.3)} M ${X(0)} ${Y(-2.3)} V ${Y(2.3)}`);
    case 'concentricity': return c(0.9) + c(1.9);
    case 'runout': return p(`M ${X(-1.6)} ${Y(2.2)} L ${X(1.4)} ${Y(-1.8)}`) + `<path d="M ${X(1.9)} ${Y(-2.4)} L ${X(0.4)} ${Y(-1.9)} L ${X(1.4)} ${Y(-0.9)} Z" fill="#000"/>`;
  }
}

/** Tolerance frame (ISO 1101) with a leader to its point, or a datum feature symbol, on the sheet. */
export function sheetNote(n: SheetNote, v: ProjectedView, s: number, ox: number, oy: number, lang: 'de' | 'en', opt: { out?: [number, number]; lift?: number } = {}): string {
  const px = ox + (n.p[0] - v.box[0]) * s;
  const py = oy + (n.p[1] - v.box[1]) * s;
  if (n.kind === 'datum') {
    // filled triangle on the edge, a short stem away from the face, the letter in a square
    const [ux, uy] = opt.out ?? [0, -1];
    const [qx, qy] = [-uy, ux];
    const at = (a: number, b: number) => `${f(px + ux * a + qx * b)} ${f(py + uy * a + qy * b)}`;
    const bx = px + ux * 9;
    const by = py + uy * 9;
    const tri = `<path d="M ${at(0, -1.6)} L ${at(0, 1.6)} L ${at(2.6, 0)} Z" fill="#000"/>`;
    return `<g class="datum" data-datum="${esc(n.letter)}" stroke="#000" stroke-width="0.25" fill="none">${tri}<path d="M ${at(2.6, 0)} L ${at(6, 0)}"/><rect x="${f(bx - 3)}" y="${f(by - 3)}" width="6" height="6"/><text x="${f(bx)}" y="${f(by + 1.2)}" text-anchor="middle" class="mid" stroke="none" fill="#000">${esc(n.letter)}</text></g>`;
  }
  const value = (n.sym === 'position' || n.sym === 'concentricity' ? 'Ø' : '') + tolText(n.value, lang);
  const vw = Math.max(8, 2.5 + value.length * 1.7);
  const cells = [6, vw, ...(n.datum ? [6] : [])];
  const w = cells.reduce((a, b) => a + b, 0);
  // the frame sits beside the face, away from it (above by default), stacked when several share a point
  const [ux, uy] = opt.out ?? [0, -1];
  const lift = opt.lift ?? 0;
  const fx = ux < -0.5 ? px - 6 - w : px + 6;
  const fy = uy > 0.5 ? py + 8 + lift : py - 14 - lift;
  const out: string[] = [`<path d="M ${f(px)} ${f(py)} L ${f(ux < -0.5 ? fx + w : fx)} ${f(fy + 3)}"/>`, `<path d="M ${f(px)} ${f(py)} l 1.2 -2.6 l -2.4 0.6 z" fill="#000"/>`, `<rect x="${f(fx)}" y="${f(fy)}" width="${f(w)}" height="6"/>`];
  let x = fx;
  for (const cw of cells.slice(0, -1)) {
    x += cw;
    out.push(`<path d="M ${f(x)} ${f(fy)} V ${f(fy + 6)}"/>`);
  }
  out.push(gdtSymbol(n.sym, fx + 3, fy + 3));
  out.push(`<text x="${f(fx + 6 + vw / 2)}" y="${f(fy + 4.3)}" text-anchor="middle" class="mid" stroke="none" fill="#000">${esc(value)}</text>`);
  if (n.datum) out.push(`<text x="${f(fx + 6 + vw + 3)}" y="${f(fy + 4.3)}" text-anchor="middle" class="mid" stroke="none" fill="#000">${esc(n.datum)}</text>`);
  return `<g class="gdt" data-gdt="${n.sym}" stroke="#000" stroke-width="0.25" fill="none">${out.join('')}</g>`;
}

/** colour of dimensions that lost their edge (on the white sheet) */
const LOST = '#c62828';

/** Hand-set dimension on the sheet: view placement (origin, scale) turns view mm into paper mm. */
export function sheetDim(d: SheetDim, v: ProjectedView, s: number, ox: number, oy: number, lang: 'de' | 'en'): string {
  const P = (p: [number, number]) => [ox + (p[0] - v.box[0]) * s, oy + (p[1] - v.box[1]) * s] as const;
  let [x1, y1] = P(d.a);
  let [x2, y2] = P(d.b);
  if (d.dir === 'h') {
    if (x2 < x1) [x1, y1, x2, y2] = [x2, y2, x1, y1];
    const line = d.off < 0 ? Math.min(y1, y2) + d.off : Math.max(y1, y2) + d.off;
    return dimension(x1, y1, x2, y2, line - y1, dimText(Math.abs(d.b[0] - d.a[0]), lang), false).replace('class="dimension"', 'class="dimension manual"');
  }
  if (y2 < y1) [x1, y1, x2, y2] = [x2, y2, x1, y1];
  const line = d.off < 0 ? Math.min(x1, x2) + d.off : Math.max(x1, x2) + d.off;
  return dimension(x1, y1, x2, y2, line - x1, dimText(Math.abs(d.b[1] - d.a[1]), lang), true).replace('class="dimension"', 'class="dimension manual"');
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
  const avail = (gap: number) => FRAME.x1 - FRAME.x0 - 3 * gap;
  // the top view may reach down past the title block's top edge when it stays left of it
  const fitsH = (s: number, gap: number) => {
    const left = FRAME.x0 + gap + Math.max(0, (avail(gap) - ((col1 + lf.w) * s + gap) + gap) / 2) * 0.5;
    const bottom = left + col1 * s <= FRAME.x1 - TITLE.w - 6 ? FRAME.y1 - 12 : FRAME.y1 - TITLE.h - 12;
    return FRAME.y0 + gap + (row1 + tp.h) * s + gap <= bottom;
  };
  const fits = (s: number, gap: number) => (col1 + lf.w) * s <= avail(gap) && fitsH(s, gap);
  let GAP = 28; // space between the views and around them (mm on paper)
  let scale = SCALES.find((s) => fits(s, GAP)) ?? SCALES[SCALES.length - 1];
  // small parts: the next larger standard scale (ISO 5455) when the views fit with a little less space between them
  const larger = SCALES[SCALES.indexOf(scale) - 1];
  if (larger && fits(larger, 20)) {
    scale = larger;
    GAP = 20;
  }
  const availW = avail(GAP);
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
  // dimensions set by hand, and the points they can snap to
  const placed = { front: [front, fx, fyAligned], top: [top, tx, ty], left: [left, lx, ly] } as const;
  const onPage = (x: { sheet?: number }) => (x.sheet ?? 0) === (meta.page?.index ?? 0);
  let lostDims = 0;
  for (const d of (meta.info?.dims ?? []).filter(onPage)) {
    const [v, x, y] = placed[d.view];
    // an end that lies on nothing any more (its edge or hole is gone) makes the dimension wrong: show it
    // (a section shows less than the view the dimension was set in, so nothing is claimed there)
    const pts = v.view === 'section' ? [] : viewSnaps(v);
    const lost = pts.length > 0 && [d.a, d.b].some((p) => !pts.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.05));
    if (lost) lostDims++;
    const svg = sheetDim(d, v, scale, x, y, meta.lang);
    parts.push(lost ? `<g class="lost">${svg.replace(/#000/g, LOST)}</g>` : svg);
  }
  for (const n of (meta.info?.notes ?? []).filter(onPage)) {
    const [v, x, y] = placed[n.view];
    parts.push(sheetNote(n, v, scale, x, y, meta.lang));
  }
  // tolerances from the 3D model
  for (const n of meta.pmi ?? []) {
    const [v, x, y] = placed[n.view];
    if (n.kind === 'surface') {
      const px = x + (n.p[0] - v.box[0]) * scale;
      const py = y + (n.p[1] - v.box[1]) * scale;
      const ra = 'Ra ' + (meta.lang === 'de' ? String(n.ra).replace('.', ',') : String(n.ra));
      // ISO 21920-1 symbol standing on the face: tick with the bar, value above the bar
      parts.push(`<g class="pmi-surface" data-ra="${esc(ra)}" fill="none" stroke="#000" stroke-width="0.35"><path d="M ${f(px - 1.7)} ${f(py - 3)} L ${f(px)} ${f(py)} L ${f(px + 3.3)} ${f(py - 7)} H ${f(px + 14)} M ${f(px - 1.7)} ${f(py - 3)} H ${f(px + 1.7)}"/><text x="${f(px + 4)}" y="${f(py - 8)}" class="mid" stroke="none" fill="#000">${esc(ra)}</text></g>`);
    } else parts.push(sheetNote(n, v, scale, x, y, meta.lang, { out: n.out, lift: (n.kind === 'gdt' ? n.stack ?? 0 : 0) * 8 }).replace('<g class="', '<g data-pmi="1" class="'));
  }
  const snaps: NonNullable<SheetResult['snaps']> = [];
  for (const name of ['front', 'top', 'left'] as const) {
    const [v, x, y] = placed[name];
    for (const [vx, vy] of viewSnaps(v)) snaps.push({ view: name, x: x + (vx - v.box[0]) * scale, y: y + (vy - v.box[1]) * scale, vx, vy });
  }
  // model dimensions of holes and round bodies: callouts and positions where they are seen end-on
  const axes = meta.axes ?? [];
  if (axes.length) {
    // every view with its label below it; callouts of one view keep off the others
    const boxes = {
      top: [tx, ty, tx + tp.w * scale, ty + tp.h * scale + 9] as [number, number, number, number],
      front: [fx, fyAligned - 12, fx + fw, fyAligned + fh + 9] as [number, number, number, number],
      left: [lx, ly - 12, lx + lf.w * scale, ly + lf.h * scale + 9] as [number, number, number, number],
    };
    parts.push(holeAnnotations(top, axes, scale, tx, ty, { above: -6, side: 'left', from: 'top', avoid: [boxes.front, boxes.left] }, meta.lang));
    parts.push(holeAnnotations(front, axes, scale, fx, fyAligned, { above: -16, side: 'right', from: 'bottom', avoid: [boxes.top, boxes.left] }, meta.lang));
    parts.push(holeAnnotations(left, axes, scale, lx, ly, { above: -16, side: 'right', from: 'bottom', avoid: [boxes.top, boxes.front] }, meta.lang));
    // detail Z: the smallest hole of the top view enlarged below it, when it is tiny at the sheet scale
    const room = { x0: FRAME.x0 + 8, x1: Math.min(tx + Math.max(tp.w * scale, 90), FRAME.x1 - TITLE.w - 8, lx - 6), y0: ty + tp.h * scale + 12, y1: FRAME.y1 - 8 };
    const det = detailView(top, axes, scale, tx, ty, room, meta.lang);
    if (det) parts.push(det);
  }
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
  // revision table (index, change, date, name) above the parts list, newest at the bottom
  const info = meta.info ?? {};
  const revs = (info.revisions ?? []).slice(-8);
  const revH = revs.length ? (revs.length + 1) * rowH : 0;
  if (revs.length) {
    const bx = FRAME.x1 - TITLE.w;
    const by = FRAME.y1 - TITLE.h - bomH - revH - (bomH ? 2 : 0);
    const cols = [0, 14, 120, 150, TITLE.w];
    const cell = (i: number, y: number, text: string, cls = 'mid') => `<text x="${f(bx + cols[i] + 1.5)}" y="${f(y + 3.7)}" class="${cls}">${esc(text)}</text>`;
    const out: string[] = [`<g class="revisions"><rect x="${bx}" y="${f(by)}" width="${TITLE.w}" height="${f(revH)}" fill="none" stroke="#000" stroke-width="0.5"/>`];
    for (let i = 1; i <= revs.length; i++) out.push(`<path d="M ${bx} ${f(by + i * rowH)} H ${FRAME.x1}" stroke="#000" stroke-width="0.25"/>`);
    for (const c of cols.slice(1, -1)) out.push(`<path d="M ${bx + c} ${f(by)} V ${f(by + revH)}" stroke="#000" stroke-width="0.25"/>`);
    [t.index, t.change, t.date, t.by].forEach((h, i) => out.push(cell(i, by, h, 'small')));
    revs.forEach((r, k) => {
      const y = by + (k + 1) * rowH;
      [r.index, r.text, r.date, r.by ?? ''].forEach((v, i) => out.push(cell(i, y, i === 1 && v.length > 52 ? v.slice(0, 51) + '…' : v)));
    });
    out.push('</g>');
    parts.push(out.join(''));
  }
  const tableH = bomH + revH + (bomH && revH ? 2 : 0);
  // isometric view in the free corner above the title block, scaled to fit
  if (iso && size(iso).w > 0) {
    const is = size(iso);
    const ax0 = lx;
    const ax1 = FRAME.x1 - 8;
    const ay0 = ty + 4;
    const ay1 = FRAME.y1 - TITLE.h - tableH - 14;
    const room = { w: ax1 - ax0, h: ay1 - ay0 };
    if (room.w > 30 && room.h > 30) {
      // balloons need room on both sides of the view
      const balloons = bomRows.length > 0 && !!iso.anchors;
      const padX = balloons ? 26 : 0;
      const s = Math.min((room.w - padX) / is.w, room.h / is.h, scale * 1.5);
      const ix = ax0 + (room.w - is.w * s) / 2;
      const iy = ay0 + (room.h - is.h * s) / 2;
      parts.push(viewGroup(iso, s, ix, iy, t.iso));
      if (balloons) parts.push(itemBalloons(iso, s, ix, iy, bomRows));
    }
  }
  // frame, folding marks and title block (DIN EN ISO 7200)
  const tbx = FRAME.x1 - TITLE.w;
  const tby = FRAME.y1 - TITLE.h;
  const field = (x: number, y: number, label: string, value: string, cls = 'mid', id = '') =>
    `<text x="${f(x + 2)}" y="${f(y + 3.2)}" class="small">${esc(label)}</text>` + (value ? `<text x="${f(x + 2)}" y="${f(y + (cls === 'big' ? 10 : 8.6))}" class="${cls}"${id ? ` data-testid="${id}"` : ''}>${esc(value)}</text>` : '');
  const current = revs.length ? revs[revs.length - 1].index : '';
  const title =
    `<g class="titleblock" stroke="#000" fill="none">` +
    `<rect x="${tbx}" y="${tby}" width="${TITLE.w}" height="${TITLE.h}" stroke-width="0.5"/>` +
    `<path d="M ${tbx} ${tby + 13} H ${FRAME.x1} M ${tbx} ${tby + 24} H ${FRAME.x1} M ${tbx} ${tby + 35} H ${FRAME.x1}" stroke-width="0.25"/>` +
    `<path d="M ${tbx + 120} ${tby} V ${tby + 13} M ${tbx + 60} ${tby + 13} V ${tby + 24} M ${tbx + 100} ${tby + 13} V ${tby + 24} M ${tbx + 140} ${tby + 13} V ${tby + 24}` +
    ` M ${tbx + 45} ${tby + 24} V ${tby + 35} M ${tbx + 90} ${tby + 24} V ${tby + 35} M ${tbx + 120} ${tby + 24} V ${tby + 35} M ${tbx + 145} ${tby + 24} V ${FRAME.y1} M ${tbx + 60} ${tby + 35} V ${FRAME.y1} M ${tbx + 105} ${tby + 35} V ${FRAME.y1}" stroke-width="0.25"/>` +
    `</g>` +
    `<g class="titletext">` +
    `<text x="${tbx + 2}" y="${tby + 3.2}" class="small">${esc(t.title)}</text>` +
    `<text x="${tbx + 2}" y="${tby + 10.5}" class="big" data-testid="sheet-title">${esc(meta.title)}</text>` +
    field(tbx + 120, tby, t.number, info.number && meta.page && meta.page.of > 1 ? `${info.number}-${meta.page.index + 1}` : (info.number ?? ''), 'mid', 'sheet-number') +
    field(tbx, tby + 13, t.material, info.material ?? '') +
    field(tbx + 60, tby + 13, t.tol, info.tolerance ? `ISO 2768-${info.tolerance}` : '', 'mid', 'sheet-tolerance') +
    field(tbx + 100, tby + 13, t.surface, info.ra ? `Ra ${dimText(info.ra, meta.lang)}` : '') +
    `<text x="${tbx + 142}" y="${tby + 16.2}" class="small">${esc(t.scale)}</text>` +
    `<text x="${tbx + 142}" y="${tby + 21.6}" class="mid" data-scale="${esc(scaleLabel(scale))}">${esc(scaleLabel(scale))}</text>` +
    field(tbx, tby + 24, t.drawn, info.drawnBy ?? '') +
    field(tbx + 45, tby + 24, t.checked, info.checkedBy ?? '') +
    field(tbx + 90, tby + 24, t.date, meta.date) +
    field(tbx + 120, tby + 24, t.rev, current, 'mid', 'sheet-rev') +
    `<text x="${tbx + 147}" y="${tby + 30.5}" class="mid" data-testid="sheet-page">${esc(t.sheet.replace('{n}', String((meta.page?.index ?? 0) + 1)).replace('{of}', String(meta.page?.of ?? 1)))}</text>` +
    `<text x="${tbx + 2}" y="${tby + 40.5}" class="small">${esc(t.made)}</text>` +
    `<text x="${tbx + 62}" y="${tby + 40.5}" class="small">${esc(t.units)} · A3</text>` +
    `<text x="${tbx + 107}" y="${tby + 40.5}" class="small">${esc(t.projection)}</text>` +
    `</g>` +
    projectionSymbol(tbx + 151, tby + 34) +
    (info.ra ? surfaceSymbol(tbx - 34, FRAME.y1 - 14, `Ra ${dimText(info.ra, meta.lang)}`) : '');
  const marks = `<path d="M ${W / 2} 0 V 5 M ${W / 2} ${H} V ${H - 5} M 0 ${H / 2} H 5 M ${W} ${H / 2} H ${W - 5}" stroke="#000" stroke-width="0.5"/>`;
  const note = meta.skipped ? `<text x="${FRAME.x0 + 4}" y="${FRAME.y1 - 4}" class="small">${esc(t.skipped.replace('{n}', String(meta.skipped)))}</text>` : '';
  const svg =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}" data-scale="${esc(scaleLabel(scale))}">` +
    `<style>text{font-family:"Helvetica Neue",Arial,sans-serif;fill:#000;stroke:none}.label{font-size:3.5px}.dim{font-size:3.5px}.small{font-size:2.5px}.mid{font-size:3.5px}.big{font-size:5px;font-weight:600}.lost text{fill:${LOST}}</style>` +
    `<defs>${hatchPattern('hatch', scale)}</defs>` +
    `<rect width="${W}" height="${H}" fill="#fff"/>` +
    `<rect x="${FRAME.x0}" y="${FRAME.y0}" width="${FRAME.x1 - FRAME.x0}" height="${FRAME.y1 - FRAME.y0}" fill="none" stroke="#000" stroke-width="0.7"/>` +
    marks +
    parts.join('') +
    title +
    note +
    `</svg>`;
  return { svg, scale, scaleLabel: scaleLabel(scale), snaps, lostDims };
}
