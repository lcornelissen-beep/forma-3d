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
  store.resetStore({ ...store.createInitialState(), lang: 'de', displayUnit: 'm' }); // typed sizes below are meters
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
    store.setState({ draft: { kind: 'pushpull', targetId: rect.id, face: 'sketch', delta: 0 } });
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
    store.setState({ draft: { kind: 'pushpull', targetId: rectId, face: 'sketch', delta: 1 } });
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

describe('store: line tool', () => {
  it('adds points, takes typed lengths and closes on the start point', () => {
    store.setTool('line');
    store.addPolylinePoint({ x: 0, y: 0 });
    const d0 = store.getState().draft!;
    if (d0.kind === 'polyline') store.setState({ draft: { ...d0, cursor: { x: 1, y: 0 } } });
    expect(store.finishDraft('4')).toBe(true); // typed length adds a point, keeps drawing
    const d = store.getState().draft;
    expect(d?.kind).toBe('polyline');
    store.addPolylinePoint({ x: 4, y: 3 });
    store.addPolylinePoint({ x: 0, y: 0 }); // start point → close
    const f = store.getState().doc.features[0];
    expect(f).toMatchObject({ type: 'polyline', closed: true, name: 'Linienzug 1' });
    expect(f.type === 'polyline' && f.points).toEqual([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }]);
    expect(store.getState().draft).toBeNull();
  });

  it('Escape keeps an open polyline with at least two points', () => {
    store.addPolylinePoint({ x: 0, y: 0 });
    store.addPolylinePoint({ x: 2, y: 0 });
    store.escapeDraft();
    expect(store.getState().doc.features[0]).toMatchObject({ type: 'polyline', closed: false });
  });

  it('circle with typed radius', () => {
    store.setState({ draft: { kind: 'circle', center: { x: 0, y: 0 }, edge: { x: 0.2, y: 0 } } });
    expect(store.finishDraft('1,5')).toBe(true);
    expect(store.getState().doc.features[0]).toMatchObject({ type: 'circle', r: 1.5 });
  });
});

describe('store: arcs, grips, presets', () => {
  it('Tab switches the next segment to a tangent arc', () => {
    store.setTool('line');
    store.addPolylinePoint({ x: 0, y: 0 });
    store.addPolylinePoint({ x: 2, y: 0 });
    store.toggleSegmentMode();
    expect(store.getState().segmentMode).toBe('arc');
    store.setPolylineCursor({ x: 3, y: 1 });
    const d = store.getState().draft;
    expect(d?.kind === 'polyline' && d.cursorBulge).toBeCloseTo(Math.tan(Math.PI / 8), 9);
    store.addPolylinePoint({ x: 3, y: 1 });
    store.escapeDraft();
    const f = store.getState().doc.features[0];
    expect(f.type === 'polyline' && f.bulges?.[1]).toBeCloseTo(Math.tan(Math.PI / 8), 9);
    expect(f.type === 'polyline' && f.bulges?.[0]).toBe(0);
  });

  it('dragging a grip is one undo step; a click without moving changes nothing', () => {
    store.setState({ draft: { kind: 'rect', start: { x: 0, y: 0 }, end: { x: 2, y: 2 } } });
    store.finishDraft();
    const id = store.getState().doc.features[0].id;
    const before = store.getState().past.length;
    store.startGrip(id, 2, { x: 2, y: 2 });
    store.finishDraft();
    expect(store.getState().past.length).toBe(before);
    store.startGrip(id, 2, { x: 2, y: 2 });
    store.moveGripTo({ x: 3, y: 4 });
    store.finishDraft();
    expect(store.getState().doc.features[0]).toMatchObject({ w: 3, h: 4 });
    store.undo();
    expect(store.getState().doc.features[0]).toMatchObject({ w: 2, h: 2 });
  });

  it('typed X;Y moves a grip exactly', () => {
    store.setState({ draft: { kind: 'circle', center: { x: 0, y: 0 }, edge: { x: 1, y: 0 } } });
    store.finishDraft();
    const id = store.getState().doc.features[0].id;
    store.startGrip(id, 0, { x: 0, y: 0 });
    expect(store.finishDraft('5;-2')).toBe(true);
    expect(store.getState().doc.features[0]).toMatchObject({ cx: 5, cy: -2 });
  });

  it('remembers the navigation preset', () => {
    store.setNavPreset('solidworks');
    expect(store.getState().navPreset).toBe('solidworks');
    expect(mem.get('forma.nav')).toBe('solidworks');
  });
});

describe('store: autosave', () => {
  it('says so once when the browser storage is full', async () => {
    const storage = globalThis.localStorage;
    vi.stubGlobal('localStorage', { ...storage, setItem: () => { throw new Error('QuotaExceededError'); } });
    store.commit(store.getState().doc);
    await vi.waitFor(() => expect(store.getState().toast).toMatchObject({ kind: 'error', text: expect.stringContaining('Strg+S') }));
    store.setState({ toast: null });
    store.commit(store.getState().doc);
    await new Promise((r) => setTimeout(r, 20));
    expect(store.getState().toast).toBeNull();
    vi.stubGlobal('localStorage', storage);
    store.commit(store.getState().doc);
    expect(mem.has('forma.autosave.v1')).toBe(true);
  });

  it('opening another state of the same model leaves its holes where the file has them', () => {
    const plate = (w: number) => ({ ...store.getState().doc, features: [
      { id: 'r', type: 'rect', name: 'R', x: 0, y: 0, w, h: 0.06 },
      { id: 'p', type: 'pushpull', name: 'P', target: 'r', distance: 0.01 },
      { id: 'h', type: 'hole', name: 'H', target: 'p', point: { x: 0.09, y: 0.01, z: 0.01 }, normal: { x: 0, y: 1, z: 0 }, kind: 'simple', diameter: 0.005 },
    ] as import('./model').Feature[] });
    const x = () => (store.getState().doc.features.find((f) => f.id === 'h') as { point: { x: number } }).point.x;
    store.loadDocumentText(JSON.stringify(plate(0.1)), 'a');
    store.loadDocumentText(JSON.stringify(plate(0.14)), 'b');
    expect(x()).toBe(0.09);
    store.undo();
    store.editFeature('r', { w: 0.14 });
    expect(x()).toBeCloseTo(0.13, 9);
  });
});
