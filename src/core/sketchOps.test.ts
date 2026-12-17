import { describe, expect, it } from 'vitest';
import { axisOf, faceLoops, mirrorPoint, mirrorSketch, simplifyLoop } from './sketchOps';
import { ellipseOf, ellipsePoints, outlineOf, signedArea } from './sketch';
import type { PolylineFeature, RectFeature } from './model';

const A = { x: 0, y: 0 };
const B = { x: 0, y: 1 }; // the plan y axis

describe('mirror sketch', () => {
  it('mirrors points about any line', () => {
    expect(mirrorPoint({ x: 2, y: 5 }, A, B)).toEqual({ x: -2, y: 5 });
    const p = mirrorPoint({ x: 1, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 1 });
    expect(p.x).toBeCloseTo(0, 12);
    expect(p.y).toBeCloseTo(1, 12);
  });

  it('only a straight 2-point line is an axis', () => {
    expect(axisOf({ id: 'l', type: 'polyline', name: 'L', points: [A, B], closed: false, construction: true })).toEqual([A, B]);
    expect(axisOf({ id: 'l', type: 'polyline', name: 'L', points: [A, B, { x: 1, y: 1 }], closed: false })).toBeNull();
    expect(axisOf({ id: 'l', type: 'polyline', name: 'L', points: [A, B], closed: false, bulges: [0.5] })).toBeNull();
  });

  it('rectangle stays a rectangle about an axis-parallel line, circle stays a circle', () => {
    const r: RectFeature = { id: 'r', type: 'rect', name: 'R', x: 1, y: 2, w: 3, h: 1, elevation: 0.5 };
    expect(mirrorSketch(r, A, B)).toEqual({ type: 'rect', x: -4, y: 2, w: 3, h: 1, elevation: 0.5 });
    expect(mirrorSketch({ id: 'c', type: 'circle', name: 'C', cx: 2, cy: 1, r: 0.5 }, A, B)).toEqual({ type: 'circle', cx: -2, cy: 1, r: 0.5 });
    const slanted = mirrorSketch(r, { x: 0, y: 0 }, { x: 1, y: 1 });
    expect(slanted.type).toBe('polyline');
    expect(Math.abs(signedArea(outlineOf({ ...slanted, id: 'x', name: 'x' } as PolylineFeature).points))).toBeCloseTo(3, 9);
  });

  it('arcs keep their shape (bulges flip), ellipses stay exact', () => {
    const arc: PolylineFeature = { id: 'p', type: 'polyline', name: 'P', points: [{ x: 1, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 2 }], closed: true, bulges: [0.4, 0, 0] };
    const m = mirrorSketch(arc, A, B) as PolylineFeature;
    expect(m.bulges).toEqual([-0.4, -0, -0]);
    const a1 = signedArea(outlineOf(arc).points);
    const a2 = signedArea(outlineOf({ ...m, id: 'm', name: 'm' }).points);
    expect(Math.abs(a2)).toBeCloseTo(Math.abs(a1), 9);
    const e = { cx: 2, cy: 1, rx: 1, ry: 0.5, rot: 0.3 };
    const el = mirrorSketch({ id: 'e', type: 'polyline', name: 'E', points: ellipsePoints(e), closed: true, ellipse: e }, A, B) as PolylineFeature;
    expect(ellipseOf(el)).toMatchObject({ cx: -2, cy: 1, rx: 1, ry: 0.5 });
    expect(el.ellipse!.rot).toBeCloseTo(Math.PI - 0.3, 12);
    // every mirrored sample lies on the mirrored ellipse
    const src = ellipsePoints(e).map((p) => mirrorPoint(p, A, B));
    for (const p of src) expect(Math.min(...el.points.map((q) => Math.hypot(q.x - p.x, q.y - p.y)))).toBeLessThan(1e-9);
  });
});

describe('convert entities', () => {
  // top face of a 4 × 2 plate with a 1 × 1 square hole, at height 0.3 (world x, y up, z = plan y)
  function plateTop(): number[] {
    const outer = [[0, 0], [4, 0], [4, 2], [0, 2]];
    const hole = [[1.5, 0.5], [2.5, 0.5], [2.5, 1.5], [1.5, 1.5]];
    // 8 triangles between outer and hole ring
    const t: number[] = [];
    const v = (p: number[]) => [p[0], 0.3, p[1]];
    for (let i = 0; i < 4; i++) {
      const o0 = outer[i], o1 = outer[(i + 1) % 4], h0 = hole[i], h1 = hole[(i + 1) % 4];
      t.push(...v(o0), ...v(h0), ...v(o1));
      t.push(...v(o1), ...v(h0), ...v(h1));
    }
    return t;
  }

  it('the outline of a flat face: outer loop and hole, at its height', () => {
    const r = faceLoops(plateTop())!;
    expect(r.y).toBeCloseTo(0.3, 12);
    expect(r.loops).toHaveLength(2);
    const areas = r.loops.map((l) => Math.abs(signedArea(l))).sort((a, b) => b - a);
    expect(areas[0]).toBeCloseTo(8, 9);
    expect(areas[1]).toBeCloseTo(1, 9);
    for (const l of r.loops) expect(l).toHaveLength(4);
  });

  it('a slanted face is refused', () => {
    expect(faceLoops([0, 0, 0, 1, 0, 0, 0, 1, 1])).toBeNull();
  });

  it('drops points on straight runs', () => {
    expect(simplifyLoop([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 1 }, { x: 0, y: 1 }], 1e-9)).toHaveLength(4);
  });
});
