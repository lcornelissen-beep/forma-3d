import { describe, expect, it } from 'vitest';
import { applyDraft, polygonPoints, rectWithTypedSize, slotChain } from './draft';
import { emptyDocument, type PolylineFeature, type RectFeature } from './model';
import { rebuild } from './rebuild';
import { dist, ELLIPSE_POINTS, ellipseOf, outlineOf, signedArea } from './sketch';

const ctx = { newId: (p: string) => p, rectName: 'R', pushPullName: 'P', polylineName: 'L', circleName: 'K', polygonName: 'V', slotName: 'S' };
const C = { x: 1, y: 2 };

describe('sketch shapes (phase 10d)', () => {
  it('regular hexagon: six corners on the circumcircle, one at the clicked point', () => {
    const pts = polygonPoints(C, { x: 3, y: 2 }, 6);
    expect(pts).toHaveLength(6);
    expect(pts[0].x).toBeCloseTo(3, 9);
    expect(pts[0].y).toBeCloseTo(2, 9);
    for (const p of pts) expect(dist(p, C)).toBeCloseTo(2, 9);
    // all edges equal: side of a hexagon = circumradius
    for (let i = 0; i < 6; i++) expect(dist(pts[i], pts[(i + 1) % 6])).toBeCloseTo(2, 9);
    // area of a regular hexagon: 3√3/2 · r²
    expect(Math.abs(signedArea(pts))).toBeCloseTo((3 * Math.sqrt(3) / 2) * 4, 6);
  });

  it('clamps the number of sides to 3…64', () => {
    expect(polygonPoints(C, { x: 2, y: 2 }, 1)).toHaveLength(3);
    expect(polygonPoints(C, { x: 2, y: 2 }, 500)).toHaveLength(64);
  });

  it('polygon draft becomes a closed polyline sketch that can be pulled', () => {
    const doc = applyDraft(emptyDocument(), { kind: 'circle', center: C, edge: { x: 2, y: 2 }, shape: { kind: 'polygon', sides: 6 } }, ctx)!;
    const f = doc.features[0] as PolylineFeature;
    expect(f.type).toBe('polyline');
    expect(f.closed).toBe(true);
    expect(f.points).toHaveLength(6);
    expect(f.name).toBe('V');
    const pulled = applyDraft(doc, { kind: 'pushpull', targetId: f.id, face: 'sketch', delta: 0.5 }, ctx)!;
    expect(rebuild(pulled).solids).toHaveLength(1);
  });

  it('slot: two straight sides and two half circles, area = l·w + π(w/2)²', () => {
    const s = slotChain({ x: 0, y: 0 }, { x: 4, y: 0 }, 2)!;
    expect(s.points).toHaveLength(4);
    expect(s.bulges).toHaveLength(4);
    expect(s.bulges.filter((b) => Math.abs(Math.abs(b) - 1) < 1e-9)).toHaveLength(2);
    const doc = applyDraft(emptyDocument(), { kind: 'circle', center: { x: 0, y: 0 }, edge: { x: 4, y: 0 }, shape: { kind: 'slot', width: 2 } }, ctx)!;
    const f = doc.features[0] as PolylineFeature;
    expect(f.closed).toBe(true);
    const outline = outlineOf(f);
    expect(Math.abs(signedArea(outline.points))).toBeCloseTo(4 * 2 + Math.PI, 2);
    // the outline stays inside the slot: x from -1 to 5, y from -1 to 1
    const xs = outline.points.map((p) => p.x);
    const ys = outline.points.map((p) => p.y);
    expect(Math.min(...xs)).toBeCloseTo(-1, 2);
    expect(Math.max(...xs)).toBeCloseTo(5, 2);
    expect(Math.max(...ys.map(Math.abs))).toBeCloseTo(1, 2);
  });

  it('slot needs a length; width 0 means automatic (a third of the length, on a round value)', () => {
    expect(slotChain({ x: 0, y: 0 }, { x: 0, y: 0 }, 1)).toBeNull();
    expect(slotChain({ x: 0, y: 0 }, { x: 1, y: 0 }, 0.00001)).toBeNull();
    const auto = slotChain({ x: 0, y: 0 }, { x: 0.06, y: 0 }, 0)!;
    // 60 mm long → 20 mm wide
    expect(Math.abs(auto.points[0].y - auto.points[3].y)).toBeCloseTo(0.02, 9);
    const big = slotChain({ x: 0, y: 0 }, { x: 400, y: 0 }, 0)!;
    expect(Math.abs(big.points[0].y - big.points[3].y)).toBeCloseTo(100, 6);
  });

  it('centre rectangle is symmetric around the first click', () => {
    const doc = applyDraft(emptyDocument(), { kind: 'rect', start: { x: 1, y: 1 }, end: { x: 3, y: 2 }, center: true }, ctx)!;
    const r = doc.features[0] as RectFeature;
    expect(r.x).toBeCloseTo(-1, 9);
    expect(r.y).toBeCloseTo(0, 9);
    expect(r.w).toBeCloseTo(4, 9);
    expect(r.h).toBeCloseTo(2, 9);
  });

  it('typed size of a centre rectangle is the full size', () => {
    const d = rectWithTypedSize({ kind: 'rect', start: { x: 0, y: 0 }, end: { x: 1, y: 1 }, center: true }, [0.08, 0.05]);
    const doc = applyDraft(emptyDocument(), d, ctx)!;
    const r = doc.features[0] as RectFeature;
    expect(r.w).toBeCloseTo(0.08, 9);
    expect(r.h).toBeCloseTo(0.05, 9);
    expect(r.x + r.w / 2).toBeCloseTo(0, 9);
  });

  it('construction lines never become a body', () => {
    const doc = applyDraft(emptyDocument(), { kind: 'polyline', points: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }], bulges: [0, 0], cursor: null, cursorBulge: 0, closed: true, construction: true }, ctx)!;
    const f = doc.features[0] as PolylineFeature;
    expect(f.construction).toBe(true);
    const pulled = applyDraft(doc, { kind: 'pushpull', targetId: f.id, face: 'sketch', delta: 0.5 }, ctx);
    expect(pulled === null || rebuild(pulled).solids.length === 0).toBe(true);
  });

  it('ellipse: second radius half of the first unless set, turned towards the clicked point, exact while unmoved', () => {
    const doc = applyDraft(emptyDocument(), { kind: 'circle', center: C, edge: { x: 1, y: 4 }, shape: { kind: 'ellipse', ry: 0 } }, { ...ctx, ellipseName: 'El' })!;
    const f = doc.features[0] as PolylineFeature;
    expect(f.name).toBe('El');
    expect(f.ellipse).toMatchObject({ cx: 1, cy: 2, rx: 2, ry: 1 });
    expect(f.ellipse!.rot).toBeCloseTo(Math.PI / 2, 9);
    expect(f.points).toHaveLength(ELLIPSE_POINTS);
    expect(Math.abs(signedArea(f.points))).toBeCloseTo(Math.PI * 2 * 1, 1);
    expect(ellipseOf(f)).toEqual(f.ellipse);
    // moved as a whole: still exact, the centre follows
    const moved = { ...f, points: f.points.map((p) => ({ x: p.x + 0.5, y: p.y - 1 })) };
    expect(ellipseOf(moved)).toMatchObject({ cx: 1.5, cy: 1 });
    // one point dragged: a normal polygon
    const dragged = { ...f, points: f.points.map((p, i) => (i === 7 ? { x: p.x + 0.1, y: p.y } : p)) };
    expect(ellipseOf(dragged)).toBeNull();
    const set = applyDraft(emptyDocument(), { kind: 'circle', center: C, edge: { x: 4, y: 2 }, shape: { kind: 'ellipse', ry: 0.5 } }, ctx)!;
    expect((set.features[0] as PolylineFeature).ellipse).toMatchObject({ rx: 3, ry: 0.5, rot: 0 });
    expect(rebuild(set).solids).toHaveLength(0);
  });
});
