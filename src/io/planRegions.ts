/**
 * Plan sheets hold several views (floor plan, sections, elevations, details, title block). This finds
 * the view titles, suggests the frame around the floor plan, and prepares what the AI gets to read a
 * plan: tiles of the frame as images, the texts with their positions in plan metres, and the wall
 * candidates from the vector lines.
 */
import type { DetectedWall, Seg } from './pdfplan';

/** Text on the page, upright PDF points (y up), with its font height. */
export interface PageText {
  str: string;
  x: number;
  y: number;
  h: number;
}

/** Rectangle in upright PDF points (y up). */
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export type ViewKind = 'plan' | 'section' | 'elevation' | 'detail';

export interface ViewTitle {
  kind: ViewKind;
  label: string;
  x: number;
  y: number;
}

const TITLE: [ViewKind, RegExp][] = [
  ['section', /^\s*(schnitt|section)\s+[A-Z0-9]{1,2}\s*[-–]\s*[A-Z0-9]{1,2}\b/i],
  ['elevation', /^\s*(ansicht|elevation)\b|\b(nord|süd|sued|ost|west)ansicht\b/i],
  ['detail', /^\s*detail\b/i],
  ['plan', /grundri(ss|ß)|\b(keller|erd|ober|dach|unter|staffel)geschoss\b|^\s*(KG|EG|OG|DG|[1-9]\.\s*OG)\s*$|floor plan|ground floor|first floor/i],
];

/**
 * View titles: texts that name a view and are written larger than most text on the sheet (titles under
 * the views; the same words in the title block or in notes are smaller). Duplicates are dropped.
 */
export function viewTitles(texts: PageText[]): ViewTitle[] {
  const hs = texts.map((t) => t.h).sort((a, b) => a - b);
  const median = hs.length ? hs[Math.floor(hs.length / 2)] : 0;
  const out: ViewTitle[] = [];
  for (const t of texts) {
    if (t.h < median * 1.6) continue;
    const hit = TITLE.find(([, re]) => re.test(t.str));
    if (!hit) continue;
    const label = t.str.trim().replace(/\s+/g, ' ');
    if (out.some((o) => o.label === label && Math.hypot(o.x - t.x, o.y - t.y) < t.h * 2)) continue;
    out.push({ kind: hit[0], label, x: t.x, y: t.y });
  }
  return out;
}

const segDist = (a: DetectedWall, b: DetectedWall) => {
  const pd = (p: { x: number; y: number }, s: DetectedWall) => {
    const dx = s.b.x - s.a.x;
    const dy = s.b.y - s.a.y;
    const l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((p.x - s.a.x) * dx + (p.y - s.a.y) * dy) / l2)) : 0;
    return Math.hypot(s.a.x + t * dx - p.x, s.a.y + t * dy - p.y);
  };
  return Math.min(pd(a.a, b), pd(a.b, b), pd(b.a, a), pd(b.b, a));
};

export interface WallCluster {
  walls: number[];
  /** total wall length (m) */
  length: number;
  /** box in the walls' coordinates (m) */
  box: { x0: number; y0: number; x1: number; y1: number };
}

/** Groups walls that come within `link` metres of each other: one group per drawn view. */
export function wallClusters(walls: DetectedWall[], link = 1): WallCluster[] {
  const parent = walls.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const boxes = walls.map((w) => ({ x0: Math.min(w.a.x, w.b.x) - link, x1: Math.max(w.a.x, w.b.x) + link, y0: Math.min(w.a.y, w.b.y) - link, y1: Math.max(w.a.y, w.b.y) + link }));
  for (let i = 0; i < walls.length; i++)
    for (let j = i + 1; j < walls.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      if (a.x1 < b.x0 + link || b.x1 < a.x0 + link || a.y1 < b.y0 + link || b.y1 < a.y0 + link) continue;
      if (segDist(walls[i], walls[j]) < link) parent[find(i)] = find(j);
    }
  const groups = new Map<number, number[]>();
  walls.forEach((_, i) => {
    const r = find(i);
    groups.set(r, [...(groups.get(r) ?? []), i]);
  });
  return [...groups.values()]
    .map((idx) => {
      const xs = idx.flatMap((i) => [walls[i].a.x, walls[i].b.x]);
      const ys = idx.flatMap((i) => [walls[i].a.y, walls[i].b.y]);
      return {
        walls: idx,
        length: idx.reduce((s, i) => s + Math.hypot(walls[i].b.x - walls[i].a.x, walls[i].b.y - walls[i].a.y), 0),
        box: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) },
      };
    })
    .sort((a, b) => b.length - a.length);
}

/**
 * Suggested frame around the floor plan, in PDF points: the view with the most wall length (floor
 * plans have far more walls than sections), with a margin for the dimension chains around it.
 * `walls` are in metres as made by toMeters (y = −points·mpp).
 */
export function suggestPlanRegion(walls: DetectedWall[], mpp: number, page: { width: number; height: number }): Rect | null {
  const cl = wallClusters(walls);
  if (!cl.length) return null;
  const main = cl[0].box;
  const m = Math.max(main.x1 - main.x0, main.y1 - main.y0) * 0.12;
  const r = { x0: main.x0 - m, x1: main.x1 + m, y0: main.y0 - m, y1: main.y1 + m };
  // pieces of the same view that the link distance did not reach (a stair hall, a balcony)
  for (const c of cl.slice(1)) {
    const b = c.box;
    if (b.x0 >= r.x0 && b.x1 <= r.x1 && b.y0 >= r.y0 && b.y1 <= r.y1) continue;
    const inside = Math.max(0, Math.min(b.x1, r.x1) - Math.max(b.x0, r.x0)) * Math.max(0, Math.min(b.y1, r.y1) - Math.max(b.y0, r.y0));
    const area = Math.max(1e-9, (b.x1 - b.x0) * (b.y1 - b.y0));
    if (inside / area > 0.6) {
      r.x0 = Math.min(r.x0, b.x0);
      r.x1 = Math.max(r.x1, b.x1);
      r.y0 = Math.min(r.y0, b.y0);
      r.y1 = Math.max(r.y1, b.y1);
    }
  }
  // metres (plan y down) → points (y up), kept on the page
  const clamp = (v: number, hi: number) => Math.max(0, Math.min(hi, v));
  return { x0: clamp(r.x0 / mpp, page.width), x1: clamp(r.x1 / mpp, page.width), y0: clamp(-r.y1 / mpp, page.height), y1: clamp(-r.y0 / mpp, page.height) };
}

export const normRect = (r: Rect): Rect => ({ x0: Math.min(r.x0, r.x1), x1: Math.max(r.x0, r.x1), y0: Math.min(r.y0, r.y1), y1: Math.max(r.y0, r.y1) });

const inside = (r: Rect, x: number, y: number) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;

/** Segments (PDF points) with both ends in the frame. */
export function segmentsIn(segs: Seg[], r: Rect): Seg[] {
  return segs.filter((s) => inside(r, s.a.x, s.a.y) && inside(r, s.b.x, s.b.y));
}

/** PDF point → plan metres with the origin at the frame's top left corner (x right, y down, as in FORMA's plan). */
export const planPoint = (r: Rect, mpp: number) => (x: number, y: number) => ({ x: (x - r.x0) * mpp, y: (r.y1 - y) * mpp });

/** Tiles of the frame that each fit in `maxPx` pixels at `pxPerPt`, at most `maxTiles` (the resolution drops instead). */
export function tiles(r: Rect, pxPerPt: number, maxPx = 1500, maxTiles = 6): { rects: Rect[]; pxPerPt: number; cols: number; rows: number } {
  const w = r.x1 - r.x0;
  const h = r.y1 - r.y0;
  let ppt = pxPerPt;
  for (;;) {
    const cols = Math.max(1, Math.ceil((w * ppt) / maxPx));
    const rows = Math.max(1, Math.ceil((h * ppt) / maxPx));
    if (cols * rows <= maxTiles || ppt < 0.3) {
      const rects: Rect[] = [];
      // from the top left, row by row (rows go down the page: y falls)
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) rects.push({ x0: r.x0 + (w * i) / cols, x1: r.x0 + (w * (i + 1)) / cols, y1: r.y1 - (h * j) / rows, y0: r.y1 - (h * (j + 1)) / rows });
      return { rects, pxPerPt: ppt, cols, rows };
    }
    ppt *= 0.85;
  }
}

const cm = (v: number) => (Math.round(v * 100) / 100).toFixed(2);

/** The texts in the frame as "x;y;text" lines in plan metres (dimension numbers, room names, notes). */
export function textsIn(texts: PageText[], r: Rect, mpp: number): string[] {
  const to = planPoint(r, mpp);
  // CAD programs often write the same text twice (layers, bold): once is enough
  return [
    ...new Set(
      texts
        .filter((t) => inside(r, t.x, t.y) && t.str.trim())
        .map((t) => {
          const p = to(t.x, t.y);
          return `${cm(p.x)};${cm(p.y)};${t.str.trim().replace(/\s+/g, ' ')}`;
        }),
    ),
  ];
}

/** Texts outside the frames (notes, roof build-up, title block), joined into lines by position. */
export function textLinesOutside(texts: PageText[], frames: Rect[], maxChars = 24000): string {
  const out = texts.filter((t) => t.str.trim() && !frames.some((r) => inside(r, t.x, t.y)));
  // reading order: by line (y down), then x
  out.sort((a, b) => Math.abs(b.y - a.y) > Math.max(a.h, b.h) * 0.5 ? b.y - a.y : a.x - b.x);
  const lines: string[] = [];
  let cur: PageText[] = [];
  const flush = () => {
    if (cur.length) lines.push(cur.map((t) => t.str.trim()).join(' '));
    cur = [];
  };
  for (const t of out) {
    const last = cur[cur.length - 1];
    if (last && (Math.abs(last.y - t.y) > Math.max(last.h, t.h) * 0.5 || t.x - last.x > last.h * 40)) flush();
    cur.push(t);
  }
  flush();
  const text = lines.join('\n');
  return text.length > maxChars ? text.slice(0, maxChars) + '\n…' : text;
}

/** Wall candidates from the vector lines, in plan metres of the frame. */
export function wallCandidates(walls: DetectedWall[], r: Rect, mpp: number): string[] {
  // walls are in toMeters coordinates (x = pt·mpp, y = −pt·mpp)
  const to = (p: { x: number; y: number }) => ({ x: p.x - r.x0 * mpp, y: p.y + r.y1 * mpp });
  return walls.map((w) => {
    const a = to(w.a);
    const b = to(w.b);
    return `${cm(a.x)},${cm(a.y)} → ${cm(b.x)},${cm(b.y)} t=${cm(w.thickness)}`;
  });
}
