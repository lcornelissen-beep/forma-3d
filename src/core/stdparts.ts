/**
 * Standard parts (metric, coarse thread): hex bolt ISO 4017, socket head cap screw ISO 4762,
 * hex nut ISO 4032 and plain washer ISO 7089, built from ordinary sketches and push/pulls so they
 * can be edited like any other body. Sizes in millimetres from the standards (nominal values).
 */
import type { Feature, Vec2 } from './model';

export type StdKind = 'bolt' | 'capscrew' | 'nut' | 'washer';
export const STD_KINDS: StdKind[] = ['bolt', 'capscrew', 'nut', 'washer'];

export interface StdSize {
  d: number;
  /** hex across flats (bolt head, nut) */
  s: number;
  /** bolt head height */
  k: number;
  /** nut height */
  m: number;
  /** cap screw head diameter and socket (across flats, depth) */
  dk: number;
  sk: number;
  tk: number;
  /** washer inner/outer diameter and thickness */
  d1: number;
  d2: number;
  h: number;
}

const row = (d: number, s: number, k: number, m: number, dk: number, sk: number, tk: number, d1: number, d2: number, h: number): StdSize => ({ d, s, k, m, dk, sk, tk, d1, d2, h });

export const STD_SIZES: Record<string, StdSize> = {
  M3: row(3, 5.5, 2, 2.4, 5.5, 2.5, 1.3, 3.2, 7, 0.5),
  M4: row(4, 7, 2.8, 3.2, 7, 3, 2, 4.3, 9, 0.8),
  M5: row(5, 8, 3.5, 4.7, 8.5, 4, 2.5, 5.3, 10, 1),
  M6: row(6, 10, 4, 5.2, 10, 5, 3, 6.4, 12, 1.6),
  M8: row(8, 13, 5.3, 6.8, 13, 6, 4, 8.4, 16, 1.6),
  M10: row(10, 16, 6.4, 8.4, 16, 8, 5, 10.5, 20, 2),
  M12: row(12, 18, 7.5, 10.8, 18, 10, 6, 13, 24, 2.5),
  M16: row(16, 24, 10, 14.8, 24, 14, 8, 17, 30, 3),
  M20: row(20, 30, 12.5, 18, 30, 17, 10, 21, 37, 3),
};

/** Common lengths (mm) per size: from about 2·d to 8·d. */
export function stdLengths(size: string): number[] {
  const d = STD_SIZES[size]?.d ?? 6;
  const all = [6, 8, 10, 12, 16, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90, 100, 120, 140, 160];
  return all.filter((l) => l >= 2 * d && l <= 8 * d);
}

export function defaultLength(size: string): number {
  const d = STD_SIZES[size]?.d ?? 6;
  const ls = stdLengths(size);
  return ls.find((l) => l >= 3 * d) ?? ls[ls.length - 1] ?? 3 * d;
}

/** Name as on a parts list, e.g. "Sechskantschraube ISO 4017 – M8 × 30". */
export function stdName(kind: StdKind, size: string, length: number, title: string): string {
  return kind === 'bolt' || kind === 'capscrew' ? `${title} – ${size} × ${length}` : `${title} – ${size}`;
}

function hexagon(c: Vec2, acrossFlats: number): Vec2[] {
  const r = acrossFlats / Math.sqrt(3); // corner radius
  return Array.from({ length: 6 }, (_, i) => ({ x: c.x + r * Math.cos((Math.PI / 3) * i), y: c.y + r * Math.sin((Math.PI / 3) * i) }));
}

/**
 * Features for one standard part standing upright at plan point `at` on height 0, and the id of the body.
 * `id(prefix)` makes new ids; `name` is the base name for the steps.
 */
export function stdFeatures(
  kind: StdKind,
  size: string,
  lengthMm: number,
  at: Vec2,
  id: (p: string) => string,
  name: string,
  labels = { head: 'Kopf', shank: 'Schaft', socket: 'Innensechskant', hole: 'Bohrung' },
): { features: Feature[]; body: string } {
  const z = STD_SIZES[size];
  if (!z) throw new Error(`unknown size ${size}`);
  const mm = (v: number) => v / 1000;
  const r4 = (v: number) => Math.round(v * 1e7) / 1e7;
  const pts = (p: Vec2[]) => p.map((q) => ({ x: r4(q.x), y: r4(q.y) }));
  const out: Feature[] = [];
  if (kind === 'bolt' || kind === 'capscrew') {
    const L = mm(lengthMm);
    const headH = mm(kind === 'bolt' ? z.k : z.d);
    const headSk = id('poly');
    const head = id('pushpull');
    if (kind === 'bolt') out.push({ id: headSk, type: 'polyline', name: `${name} ${labels.head}`, points: pts(hexagon(at, mm(z.s))), closed: true, elevation: L });
    else out.push({ id: headSk, type: 'circle', name: `${name} ${labels.head}`, cx: at.x, cy: at.y, r: mm(z.dk) / 2, elevation: L });
    out.push({ id: head, type: 'pushpull', name: `${name} ${labels.head}`, target: headSk, distance: headH, material: 'steel' });
    const shankSk = id('circle');
    const shank = id('pushpull');
    out.push({ id: shankSk, type: 'circle', name: `${name} ${labels.shank}`, cx: at.x, cy: at.y, r: mm(z.d) / 2 });
    out.push({ id: shank, type: 'pushpull', name: `${name} ${labels.shank}`, target: shankSk, distance: L, material: 'steel' });
    out.push({ id: id('boolean'), type: 'boolean', name: `${name}`, op: 'union', target: head, tool: shank });
    if (kind === 'capscrew') {
      const sockSk = id('poly');
      out.push({ id: sockSk, type: 'polyline', name: `${name} ${labels.socket}`, points: pts(hexagon(at, mm(z.sk))), closed: true, elevation: r4(L + headH) });
      out.push({ id: id('pushpull'), type: 'pushpull', name: `${name} ${labels.socket}`, target: sockSk, distance: -mm(z.tk) });
    }
    return { features: out, body: head };
  }
  if (kind === 'nut') {
    const sk = id('poly');
    const body = id('pushpull');
    out.push({ id: sk, type: 'polyline', name, points: pts(hexagon(at, mm(z.s))), closed: true });
    out.push({ id: body, type: 'pushpull', name, target: sk, distance: mm(z.m), material: 'steel' });
    const hole = id('circle');
    out.push({ id: hole, type: 'circle', name: `${name} ${labels.hole}`, cx: at.x, cy: at.y, r: mm(z.d) / 2, elevation: mm(z.m) });
    out.push({ id: id('pushpull'), type: 'pushpull', name: `${name} ${labels.hole}`, target: hole, distance: -mm(z.m) });
    return { features: out, body };
  }
  const sk = id('circle');
  const body = id('pushpull');
  out.push({ id: sk, type: 'circle', name, cx: at.x, cy: at.y, r: mm(z.d2) / 2 });
  out.push({ id: body, type: 'pushpull', name, target: sk, distance: mm(z.h), material: 'steel' });
  const hole = id('circle');
  out.push({ id: hole, type: 'circle', name: `${name} ${labels.hole}`, cx: at.x, cy: at.y, r: mm(z.d1) / 2, elevation: mm(z.h) });
  out.push({ id: id('pushpull'), type: 'pushpull', name: `${name} ${labels.hole}`, target: hole, distance: -mm(z.h) });
  return { features: out, body };
}
