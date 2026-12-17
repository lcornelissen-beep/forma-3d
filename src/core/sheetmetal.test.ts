import { describe, expect, it } from 'vitest';
import { dinK, sheetSection } from './sheetmetal';
import { expandPolyline, signedArea } from './sketch';
import { rebuild } from './rebuild';
import { emptyDocument, type FormaDocument } from './model';
import { flatFeatures, flatPatternSvg } from '../io/flatPattern';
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

describe('flat pattern with holes, cut-outs and flanges', () => {
  const t = 0.002;
  const base = (extra: FormaDocument['features'], sheet: Record<string, unknown> = {}): FormaDocument =>
    ({
      ...emptyDocument(),
      features: [
        { id: 'l', type: 'polyline', name: 'Linie', points: [{ x: 0, y: 0 }, { x: 0.1, y: 0 }], closed: false },
        { id: 's', type: 'pushpull', name: 'Blech 1', target: 'l', distance: 0.05, sheet: { thickness: t, radius: t, ...sheet } },
        ...extra,
      ],
    }) as FormaDocument;

  it('a hole on the sheet face lands at its place in the blank', () => {
    const res = rebuild(base([{ id: 'h', type: 'hole', name: 'B', target: 's', point: { x: 0.03, y: 0.025, z: 0 }, normal: { x: 0, y: 0, z: 1 }, kind: 'simple', diameter: 0.008 }]));
    expect(res.errors).toEqual([]);
    const s = res.solids[0];
    const ff = flatFeatures(s);
    expect(ff.skipped).toBe(0);
    expect(ff.circles).toHaveLength(1);
    expect(ff.circles[0].x).toBeCloseTo(0.03, 6);
    expect(ff.circles[0].y).toBeCloseTo(0.025, 6);
    expect(ff.circles[0].r).toBeCloseTo(0.004, 9);
    const svg = flatPatternSvg(s, 'Blech 1', 'de')!;
    expect(svg).toMatch(/<circle cx="50" cy="45" r="4/);
    expect(sheetToDxf(svg)).toContain('\nCIRCLE\n');
  });

  it('holes past a bend are shifted by the bend allowance, not by the outer length', () => {
    // L: 60 along x, then 40 up along +y; hole on the second leg 20 mm from the corner
    const doc = {
      ...emptyDocument(),
      features: [
        { id: 'l', type: 'polyline', name: 'Linie', points: [{ x: 0, y: 0 }, { x: 0.06, y: 0 }, { x: 0.06, y: 0.04 }], closed: false },
        { id: 's', type: 'pushpull', name: 'Blech 1', target: 'l', distance: 0.05, sheet: { thickness: t, radius: t, k: 0.5 } },
        { id: 'h', type: 'hole', name: 'B', target: 's', point: { x: 0.06, y: 0.025, z: 0.02 }, normal: { x: 1, y: 0, z: 0 }, kind: 'simple', diameter: 0.006 },
      ],
    } as FormaDocument;
    const s = rebuild(doc).solids[0];
    const ff = flatFeatures(s);
    expect(ff.circles).toHaveLength(1);
    const sh = s.sheet!;
    // the second piece starts after the bend zone; the hole sits 20 mm minus the corner set-back along it
    const p2 = sh.pieces[1];
    expect(ff.circles[0].x).toBeGreaterThan(sh.bends[0].at);
    expect(ff.circles[0].x - p2.s0).toBeCloseTo(Math.hypot(0.06 - p2.a.x, 0.02 - p2.a.y) - 0, 3);
  });

  it('a pocket sketched on the face and a notch cut from above are unfolded', () => {
    const square = [{ x: 0.065, y: 0.015 }, { x: 0.075, y: 0.015 }, { x: 0.075, y: 0.025 }, { x: 0.065, y: 0.025 }];
    const res = rebuild(
      base([
        { id: 'q', type: 'polyline', name: 'Q', points: square, closed: true, face: { origin: { x: 0, y: 0 }, u: { x: 1, y: 0 }, host: 's' } },
        { id: 'pq', type: 'pushpull', name: 'Ausschnitt', target: 'q', distance: -0.002 },
        { id: 'n', type: 'polyline', name: 'N', points: [{ x: 0.01, y: -0.01 }, { x: 0.02, y: -0.01 }, { x: 0.02, y: 0.01 }, { x: 0.01, y: 0.01 }], closed: true, elevation: 0.05 },
        { id: 'pn', type: 'pushpull', name: 'Kerbe', target: 'n', distance: -0.01 },
      ]),
    );
    expect(res.errors).toEqual([]);
    const s = res.solids[0];
    const ff = flatFeatures(s);
    expect(ff.skipped).toBe(0);
    expect(ff.polys).toHaveLength(1);
    expect(ff.notches).toHaveLength(1);
    const [pocket] = ff.polys;
    const [notch] = ff.notches;
    expect(Math.min(...pocket.map((p) => p.x))).toBeCloseTo(0.065, 6);
    expect(Math.max(...pocket.map((p) => p.y))).toBeCloseTo(0.05 - 0.015, 6);
    expect(notch.s0).toBeCloseTo(0.01, 5);
    expect(notch.s1).toBeCloseTo(0.02, 5);
    expect(notch.y0).toBeCloseTo(0, 6);
    expect(notch.y1).toBeCloseTo(0.01, 6);
    // the notch opens the top edge of the blank instead of being a closed box on it
    const svg = flatPatternSvg(s, 'Blech 1', 'de')!;
    expect(svg).toContain('M 20 20 H 30 V 30 H 40 V 20 H 120 V 70');
  });

  it('an edge flange adds a strip with its own bend line to the blank and a fused body', () => {
    const res = rebuild(base([], { flanges: [{ piece: 0, edge: 'top', length: 0.02 }, { piece: 0, edge: 'bottom', length: 0.015, flip: true }] }));
    expect(res.errors).toEqual([]);
    const s = res.solids[0];
    expect(s.booleans.filter((b) => b.feature.op === 'union')).toHaveLength(2);
    const ff = flatFeatures(s);
    const k = dinK(t, t);
    const allowance = (Math.PI / 2) * (t + k * t);
    expect(ff.flanges[0].depth).toBeCloseTo(allowance + 0.02 - 2 * t, 9);
    expect(ff.flanges[1].depth).toBeCloseTo(allowance + 0.015 - 2 * t, 9);
    const svg = flatPatternSvg(s, 'Blech 1', 'de')!;
    const labels = [...svg.matchAll(/data-bend="([^"]+)"/g)].map((m) => m[1]);
    expect(labels).toEqual(['AUF 90° R2', 'AB 90° R2']);
    // blank height: 50 + both strips
    const h = 50 + (ff.flanges[0].depth + ff.flanges[1].depth) * 1000;
    expect(svg).toContain(`× ${String(Math.round(h * 100) / 100).replace('.', ',')} mm`);
    // the flange stands off the outer face (away from the material) by default
    const top = s.booleans[0].tool;
    expect(top.y1).toBeCloseTo(0.05 + 2 * t, 9);
    expect(Math.max(...top.outline.map((p) => p.y))).toBeGreaterThan(0.015);
    // the flipped bottom flange goes to the material side
    expect(Math.min(...s.booleans[1].tool.outline.map((p) => p.y))).toBeLessThan(-0.01);
  });

  it('a flange too short for its bend is reported', () => {
    const res = rebuild(base([], { flanges: [{ piece: 0, edge: 'top', length: 0.003 }] }));
    expect(res.errors.map((e) => e.code)).toEqual(['sheet-flange']);
  });
});
