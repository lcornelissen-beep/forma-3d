import type { SolidShape } from '../core/rebuild';
import type { Vec2 } from '../core/model';
import { dinK, flangeDir, flangeStraight, unfoldPoint, type SheetData } from '../core/sheetmetal';
import { esc } from './drawing';

const T = {
  de: { up: 'AUF', down: 'AB', blank: 'Zuschnitt', t: 'Blechdicke', k: 'K-Faktor', din: 'nach DIN 6935', holes: '{n} Ausschnitte konnten nicht abgewickelt werden (nicht auf einer Blechfläche)' },
  en: { up: 'UP', down: 'DOWN', blank: 'Blank', t: 'Thickness', k: 'K-factor', din: 'per DIN 6935', holes: '{n} cut-outs could not be unfolded (not on a sheet face)' },
};

const num = (v: number, lang: 'de' | 'en') => {
  const s = String(Math.round(v * 100) / 100);
  return lang === 'de' ? s.replace('.', ',') : s;
};

/** Holes and cut-outs in the flat blank (metres: x along the blank, y down from the sheet's top edge). */
export interface FlatFeatures {
  circles: { x: number; y: number; r: number }[];
  polys: Vec2[][];
  /** cuts from above or below: blank stretch s0…s1 between y0 and y1 (open to the edge they touch) */
  notches: { s0: number; s1: number; y0: number; y1: number }[];
  /** cut-outs that could not be placed (not on a straight or bent sheet face) */
  skipped: number;
  /** flange strips: piece range along the blank, top (y < 0) or bottom (y > height), depth and bend line */
  flanges: { s0: number; s1: number; edge: 'top' | 'bottom'; depth: number; bendAt: number; dir: 1 | -1 }[];
}

function pointInPoly(p: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Plan point of the middle line at blank position s (straight pieces exact, bend zones by their chord). */
function midAt(sh: SheetData, s: number): Vec2 {
  for (const p of sh.pieces) if (s >= p.s0 - 1e-9 && s <= p.s1 + 1e-9) {
    const f = (s - p.s0) / Math.max(1e-12, p.s1 - p.s0);
    return { x: p.a.x + (p.b.x - p.a.x) * f, y: p.a.y + (p.b.y - p.a.y) * f };
  }
  // in a bend zone: between the end of one piece and the start of the next
  const prev = [...sh.pieces].reverse().find((p) => p.s1 <= s);
  const next = sh.pieces.find((p) => p.s0 >= s);
  if (!prev || !next) return (prev ?? next ?? sh.pieces[0]).a;
  const f = (s - prev.s1) / Math.max(1e-12, next.s0 - prev.s1);
  return { x: prev.b.x + (next.a.x - prev.b.x) * f, y: prev.b.y + (next.a.y - prev.b.y) * f };
}

export function flatFeatures(solid: SolidShape): FlatFeatures {
  const sh = solid.sheet!;
  const out: FlatFeatures = { circles: [], polys: [], notches: [], skipped: 0, flanges: [] };
  const top = solid.y1;
  // standard holes on the sheet faces (axis horizontal, across the sheet)
  for (const h of solid.holes ?? []) {
    const u = h.normal.y;
    const at = Math.abs(u) < 0.2 ? unfoldPoint(sh, { x: h.point.x, y: h.point.z }) : null;
    if (!at || h.point.y < solid.y0 - 1e-6 || h.point.y > top + 1e-6) {
      out.skipped++;
      continue;
    }
    out.circles.push({ x: at.s, y: top - h.point.y, r: h.diameter / 2 });
  }
  // pockets sketched on a sheet face and pushed through
  for (const b of solid.booleans) {
    const side = b.tool.side;
    if (b.feature.op !== 'subtract' || !side) continue;
    if (side.tilt) {
      out.skipped++;
      continue;
    }
    const poly: Vec2[] = [];
    let ok = true;
    for (const p of side.points) {
      const plan = { x: side.origin.x + side.u.x * p.x, y: side.origin.y + side.u.y * p.x };
      const at = unfoldPoint(sh, plan);
      if (!at) {
        ok = false;
        break;
      }
      poly.push({ x: at.s, y: top - ((side.base ?? 0) + p.y) });
    }
    if (ok && poly.length >= 3) out.polys.push(poly);
    else out.skipped++;
  }
  // cuts from above (plan outlines): the stretches of the middle line inside the outline, over the cut's height
  const L = sh.flatLength;
  for (const c of solid.cuts) {
    const ya = Math.max(solid.y0, Math.min(c.y0, c.y1));
    const yb = Math.min(top, Math.max(c.y0, c.y1));
    if (yb - ya < 1e-6) continue;
    const inside = (s: number) => pointInPoly(midAt(sh, s), c.outline);
    const steps = Math.max(200, Math.ceil(L / 0.0005));
    let open: number | null = inside(0) ? 0 : null;
    let found = false;
    for (let i = 1; i <= steps; i++) {
      const s = (i / steps) * L;
      const inNow = inside(s);
      const wasIn = open !== null;
      if (inNow === wasIn && i < steps) continue;
      if (inNow !== wasIn) {
        // refine the crossing between the two samples
        let lo = ((i - 1) / steps) * L;
        let hi = s;
        for (let k = 0; k < 30; k++) {
          const m = (lo + hi) / 2;
          if (inside(m) === wasIn) lo = m;
          else hi = m;
        }
        const x = (lo + hi) / 2;
        if (wasIn) {
          out.notches.push({ s0: open!, s1: x, y0: top - yb, y1: top - ya });
          open = null;
          found = true;
        } else open = x;
      }
      if (i === steps && open !== null) {
        out.notches.push({ s0: open, s1: L, y0: top - yb, y1: top - ya });
        found = true;
      }
    }
    if (!found) out.skipped++;
  }
  // flanges: a strip beyond the top or bottom edge of their piece, bend line in the middle of the bend zone
  for (const fl of sh.flanges ?? []) {
    const p = sh.pieces[fl.piece];
    const straight = flangeStraight(sh, fl);
    if (!p || !(straight > 1e-6)) continue;
    const k = sh.k ?? dinK(sh.radius, sh.thickness);
    const allowance = (Math.PI / 2) * (sh.radius + k * sh.thickness);
    // UP like the main bends: toward the side away from the material
    const u = flangeDir(sh, p, fl, sh.mid.points);
    const len = Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y);
    const left = { x: -(p.b.y - p.a.y) / len, y: (p.b.x - p.a.x) / len };
    const away = (u.x * left.x + u.y * left.y) * (sh.flip ? -1 : 1) > 0;
    out.flanges.push({ s0: p.s0, s1: p.s1, edge: fl.edge, depth: allowance + straight, bendAt: allowance / 2, dir: away ? 1 : -1 });
  }
  return out;
}

/**
 * Flat pattern of a sheet-metal body at 1:1 (mm): the blank as a rectangle (flat length × height),
 * bend lines (thin dash-dot, ISO 128) with direction, angle and inner radius, and a note with size,
 * thickness and K-factor. As SVG; `sheetToDxf` turns it into a DXF for the laser.
 */
export function flatPatternSvg(solid: SolidShape, name: string, lang: 'de' | 'en'): string | null {
  const sh = solid.sheet;
  if (!sh) return null;
  const t = T[lang];
  const L = sh.flatLength * 1000;
  const H = (solid.y1 - solid.y0) * 1000;
  const ff = flatFeatures(solid);
  const upTop = Math.max(0, ...ff.flanges.filter((f) => f.edge === 'top').map((f) => f.depth * 1000));
  const downBottom = Math.max(0, ...ff.flanges.filter((f) => f.edge === 'bottom').map((f) => f.depth * 1000));
  const m = 20;
  const oy = m + upTop;
  const W = L + 2 * m;
  const Ht = upTop + H + downBottom + 2 * m + 22;
  const fs = Math.max(2.5, Math.min(5, H / 12));
  const out: string[] = [];
  const X = (v: number) => (m + v).toFixed(3).replace(/\.?0+$/, '');
  const Y = (v: number) => (oy + v).toFixed(3).replace(/\.?0+$/, '');
  // outline: the blank with the flange strips on its top and bottom edges
  // the edges run as steps: flange strips stand out, notches from the top or bottom edge cut in
  type Step = { s0: number; s1: number; off: number };
  const Hm = H / 1000;
  const overlaps = (a: { s0: number; s1: number }, b: { s0: number; s1: number }) => a.s0 < b.s1 - 1e-9 && b.s0 < a.s1 - 1e-9;
  const topSteps: Step[] = ff.flanges.filter((f) => f.edge === 'top').map((f) => ({ s0: f.s0, s1: f.s1, off: -f.depth }));
  const botSteps: Step[] = ff.flanges.filter((f) => f.edge === 'bottom').map((f) => ({ s0: f.s0, s1: f.s1, off: Hm + f.depth }));
  const inner: { s0: number; s1: number; y0: number; y1: number }[] = [];
  for (const n of ff.notches) {
    const atTop = n.y0 < 1e-9 && n.y1 < Hm - 1e-9 && n.s0 > 1e-9 && n.s1 < sh.flatLength - 1e-9;
    const atBot = n.y1 > Hm - 1e-9 && n.y0 > 1e-9 && n.s0 > 1e-9 && n.s1 < sh.flatLength - 1e-9;
    if (atTop && !topSteps.some((x) => overlaps(x, n))) topSteps.push({ s0: n.s0, s1: n.s1, off: n.y1 });
    else if (atBot && !botSteps.some((x) => overlaps(x, n))) botSteps.push({ s0: n.s0, s1: n.s1, off: n.y0 });
    else inner.push(n);
  }
  topSteps.sort((a, b) => a.s0 - b.s0);
  botSteps.sort((a, b) => b.s0 - a.s0);
  let d = `M ${X(0)} ${Y(0)}`;
  for (const f of topSteps) d += ` H ${X(f.s0 * 1000)} V ${Y(f.off * 1000)} H ${X(f.s1 * 1000)} V ${Y(0)}`;
  d += ` H ${X(L)} V ${Y(H)}`;
  for (const f of botSteps) d += ` H ${X(f.s1 * 1000)} V ${Y(f.off * 1000)} H ${X(f.s0 * 1000)} V ${Y(H)}`;
  d += ` H ${X(0)} Z`;
  const rect = (n: (typeof inner)[number]) => [{ x: n.s0, y: n.y0 }, { x: n.s1, y: n.y0 }, { x: n.s1, y: n.y1 }, { x: n.s0, y: n.y1 }];
  const cut = [...ff.circles.map((c) => `<circle cx="${X(c.x * 1000)}" cy="${Y(c.y * 1000)}" r="${(c.r * 1000).toFixed(3)}"/>`), ...[...ff.polys, ...inner.map(rect)].map((p) => `<path d="M ${p.map((q) => `${X(q.x * 1000)} ${Y(q.y * 1000)}`).join(' L ')} Z"/>`)];
  out.push(`<g class="visible" fill="none" stroke="#000" stroke-width="0.5"><path d="${d}"/>${cut.join('')}</g>`);
  for (const b of sh.bends) {
    const x = m + b.at * 1000;
    const label = `${b.dir > 0 ? t.up : t.down} ${Math.round((b.angle * 180) / Math.PI)}° R${num(sh.radius * 1000, lang)}`;
    out.push(`<g class="bend" fill="none" stroke="#000" stroke-width="0.25" stroke-dasharray="8 1.5 1 1.5"><path d="M ${x} ${oy - 3} V ${oy + H + 3}"/></g>`);
    out.push(`<text x="${x + fs * 0.4}" y="${oy + H / 2}" transform="rotate(-90 ${x + fs * 0.4} ${oy + H / 2})" text-anchor="middle" class="mid" font-size="${fs}" data-bend="${esc(label)}">${esc(label)}</text>`);
  }
  for (const f of ff.flanges) {
    const y = f.edge === 'top' ? oy - f.bendAt * 1000 : oy + H + f.bendAt * 1000;
    const label = `${f.dir > 0 ? t.up : t.down} 90° R${num(sh.radius * 1000, lang)}`;
    out.push(`<g class="bend" fill="none" stroke="#000" stroke-width="0.25" stroke-dasharray="8 1.5 1 1.5"><path d="M ${X(f.s0 * 1000 - 3)} ${y} H ${X(f.s1 * 1000 + 3)}"/></g>`);
    out.push(`<text x="${X(((f.s0 + f.s1) / 2) * 1000)}" y="${y - 1}" text-anchor="middle" class="mid" font-size="${Math.min(fs, 3.5)}" data-bend="${esc(label)}">${esc(label)}</text>`);
  }
  const kText = sh.k !== undefined ? num(sh.k, lang) : `${num(sh.bends[0]?.k ?? 0.5, lang)} (${t.din})`;
  const lines = [
    `${name} – ${t.blank} ${num(L, lang)} × ${num(upTop + H + downBottom, lang)} mm`,
    `${t.t} ${num(sh.thickness * 1000, lang)} mm · ${t.k} ${kText}`,
    ...(ff.skipped ? [t.holes.replace('{n}', String(ff.skipped))] : []),
  ];
  lines.forEach((l, i) => out.push(`<text x="${m}" y="${oy + H + downBottom + 10 + i * 6}" class="mid" font-size="4" data-note="flat">${esc(l)}</text>`));
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${Ht}mm" viewBox="0 0 ${W} ${Ht}" data-flat="${num(L, 'en')}x${num(H, 'en')}">` +
    `<style>text{font-family:"Helvetica Neue",Arial,sans-serif;fill:#000;stroke:none}.mid{font-size:4px}</style>` +
    `<rect width="${W}" height="${Ht}" fill="#fff"/>` +
    out.join('') +
    `</svg>`
  );
}
