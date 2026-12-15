import { beforeAll, describe, expect, it } from 'vitest';
import * as replicad from 'replicad';
import opencascade from 'replicad-opencascadejs';
import { fileURLToPath } from 'node:url';
import * as WebIFC from 'web-ifc';
import { buildBody, type MeshData } from '../kernel/occ';
import { bodySpec } from '../kernel/spec';
import { emptyDocument, type FormaDocument } from '../core/model';
import { rebuild } from '../core/rebuild';
import { exportIfc, ifcGuid } from './ifc';

beforeAll(async () => {
  const wasm = fileURLToPath(new URL('../../node_modules/replicad-opencascadejs/dist/replicad_single.wasm', import.meta.url));
  const oc = await (opencascade as unknown as (o: object) => Promise<unknown>)({ locateFile: () => wasm });
  replicad.setOC(oc as never);
}, 60000);

const house = (): FormaDocument => ({
  ...emptyDocument(),
  name: 'Haus Müller',
  storeys: [{ id: 's0', name: '', height: 2.75 }, { id: 's1', name: '1. OG', height: 2.75 }],
  features: [
    { id: 'w', type: 'wall', name: 'Wand 1', points: [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 4 }, { x: 0, y: 4 }], closed: true, thickness: 0.24, height: 2.55, justify: 'center' },
    { id: 'd', type: 'opening', name: 'Tür 1', target: 'w', kind: 'door', segment: 0, offset: 2, width: 1, height: 2.1, sill: 0 },
    { id: 'n', type: 'opening', name: 'Fenster 1', target: 'w', kind: 'window', segment: 1, offset: 2, width: 1.2, height: 1.3, sill: 0.9 },
    { id: 'b', type: 'slab', name: 'Bodenplatte 1', target: 'w', kind: 'floor', thickness: 0.25 },
    { id: 't', type: 'stair', name: 'Treppe 1', start: { x: 0.5, y: 3 }, angle: 0, width: 1, height: 2.75, steps: 16, going: 0.28 },
    { id: 'w2', type: 'wall', name: 'Wand 2', points: [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 4 }, { x: 0, y: 4 }], closed: true, thickness: 0.24, height: 2.55, justify: 'center', elevation: 2.75 },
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

describe('IFC export', () => {
  it('guids are 22 IFC characters', () => {
    const g = ifcGuid();
    expect(g).toMatch(/^[0-3][0-9A-Za-z_$]{21}$/);
  });

  it('writes a valid IFC4 file that web-ifc reads back with the right element types', async () => {
    const doc = house();
    const text = exportIfc(doc, meshesOf(doc), { name: doc.name!, date: new Date('2026-12-16T08:00:00Z') });
    expect(text).toContain("FILE_SCHEMA(('IFC4'));");
    expect(text).toContain('Haus M\\X2\\00FC\\X0\\ller');
    // every reference points to a defined entity
    const defined = new Set([...text.matchAll(/^#(\d+)=/gm)].map((m) => m[1]));
    for (const m of text.matchAll(/#(\d+)/g)) expect(defined.has(m[1])).toBe(true);

    const api = new WebIFC.IfcAPI();
    api.SetWasmPath(fileURLToPath(new URL('../../node_modules/web-ifc/', import.meta.url)), true);
    await api.Init();
    const model = api.OpenModel(new TextEncoder().encode(text));
    const count = (type: number) => api.GetLineIDsWithType(model, type).size();
    expect(count(WebIFC.IFCBUILDINGSTOREY)).toBe(2);
    // walls: two rooms + two gable infills
    expect(count(WebIFC.IFCWALL)).toBe(4);
    expect(count(WebIFC.IFCDOOR)).toBe(1);
    expect(count(WebIFC.IFCWINDOW)).toBe(1);
    expect(count(WebIFC.IFCSLAB)).toBe(1);
    expect(count(WebIFC.IFCROOF)).toBe(1);
    expect(count(WebIFC.IFCSTAIR)).toBe(1);
    // geometry is readable
    let meshes = 0;
    api.StreamAllMeshes(model, () => meshes++);
    expect(meshes).toBe(9);
    api.CloseModel(model);
  }, 60000);
});
