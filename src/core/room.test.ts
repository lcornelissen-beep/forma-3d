import { beforeEach, describe, expect, it, vi } from 'vitest';
import { wallGeometry } from './walls';
import { rebuild } from './rebuild';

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

const bounds = (pts: { x: number; y: number }[]) => [Math.min(...pts.map((p) => p.x)), Math.min(...pts.map((p) => p.y)), Math.max(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.y))].map((v) => Math.round(v * 1000) / 1000);

describe('rooms', () => {
  it('room tool: the drawn area is the clear inside, walls go around it, floor slab and ceiling come along', () => {
    store.setTool('rect', 'line', false, false, true);
    expect(store.getState().workspace).toBe('arch');
    store.setState({ draft: { kind: 'rect', start: { x: 0, y: 0 }, end: { x: 4, y: 3 } } });
    expect(store.finishDraft()).toBe(true);
    const f = store.getState().doc.features;
    expect(f.map((x) => [x.type, x.name])).toEqual([
      ['wall', 'Raum 1'],
      ['slab', 'Bodenplatte 1'],
      ['slab', 'Decke 1'],
    ]);
    const wall = f[0];
    if (wall.type !== 'wall') throw new Error('wall expected');
    const g = wallGeometry(wall)!;
    expect(bounds(g.inner!.points)).toEqual([0, 0, 4, 3]);
    expect(bounds(g.outer.points)).toEqual([-0.24, -0.24, 4.24, 3.24]);
    expect(f.slice(1).every((s) => s.type === 'slab' && s.material === 'concrete' && s.target === wall.id)).toBe(true);
    expect(rebuild(store.getState().doc).errors).toEqual([]);
    // no extrude pop-up for a room; like every drawing tool it goes back to Select (no room by a stray click)
    expect(store.getState().quick).toBeNull();
    expect(store.getState().tool).toBe('select');
    expect(store.getState().roomMode).toBe(false);
  });

  it('a closed wall loop gets slabs automatically; upper storeys only get a ceiling; can be switched off', () => {
    store.setTool('line', 'line', true);
    for (const p of [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 4 }, { x: 0, y: 4 }, { x: 0, y: 0 }]) store.addPolylinePoint(p);
    expect(store.getState().doc.features.map((x) => x.type)).toEqual(['wall', 'slab', 'slab']);

    store.addStorey();
    store.setTool('line', 'line', true);
    for (const p of [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 4 }, { x: 0, y: 4 }, { x: 0, y: 0 }]) store.addPolylinePoint(p, store.activeElevation());
    const kinds = store.getState().doc.features.slice(3).map((x) => (x.type === 'slab' ? x.kind : x.type));
    expect(kinds).toEqual(['wall', 'ceiling']);

    store.setRoomAuto(false);
    store.setTool('line', 'line', true);
    for (const p of [{ x: 10, y: 0 }, { x: 12, y: 0 }, { x: 12, y: 2 }, { x: 10, y: 0 }]) store.addPolylinePoint(p);
    expect(store.getState().doc.features.at(-1)!.type).toBe('wall');
    // an open wall never gets slabs
    store.setRoomAuto(true);
    store.setTool('line', 'line', true);
    store.addPolylinePoint({ x: 20, y: 0 });
    store.addPolylinePoint({ x: 24, y: 0 });
    store.escapeDraft();
    expect(store.getState().doc.features.at(-1)!.type).toBe('wall');
  });
});

describe('units per area', () => {
  it('modelling starts in mm, architecture in cm; a switched unit is remembered per area', () => {
    mem.clear();
    store.resetStore({ ...store.createInitialState(), lang: 'de' });
    expect(store.getState().workspace).toBe('model');
    expect(store.getState().displayUnit).toBe('mm');
    store.setWorkspace('arch');
    expect(store.getState().displayUnit).toBe('cm');
    store.cycleUnit(); // cm → mm
    expect(store.getState().displayUnit).toBe('mm');
    store.setWorkspace('model');
    expect(store.getState().displayUnit).toBe('mm');
    store.cycleUnit(); // mm → m
    store.setWorkspace('arch');
    expect(store.getState().displayUnit).toBe('mm');
    store.setWorkspace('model');
    expect(store.getState().displayUnit).toBe('m');
  });
});
