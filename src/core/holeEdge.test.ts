import { describe, expect, it } from 'vitest';
import { holeEdge } from './holeEdge';
import type { HoleFeature } from './model';
import type { SolidShape } from './rebuild';

const box = { id: 'b', outline: [{ x: 0, y: 0 }, { x: 0.08, y: 0 }, { x: 0.08, y: 0.05 }, { x: 0, y: 0.05 }], y0: 0, y1: 0.02 } as unknown as SolidShape;
const hole = (x: number, z: number, o: Partial<HoleFeature> = {}): HoleFeature => ({ id: 'h', type: 'hole', name: 'Bohrung', target: 'b', point: { x, y: 0.02, z }, normal: { x: 0, y: 1, z: 0 }, kind: 'simple', diameter: 0.01, ...o });

describe('hole near the edge', () => {
  it('is fine in the middle', () => {
    const e = holeEdge(hole(0.04, 0.025), box)!;
    expect(e.wall).toBeCloseTo(0.02, 6);
    expect(e.fix).toBeNull();
  });
  it('says how much is left and moves it straight away from the edge', () => {
    const e = holeEdge(hole(0.007, 0.025), box)!;
    expect(e.wall).toBeCloseTo(0.002, 6);
    expect(e.min).toBeCloseTo(0.005, 6);
    expect(e.fix!.x).toBeCloseTo(0.01, 5);
    expect(e.fix!.z).toBeCloseTo(0.025, 6);
  });
  it('gets a hole that breaks out at a corner back in, clear of both edges', () => {
    const e = holeEdge(hole(0.079, 0.051), box)!;
    expect(e.wall).toBeLessThan(0);
    const again = holeEdge(hole(e.fix!.x, e.fix!.z), box)!;
    expect(again.wall).toBeGreaterThanOrEqual(again.min - 1e-6);
  });
  it('counts the head of a counterbore and works on the side of a box', () => {
    const e = holeEdge(hole(0.04, 0.05, { normal: { x: 0, y: 0, z: 1 }, point: { x: 0.04, y: 0.01, z: 0.05 }, diameter: 0.004, headDiameter: 0.012 }), box)!;
    expect(e.wall).toBeCloseTo(0.004, 6);
    expect(e.wall).toBeGreaterThan(e.min);
  });
  it('offers nothing when the face is too small', () => {
    expect(holeEdge(hole(0.02, 0.025, { diameter: 0.045 }), box)!.fix).toBeNull();
  });
});
