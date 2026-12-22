import { describe, expect, it } from 'vitest';
import { emptyDocument, type FormaDocument } from './model';
import { faceDim } from './faceDim';

const doc: FormaDocument = {
  ...emptyDocument('t'),
  features: [
    { id: 'r', type: 'rect', name: 'R', x: 0.01, y: 0.02, w: 0.1, h: 0.06 },
    { id: 'p', type: 'pushpull', name: 'P', target: 'r', distance: -0.02 },
    { id: 'c', type: 'circle', name: 'C', cx: 0, cy: 0, r: 0.03 },
    { id: 'q', type: 'pushpull', name: 'Q', target: 'c', distance: 0.05 },
  ],
};

describe('size of the clicked face', () => {
  it('gives the height without a face and keeps the direction', () => {
    const d = faceDim(doc, 'p')!;
    expect([d.key, d.value]).toEqual(['distance', 0.02]);
    expect(d.set(0.05)).toEqual({ id: 'p', patch: { distance: -0.05 } });
  });
  it('moves the clicked side and leaves the opposite one', () => {
    expect(faceDim(doc, 'p', 'x+')!.set(0.12)).toEqual({ id: 'r', patch: { w: 0.12 } });
    const left = faceDim(doc, 'p', 'x-')!.set(0.12).patch as { x: number; w: number };
    expect(left.x + left.w).toBeCloseTo(0.11, 9);
    const back = faceDim(doc, 'p', 'z-')!.set(0.03).patch as { y: number; h: number };
    expect(back.y + back.h).toBeCloseTo(0.08, 9);
  });
  it('gives the diameter on a round side', () => {
    expect(faceDim(doc, 'q', 'side')!.value).toBeCloseTo(0.06);
    expect(faceDim(doc, 'q', 'side')!.set(0.08)).toEqual({ id: 'c', patch: { r: 0.04 } });
  });
  it('has nothing for a sketch', () => expect(faceDim(doc, 'r')).toBeNull());
});
