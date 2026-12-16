import { describe, expect, it } from 'vitest';
import { bomRows } from './bom';
import { applyDraft } from './draft';
import { emptyDocument, type FormaDocument } from './model';
import { deserialize, serialize } from './persistence';
import { rebuild } from './rebuild';

function doc(): FormaDocument {
  return {
    ...emptyDocument(),
    features: [
      { id: 'r', type: 'rect', name: 'Block', x: 0, y: 0, w: 0.04, h: 0.02 },
      { id: 'b', type: 'pushpull', name: 'Block', target: 'r', distance: 0.01 },
    ],
    parts: [{ id: 'P', name: 'Block', bodies: ['b'], copies: [{ move: [0.05, 0, 0], turn: [0, 0, 0] }, { move: [0.1, 0, 0], turn: [0, 90, 0] }] }],
  } as FormaDocument;
}

describe('part instances', () => {
  it('adds one solid per copy with its own placement, sharing the shape', () => {
    const solids = rebuild(doc()).solids;
    expect(solids.map((s) => s.id)).toEqual(['b', 'b~1', 'b~2']);
    const [orig, c1, c2] = solids;
    expect(orig.place).toBeUndefined();
    expect(c1.copyOf).toBe('b');
    expect(c1.place?.move).toEqual([0.05, 0, 0]);
    expect(c2.place?.turn).toEqual([0, 90, 0]);
    expect(c1.y1).toBe(orig.y1);
  });

  it('counts copies in the bill of materials and keeps them out of extra rows', () => {
    const d = doc();
    const solids = rebuild(d).solids;
    const rows = bomRows(d, solids, new Map([['b', 8e-6]]));
    expect(rows).toHaveLength(1);
    expect(rows[0].qty).toBe(3);
  });

  it('saves and loads copies', () => {
    const back = deserialize(serialize(doc()));
    expect(back.parts?.[0].copies).toHaveLength(2);
    expect(() => deserialize(serialize({ ...doc(), parts: [{ id: 'P', name: 'x', bodies: ['b'], copies: [{ move: [1, 2], turn: [0, 0, 0] }] }] } as unknown as FormaDocument))).toThrow();
  });

  it('dragging moves the part or the grabbed copy only', () => {
    const ctx = { newId: (p: string) => `${p}-new`, rectName: 'R', pushPullName: 'P', polylineName: 'L', circleName: 'K' };
    const d = doc();
    const a = applyDraft(d, { kind: 'partMove', partId: 'P', copy: -1, start: [0, 0, 0], delta: [0.01, 0, 0.02] }, ctx)!;
    expect(a.parts?.[0].move).toEqual([0.01, 0, 0.02]);
    expect(a.parts?.[0].copies?.[0].move).toEqual([0.05, 0, 0]);
    const b = applyDraft(d, { kind: 'partMove', partId: 'P', copy: 1, start: [0.1, 0, 0], delta: [0.005, 0, 0] }, ctx)!;
    expect(b.parts?.[0].move).toBeUndefined();
    expect(b.parts?.[0].copies?.[1].move).toEqual([0.105, 0, 0]);
    expect(b.parts?.[0].copies?.[1].turn).toEqual([0, 90, 0]);
  });
});
