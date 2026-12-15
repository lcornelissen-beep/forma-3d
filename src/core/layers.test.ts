import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyDocument, layerState, layersOf, type FormaDocument } from './model';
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

const doc = (): FormaDocument => ({
  ...emptyDocument(),
  features: [
    { id: 'a', type: 'rect', name: 'A', x: 0, y: 0, w: 1, h: 1 },
    { id: 'b', type: 'circle', name: 'B', cx: 3, cy: 0, r: 1 },
    { id: 'p', type: 'pushpull', name: 'P', target: 'b', distance: 1 },
  ],
});

describe('layers', () => {
  it('new sketches go to the active layer; hiding and locking works per sketch and body', () => {
    store.commit(doc());
    expect(layersOf(store.getState().doc)).toHaveLength(1);
    const id = store.addLayer();
    expect(store.getState().activeLayer).toBe(id);
    expect(layersOf(store.getState().doc)[1]).toMatchObject({ name: 'Ebene 1', visible: true });

    store.setState({ draft: { kind: 'rect', start: { x: 5, y: 5 }, end: { x: 6, y: 6 } }, tool: 'rect' });
    store.finishDraft();
    const added = store.getState().doc.features.at(-1)!;
    expect(added).toMatchObject({ type: 'rect', layer: id });

    store.setState({ selection: ['p'] });
    store.moveSelectionToLayer(id);
    expect(store.getState().doc.features.find((f) => f.id === 'b')).toMatchObject({ layer: id });

    store.updateLayer(id, { visible: false });
    const st = layerState(store.getState().doc);
    expect([...st.hidden].sort()).toEqual([added.id, 'b', 'p'].sort());
    expect(store.getState().selection).toEqual([]);

    store.updateLayer(id, { visible: true, locked: true });
    expect(layerState(store.getState().doc).locked.has('b')).toBe(true);

    const d = store.getState().doc;
    expect(deserialize(serialize(d))).toEqual(d);

    store.removeLayer(id);
    expect(store.getState().doc.features.find((f) => f.id === 'b')).not.toHaveProperty('layer', id);
    expect(store.getState().activeLayer).toBe('0');
  });
});
