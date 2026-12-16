import { describe, expect, it } from 'vitest';
import { massProps, measure } from './measure';

describe('measure', () => {
  it('distance and axis deltas between two points', () => {
    const r = measure({ p: [0, 0, 0], n: null }, { p: [0.03, 0.04, 0], n: null });
    expect(r.distance).toBeCloseTo(0.05);
    expect(r.dx).toBeCloseTo(0.03);
    expect(r.angle).toBeUndefined();
  });
  it('two opposite parallel faces give the wall thickness, even with an offset point', () => {
    const r = measure({ p: [0, 0.01, 0], n: [0, 1, 0] }, { p: [0.2, 0, 0.1], n: [0, -1, 0] });
    expect(r.angle).toBeCloseTo(180);
    expect(r.normalDistance).toBeCloseTo(0.01);
  });
  it('angle between two faces', () => {
    const r = measure({ p: [0, 0, 0], n: [0, 1, 0] }, { p: [1, 0, 0], n: [1, 1, 0] });
    expect(r.angle).toBeCloseTo(45);
    expect(r.normalDistance).toBeUndefined();
  });
  it('mass properties: OCC axes → world axes, density scales mass and inertia', () => {
    // box 4 (x) × 3 (plan y) × 2 (height) m: OCC extents x 4, y 3, z 2
    const V = 24;
    const occ = [(V * (3 * 3 + 2 * 2)) / 12, 0, 0, 0, (V * (4 * 4 + 2 * 2)) / 12, 0, 0, 0, (V * (4 * 4 + 3 * 3)) / 12];
    const m = massProps({ volume: V, area: 52, center: [2, -1.5, 1], inertia: occ }, 1000);
    expect(m.mass).toBe(24000);
    expect(m.center).toEqual([2, 1, 1.5]);
    // world y is up (OCC z): Iyy is about the vertical axis = OCC Izz
    expect(m.inertia!.yy).toBeCloseTo((24000 * 25) / 12);
    expect(m.inertia!.zz).toBeCloseTo((24000 * 20) / 12);
    expect(massProps({ volume: 1, area: 6, center: [0, 0, 0], inertia: occ }, null).mass).toBeNull();
  });
});
