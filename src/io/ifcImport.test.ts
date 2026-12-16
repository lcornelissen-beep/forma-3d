import { beforeAll, describe, expect, it } from 'vitest';
import * as replicad from 'replicad';
import opencascade from 'replicad-opencascadejs';
import { fileURLToPath } from 'node:url';
import { buildBody, type MeshData } from '../kernel/occ';
import { bodySpec } from '../kernel/spec';
import { emptyDocument, type Feature, type FormaDocument } from '../core/model';
import { rebuild } from '../core/rebuild';
import { exportIfc } from './ifc';
import { featuresFromIfc, kindOf, readIfc, simplify, wallFromOutline } from './ifcImport';

beforeAll(async () => {
  const wasm = fileURLToPath(new URL('../../node_modules/replicad-opencascadejs/dist/replicad_single.wasm', import.meta.url));
  const oc = await (opencascade as unknown as (o: object) => Promise<unknown>)({ locateFile: () => wasm });
  replicad.setOC(oc as never);
}, 60000);

const house = (): FormaDocument => ({
  ...emptyDocument(),
  name: 'Haus',
  storeys: [{ id: 's0', name: '', height: 2.75 }, { id: 's1', name: '1. OG', height: 2.75 }],
  features: [
    { id: 'w', type: 'wall', name: 'Wand 1', points: [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 6 }, { x: 0, y: 6 }], closed: true, thickness: 0.3, height: 2.55, justify: 'center' },
    { id: 'd', type: 'opening', name: 'Tür 1', target: 'w', kind: 'door', segment: 0, offset: 2, width: 1, height: 2.1, sill: 0 },
    { id: 'n', type: 'opening', name: 'Fenster 1', target: 'w', kind: 'window', segment: 1, offset: 3, width: 1.2, height: 1.3, sill: 0.9 },
    { id: 'b', type: 'slab', name: 'Bodenplatte 1', target: 'w', kind: 'floor', thickness: 0.25 },
    { id: 'c', type: 'slab', name: 'Decke 1', target: 'w', kind: 'ceiling', thickness: 0.2 },
    { id: 'w2', type: 'wall', name: 'Wand 2', points: [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 6 }, { x: 0, y: 6 }], closed: true, thickness: 0.3, height: 2.55, justify: 'center', elevation: 2.75 },
    { id: 'r', type: 'roof', name: 'Dach 1', target: 'w2', kind: 'gable', pitch: 35, overhang: 0.5, thickness: 0.25, ridge: 'x' },
  ],
});

function meshesOf(doc: FormaDocument): Map<string, MeshData> {
  const out = new Map<string, MeshData>();
  for (const s of rebuild(doc).solids) {
    const spec = bodySpec(doc, s);
    const m = spec && buildBody(replicad, spec).mesh;
    if (m) out.set(s.id, m);
  }
  return out;
}

let seq = 0;
const names = { newId: (p: string) => `${p}${++seq}`, name: (k: string, n: number) => `${k} ${n}` };

describe('IFC import', () => {
  it('classifies IFC entities', () => {
    expect(kindOf('IFCWALLSTANDARDCASE')).toBe('wall');
    expect(kindOf('IFCSLAB', 'ROOF')).toBe('roof');
    expect(kindOf('IFCSLAB', 'FLOOR')).toBe('slab');
    expect(kindOf('IFCSPACE')).toBeNull();
    expect(kindOf('IFCCOLUMN')).toBe('prism');
    expect(kindOf('IFCFURNISHINGELEMENT')).toBe('other');
  });

  it('finds the axis of a straight (mitred) wall footprint', () => {
    const w = wallFromOutline(simplify([{ x: -0.15, y: -0.15 }, { x: 4.15, y: -0.15 }, { x: 3.85, y: 0.15 }, { x: 2, y: 0.15 }, { x: 0.15, y: 0.15 }]))!;
    expect(w.thickness).toBeCloseTo(0.3, 3);
    expect(w.a.y).toBeCloseTo(0, 3);
    expect(Math.abs(w.b.x - w.a.x)).toBeCloseTo(4.3, 3);
  });

  it('turns an exported house back into walls, openings, slabs, a roof and storeys', async () => {
    const doc = house();
    const text = exportIfc(doc, meshesOf(doc), { name: 'Haus' });
    const elements = await readIfc(new TextEncoder().encode(text), { path: fileURLToPath(new URL('../../node_modules/web-ifc/', import.meta.url)), absolute: true });
    expect(elements.filter((e) => e.kind === 'wall').length).toBeGreaterThan(0);
    const res = featuresFromIfc(elements, names);
    const walls = res.features.filter((f): f is Extract<Feature, { type: 'wall' }> => f.type === 'wall');
    expect(walls).toHaveLength(2);
    for (const w of walls) {
      expect(w.closed).toBe(true);
      expect(w.points).toHaveLength(4);
      expect(w.thickness).toBeCloseTo(0.3, 2);
      expect(w.height).toBeCloseTo(2.55, 2);
    }
    const xs = walls[0].points.map((p) => p.x);
    const ys = walls[0].points.map((p) => p.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(8, 2);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(6, 2);
    expect(walls.map((w) => w.elevation ?? 0).sort()).toEqual([0, 2.75]);
    const openings = res.features.filter((f): f is Extract<Feature, { type: 'opening' }> => f.type === 'opening');
    expect(openings.map((o) => o.kind).sort()).toEqual(['door', 'window']);
    const win = openings.find((o) => o.kind === 'window')!;
    expect(win.width).toBeCloseTo(1.2, 1);
    expect(win.sill).toBeCloseTo(0.9, 1);
    const door = openings.find((o) => o.kind === 'door')!;
    expect(door.height).toBeCloseTo(2.1, 1);
    expect(res.counts.slabs).toBe(2);
    const roof = res.features.find((f): f is Extract<Feature, { type: 'roof' }> => f.type === 'roof');
    expect(roof?.kind).toBe('gable');
    expect(roof?.ridge).toBe('x');
    expect(roof!.pitch).toBeGreaterThan(30);
    expect(roof!.pitch).toBeLessThan(40);
    expect(res.storeys.map((s) => s.elevation)).toEqual([0, 2.75]);
    // the imported features rebuild without errors
    const back = { ...emptyDocument(), features: res.features };
    expect(rebuild(back).errors).toEqual([]);
  }, 60000);
});
