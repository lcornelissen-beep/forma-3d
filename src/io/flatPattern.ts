import type { SolidShape } from '../core/rebuild';
import { esc } from './drawing';

const T = {
  de: { up: 'AUF', down: 'AB', blank: 'Zuschnitt', t: 'Blechdicke', k: 'K-Faktor', din: 'nach DIN 6935', holes: 'Bohrungen und Ausschnitte sind nicht abgewickelt' },
  en: { up: 'UP', down: 'DOWN', blank: 'Blank', t: 'Thickness', k: 'K-factor', din: 'per DIN 6935', holes: 'Holes and cut-outs are not unfolded' },
};

const num = (v: number, lang: 'de' | 'en') => {
  const s = String(Math.round(v * 100) / 100);
  return lang === 'de' ? s.replace('.', ',') : s;
};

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
  const m = 20;
  const W = L + 2 * m;
  const Ht = H + 2 * m + 22;
  const fs = Math.max(2.5, Math.min(5, H / 12));
  const out: string[] = [];
  out.push(`<g class="visible" fill="none" stroke="#000" stroke-width="0.5"><path d="M ${m} ${m} H ${m + L} V ${m + H} H ${m} Z"/></g>`);
  for (const b of sh.bends) {
    const x = m + b.at * 1000;
    const label = `${b.dir > 0 ? t.up : t.down} ${Math.round((b.angle * 180) / Math.PI)}° R${num(sh.radius * 1000, lang)}`;
    out.push(`<g class="bend" fill="none" stroke="#000" stroke-width="0.25" stroke-dasharray="8 1.5 1 1.5"><path d="M ${x} ${m - 3} V ${m + H + 3}"/></g>`);
    out.push(`<text x="${x + fs * 0.4}" y="${m + H / 2}" transform="rotate(-90 ${x + fs * 0.4} ${m + H / 2})" text-anchor="middle" class="mid" font-size="${fs}" data-bend="${esc(label)}">${esc(label)}</text>`);
  }
  const kText = sh.k !== undefined ? num(sh.k, lang) : `${num(sh.bends[0]?.k ?? 0.5, lang)} (${t.din})`;
  const lines = [
    `${name} – ${t.blank} ${num(L, lang)} × ${num(H, lang)} mm`,
    `${t.t} ${num(sh.thickness * 1000, lang)} mm · ${t.k} ${kText}`,
    ...(solid.cuts.length || solid.holes?.length ? [t.holes] : []),
  ];
  lines.forEach((l, i) => out.push(`<text x="${m}" y="${m + H + 10 + i * 6}" class="mid" font-size="4" data-note="flat">${esc(l)}</text>`));
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${Ht}mm" viewBox="0 0 ${W} ${Ht}" data-flat="${num(L, 'en')}x${num(H, 'en')}">` +
    `<style>text{font-family:"Helvetica Neue",Arial,sans-serif;fill:#000;stroke:none}.mid{font-size:4px}</style>` +
    `<rect width="${W}" height="${Ht}" fill="#fff"/>` +
    out.join('') +
    `</svg>`
  );
}
