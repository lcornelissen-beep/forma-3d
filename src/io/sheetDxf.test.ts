import { describe, expect, it } from 'vitest';
import { dxfBytes, dxfText, pathPolylines, sheetToDxf } from './sheetDxf';

const svg =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 297"><defs><pattern id="h"><path d="M 0 0 L 9 9"/></pattern></defs>` +
  `<rect width="420" height="297" fill="#fff"/><rect x="20" y="10" width="390" height="277" fill="none"/>` +
  `<g transform="translate(100 50) scale(0.5)"><g class="hidden"><path d="M 0 0 L 0 -40"/></g><g class="visible"><path d="M 0 0 H 100 V 60 H 0 Z"/><path d="M 30 30 A 10 10 0 0 1 50 30 A 10 10 0 0 1 30 30"/></g>` +
  `<path class="hatch" d="M 0 0 L 5 5"/></g>` +
  `<g class="dimension"><path d="M 100 40 L 150 40"/><text x="125" y="38" text-anchor="middle" class="dim">100</text></g>` +
  `<text x="200" y="100" transform="rotate(-90 200 100)" class="mid">Ø8 &amp; mehr</text></svg>`;

describe('drawing sheet as DXF', () => {
  it('reads absolute and relative path commands and samples arcs on the circle', () => {
    const [p] = pathPolylines('M 0 0 h 10 v 5 l -10 0 z');
    expect(p.closed).toBe(true);
    expect(p.pts).toEqual([[0, 0], [10, 0], [10, 5], [0, 5]]);
    const [arc] = pathPolylines('M -5 0 A 5 5 0 0 1 5 0');
    for (const [x, y] of arc.pts) expect(Math.hypot(x, y)).toBeCloseTo(5, 6);
    expect(Math.min(...arc.pts.map((q) => q[1]))).toBeCloseTo(-5, 1);
  });

  it('writes layers with line types, places geometry in paper mm with y up, skips hatching and the white sheet', () => {
    const dxf = sheetToDxf(svg);
    expect(dxf.startsWith('0\nSECTION\n2\nHEADER')).toBe(true);
    expect(dxf.trimEnd().endsWith('EOF')).toBe(true);
    for (const l of ['VISIBLE', 'HIDDEN', 'CENTER', 'DIM', 'TEXT', 'FRAME']) expect(dxf).toContain(`\n2\n${l}\n`);
    expect(dxf).toMatch(/2\nHIDDEN\n70\n0\n62\n8\n6\nDASHED/);
    // hidden line: (100,50)→(100,30) on the sheet → y up: 247 → 267
    expect(dxf).toContain('LINE\n8\nHIDDEN\n10\n100\n20\n247\n11\n100\n21\n267');
    // the rectangle of the view: closed polyline, width 50
    expect(dxf).toMatch(/POLYLINE\n8\nVISIBLE\n66\n1\n10\n0\n20\n0\n70\n1/);
    expect(dxf).toContain('VERTEX\n8\nVISIBLE\n10\n150\n20\n247');
    // only the frame rect, not the white paper
    expect(dxf.match(/POLYLINE\n8\nFRAME/g)).toHaveLength(1);
    // no pattern / hatch geometry (would be (100,50)→(102.5,47.5))
    expect(dxf).not.toContain('102.5');
    expect(dxf).toContain('TEXT\n8\nDIM\n10\n125\n20\n259');
    expect(dxf).toContain('\n72\n1\n');
    expect(dxf).toContain('1\n%%c8 & mehr\n50\n90');
  });

  it('writes text for the 8-bit code page', () => {
    expect(dxfText('4× Ø8 H7 (+0,015/−0,01) 90° ±0,1 Prüfung')).toBe('4× %%c8 H7 (+0,015/-0,01) 90%%d %%p0,1 Prüfung');
    expect(dxfText('√')).toBe('\\U+221A');
    expect([...dxfBytes('ä×')]).toEqual([0xe4, 0xd7]);
  });
});

describe('Windows-1252 text', () => {
  it('keeps dashes, quotes and € as single bytes', () => {
    expect(dxfText('Halter – Blech „A“ 5 €')).toBe('Halter – Blech „A“ 5 €');
    expect([...dxfBytes('– € „')]).toEqual([0x96, 0x20, 0x80, 0x20, 0x84]);
    expect(dxfText('→')).toBe('\\U+2192');
  });
});
