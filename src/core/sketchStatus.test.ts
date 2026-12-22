import { describe, expect, it } from 'vitest';
import { solveSketch } from './constraints';
import type { PolylineFeature, RectFeature } from './model';
import { effectiveConstraints, sketchStatus } from './sketchStatus';

const rect = (dims: RectFeature['dims'] = []): RectFeature => ({ id: 'r', type: 'rect', name: 'R', x: 0.01, y: 0.01, w: 0.03, h: 0.02, dims });
const quad = (extra: Partial<PolylineFeature> = {}): PolylineFeature => ({
  id: 'p', type: 'polyline', name: 'P', closed: true,
  points: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }],
  constraints: [{ type: 'horizontal', seg: 0 }, { type: 'vertical', seg: 1 }, { type: 'horizontal', seg: 2 }, { type: 'vertical', seg: 3 }],
  ...extra,
});

describe('sketch status like SolidWorks', () => {
  it('a rectangle is under defined until its position is dimensioned in x and y', () => {
    expect(sketchStatus(rect())).toEqual({ state: 'under', dof: 2 });
    expect(sketchStatus(rect([{ kind: 'dist', axis: 'x', pt: 0, to: 0, off: -0.01 }]))).toEqual({ state: 'under', dof: 1 });
    expect(sketchStatus(rect([{ kind: 'dist', axis: 'x', pt: 0, to: 0, off: -0.01 }, { kind: 'dist', axis: 'y', pt: 0, to: 0, off: -0.01 }]))!.state).toBe('full');
  });
  it('two position dimensions along the same axis over define it', () => {
    expect(sketchStatus(rect([{ kind: 'dist', axis: 'x', pt: 0, to: 0, off: -0.01 }, { kind: 'dist', axis: 'x', pt: 1, to: 0.05, off: -0.01 }]))!.state).toBe('over');
    expect(sketchStatus(rect([{ kind: 'len', seg: 0, off: 0.01 }, { kind: 'len', seg: 2, off: 0.01 }]))!.state).toBe('over');
  });
  it('a line chain counts relations, placed lengths and positions', () => {
    expect(sketchStatus(quad())).toEqual({ state: 'under', dof: 4 });
    const dims: PolylineFeature['dims'] = [
      { kind: 'len', seg: 0, off: 1 }, { kind: 'len', seg: 1, off: 1 },
      { kind: 'dist', axis: 'x', pt: 0, to: -1, off: 1 }, { kind: 'dist', axis: 'y', pt: 0, to: -1, off: 1 },
    ];
    expect(sketchStatus(quad({ dims }))!.state).toBe('full');
  });
  it('placed dimensions hold while a point is dragged', () => {
    const f = quad({ dims: [{ kind: 'len', seg: 0, off: 1 }, { kind: 'dist', axis: 'x', pt: 0, to: -1, off: 1 }] });
    const moved = f.points.map((p, i) => (i === 2 ? { x: 6, y: 5 } : p));
    const r = solveSketch(moved, true, effectiveConstraints(f), [2]);
    expect(r.ok).toBe(true);
    expect(r.points[0].x).toBeCloseTo(0, 6);
    expect(r.points[1].x - r.points[0].x).toBeCloseTo(4, 6);
    expect(r.points[2].x).toBeCloseTo(4, 6); // the width is held, the height follows the drag
    expect(r.points[2].y).toBeGreaterThan(3.5);
  });
  it('conflicting relations are over defined', () => {
    expect(sketchStatus(quad({ constraints: [...quad().constraints!, { type: 'length', seg: 0, value: 4 }, { type: 'length', seg: 2, value: 5 }] }))!.state).toBe('over');
  });
});
