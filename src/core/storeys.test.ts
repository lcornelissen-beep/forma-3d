import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyDocument, storeyAt, storeysOf, type FormaDocument } from './model';
import { rebuild } from './rebuild';
import { deserialize, serialize } from './persistence';

const mem = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
});
const store = await import('./store');
beforeEach(() => {
  mem.clear();
  store.resetStore({ ...store.createInitialState(), lang: 'de' });
});

const room = (elevation = 0): FormaDocument['features'][number] => ({
  id: `w${elevation}`,
  type: 'wall',
  name: 'W',
  points: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }],
  closed: true,
  thickness: 0.2,
  height: 2.5,
  justify: 'center',
  ...(elevation ? { elevation } : {}),
});

describe('storeys and slabs', () => {
  it('derives elevations, adds storeys on top, shifts the ones above when a height changes', () => {
    store.commit({ ...emptyDocument(), features: [room(0), room(2.75)] });
    expect(storeysOf(store.getState().doc)).toHaveLength(1);
    const og = store.addStorey();
    expect(store.getState().activeStorey).toBe(og);
    expect(store.activeElevation()).toBe(2.75);
    let list = storeysOf(store.getState().doc);
    expect(list.map((s) => [s.name, s.elevation])).toEqual([['', 0], ['1. Obergeschoss', 2.75]]);
    expect(storeyAt(store.getState().doc, 3).id).toBe(og);

    store.updateStorey(list[0].id, { height: 3.2 });
    list = storeysOf(store.getState().doc);
    expect(list[1].elevation).toBeCloseTo(3.2);
    const upper = store.getState().doc.features[1];
    expect(upper.type === 'wall' && upper.elevation).toBeCloseTo(3.2);
    const lower = store.getState().doc.features[0];
    expect(lower.type === 'wall' && (lower.elevation ?? 0)).toBe(0);
    const d = store.getState().doc;
    expect(deserialize(serialize(d))).toEqual(d);
  });

  it('floor slab under and ceiling on top of a closed room', () => {
    store.commit({ ...emptyDocument(), features: [room(0)] }, { selection: ['w0'] });
    expect(store.addSlab('floor')).toBe(true);
    store.setState({ selection: ['w0'] });
    expect(store.addSlab('ceiling')).toBe(true);
    const res = rebuild(store.getState().doc);
    expect(res.errors).toEqual([]);
    const [floor, ceiling] = res.solids.slice(1);
    expect([floor.y0, floor.y1]).toEqual([-0.25, 0]);
    expect([ceiling.y0, ceiling.y1]).toEqual([2.5, 2.7]);
    expect(store.getState().doc.features.at(-1)).toMatchObject({ name: 'Decke 1' });
  });

  it('slabs need a closed room', () => {
    const open = { ...room(0), closed: false } as FormaDocument['features'][number];
    store.commit({ ...emptyDocument(), features: [open] }, { selection: ['w0'] });
    expect(store.addSlab('floor')).toBe(false);
  });
});
