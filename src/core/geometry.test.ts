import { describe, expect, it } from 'vitest';
import { closestParamOnAxis, snapTo } from './geometry';

describe('closestParamOnAxis', () => {
  it('finds the height under a horizontal ray', () => {
    // vertical axis through origin, ray at height 2 pointing along -x
    expect(closestParamOnAxis([0, 0, 0], [0, 1, 0], [5, 2, 0], [-1, 0, 0])).toBeCloseTo(2);
  });
  it('works for skewed rays', () => {
    expect(closestParamOnAxis([1, 0, 1], [0, 1, 0], [5, 3, 5], [-1, 0, -1])).toBeCloseTo(3);
  });
  it('returns null for parallel rays', () => {
    expect(closestParamOnAxis([0, 0, 0], [0, 1, 0], [1, 5, 0], [0, -1, 0])).toBeNull();
  });
});

describe('snapTo', () => {
  it('rounds to step', () => {
    expect(snapTo(1.234, 0.05)).toBeCloseTo(1.25);
    expect(snapTo(1.234, 0)).toBe(1.234);
  });
});
