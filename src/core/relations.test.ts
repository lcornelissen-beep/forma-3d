import { describe, expect, it } from 'vitest';
import { constraintValid, segmentAngle, segmentRadius, solveSketch, type SketchConstraint } from './constraints';
import { endTangent } from './sketch';

const sq = [
  { x: 0, y: 0 },
  { x: 2, y: 0.1 },
  { x: 2.1, y: 1 },
  { x: -0.1, y: 1.1 },
];

const solve = (pts: { x: number; y: number }[], closed: boolean, cs: SketchConstraint[], bulges: number[] = []) => {
  const r = solveSketch(pts, closed, cs, [], bulges);
  expect(r.ok).toBe(true);
  return r.points;
};

describe('sketch relations (phase 10e)', () => {
  it('angle: segment 1 turns 60° against segment 0', () => {
    const p = solve(sq, true, [{ type: 'horizontal', seg: 0 }, { type: 'angle', a: 0, b: 1, value: Math.PI / 3 }]);
    expect(segmentAngle(p, 0, 1)).toBeCloseTo(Math.PI / 3, 6);
    expect(p[1].y - p[0].y).toBeCloseTo(0, 7);
  });

  it('midpoint: a point sits in the middle of a segment', () => {
    const pts = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 1, y: 2 }, { x: 1.3, y: 0.4 }];
    const p = solve(pts, false, [{ type: 'midpoint', point: 3, seg: 0 }]);
    expect(p[3].x).toBeCloseTo((p[0].x + p[1].x) / 2, 7);
    expect(p[3].y).toBeCloseTo((p[0].y + p[1].y) / 2, 7);
  });

  it('on line: a point lies on the extended line of a segment', () => {
    const pts = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 3, y: 0.3 }];
    const p = solve(pts, false, [{ type: 'onLine', point: 2, seg: 0 }]);
    const cross = (p[1].x - p[0].x) * (p[2].y - p[0].y) - (p[1].y - p[0].y) * (p[2].x - p[0].x);
    expect(cross).toBeCloseTo(0, 7);
  });

  it('coincident: two points meet', () => {
    const pts = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0.05, y: 0.04 }];
    const p = solve(pts, false, [{ type: 'coincident', p: 0, q: 3 }]);
    expect(Math.hypot(p[0].x - p[3].x, p[0].y - p[3].y)).toBeLessThan(1e-7);
  });

  it('symmetric: two points mirror about the axis segment', () => {
    // axis: segment 0 from (0,-1) to (0,1); points 2 and 3 should mirror
    const pts = [{ x: 0, y: -1 }, { x: 0, y: 1 }, { x: 1, y: 0.5 }, { x: -0.8, y: 0.3 }];
    const p = solve(pts, false, [{ type: 'fix', point: 0, at: pts[0] }, { type: 'vertical', seg: 0 }, { type: 'symmetric', p: 2, q: 3, seg: 0 }]);
    expect(p[2].x + p[3].x).toBeCloseTo(0, 7);
    expect(p[2].y).toBeCloseTo(p[3].y, 7);
  });

  it('radius: an arc segment gets the wanted radius, its bulge stays', () => {
    const pts = [{ x: 0, y: 0 }, { x: 2, y: 0 }];
    const bulges = [1];
    expect(segmentRadius(pts, bulges, 0)).toBeCloseTo(1, 9);
    const p = solve(pts, false, [{ type: 'fix', point: 0, at: pts[0] }, { type: 'horizontal', seg: 0 }, { type: 'radius', seg: 0, value: 0.25 }], bulges);
    expect(segmentRadius(p, bulges, 0)).toBeCloseTo(0.25, 7);
  });

  it('tangent: the line after an arc continues without a kink', () => {
    // half circle from (0,0) to (2,0) (bulge 1 → ends heading up), then a line that leans away
    const pts = [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2.6, y: 1 }];
    const bulges = [1, 0];
    const p = solve(pts, false, [{ type: 'fix', point: 0, at: pts[0] }, { type: 'fix', point: 1, at: pts[1] }, { type: 'tangent', a: 0, b: 1 }], bulges);
    const t = endTangent(p[0], p[1], 1);
    const d = { x: p[2].x - p[1].x, y: p[2].y - p[1].y };
    expect(t.x * d.y - t.y * d.x).toBeCloseTo(0, 6);
    expect(t.x * d.x + t.y * d.y).toBeGreaterThan(0);
  });

  it('concentric: two arcs share their centre', () => {
    const pts = [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 1.6, y: 0.1 }, { x: 0.5, y: 0.2 }];
    const bulges = [1, 0, -1];
    const p = solve(pts, false, [{ type: 'fix', point: 0, at: pts[0] }, { type: 'fix', point: 1, at: pts[1] }, { type: 'concentric', a: 0, b: 2 }], bulges);
    // the centre of a half circle is the chord midpoint
    expect((p[2].x + p[3].x) / 2).toBeCloseTo(1, 6);
    expect((p[2].y + p[3].y) / 2).toBeCloseTo(0, 6);
  });

  it('refuses relations that make no sense', () => {
    expect(constraintValid({ type: 'radius', seg: 0, value: 1 }, 3, false, [0, 0])).toBe(false);
    expect(constraintValid({ type: 'tangent', a: 0, b: 1 }, 3, false, [0, 0])).toBe(false);
    expect(constraintValid({ type: 'tangent', a: 0, b: 1 }, 3, false, [1, 0])).toBe(true);
    expect(constraintValid({ type: 'midpoint', point: 0, seg: 0 }, 3, false)).toBe(false);
    expect(constraintValid({ type: 'coincident', p: 1, q: 1 }, 3, false)).toBe(false);
    expect(constraintValid({ type: 'concentric', a: 0, b: 1 }, 3, false, [1, 0])).toBe(false);
  });

  it('degrees of freedom drop with the new relations', () => {
    const pts = [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 1, y: 1 }];
    const free = solveSketch(pts, true, []).dof;
    const r = solveSketch(pts, true, [{ type: 'fix', point: 0, at: pts[0] }, { type: 'horizontal', seg: 0 }, { type: 'length', seg: 0, value: 2 }, { type: 'angle', a: 0, b: 1, value: segmentAngle(pts, 0, 1) }, { type: 'equal', a: 1, b: 2 }]);
    expect(free).toBe(6);
    expect(r.ok).toBe(true);
    expect(r.dof).toBe(0);
  });
});
