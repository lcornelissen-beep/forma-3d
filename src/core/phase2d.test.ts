import { describe, expect, it } from 'vitest';
import { chainOf, outlineOf, roundCorners, signedArea } from './sketch';
import { rebuild } from './rebuild';
import { emptyDocument } from './model';

describe('corner radius', () => {
  it('rounds all four corners of a rectangle', () => {
    const r = { id: 'r', type: 'rect' as const, name: 'R', x: 0, y: 0, w: 2, h: 2, cornerRadius: 0.5 };
    const c = chainOf(r);
    expect(c.points).toHaveLength(8);
    expect(c.bulges.filter((b) => Math.abs(b) > 0)).toHaveLength(4);
    // CCW rectangle → left turns → positive bulges of tan(90°/4)
    for (const b of c.bulges.filter((x) => x)) expect(b).toBeCloseTo(Math.tan(Math.PI / 8));
    expect(Math.abs(signedArea(outlineOf(r).points))).toBeCloseTo(4 - (4 - Math.PI) * 0.25, 2);
  });

  it('clamps the radius to what fits and keeps open ends sharp', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
    ];
    const res = roundCorners(pts, [0, 0, 0], false, 5);
    expect(res.points[0]).toEqual({ x: 0, y: 0 });
    expect(res.points.at(-1)).toEqual({ x: 1, y: 1 });
    expect(res.points).toHaveLength(4);
    // trimmed by half of each segment at most
    expect(res.points[1].x).toBeCloseTo(0.5);
    expect(res.points[2].y).toBeCloseTo(0.5);
  });

  it('a rounded rectangle extrudes without the CAD kernel and without side-face box', () => {
    const doc = emptyDocument();
    doc.features = [
      { id: 'r', type: 'rect', name: 'R', x: 0, y: 0, w: 2, h: 2, cornerRadius: 0.3 },
      { id: 'p', type: 'pushpull', name: 'P', target: 'r', distance: 1 },
    ];
    const s = rebuild(doc).solids[0];
    expect(s.box).toBeUndefined();
    expect(s.outline.length).toBeGreaterThan(8);
  });
});
