import { beforeEach, describe, expect, it, vi } from 'vitest';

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

describe('store: rectangle → push/pull → edit → undo/redo', () => {
  it('runs the full first-tool workflow', () => {
    store.setTool('rect');
    store.setState({ draft: { kind: 'rect', start: { x: 0, y: 0 }, end: { x: 1, y: 1 } } });
    expect(store.finishDraft('4;3')).toBe(true);
    let s = store.getState();
    const rect = s.doc.features[0];
    expect(rect).toMatchObject({ type: 'rect', w: 4, h: 3, name: 'Rechteck 1' });
    expect(s.selection).toEqual([rect.id]);

    store.setTool('pushpull');
    store.setState({ draft: { kind: 'pushpull', rectId: rect.id, face: 'sketch', delta: 0 } });
    expect(store.finishDraft('2,5')).toBe(true);
    s = store.getState();
    const pp = s.doc.features[1];
    expect(pp).toMatchObject({ type: 'pushpull', distance: 2.5, name: 'Push/Pull 1' });

    store.editFeature(pp.id, { distance: 3 });
    expect(store.getState().doc.features[1]).toMatchObject({ distance: 3 });
    expect(store.getState().editedParameter).toBe(true);

    store.undo();
    expect(store.getState().doc.features[1]).toMatchObject({ distance: 2.5 });
    store.redo();
    expect(store.getState().doc.features[1]).toMatchObject({ distance: 3 });

    expect(JSON.parse(mem.get('forma.autosave.v1')!).features).toHaveLength(2);
  });

  it('rejects invalid typed input without changing the model', () => {
    store.setState({ draft: { kind: 'rect', start: { x: 0, y: 0 }, end: { x: 1, y: 1 } } });
    expect(store.finishDraft('abc')).toBe(false);
    expect(store.getState().doc.features).toHaveLength(0);
    expect(store.getState().toast?.kind).toBe('error');
  });

  it('deletes selection with dependents in one undo step', () => {
    store.setState({ draft: { kind: 'rect', start: { x: 0, y: 0 }, end: { x: 2, y: 2 } } });
    store.finishDraft();
    const rectId = store.getState().doc.features[0].id;
    store.setState({ draft: { kind: 'pushpull', rectId, face: 'sketch', delta: 1 } });
    store.finishDraft();
    store.select(rectId);
    store.deleteSelection();
    expect(store.getState().doc.features).toHaveLength(0);
    store.undo();
    expect(store.getState().doc.features).toHaveLength(2);
  });

  it('shows the draft as preview without committing', () => {
    store.setState({ draft: { kind: 'rect', start: { x: 0, y: 0 }, end: { x: 2, y: 2 } } });
    expect(store.previewDoc().features).toHaveLength(1);
    expect(store.getState().doc.features).toHaveLength(0);
  });
});
