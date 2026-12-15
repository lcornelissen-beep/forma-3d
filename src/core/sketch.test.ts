import { describe, expect, it } from 'vitest';
import { applyDraft, pointAtDistance } from './draft';
import { emptyDocument, type FormaDocument } from './model';
import { rebuild } from './rebuild';
import { isSimplePolygon, polylineLength, signedArea, snapPoints } from './sketch';

let n = 0;
const ctx = { newId: (p: string) => `${p}${++n}`, rectName: 'R', pushPullName: 'P', polylineName: 'L', circleName: 'K' };
const L = { x: 0, y: 0 };

describe('polygon helpers', () => {
  const square = [L, { x: 2, y: 0 }, { x: 2, y: 2 }, { x: 0, y: 2 }];
  it('computes area and length', () => {
    expect(signedArea(square)).toBe(4);
    expect(polylineLength(square, true)).toBe(8);
    expect(polylineLength(square, false)).toBe(6);
  });
  it('detects self-intersection (bow tie)', () => {
    expect(isSimplePolygon(square)).toBe(true);
    expect(isSimplePolygon([L, { x: 2, y: 2 }, { x: 2, y: 0 }, { x: 0, y: 2 }])).toBe(false);
  });
});

describe('polyline draft', () => {
  it('creates an open polyline including the cursor (preview)', () => {
    const doc = applyDraft(emptyDocument(), { kind: 'polyline', points: [L], bulges: [], cursor: { x: 3, y: 0 }, cursorBulge: 0 }, ctx)!;
    expect(doc.features[0]).toMatchObject({ type: 'polyline', closed: false, points: [L, { x: 3, y: 0 }] });
  });
  it('needs two distinct points', () => {
    expect(applyDraft(emptyDocument(), { kind: 'polyline', points: [L], bulges: [], cursor: L, cursorBulge: 0 }, ctx)).toBeNull();
  });
  it('closes a triangle that can be extruded', () => {
    const tri = applyDraft(emptyDocument(), { kind: 'polyline', points: [L, { x: 4, y: 0 }, { x: 0, y: 3 }], bulges: [0, 0], cursor: null, cursorBulge: 0, closed: true }, ctx)!;
    const id = tri.features[0].id;
    const out = applyDraft(tri, { kind: 'pushpull', targetId: id, face: 'sketch', delta: 2 }, ctx)!;
    const res = rebuild(out);
    expect(res.solids[0]).toMatchObject({ profileType: 'polyline', y1: 2 });
    expect(res.solids[0].box).toBeUndefined();
  });
  it('refuses to extrude an open polyline', () => {
    const doc = applyDraft(emptyDocument(), { kind: 'polyline', points: [L, { x: 4, y: 0 }, { x: 0, y: 3 }], bulges: [0, 0], cursor: null, cursorBulge: 0 }, ctx)!;
    expect(applyDraft(doc, { kind: 'pushpull', targetId: doc.features[0].id, face: 'sketch', delta: 2 }, ctx)).toBeNull();
  });
});

describe('circle', () => {
  function cyl(): FormaDocument {
    const doc = emptyDocument();
    doc.features = [
      { id: 'c', type: 'circle', name: 'K', cx: 1, cy: 1, r: 1 },
      { id: 'p', type: 'pushpull', name: 'P', target: 'c', distance: 2 },
    ];
    return doc;
  }
  it('draws from center and edge', () => {
    const doc = applyDraft(emptyDocument(), { kind: 'circle', center: L, edge: { x: 0, y: 1.5 } }, ctx)!;
    expect(doc.features[0]).toMatchObject({ type: 'circle', r: 1.5 });
  });
  it('becomes a cylinder and its side face changes the radius', () => {
    expect(rebuild(cyl()).solids[0].outline.length).toBeGreaterThan(32);
    const out = applyDraft(cyl(), { kind: 'pushpull', targetId: 'c', face: 'side', delta: 0.5 }, ctx)!;
    expect(out.features[0]).toMatchObject({ r: 1.5 });
  });
});

describe('snapPoints', () => {
  it('offers endpoints, midpoints and centers', () => {
    const doc = emptyDocument();
    doc.features = [
      { id: 'l', type: 'polyline', name: 'L', points: [L, { x: 2, y: 0 }], closed: false },
      { id: 'c', type: 'circle', name: 'K', cx: 5, cy: 5, r: 1 },
    ];
    const kinds = snapPoints(doc).map((s) => `${s.kind}:${s.p.x},${s.p.y}`);
    expect(kinds).toContain('end:0,0');
    expect(kinds).toContain('mid:1,0');
    expect(kinds).toContain('center:5,5');
    expect(kinds).toContain('end:6,5');
  });
});

describe('pointAtDistance', () => {
  it('goes toward the cursor', () => {
    expect(pointAtDistance(L, { x: 0, y: 10 }, 3)).toEqual({ x: 0, y: 3 });
    expect(pointAtDistance(L, null, 2)).toEqual({ x: 2, y: 0 });
  });
});
