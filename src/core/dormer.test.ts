import { beforeAll, describe, expect, it } from 'vitest';
import * as replicad from 'replicad';
import opencascade from 'replicad-opencascadejs';
import { fileURLToPath } from 'node:url';
import { buildBody } from '../kernel/occ';
import { allBodySpecs } from '../kernel/spec';
import { emptyDocument, type DormerFeature, type FormaDocument, type RoofFeature, type WallFeature } from './model';
import { rebuild } from './rebuild';
import { defaultDormer, dormerParts } from './dormer';
import { validFeature } from './persistence';

beforeAll(async () => {
  const wasm = fileURLToPath(new URL('../../node_modules/replicad-opencascadejs/dist/replicad_single.wasm', import.meta.url));
  const oc = await (opencascade as unknown as (o: object) => Promise<unknown>)({ locateFile: () => wasm });
  replicad.setOC(oc as never);
}, 60000);

// 10 × 8 m house (axis), 30 cm walls → outer faces at −0.15 … 10.15 / −0.15 … 8.15; Kniestock 1 m
const wall: WallFeature = { id: 'w', type: 'wall', name: 'W', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 8 }, { x: 0, y: 8 }], closed: true, thickness: 0.3, height: 1, justify: 'center' };
const roof: RoofFeature = { id: 'r', type: 'roof', name: 'Dach', target: 'w', kind: 'gable', pitch: 40, overhang: 0.5, thickness: 0.25, ridge: 'x' };
const dormer = (o: Partial<DormerFeature> = {}): DormerFeature => ({
  id: 'g', type: 'dormer', name: 'Gaube', target: 'r', kind: 'shed', side: 'front', offset: 5, width: 3, height: 2, setback: 1, pitch: 12, overhang: 0.3, wall: 0.15, windowWidth: 2, windowHeight: 1.2, ...o,
});
const doc = (...extra: FormaDocument['features']): FormaDocument => ({ ...emptyDocument(), features: [wall, roof, ...extra] });

function volume(m: { positions: Float32Array; indices: Uint32Array }) {
  let v = 0;
  const p = m.positions;
  for (let i = 0; i < m.indices.length; i += 3) {
    const [a, b, c] = [m.indices[i] * 3, m.indices[i + 1] * 3, m.indices[i + 2] * 3];
    v += (p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])) / 6;
  }
  return Math.abs(v);
}

function built(d: FormaDocument, id: string) {
  const spec = allBodySpecs(d).find((s) => s.id === id)!;
  const res = buildBody(replicad, spec);
  expect(res.errors).toEqual([]);
  const pos = Array.from(res.mesh!.positions);
  const axis = (k: number) => pos.filter((_, i) => i % 3 === k);
  return { volume: volume(res.mesh!), xs: axis(0), ys: axis(1), zs: axis(2) };
}

describe('dormers (Gauben)', () => {
  it('a shed dormer stands where the plan says and opens the roof below it', () => {
    const r = rebuild(doc(dormer()));
    expect(r.errors).toEqual([]);
    expect(r.solids.map((s) => s.id)).toEqual(expect.arrayContaining(['r', 'g', 'g:part1', 'g:part2', 'g:part3']));
    expect(r.solids.find((s) => s.id === 'r')!.cuts.map((c) => c.id)).toEqual(['g']);
    const plain = built(doc(), 'r').volume;
    const opened = built(doc(dormer()), 'r').volume;
    expect(opened).toBeLessThan(plain - 1);
    // front wall: outer face 1 m behind the front wall face (plan y 8.15 → 7.15), 3 m wide around x = −0.15 + 5
    const front = built(doc(dormer()), 'g:part3');
    expect(Math.max(...front.zs)).toBeCloseTo(7.15, 3);
    expect(Math.min(...front.xs)).toBeCloseTo(4.85 - 1.5 + 0.15, 3);
    expect(Math.max(...front.ys)).toBeCloseTo(3, 2); // eave: wall top 1 m + 2 m
    // the dormer roof stays below the main ridge and hangs over the front by 30 cm
    const top = built(doc(dormer()), 'g');
    const ridge = 1 + 4.15 * Math.tan((40 * Math.PI) / 180);
    expect(Math.max(...top.ys)).toBeLessThan(ridge);
    expect(Math.max(...top.zs)).toBeCloseTo(7.45, 3);
    expect(Math.min(...top.xs)).toBeCloseTo(4.85 - 1.8, 3);
    // the window is a glazed opening in the front wall
    const win = r.solids.find((s) => s.id === 'g:part3')!.cuts[0];
    expect(win.glass).toBe(true);
    expect(win.y1).toBeCloseTo(2.9);
  });

  it('gable, hip and flat dormers build as valid solids; the hip takes the gable off the front', () => {
    const gable = built(doc(dormer({ kind: 'gable', pitch: 40 })), 'g');
    const hip = built(doc(dormer({ kind: 'hip', pitch: 40 })), 'g');
    const flat = built(doc(dormer({ kind: 'flat', pitch: 0 })), 'g');
    expect(gable.volume).toBeGreaterThan(0.5);
    expect(hip.volume).toBeLessThan(gable.volume);
    expect(hip.volume).toBeGreaterThan(0.3);
    // flat dormer: level roof, top = eave + roof thickness
    expect(Math.max(...flat.ys)).toBeCloseTo(3.25, 2);
    // gable ridge: eave + half the width × tan(pitch) + roof thickness / cos(pitch) − at the front
    const zr = 3 + 1.5 * Math.tan((40 * Math.PI) / 180) + 0.25 / Math.cos((40 * Math.PI) / 180);
    expect(Math.max(...gable.ys)).toBeCloseTo(zr, 2);
    for (const k of ['gable', 'hip'] as const) {
      const d = doc(dormer({ kind: k, pitch: 40 }));
      expect(rebuild(d).errors).toEqual([]);
      for (const id of ['g:part1', 'g:part2', 'g:part3', 'r']) expect(built(d, id).volume).toBeGreaterThan(0.05);
    }
  });

  it('works on the back face and on a roof with the ridge along y', () => {
    const back = built(doc(dormer({ side: 'back' })), 'g:part3');
    expect(Math.min(...back.zs)).toBeCloseTo(-0.15 + 1, 3);
    const ry: FormaDocument = { ...emptyDocument(), features: [wall, { ...roof, ridge: 'y' }, dormer({ side: 'left', offset: 4 })] };
    expect(rebuild(ry).errors).toEqual([]);
    const left = built(ry, 'g:part3');
    expect(Math.min(...left.xs)).toBeCloseTo(-0.15 + 1, 3);
  });

  it('says why a dormer does not fit', () => {
    const code = (d: Partial<DormerFeature>, r: Partial<RoofFeature> = {}) => dormerParts(dormer(d), { ...roof, ...r }, wall);
    expect(code({}, { kind: 'flat' })).toBe('dormer-roof');
    expect(code({ side: 'left' })).toBe('dormer-side');
    expect(code({ height: 0.5 })).toBe('dormer-height');
    expect(code({ height: 6 })).toBe('dormer-height');
    expect(code({ offset: 1 })).toBe('dormer-fit');
    expect(code({ pitch: 45 })).toBe('dormer-pitch');
    expect(rebuild(doc(dormer({ height: 0.5 }))).errors.map((e) => e.code)).toEqual(['dormer-height']);
  });

  it('the default dormer fits its roof and is saved and loaded', () => {
    const base = defaultDormer(roof, wall)!;
    const d: DormerFeature = { id: 'g', name: 'Gaube', ...base };
    expect(rebuild(doc(d)).errors).toEqual([]);
    expect(validFeature(d)).toBe(true);
    expect(validFeature({ ...d, kind: 'round' })).toBe(false);
  });
});
