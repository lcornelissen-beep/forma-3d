import { describe, expect, it } from 'vitest';
import { applyDraft, isFarCap, rectWithTypedSize } from './draft';
import { emptyDocument, removeFeatures, type FormaDocument } from './model';
import { deserialize, serialize } from './persistence';
import { rebuild } from './rebuild';

let n = 0;
const ctx = { newId: (p: string) => `${p}${++n}`, rectName: 'Rechteck', pushPullName: 'Push/Pull', polylineName: 'Linienzug', circleName: 'Kreis' };

function docWithBox(height = 2): FormaDocument {
  const doc = emptyDocument();
  doc.features = [
    { id: 'r1', type: 'rect', name: 'R', x: 0, y: 0, w: 4, h: 3 },
    { id: 'p1', type: 'pushpull', name: 'P', target: 'r1', distance: height },
  ];
  return doc;
}

describe('rect draft', () => {
  it('creates a normalized rectangle', () => {
    const doc = applyDraft(emptyDocument(), { kind: 'rect', start: { x: 2, y: 3 }, end: { x: -1, y: 1 } }, ctx)!;
    expect(doc.features[0]).toMatchObject({ type: 'rect', x: -1, y: 1, w: 3, h: 2 });
  });
  it('rejects zero-area rectangles', () => {
    expect(applyDraft(emptyDocument(), { kind: 'rect', start: { x: 0, y: 0 }, end: { x: 0, y: 2 } }, ctx)).toBeNull();
  });
  it('applies typed size in drag direction', () => {
    const d = rectWithTypedSize({ kind: 'rect', start: { x: 1, y: 1 }, end: { x: 0, y: 5 } }, [4, 3]);
    expect(d.end).toEqual({ x: -3, y: 4 });
  });
});

describe('push/pull draft', () => {
  it('extrudes a sketch into a solid', () => {
    const doc = emptyDocument();
    doc.features = [{ id: 'r1', type: 'rect', name: 'R', x: 0, y: 0, w: 4, h: 3 }];
    const out = applyDraft(doc, { kind: 'pushpull', targetId: 'r1', face: 'sketch', delta: 2.5 }, ctx)!;
    const res = rebuild(out);
    expect(res.solids).toHaveLength(1);
    expect(res.solids[0]).toMatchObject({ y0: 0, y1: 2.5, box: { x: 0, z: 0, w: 4, d: 3 } });
    expect(res.sketches).toHaveLength(0);
  });

  it('moves the top face to change the height', () => {
    const out = applyDraft(docWithBox(2), { kind: 'pushpull', targetId: 'r1', face: 'y+', delta: 1 }, ctx)!;
    expect(rebuild(out).solids[0].y1).toBe(3);
  });

  it('moves side faces by changing the sketch', () => {
    const plusX = applyDraft(docWithBox(), { kind: 'pushpull', targetId: 'r1', face: 'x+', delta: 1 }, ctx)!;
    expect(plusX.features[0]).toMatchObject({ x: 0, w: 5 });
    const minusZ = applyDraft(docWithBox(), { kind: 'pushpull', targetId: 'r1', face: 'z-', delta: 0.5 }, ctx)!;
    expect(minusZ.features[0]).toMatchObject({ y: -0.5, h: 3.5 });
  });

  it('refuses pushing a face through the body', () => {
    expect(applyDraft(docWithBox(2), { kind: 'pushpull', targetId: 'r1', face: 'y+', delta: -3 }, ctx)).toBeNull();
    expect(applyDraft(docWithBox(), { kind: 'pushpull', targetId: 'r1', face: 'x+', delta: -5 }, ctx)).toBeNull();
  });

  it('knows which cap is movable', () => {
    expect(isFarCap('y+', 2)).toBe(true);
    expect(isFarCap('y-', 2)).toBe(false);
    expect(isFarCap('y-', -2)).toBe(true);
  });
});

describe('rebuild errors', () => {
  it('reports a missing target instead of crashing', () => {
    const doc = emptyDocument();
    doc.features = [{ id: 'p1', type: 'pushpull', name: 'P', target: 'gone', distance: 1 }];
    expect(rebuild(doc).errors).toEqual([{ featureId: 'p1', code: 'missing-target' }]);
  });
  it('reports zero height and duplicate use', () => {
    const doc = docWithBox(0);
    doc.features.push({ id: 'p2', type: 'pushpull', name: 'P2', target: 'r1', distance: 1 });
    const codes = rebuild(doc).errors.map((e) => e.code);
    expect(codes).toEqual(['zero-distance']);
    const doc2 = docWithBox(1);
    doc2.features.push({ id: 'p2', type: 'pushpull', name: 'P2', target: 'r1', distance: 1 });
    expect(rebuild(doc2).errors.map((e) => e.code)).toEqual(['duplicate-target']);
  });
});

describe('removeFeatures', () => {
  it('removes dependents too', () => {
    const { doc, removed } = removeFeatures(docWithBox(), ['r1']);
    expect(doc.features).toHaveLength(0);
    expect(removed.sort()).toEqual(['p1', 'r1']);
  });
});

describe('persistence', () => {
  it('round-trips a document', () => {
    const doc = docWithBox();
    expect(deserialize(serialize(doc))).toEqual(doc);
  });
  it('gives helpful error keys', () => {
    expect(() => deserialize('nope')).toThrow('error.file.notJson');
    expect(() => deserialize('{"format":"x"}')).toThrow('error.file.notForma');
    expect(() => deserialize('{"format":"forma","version":2}')).toThrow('error.file.version');
    expect(() => deserialize('{"format":"forma","version":1,"features":[{"type":"rect"}]}')).toThrow('error.file.corrupt');
  });
});
