import { describe, expect, it } from 'vitest';
import { sideFace } from './femPick';

/** Box from (0,0,0) to (a,b,c) as 12 outward triangles. */
function box(a: number, b: number, c: number, x0 = 0): number[] {
  const p = (x: number, y: number, z: number) => [x0 + x * a, y * b, z * c];
  const quad = (q: number[][]) => [...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]];
  return [
    ...quad([p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1)]), // bottom (−y)
    ...quad([p(0, 1, 0), p(0, 1, 1), p(1, 1, 1), p(1, 1, 0)]), // top (+y)
    ...quad([p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), p(1, 0, 1)]), // +x
    ...quad([p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0)]), // −x
    ...quad([p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1)]), // +z
    ...quad([p(0, 0, 0), p(0, 1, 0), p(1, 1, 0), p(1, 0, 0)]), // −z
  ];
}

describe('sideFace', () => {
  it('finds the bottom and the top of a box with their areas', () => {
    const t = box(0.2, 0.1, 0.05);
    const bottom = sideFace(t, 'bottom')!;
    expect(bottom.area).toBeCloseTo(0.2 * 0.05, 6);
    expect(bottom.center[1]).toBeCloseTo(0, 6);
    expect(bottom.tris.length).toBe(18);
    const top = sideFace(t, 'top')!;
    expect(top.center[1]).toBeCloseTo(0.1, 6);
    expect(sideFace(t, '+x')!.area).toBeCloseTo(0.1 * 0.05, 6);
  });

  it('takes the soles of two feet but not a higher face', () => {
    // two feet side by side, one taller block on top of them would not change the bottom level
    const t = [...box(0.05, 0.02, 0.05), ...box(0.05, 0.02, 0.05, 0.2)];
    expect(sideFace(t, 'bottom')!.area).toBeCloseTo(2 * 0.05 * 0.05, 6);
    expect(sideFace([], 'top')).toBeNull();
  });
});
