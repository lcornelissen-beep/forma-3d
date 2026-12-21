import { describe, expect, it } from 'vitest';
import { applyTool } from '../ai/assistant';
import { emptyDocument, type HoleFeature } from './model';
import { rebuild } from './rebuild';
import { buildTurnedPart, chamferCorner, stepProfile, type TurnedPartSpec } from './turnedPart';

/** Flange housing plate as on a typical drawing: hub Ø100/Ø120, flange Ø300, ring Ø237, boss Ø160. */
export const FLANGE: TurnedPartSpec = {
  name: 'Flanschplatte',
  material: 'stainless',
  outer: [[100, 35], [120, 25], [300, 15], [237, 8], [160, 17]],
  bore: [[75, 30], [60, 40], [112, 30]],
  chamfers: [[100, 0, 1.5], [120, 35, 1.5], [160, 100, 1], [300, 75, 1], [300, 60, 1], [75, 0, 1], [112, 100, 1]],
  holes: [
    { d: 12.5, pcd: 270, count: 12, from: 'top' },
    { thread: 'M10', depth: 25, pcd: 136, count: 6, from: 'top' },
    { d: 22, pcd: 190, count: 4, from: 'top' },
    { thread: 'M4', depth: 12, pcd: 34, count: 6, start_deg: 90, around: { pcd: 190, count: 4 }, from: 'bottom' },
  ],
};

describe('turned part', () => {
  it('builds the stepped profile bottom to top, with the bore inside', () => {
    const p = stepProfile([[100, 10], [200, 5]], [[40, 15]]);
    expect(p).toEqual([[20, 15], [20, 0], [50, 0], [50, 10], [100, 10], [100, 15]]);
    const c = chamferCorner(p, 50, 0, 2)!;
    expect(c).toContainEqual([48, 0]);
    expect(c).toContainEqual([50, 2]);
  });

  it('places every hole of the flange on its face, pointing into the material', () => {
    const r = buildTurnedPart(FLANGE, ((n = 0) => (p: string) => `${p}${++n}`)());
    expect(r.error).toBeUndefined();
    const holes = r.features.filter((f): f is HoleFeature => f.type === 'hole');
    expect(holes).toHaveLength(12 + 6 + 4 + 24);
    const by = (s: string) => holes.filter((h) => h.name.startsWith(s));
    // 12 × Ø12.5 through the flange (top face of the flange at 75 mm), on Ø270
    for (const h of by('Bohrung Ø12.5')) {
      expect(h.point.y).toBeCloseTo(0.075, 6);
      expect(Math.hypot(h.point.x, h.point.z)).toBeCloseTo(0.135, 4);
      expect(h.depth).toBeUndefined();
    }
    // 6 × M10 into the boss top (100 mm), tap drill 8.5, on Ø136, first one at 0° (+x)
    const m10 = by('Gewinde M10');
    expect(m10).toHaveLength(6);
    expect(m10[0].point).toEqual({ x: 0.068, y: 0.1, z: 0 });
    expect(m10[0].diameter).toBeCloseTo(0.0085, 6);
    // 4 groups of 6 × M4 from the hub side (flange underside at 60 mm, drilling up)
    const m4 = by('Gewinde M4');
    expect(m4).toHaveLength(24);
    for (const h of m4) {
      expect(h.point.y).toBeCloseTo(0.06, 6);
      expect(h.normal).toEqual({ x: 0, y: -1, z: 0 });
    }
    // first group at 0°: centre (0.095, 0), first M4 at 90° of the small circle = −z
    expect(m4[0].point.x).toBeCloseTo(0.095, 6);
    expect(m4[0].point.z).toBeCloseTo(-0.017, 6);
    const doc = { ...emptyDocument(), features: r.features };
    expect(rebuild(doc).errors).toEqual([]);
  });

  it('refuses holes that would miss the part and bores wider than the part', () => {
    expect(buildTurnedPart({ ...FLANGE, holes: [{ d: 10, pcd: 320, count: 4 }] }).error).toMatch(/no material/);
    expect(buildTurnedPart({ ...FLANGE, bore: [[130, 40]] }).error).toMatch(/not smaller/);
  });

  it('comes in through add_features and reports what it made', () => {
    const out = applyTool(emptyDocument(), 'add_features', { features: [{ type: 'turned_part', ...FLANGE }] });
    expect(out.isError).toBe(false);
    expect(out.result).toContain('12× Bohrung Ø12.5');
    expect(out.result).toContain('24× Gewinde M4 4 groups on Ø190');
    expect(out.result).toContain('without new errors');
  });

  it('flags a hole that cuts nothing (the classic wrong-axis mistake)', () => {
    const r = buildTurnedPart({ ...FLANGE, holes: [] });
    const body = r.features.find((f) => f.type === 'revolve')!.id;
    const out = applyTool({ ...emptyDocument(), features: r.features }, 'add_features', {
      features: [{ type: 'hole', name: 'daneben', target: body, point: { x: 0.135, y: 0.075, z: 0.2 }, normal: { x: 0, y: 1, z: 0 }, kind: 'simple', diameter: 0.0125 }],
    });
    expect(out.result).toContain('hole-miss');
  });
});
