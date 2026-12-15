import { describe, expect, it } from 'vitest';
import { autoConstraints, segmentLength, solveSketch, type SketchConstraint } from './constraints';

const quad = [
  { x: 0, y: 0 },
  { x: 4.1, y: 0.2 },
  { x: 3.9, y: 3.1 },
  { x: -0.1, y: 2.9 },
];

describe('sketch constraint solver', () => {
  it('squares up a sloppy quadrilateral with horizontal/vertical constraints', () => {
    const cs: SketchConstraint[] = [
      { type: 'horizontal', seg: 0 },
      { type: 'vertical', seg: 1 },
      { type: 'horizontal', seg: 2 },
      { type: 'vertical', seg: 3 },
    ];
    const r = solveSketch(quad, true, cs);
    expect(r.ok).toBe(true);
    const [a, b, c, d] = r.points;
    expect(b.y).toBeCloseTo(a.y, 9);
    expect(c.x).toBeCloseTo(b.x, 9);
    expect(d.y).toBeCloseTo(c.y, 9);
    expect(a.x).toBeCloseTo(d.x, 9);
    // minimal movement: still roughly 4 × 3
    expect(segmentLength(r.points, 0)).toBeGreaterThan(3.8);
    expect(r.dof).toBe(4); // two positions + width + height left
  });

  it('fully defines a rectangle with lengths and a fixed corner', () => {
    const cs: SketchConstraint[] = [
      { type: 'horizontal', seg: 0 },
      { type: 'vertical', seg: 1 },
      { type: 'horizontal', seg: 2 },
      { type: 'vertical', seg: 3 },
      { type: 'length', seg: 0, value: 5 },
      { type: 'length', seg: 1, value: 2 },
      { type: 'fix', point: 0, at: { x: 0, y: 0 } },
    ];
    const r = solveSketch(quad, true, cs);
    expect(r.ok).toBe(true);
    expect(r.dof).toBe(0);
    expect(r.points[2].x).toBeCloseTo(5, 8);
    expect(r.points[2].y).toBeCloseTo(2, 8);
  });

  it('keeps a dragged point where the user put it when possible', () => {
    const cs: SketchConstraint[] = [
      { type: 'horizontal', seg: 0 },
      { type: 'vertical', seg: 1 },
    ];
    const pts = [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 3 },
    ];
    // drag the middle point up: the neighbours follow to keep H and V
    const moved = pts.map((p, i) => (i === 1 ? { x: 5, y: 1 } : p));
    const r = solveSketch(moved, false, cs, [1]);
    expect(r.ok).toBe(true);
    expect(r.points[1]).toEqual({ x: 5, y: 1 });
    expect(r.points[0].y).toBeCloseTo(1, 9);
    expect(r.points[2].x).toBeCloseTo(5, 9);
  });

  it('solves parallel, perpendicular and equal-length relations', () => {
    const tri = [
      { x: 0, y: 0 },
      { x: 3, y: 0.3 },
      { x: 3.2, y: 2 },
      { x: 0.1, y: 2.4 },
    ];
    const cs: SketchConstraint[] = [
      { type: 'parallel', a: 0, b: 2 },
      { type: 'perpendicular', a: 0, b: 1 },
      { type: 'equal', a: 0, b: 1 },
    ];
    const r = solveSketch(tri, true, cs);
    expect(r.ok).toBe(true);
    expect(segmentLength(r.points, 0)).toBeCloseTo(segmentLength(r.points, 1), 8);
    const d = (s: number) => [r.points[(s + 1) % 4].x - r.points[s].x, r.points[(s + 1) % 4].y - r.points[s].y];
    const [a, b, c] = [d(0), d(1), d(2)];
    expect(a[0] * b[0] + a[1] * b[1]).toBeCloseTo(0, 8);
    expect(a[0] * c[1] - a[1] * c[0]).toBeCloseTo(0, 8);
  });

  it('reports conflicts instead of moving points', () => {
    const cs: SketchConstraint[] = [
      { type: 'horizontal', seg: 0 },
      { type: 'vertical', seg: 0 },
      { type: 'length', seg: 0, value: 2 },
    ];
    const pts = [
      { x: 0, y: 0 },
      { x: 2, y: 0 },
    ];
    const r = solveSketch(pts, false, cs);
    expect(r.ok).toBe(false);
    expect(r.points).toEqual(pts);
  });

  it('ignores constraints that point to segments that no longer exist', () => {
    const r = solveSketch(quad.slice(0, 3), false, [{ type: 'horizontal', seg: 5 }, { type: 'equal', a: 0, b: 0 }]);
    expect(r.ok).toBe(true);
    expect(r.points).toEqual(quad.slice(0, 3));
  });

  it('suggests horizontal and vertical constraints for nearly straight segments', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 4, y: 0.01 },
      { x: 4.02, y: 3 },
      { x: 1, y: 4 },
    ];
    expect(autoConstraints(pts, true)).toEqual([
      { type: 'horizontal', seg: 0 },
      { type: 'vertical', seg: 1 },
    ]);
    expect(autoConstraints(pts, true, [{ type: 'horizontal', seg: 0 }])).toEqual([{ type: 'vertical', seg: 1 }]);
  });
});
