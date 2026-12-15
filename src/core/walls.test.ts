import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyDocument, type FormaDocument, type WallFeature } from './model';
import { rebuild } from './rebuild';
import { openingOutline, wallGeometry, expandChain } from './walls';
import { signedArea } from './sketch';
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

const wall = (patch: Partial<WallFeature> = {}): WallFeature => ({
  id: 'w',
  type: 'wall',
  name: 'Wand 1',
  points: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 4 }],
  closed: false,
  thickness: 0.2,
  height: 2.5,
  justify: 'center',
  ...patch,
});

describe('walls', () => {
  it('open L-shaped wall: area = axis length × thickness (mitred corner)', () => {
    const g = wallGeometry(wall())!;
    expect(g.inner).toBeUndefined();
    expect(Math.abs(signedArea(expandChain(g.outer)))).toBeCloseTo(9 * 0.2, 6);
  });

  it('closed room: outer minus inner ring area; justification moves the faces', () => {
    const room = wall({ points: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }], closed: true });
    const g = wallGeometry(room)!;
    const area = Math.abs(signedArea(expandChain(g.outer))) - Math.abs(signedArea(expandChain(g.inner!)));
    expect(area).toBeCloseTo(14 * 0.2, 6);
    const inside = wallGeometry({ ...room, justify: 'left' })!;
    expect(Math.abs(signedArea(expandChain(inside.outer)))).toBeCloseTo(12, 6);
  });

  it('openings become exact cuts; too wide or too high ones are errors', () => {
    const doc: FormaDocument = {
      ...emptyDocument(),
      features: [
        wall(),
        { id: 'd', type: 'opening', name: 'Tür 1', target: 'w', kind: 'door', segment: 0, offset: 1, width: 1, height: 2.1, sill: 0 },
        { id: 'x', type: 'opening', name: 'Fenster 1', target: 'w', kind: 'window', segment: 1, offset: 3.9, width: 1, height: 1, sill: 1 },
        { id: 'y', type: 'opening', name: 'Fenster 2', target: 'w', kind: 'window', segment: 1, offset: 2, width: 1, height: 2, sill: 1 },
      ],
    };
    const res = rebuild(doc);
    expect(res.solids).toHaveLength(1);
    expect(res.solids[0].wall).toBe(true);
    expect(res.solids[0].cuts.map((c) => c.id)).toEqual(['d']);
    expect(res.solids[0].cuts[0].y0).toBeCloseTo(-0.01);
    expect(res.errors.map((e) => e.featureId).sort()).toEqual(['x', 'y']);
    const rect = openingOutline(doc.features[0] as WallFeature, doc.features[1] as never)!;
    expect(Math.abs(signedArea(rect))).toBeCloseTo(1 * 0.3, 6);
    expect(deserialize(serialize(doc)).features).toEqual(doc.features);
  });

  it('wall tool: the line tool in wall mode creates a wall; door placed by click point', () => {
    store.setTool('line', 'line', true);
    store.addPolylinePoint({ x: 0, y: 0 });
    store.addPolylinePoint({ x: 4, y: 0 });
    store.addPolylinePoint({ x: 4, y: 0 }); // double click ends
    const w = store.getState().doc.features[0];
    expect(w).toMatchObject({ type: 'wall', name: 'Wand 1', thickness: 0.24, height: 2.55, closed: false });
    expect(store.addOpening(w.id, 'door', { x: 0.2, y: 0.1 })).toBe(true);
    const d = store.getState().doc.features[1];
    expect(d).toMatchObject({ type: 'opening', kind: 'door', segment: 0, sill: 0, name: 'Tür 1' });
    // clamped so the door stays inside the wall
    expect(d.type === 'opening' && d.offset).toBeCloseTo(0.51, 2);
    expect(rebuild(store.getState().doc).errors).toEqual([]);
    expect(store.bodyIdOf(store.getState().doc, d.id)).toBe(w.id);
  });
});
