import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyDocument, type FormaDocument, type RoofFeature, type StairFeature, type WallFeature } from './model';
import { rebuild } from './rebuild';
import { defaultStair, orthoSplit, roofInfills, roofPieces, roofProfile, sideFootprint, stairComfort, stairProfile } from './arch';
import { signedArea } from './sketch';
import { exportPlanSvg } from '../io/plan';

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

const room: WallFeature = {
  id: 'w',
  type: 'wall',
  name: 'Wohnen',
  points: [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 5 }, { x: 0, y: 5 }],
  closed: true,
  thickness: 0.2,
  height: 2.5,
  justify: 'center',
};
const roof = (patch: Partial<RoofFeature> = {}): RoofFeature => ({ id: 'r', type: 'roof', name: 'Dach', target: 'w', kind: 'gable', pitch: 45, overhang: 0, thickness: 0.2, ridge: 'x', ...patch });
const stair = (patch: Partial<StairFeature> = {}): StairFeature => ({ id: 's', type: 'stair', name: 'T', start: { x: 1, y: 1 }, angle: 0, width: 1, height: 2.75, steps: 16, going: 0.28, ...patch });

describe('L, T and U shaped roofs', () => {
  const L: WallFeature = { ...room, points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 11 }, { x: 6, y: 11 }, { x: 6, y: 6 }, { x: 0, y: 6 }] };
  it('splits an outline into the widest rectangle and its wings', () => {
    const s = orthoSplit(L.points)!;
    expect(s.main).toEqual({ minX: 0, maxX: 10, minY: 0, maxY: 6 });
    expect(s.wings).toEqual([{ r: { minX: 6, maxX: 10, minY: 6, maxY: 11 }, side: 'y1' }]);
    const T = [{ x: 0, y: 0 }, { x: 12, y: 0 }, { x: 12, y: 6 }, { x: 8, y: 6 }, { x: 8, y: 10 }, { x: 4, y: 10 }, { x: 4, y: 6 }, { x: 0, y: 6 }];
    expect(orthoSplit(T)!.wings).toHaveLength(1);
    const U = [{ x: 0, y: 0 }, { x: 12, y: 0 }, { x: 12, y: 9 }, { x: 9, y: 9 }, { x: 9, y: 5 }, { x: 3, y: 5 }, { x: 3, y: 9 }, { x: 0, y: 9 }];
    expect(orthoSplit(U)!.wings).toHaveLength(2);
    expect(orthoSplit([{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 3, y: 4 }])).toBeNull();
  });
  it('gable roof over an L: main roof plus a wing that runs into it up to the main ridge', () => {
    const pieces = roofPieces(roof({ overhang: 0.5, pitch: 30 }), L)!;
    expect(pieces).toHaveLength(2);
    const [main, wing] = pieces;
    expect(main.ends).toEqual([true, true]);
    // wing ridge along y, sweeps from the main ridge (y = 3) to the outer face plus overhang (11.1 + 0.5)
    expect(wing.wing).toBe('y1');
    expect(wing.profile.length).toBeCloseTo(11.6 - 3, 6);
    expect(wing.ends).toEqual([false, true]);
    // the wing ridge is lower than the main ridge (narrower span)
    const top = (p: typeof main) => Math.max(...p.profile.points.map((q) => q.y));
    expect(top(wing)).toBeLessThan(top(main));
    // gable infills: two at the main roof, one at the outer end of the wing
    expect(roofInfills(roof({ overhang: 0.5, pitch: 30 }), L)).toHaveLength(3);
    // rebuild: roof, wing and infills, no errors
    const doc: FormaDocument = { ...emptyDocument(), features: [L, roof({ overhang: 0.5, pitch: 30 })] };
    const r = rebuild(doc);
    expect(r.errors).toEqual([]);
    expect(r.solids.map((x) => x.id)).toEqual(['w', 'r', 'r:wing0', 'r:fill0', 'r:fill1', 'r:fill2']);
  });
});

describe('roofs', () => {
  it('gable roof: ridge in the middle, height from pitch, eaves at wall height', () => {
    const p = roofProfile(roof(), room)!;
    // outer face 5.2 m wide (−0.1 … 5.1), ridge along x → profile spans plan y
    const xs = p.points.map((q) => q.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(5.2);
    expect(p.length).toBeCloseTo(8.2);
    const ys = p.points.map((q) => q.y);
    expect(Math.min(...ys)).toBeCloseTo(2.5);
    expect(Math.max(...ys)).toBeCloseTo(2.5 + 2.6 + 0.2 / Math.cos(Math.PI / 4));
    const fp = sideFootprint(p);
    expect(Math.min(...fp.map((q) => q.x))).toBeCloseTo(-0.1);
    expect(Math.max(...fp.map((q) => q.y))).toBeCloseTo(5.1);
  });

  it('overhang lowers the eaves; flat and shed roofs; open rooms are rejected', () => {
    const p = roofProfile(roof({ overhang: 0.5 }), room)!;
    expect(Math.min(...p.points.map((q) => q.y))).toBeCloseTo(2.0);
    const flat = roofProfile(roof({ kind: 'flat' }), room)!;
    expect(flat.points.map((q) => q.y)).toEqual([2.5, 2.5, 2.7, 2.7]);
    const shed = roofProfile(roof({ kind: 'shed', pitch: 10, ridge: 'y' }), room)!;
    expect(Math.max(...shed.points.map((q) => q.x))).toBeCloseTo(8.2);
    expect(roofProfile(roof(), { ...room, closed: false })).toBeNull();
    const d: FormaDocument = { ...emptyDocument(), features: [{ ...room, closed: false }, roof()] };
    expect(rebuild(d).errors[0]).toEqual({ featureId: 'r', code: 'slab-open' });
    expect(rebuild({ ...emptyDocument(), features: [room, roof({ pitch: 85 })] }).errors[0].code).toBe('roof-geometry');
  });

  it('closes the gable ends (and the high side of a shed roof) up to the roof underside', () => {
    expect(roofInfills(roof({ kind: 'flat' }), room)).toHaveLength(0);
    const g = roofInfills(roof({ overhang: 0.5 }), room);
    expect(g).toHaveLength(2);
    // apex at the ridge: underside height = wall top + half the outer width × tan 45°
    expect(Math.max(...g[0].points.map((q) => q.y))).toBeCloseTo(2.5 + 2.6);
    expect(g[0].length).toBeCloseTo(0.2);
    expect(roofInfills(roof({ kind: 'shed', pitch: 10 }), room)).toHaveLength(3);
    const solids = rebuild({ ...emptyDocument(), features: [room, roof()] }).solids;
    expect(solids.map((x) => x.id)).toEqual(['w', 'r', 'r:fill0', 'r:fill1']);
    expect(solids[2].profileId).toBe('r');
  });

  it('addRoof puts a gable roof on the selected room with the ridge along the long side', () => {
    store.commit({ ...emptyDocument(), features: [room] }, { selection: ['w'] });
    expect(store.addRoof('gable')).toBe(true);
    const f = store.getState().doc.features.at(-1)!;
    expect(f).toMatchObject({ type: 'roof', name: 'Dach 1', ridge: 'x', pitch: 35 });
    const solid = rebuild(store.getState().doc).solids.find((s) => s.id === f.id)!;
    expect(solid.side).toBeTruthy();
    expect(solid.fixed).toBe(true);
    // deleting the room deletes the roof
    store.deleteFeature('w');
    expect(store.getState().doc.features).toHaveLength(0);
  });
});

describe('stairs', () => {
  it('default stair for 2.75 m is comfortable', () => {
    const d = defaultStair(2.75);
    expect(d.steps).toBe(16);
    expect(stairComfort(stair(d)).ok).toBe(true);
    expect(stairComfort(stair({ steps: 10, going: 0.2 })).ok).toBe(false);
  });

  it('profile is a simple polygon from the floor to the next floor', () => {
    const p = stairProfile(stair())!;
    const ys = p.points.map((q) => q.y);
    expect(Math.min(...ys)).toBeCloseTo(0);
    expect(Math.max(...ys)).toBeCloseTo(2.75);
    expect(signedArea(p.points)).not.toBe(0);
    // stair runs along +x starting at x = 1, centered on y = 1
    const fp = sideFootprint(p);
    expect(Math.min(...fp.map((q) => q.x))).toBeCloseTo(1);
    expect(Math.min(...fp.map((q) => q.y))).toBeCloseTo(0.5);
    expect(Math.max(...fp.map((q) => q.y))).toBeCloseTo(1.5);
    // turned south (+y)
    const south = sideFootprint(stairProfile(stair({ angle: 90 }))!);
    expect(Math.min(...south.map((q) => q.y))).toBeCloseTo(1);
    expect(Math.max(...south.map((q) => q.y))).toBeCloseTo(1 + 16 * 0.28);
    expect(stairProfile(stair({ steps: 1 }))).toBeNull();
  });

  it('addStair places a stair on the active storey and selects it', () => {
    const id = store.addStair({ x: 2, y: 3 });
    const f = store.getState().doc.features.find((x) => x.id === id)!;
    expect(f).toMatchObject({ type: 'stair', name: 'Treppe 1', height: 2.75, steps: 16 });
    expect(store.getState().selection).toEqual([id]);
    expect(store.getState().doc.features).toHaveLength(1);
  });
});

describe('floor plan SVG', () => {
  it('draws cut walls, door swing, window lines, stair and room area at 1:100', () => {
    const doc: FormaDocument = {
      ...emptyDocument(),
      features: [
        room,
        { id: 'd', type: 'opening', name: 'Tür', target: 'w', kind: 'door', segment: 0, offset: 2, width: 1, height: 2.1, sill: 0 },
        { id: 'n', type: 'opening', name: 'Fenster', target: 'w', kind: 'window', segment: 1, offset: 2.5, width: 1.2, height: 1.4, sill: 0.9 },
        stair({ start: { x: 1, y: 2 } }),
      ],
    };
    const svg = exportPlanSvg(doc, 's0', { title: 'Haus', storey: 'Grundriss EG', scale: 'M 1:100', date: '16.12.2026', area: (m) => `${m} m²`, length: (m) => m.toFixed(2) });
    expect(svg).toContain('<svg');
    expect(svg).toMatch(/width="\d+(\.\d+)?mm"/);
    expect(svg).toContain('fill-rule="evenodd"');
    expect(svg).toContain(' A1 1 0 0 '); // door swing arc
    expect(svg).toContain('Wohnen');
    expect(svg).toContain(`${(7.8 * 4.8).toFixed(2)} m²`);
    expect(svg).toContain('8.20'); // overall dimension
    expect(svg).toContain('M 1:100');
    expect((svg.match(/<line/g) ?? []).length).toBeGreaterThan(20);
  });
});
