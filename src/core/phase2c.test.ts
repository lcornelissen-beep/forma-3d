import { describe, expect, it } from 'vitest';
import { applyDimension, dimensionsFor } from './dimensions';
import { applyDraft } from './draft';
import { emptyDocument, type FormaDocument } from './model';
import { rebuild } from './rebuild';
import { offsetFrame, offsetPolyline, offsetSketch, snapPoints } from './sketch';

const ctx = { newId: (p: string) => `${p}-new`, rectName: 'R', pushPullName: 'P', polylineName: 'L', circleName: 'K' };

function house(): FormaDocument {
  const d = emptyDocument();
  d.features = [
    { id: 'r', type: 'rect', name: 'EG', x: 0, y: 0, w: 10, h: 8 },
    { id: 'p', type: 'pushpull', name: 'P', target: 'r', distance: 3 },
  ];
  return d;
}

describe('sketching on top faces', () => {
  it('stacks a second extrusion on the first', () => {
    const d = applyDraft(house(), { kind: 'rect', start: { x: 1, y: 1 }, end: { x: 9, y: 7 }, elevation: 3 }, ctx)!;
    expect(d.features[2]).toMatchObject({ type: 'rect', elevation: 3 });
    const d2 = applyDraft(d, { kind: 'pushpull', targetId: 'rect-new', face: 'sketch', delta: 2.8 }, ctx)!;
    const solids = rebuild(d2).solids;
    expect(solids[1]).toMatchObject({ y0: 3, y1: 5.8 });
  });
  it('offers the top corners of solids as snap points at their height', () => {
    const top = snapPoints(house()).filter((p) => p.elevation === 3);
    expect(top.map((p) => `${p.kind}:${p.p.x},${p.p.y}`)).toEqual(expect.arrayContaining(['end:10,8', 'mid:5,0']));
  });
});

describe('offset', () => {
  it('rect and circle grow outward', () => {
    expect(offsetSketch({ id: 'a', name: 'a', type: 'rect', x: 0, y: 0, w: 4, h: 2 }, 0.5)).toMatchObject({ x: -0.5, y: -0.5, w: 5, h: 3 });
    expect(offsetSketch({ id: 'a', name: 'a', type: 'circle', cx: 0, cy: 0, r: 1 }, -0.25)).toMatchObject({ r: 0.75 });
    expect(offsetSketch({ id: 'a', name: 'a', type: 'circle', cx: 0, cy: 0, r: 1 }, -2)).toBeNull();
  });
  it('closed polygon: outward regardless of drawing direction (mitred corners)', () => {
    const ccw = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 2 }, { x: 0, y: 2 }];
    const out = offsetPolyline({ points: ccw, closed: true }, 1)!;
    expect(out.points).toEqual([{ x: -1, y: -1 }, { x: 5, y: -1 }, { x: 5, y: 3 }, { x: -1, y: 3 }]);
    const cw = [...ccw].reverse();
    const out2 = offsetPolyline({ points: cw, closed: true }, 1)!;
    expect(out2.points.map((p) => `${p.x},${p.y}`).sort()).toEqual(['-1,-1', '-1,3', '5,-1', '5,3']);
  });
  it('arcs stay concentric', () => {
    // D shape: half circle of radius 1 on the right (bulge 1 from (2,0) to (2,2) is clockwise? check via radius)
    const o = offsetPolyline({ points: [{ x: 0, y: 0 }, { x: 2, y: 0 }], closed: false, bulges: [1] }, 0.5)!;
    // bulge 1 = ccw half circle around (1,0), radius 1; right-hand side is outside → radius 1.5
    expect(o.points[0].x).toBeCloseTo(-0.5);
    expect(o.points[1].x).toBeCloseTo(2.5);
    expect(o.bulges[0]).toBe(1);
  });
  it('offset draft adds a new sketch next to the original', () => {
    const d = applyDraft(house(), { kind: 'offset', targetId: 'r', anchor: { x: 5, y: 0 }, normal: { x: 0, y: -1 }, distance: -0.3 }, ctx)!;
    expect(d.features[2]).toMatchObject({ type: 'rect', x: 0.3, y: 0.3, w: 9.4, h: 7.4 });
  });
  it('offset on a top face lands on that face', () => {
    const d = applyDraft(house(), { kind: 'offset', targetId: 'r', anchor: { x: 5, y: 0 }, normal: { x: 0, y: -1 }, distance: -1, elevation: 3 }, ctx)!;
    expect(d.features[2]).toMatchObject({ type: 'rect', elevation: 3, w: 8 });
  });
  it('offsetFrame gives the outward normal of the nearest edge', () => {
    const f = { id: 'r', name: 'r', type: 'rect' as const, x: 0, y: 0, w: 4, h: 2 };
    expect(offsetFrame(f, { x: 2, y: -0.1 }).normal).toEqual({ x: 0, y: -1 });
    expect(offsetFrame(f, { x: 4.2, y: 1 }).normal).toEqual({ x: 1, y: -0 });
  });
});

describe('dimensions', () => {
  it('lists width, depth and height of a box', () => {
    const dims = dimensionsFor(house(), 'p');
    expect(dims.map((d) => `${d.ref.kind}=${d.value}`)).toEqual(['rect-w=10', 'rect-h=8', 'height=3']);
  });
  it('typed values change the model', () => {
    expect(applyDimension(house(), 'r', { kind: 'rect-w' }, 12)!.features[0]).toMatchObject({ w: 12 });
    expect(applyDimension(house(), 'p', { kind: 'height' }, 4)!.features[1]).toMatchObject({ distance: 4 });
    expect(applyDimension(house(), 'r', { kind: 'rect-w' }, 0)).toBeNull();
  });
  it('polyline segment length moves the end point along the segment', () => {
    const d = emptyDocument();
    d.features = [{ id: 'l', type: 'polyline', name: 'L', points: [{ x: 0, y: 0 }, { x: 3, y: 4 }, { x: 6, y: 4 }], closed: false }];
    expect(dimensionsFor(d, 'l').map((x) => x.value)).toEqual([5, 3]);
    const out = applyDimension(d, 'l', { kind: 'seg', index: 0 }, 10)!;
    expect(out.features[0]).toMatchObject({ points: [{ x: 0, y: 0 }, { x: 6, y: 8 }, { x: 6, y: 4 }] });
  });
});
