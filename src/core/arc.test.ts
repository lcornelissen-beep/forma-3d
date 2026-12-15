import { describe, expect, it } from 'vitest';
import { applyDraft, gripsOf } from './draft';
import { emptyDocument, type FormaDocument } from './model';
import { rebuild } from './rebuild';
import { arcPoints, endTangent, expandPolyline, polylineLength, segmentMid, tangentBulge } from './sketch';

const ctx = { newId: (p: string) => p, rectName: 'R', pushPullName: 'P', polylineName: 'L', circleName: 'K' };
const A = { x: 0, y: 0 };
const B = { x: 2, y: 0 };

describe('arc math', () => {
  it('bulge 1 is a half circle through (1,-1)', () => {
    const pts = arcPoints(A, B, 1);
    expect(pts[pts.length - 1]).toEqual(B);
    for (const p of pts) expect(Math.hypot(p.x - 1, p.y)).toBeCloseTo(1, 9);
    expect(segmentMid(A, B, 1)).toEqual({ x: 1, y: -1 });
    expect(Math.min(...pts.map((p) => p.y))).toBeCloseTo(-1, 2);
  });
  it('arc length of a half circle is pi * r', () => {
    expect(polylineLength([A, B], false, [1])).toBeCloseTo(Math.PI, 9);
  });
  it('tangent arcs continue smoothly', () => {
    const b = tangentBulge({ x: 1, y: 0 }, A, { x: 1, y: 1 });
    expect(b).toBeCloseTo(Math.tan(Math.PI / 8), 9);
    const pts = arcPoints(A, { x: 1, y: 1 }, b);
    // center at (0,1): every point is 1 away from it
    for (const p of pts) expect(Math.hypot(p.x, p.y - 1)).toBeCloseTo(1, 9);
    // leaves (1,1) heading +y
    const t = endTangent(A, { x: 1, y: 1 }, b);
    expect(t.x).toBeCloseTo(0, 9);
    expect(t.y).toBeCloseTo(1, 9);
  });
  it('a straight continuation has no bulge', () => {
    expect(tangentBulge({ x: 1, y: 0 }, A, { x: 5, y: 0 })).toBe(0);
  });
});

describe('rounded profile (line + arc) extrudes', () => {
  it('D-shape: two lines and a half circle', () => {
    const draft = {
      kind: 'polyline' as const,
      points: [A, B, { x: 2, y: 2 }, { x: 0, y: 2 }],
      bulges: [0, 1, 0],
      cursor: null,
      cursorBulge: 0,
      closed: true,
    };
    const doc = applyDraft(emptyDocument(), draft, ctx)!;
    const f = doc.features[0];
    expect(f).toMatchObject({ type: 'polyline', closed: true, bulges: [0, 1, 0, 0] });
    const solid = rebuild(applyDraft(doc, { kind: 'pushpull', targetId: f.id, face: 'sketch', delta: 1 }, ctx)!).solids[0];
    expect(solid.outline.length).toBeGreaterThan(20);
    expect(expandPolyline(draft.points, true, [0, 1, 0, 0]).length).toBe(solid.outline.length);
  });
});

describe('grips', () => {
  function doc(): FormaDocument {
    const d = emptyDocument();
    d.features = [
      { id: 'r', type: 'rect', name: 'R', x: 0, y: 0, w: 4, h: 3 },
      { id: 'l', type: 'polyline', name: 'L', points: [A, B, { x: 2, y: 2 }], closed: false },
      { id: 'c', type: 'circle', name: 'K', cx: 0, cy: 0, r: 1 },
    ];
    return d;
  }
  const grip = (featureId: string, index: number, pos: { x: number; y: number }) => ({ kind: 'grip' as const, featureId, index, pos, origin: A });

  it('rectangle corner keeps the opposite corner', () => {
    const out = applyDraft(doc(), grip('r', 2, { x: 5, y: 5 }), ctx)!;
    expect(out.features[0]).toMatchObject({ x: 0, y: 0, w: 5, h: 5 });
    const flipped = applyDraft(doc(), grip('r', 2, { x: -1, y: -2 }), ctx)!;
    expect(flipped.features[0]).toMatchObject({ x: -1, y: -2, w: 1, h: 2 });
  });
  it('moves a polyline point and refuses to collapse a segment', () => {
    const out = applyDraft(doc(), grip('l', 1, { x: 3, y: 1 }), ctx)!;
    expect(out.features[1]).toMatchObject({ points: [A, { x: 3, y: 1 }, { x: 2, y: 2 }] });
    expect(applyDraft(doc(), grip('l', 1, A), ctx)).toBeNull();
  });
  it('circle center moves, edge grip sets radius', () => {
    expect(applyDraft(doc(), grip('c', 0, { x: 3, y: 3 }), ctx)!.features[2]).toMatchObject({ cx: 3, cy: 3, r: 1 });
    expect(applyDraft(doc(), grip('c', 1, { x: 0, y: 2.5 }), ctx)!.features[2]).toMatchObject({ r: 2.5 });
  });
  it('lists handles per sketch type', () => {
    const d = doc();
    expect(d.features.map((f) => (f.type === 'pushpull' ? 0 : gripsOf(f).length))).toEqual([4, 3, 2]);
  });
});
