import { describe, expect, it } from 'vitest';
import { guideAt, guidedSections, resampleClosed } from './loftGuide';
import { rebuild } from './rebuild';
import { emptyDocument, type FormaDocument } from './model';

const circle = (cx: number, cy: number, r: number, n = 64) => Array.from({ length: n }, (_, i) => ({ x: cx + r * Math.cos((i / n) * 2 * Math.PI), y: cy + r * Math.sin((i / n) * 2 * Math.PI) }));

describe('loft with a guide curve', () => {
  it('resamples by arc length and reads the guide by height', () => {
    const sq = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
    const r = resampleClosed(sq, 8);
    expect(r[2]).toEqual({ x: 1, y: 0 });
    expect(r[1].x).toBeCloseTo(0.5, 9);
    expect(guideAt([{ p: { x: 0, y: 0 }, h: 0 }, { p: { x: 2, y: 0 }, h: 1 }], 0.25)).toEqual({ x: 0.5, y: 0 });
  });

  it('a bulging guide widens the middle sections of a cylinder-like loft; the ends stay the profiles', () => {
    // two Ø40 circles 100 apart, a guide out to r = 30 at half height
    const guide = [{ p: { x: 0.02, y: 0 }, h: 0 }, { p: { x: 0.03, y: 0 }, h: 0.05 }, { p: { x: 0.02, y: 0 }, h: 0.1 }];
    const g = guidedSections(circle(0, 0, 0.02), 0, circle(0, 0, 0.02), 0.1, guide)!;
    expect(g.smooth).toBe(true);
    expect(g.sections).toHaveLength(11);
    const rad = (k: number) => Math.max(...g.sections[k].pts.map((p) => Math.hypot(p.x, p.y)));
    expect(rad(0)).toBeCloseTo(0.02, 4);
    expect(rad(10)).toBeCloseTo(0.02, 4);
    expect(rad(5)).toBeCloseTo(0.03, 3);
    expect(rad(2)).toBeGreaterThan(0.022);
  });

  it('square to square keeps the corners; different corner counts are refused', () => {
    const sq = (s: number) => [{ x: -s, y: -s }, { x: s, y: -s }, { x: s, y: s }, { x: -s, y: s }];
    const guide = [{ p: { x: 0.02, y: 0 }, h: 0 }, { p: { x: 0.01, y: 0 }, h: 0.1 }];
    const g = guidedSections(sq(0.02), 0, sq(0.01), 0.1, guide)!;
    expect(g.smooth).toBe(false);
    expect(g.sections[5].pts).toHaveLength(4);
    const tri = [{ x: 0, y: 0 }, { x: 0.02, y: 0 }, { x: 0.01, y: 0.02 }];
    expect(guidedSections(sq(0.02), 0, tri, 0.1, guide)).toBeNull();
    // a guide that does not reach the upper profile is refused
    expect(guidedSections(sq(0.02), 0, sq(0.01), 0.1, [{ p: { x: 0.02, y: 0 }, h: 0 }, { p: { x: 0.02, y: 0 }, h: 0.05 }])).toBeNull();
  });

  it('rebuild: a guide drawn on a vertical plane shapes the loft; a bad guide is reported', () => {
    const doc = (guidePts: { x: number; y: number }[]) =>
      ({
        ...emptyDocument(),
        features: [
          { id: 'a', type: 'circle', name: 'Kreis 1', cx: 0, cy: 0, r: 0.02 },
          { id: 'b', type: 'circle', name: 'Kreis 2', cx: 0, cy: 0, r: 0.02, elevation: 0.1 },
          { id: 'g', type: 'polyline', name: 'Führung', points: guidePts, closed: false, face: { origin: { x: 0, y: 0 }, u: { x: 1, y: 0 } } },
          { id: 'l', type: 'loft', name: 'Loft 1', target: 'a', tool: 'b', guide: 'g' },
        ],
      }) as FormaDocument;
    const res = rebuild(doc([{ x: 0.02, y: 0 }, { x: 0.035, y: 0.05 }, { x: 0.02, y: 0.1 }]));
    expect(res.errors).toEqual([]);
    const s = res.solids.find((x) => x.id === 'l')!;
    expect(s.loft?.guided?.sections).toHaveLength(11);
    expect(Math.max(...s.outline.map((p) => Math.hypot(p.x, p.y)))).toBeCloseTo(0.035, 3);
    const bad = rebuild(doc([{ x: 0.02, y: 0 }, { x: 0.03, y: 0.04 }]));
    expect(bad.errors.map((e) => e.code)).toEqual(['loft-guide']);
  });
});
