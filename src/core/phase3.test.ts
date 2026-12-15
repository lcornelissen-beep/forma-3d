import { beforeEach, describe, expect, it, vi } from 'vitest';
import { rebuild, needsKernel } from './rebuild';
import { deserialize, serialize } from './persistence';
import { emptyDocument, removeFeatures, type FormaDocument } from './model';

const mem = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
});
const store = await import('./store');

const box = (): FormaDocument => ({
  ...emptyDocument('T'),
  features: [
    { id: 'r', type: 'rect', name: 'R', x: 0, y: 0, w: 2, h: 2 },
    { id: 'p', type: 'pushpull', name: 'P', target: 'r', distance: 1 },
  ],
});

beforeEach(() => {
  mem.clear();
  store.resetStore({ ...store.createInitialState(), lang: 'de' });
});

describe('phase 3: cuts and fillets', () => {
  it('a circle on the top face pushed down becomes a cut of the host body', () => {
    const doc = box();
    doc.features.push(
      { id: 'c', type: 'circle', name: 'K', cx: 1, cy: 1, r: 0.3, elevation: 1 },
      { id: 'h', type: 'pushpull', name: 'H', target: 'c', distance: -0.5 },
    );
    const res = rebuild(doc);
    expect(res.errors).toEqual([]);
    expect(res.solids).toHaveLength(1);
    expect(res.solids[0].cuts).toHaveLength(1);
    expect(needsKernel(res.solids[0])).toBe(true);
  });

  it('a negative push/pull off the body stays a normal solid', () => {
    const doc = box();
    doc.features.push(
      { id: 'c', type: 'circle', name: 'K', cx: 5, cy: 5, r: 0.3, elevation: 0 },
      { id: 'h', type: 'pushpull', name: 'H', target: 'c', distance: -0.5 },
    );
    const res = rebuild(doc);
    expect(res.solids).toHaveLength(2);
    expect(res.solids[0].cuts).toHaveLength(0);
  });

  it('addFillet works from the sketch, the body or the fillet itself and is one undo step', () => {
    store.commit(box(), { selection: ['r'] });
    expect(store.addFillet()).toBe(true);
    const s = store.getState();
    const f = s.doc.features[2];
    expect(f).toMatchObject({ type: 'fillet', target: 'p', name: 'Verrundung 1', mode: 'round', edges: 'vertical' });
    expect(s.selection).toEqual([f.id]);
    expect(rebuild(s.doc).solids[0].fillets).toHaveLength(1);
    expect(store.bodyIdOf(s.doc, f.id)).toBe('p');
    store.undo();
    expect(store.getState().doc.features).toHaveLength(2);
  });

  it('addFillet without a body selected shows an error', () => {
    expect(store.addFillet()).toBe(false);
    expect(store.getState().toast?.kind).toBe('error');
  });

  it('deleting the body also removes its fillet', () => {
    const doc = box();
    doc.features.push({ id: 'f', type: 'fillet', name: 'F', target: 'p', radius: 0.1, edges: 'all', mode: 'chamfer' });
    expect(removeFeatures(doc, ['r']).doc.features).toHaveLength(0);
  });

  it('fillets and circles survive save and load', () => {
    const doc = box();
    doc.features.push(
      { id: 'c', type: 'circle', name: 'K', cx: 1, cy: 1, r: 0.3, elevation: 1 },
      { id: 'f', type: 'fillet', name: 'F', target: 'p', radius: 0.1, edges: 'top', mode: 'round' },
    );
    expect(deserialize(serialize(doc)).features).toEqual(doc.features);
  });
});
