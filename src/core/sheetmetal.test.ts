import { describe, expect, it } from 'vitest';
import { dinK, sheetSection } from './sheetmetal';
import { expandPolyline, signedArea } from './sketch';
import { rebuild } from './rebuild';
import { emptyDocument, type FormaDocument } from './model';
import { flatPatternSvg } from '../io/flatPattern';
import { sheetToDxf } from '../io/sheetDxf';

describe('sheet metal', () => {
  it('K-factor after DIN 6935', () => {
    expect(dinK(2, 2)).toBeCloseTo(0.325, 3);
    expect(dinK(10, 2)).toBe(0.5);
    expect(dinK(1, 2)).toBeCloseTo((0.65 + 0.5 * Math.log10(0.5)) / 2, 6);
  });

  it('U-profile 100 × 40 mm, 2 mm sheet, R2: area and flat length', () => {
    const line = [{ x: 0, y: 0.04 }, { x: 0, y: 0 }, { x: 0.1, y: 0 }, { x: 0.1, y: 0.04 }];
    const t = 0.002;
    const r = 0.002;
    for (const flip of [false, true]) {
      const s = sheetSection(line, { thickness: t, radius: r, k: 0.5, flip })!;
      expect(s).not.toBeNull();
      expect(s.bends).toHaveLength(2);
      expect(s.bends[0].angle).toBeCloseTo(Math.PI / 2, 6);
      // area of the section = middle-line length × thickness
      const area = Math.abs(signedArea(expandPolyline(s.points, true, s.bulges)));
      expect(area / t).toBeCloseTo(s.flatLength, 3);
    }
    // K = 0.5: the flat blank is the middle line; material inside (flip) → middle line is shorter
    const inside = sheetSection(line, { thickness: t, radius: r, k: 0.5 })!;
    const outside = sheetSection(line, { thickness: t, radius: r, k: 0.5, flip: true })!;
    // the middle line is 2·t shorter (base) and 2 · t/2 shorter (flanges) on the inner side: 4·t in all
    expect(Math.abs(inside.flatLength - outside.flatLength)).toBeCloseTo(4 * t, 6);
    // DIN K < 0.5 gives a shorter blank than K = 0.5
    expect(sheetSection(line, { thickness: t, radius: r })!.flatLength).toBeLessThan(inside.flatLength);
    // bend lines in the middle of the bend zones, mirrored
    const [b1, b2] = inside.bends;
    expect(b1.at + b2.at).toBeCloseTo(inside.flatLength, 6);
    expect(b1.dir).toBe(b2.dir);
  });

  it('refuses pieces too short for their bends', () => {
    expect(sheetSection([{ x: 0, y: 0.002 }, { x: 0, y: 0 }, { x: 0.1, y: 0 }], { thickness: 0.002, radius: 0.004 })).toBeNull();
    expect(sheetSection([{ x: 0, y: 0 }, { x: 0.1, y: 0 }], { thickness: 0, radius: 0.002 })).toBeNull();
  });
});

describe('sheet-metal body and flat pattern', () => {
  const docWith = (points: { x: number; y: number }[], sheet = { thickness: 0.002, radius: 0.002 }): FormaDocument =>
    ({
      ...emptyDocument(),
      features: [
        { id: 'l', type: 'polyline', name: 'Linie', points, closed: false },
        { id: 's', type: 'pushpull', name: 'Blech 1', target: 'l', distance: 0.05, sheet },
      ],
    }) as FormaDocument;

  it('rebuilds an open Z line into a bent sheet with two bends and an exact profile', () => {
    const res = rebuild(docWith([{ x: 0, y: 0.03 }, { x: 0, y: 0 }, { x: 0.08, y: 0 }, { x: 0.08, y: -0.03 }]));
    expect(res.errors).toEqual([]);
    const s = res.solids.find((x) => x.id === 's')!;
    expect(s.sheet?.bends).toHaveLength(2);
    expect(s.sheet!.bends.map((b) => b.dir)).toEqual([s.sheet!.bends[0].dir, -s.sheet!.bends[0].dir]);
    expect(s.profile?.bulges.some((b) => Math.abs(b) > 0.1)).toBe(true);
    expect(s.y1 - s.y0).toBeCloseTo(0.05, 9);
  });

  it('reports a line that is too short for the bends', () => {
    const res = rebuild(docWith([{ x: 0, y: 0.003 }, { x: 0, y: 0 }, { x: 0.05, y: 0 }], { thickness: 0.002, radius: 0.004 }));
    expect(res.errors.map((e) => e.code)).toEqual(['sheet-geometry']);
  });

  it('writes the flat pattern with bend lines on the BEND layer and labels', () => {
    const s = rebuild(docWith([{ x: 0, y: 0.04 }, { x: 0, y: 0 }, { x: 0.1, y: 0 }, { x: 0.1, y: 0.04 }])).solids[0];
    const svg = flatPatternSvg(s, 'Blech 1', 'de')!;
    expect(svg).toContain('data-flat');
    const labels = [...svg.matchAll(/data-bend="([^"]+)"/g)].map((m) => m[1]);
    expect(labels).toEqual(['AUF 90° R2', 'AUF 90° R2']);
    const dxf = sheetToDxf(svg);
    expect(dxf).toContain('\nBEND\n');
    const bendLines = dxf.split('\n0\n').filter((e) => /^(LINE|POLYLINE)\n/.test(e) && /\n8\nBEND\n/.test(e));
    expect(bendLines.length).toBe(2);
    // blank length in the note: flat length in mm
    expect(svg).toContain(`Zuschnitt ${String(Math.round(s.sheet!.flatLength * 1e5) / 100).replace('.', ',')} × 50 mm`);
  });
});
