import { beforeAll, describe, expect, it } from 'vitest';
import * as replicad from 'replicad';
import opencascade from 'replicad-opencascadejs';
import { fileURLToPath } from 'node:url';
import { buildBody } from '../kernel/occ';
import { allBodySpecs } from '../kernel/spec';
import { emptyDocument, type FormaDocument } from './model';
import { needsKernel, rebuild } from './rebuild';
import { Kit } from './machineKit';
import { Frame3 } from './machineElements';
import { validFeature } from './persistence';

beforeAll(async () => {
  const wasm = fileURLToPath(new URL('../../node_modules/replicad-opencascadejs/dist/replicad_single.wasm', import.meta.url));
  const oc = await (opencascade as unknown as (o: object) => Promise<unknown>)({ locateFile: () => wasm });
  replicad.setOC(oc as never);
}, 60000);

function box(d: FormaDocument, id: string) {
  const spec = allBodySpecs(d).find((s) => s.id === id)!;
  const res = buildBody(replicad, spec);
  expect(res.errors).toEqual([]);
  const p = Array.from(res.mesh!.positions);
  const ax = (k: number) => p.filter((_, i) => i % 3 === k);
  return [0, 1, 2].map((k) => [Math.min(...ax(k)), Math.max(...ax(k))]);
}

// shaft ⌀40 × 200 with 2 mm chamfers, along the axis from 0 to 0.2
const shaft: [number, number][] = [[0, 0], [0, 0.018], [0.002, 0.02], [0.198, 0.02], [0.2, 0.018], [0.2, 0]];

describe('lying lathe parts (machine shafts)', () => {
  for (const [axis, sign] of [['x', 1], ['x', -1], ['z', 1], ['z', -1]] as const) {
    it(`a shaft along ${sign > 0 ? '+' : '−'}${axis} sits where the frame says, drawn without and exported with the kernel`, () => {
      const k = new Kit('de');
      const f = new Frame3(k, [1, 0.5, 2], axis, sign);
      const id = f.lathe('Welle', shaft, 'c45+ground');
      const doc: FormaDocument = { ...emptyDocument(), features: k.features };
      expect(k.features.every((x) => validFeature(x))).toBe(true);
      const r = rebuild(doc);
      expect(r.errors).toEqual([]);
      const s = r.solids.find((x) => x.id === id)!;
      expect(needsKernel(s)).toBe(false);
      const lo = sign > 0 ? 0 : -0.2;
      const [bx, by, bz] = box(doc, id);
      const along = axis === 'x' ? bx : bz;
      const across = axis === 'x' ? bz : bx;
      expect(along[0]).toBeCloseTo((axis === 'x' ? 1 : 2) + lo, 4);
      expect(along[1]).toBeCloseTo((axis === 'x' ? 1 : 2) + lo + 0.2, 4);
      expect(by[0]).toBeCloseTo(0.48, 3);
      expect(by[1]).toBeCloseTo(0.52, 3);
      expect(across[0]).toBeCloseTo((axis === 'x' ? 2 : 1) - 0.02, 3);
      // the plan box of the rebuild matches the kernel body
      const xs = s.outline.map((q) => q.x);
      const zs = s.outline.map((q) => q.y);
      expect(Math.min(...xs)).toBeCloseTo(bx[0], 3);
      expect(Math.max(...zs)).toBeCloseTo(bz[1], 3);
      expect(s.y0).toBeCloseTo(0.48, 6);
      expect(s.y1).toBeCloseTo(0.52, 6);
    });
  }
  it('a ring along x (no point on the axis) starts where the frame says', () => {
    const k = new Kit('de');
    const id = new Frame3(k, [0.5, 0.3, 0.2], 'x').lathe('Ring', [[0, 0.01], [0, 0.02], [0.01, 0.02], [0.01, 0.01]]);
    const [bx, by, bz] = box({ ...emptyDocument(), features: k.features }, id);
    expect(bx[0]).toBeCloseTo(0.5, 4);
    expect(bx[1]).toBeCloseTo(0.51, 4);
    expect((by[0] + by[1]) / 2).toBeCloseTo(0.3, 3);
    expect((bz[0] + bz[1]) / 2).toBeCloseTo(0.2, 3);
  });
  it('a ring (no point on the axis) keeps its bore', () => {
    const k = new Kit('de');
    const id = new Frame3(k, [0, 0.3, 0], 'z').lathe('Ring', [[0, 0.01], [0, 0.02], [0.01, 0.02], [0.01, 0.01]]);
    const doc: FormaDocument = { ...emptyDocument(), features: k.features };
    const [bx, by, bz] = box(doc, id);
    expect(bx[1] - bx[0]).toBeCloseTo(0.04, 3);
    expect((bx[0] + bx[1]) / 2).toBeCloseTo(0, 4);
    expect(bz[0]).toBeCloseTo(0, 4);
    expect(by[0]).toBeCloseTo(0.28, 3);
    expect(bz[1] - bz[0]).toBeCloseTo(0.01, 4);
  });
});
