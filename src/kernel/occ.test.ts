import { beforeAll, describe, expect, it } from 'vitest';
import * as replicad from 'replicad';
import opencascade from 'replicad-opencascadejs';
import { fileURLToPath } from 'node:url';
import { bodyProps, buildBody, exportBodies, inspectImport, interferences, loadImports, meshSolid } from './occ';
import { subdMeshData } from '../core/subd';
import { allBodySpecs } from './spec';
import { ellipsePoints } from '../core/sketch';
import { emptyDocument, type FormaDocument } from '../core/model';
import { rebuild } from '../core/rebuild';

beforeAll(async () => {
  const wasm = fileURLToPath(new URL('../../node_modules/replicad-opencascadejs/dist/replicad_single.wasm', import.meta.url));
  const oc = await (opencascade as unknown as (o: object) => Promise<unknown>)({ locateFile: () => wasm });
  replicad.setOC(oc as never);
}, 60000);

function volume(m: { positions: Float32Array; indices: Uint32Array }) {
  let v = 0;
  const p = m.positions;
  for (let i = 0; i < m.indices.length; i += 3) {
    const [a, b, c] = [m.indices[i] * 3, m.indices[i + 1] * 3, m.indices[i + 2] * 3];
    v += (p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])) / 6;
  }
  return v;
}

function plate(extra: FormaDocument['features'] = []): FormaDocument {
  const d = emptyDocument();
  d.features = [
    { id: 'r', type: 'rect', name: 'R', x: 0, y: 0, w: 4, h: 3 },
    { id: 'p', type: 'pushpull', name: 'P', target: 'r', distance: 2 },
    ...extra,
  ];
  return d;
}

describe('CAD kernel (OpenCascade)', () => {
  it('mass properties of a box: volume, area, centre and inertia about the centre', () => {
    const [spec] = allBodySpecs(plate());
    const k = bodyProps(replicad, spec);
    expect(k.volume).toBeCloseTo(24, 6);
    expect(k.area).toBeCloseTo(2 * (12 + 8 + 6), 6);
    k.center.forEach((v, i) => expect(v).toBeCloseTo([2, -1.5, 1][i], 6));
    expect(k.inertia[8]).toBeCloseTo((24 * (16 + 9)) / 12, 4);
    expect(k.inertia[1]).toBeCloseTo(0, 6);
  });

  it('imports its own STEP and STL again: same box, same volume, and the body can be drilled', async () => {
    const step = new TextDecoder().decode(await exportBodies(replicad, allBodySpecs(plate()), 'step'));
    const info = await inspectImport(replicad, { format: 'step', hash: 'plate-step', payload: step });
    expect(info.volume).toBeCloseTo(24, 3);
    info.min.forEach((v, i) => expect(v).toBeCloseTo([0, 0, 0][i], 4));
    info.max.forEach((v, i) => expect(v).toBeCloseTo([4, 2, 3][i], 4));
    const doc = emptyDocument();
    doc.features = [
      { id: 'i', type: 'import', name: 'Teil', format: 'step', data: step, hash: 'plate-step', file: 'plate.step', box: { min: info.min, max: info.max } },
      { id: 'c', type: 'circle', name: 'K', cx: 2, cy: 1.5, r: 0.5, elevation: 2 },
      { id: 'h', type: 'pushpull', name: 'H', target: 'c', distance: -2 },
    ];
    const specs = allBodySpecs(doc);
    expect(specs).toHaveLength(1);
    await loadImports(replicad, specs);
    const res = buildBody(replicad, specs[0]);
    expect(res.errors).toEqual([]);
    expect(volume(res.mesh!)).toBeCloseTo(24 - Math.PI * 0.25 * 2, 1);
    const stl = await exportBodies(replicad, allBodySpecs(plate()), 'stl');
    const b64 = Buffer.from(new Uint8Array(stl)).toString('base64');
    const back = await inspectImport(replicad, { format: 'stl', hash: 'plate-stl', payload: b64 });
    back.max.forEach((v, i) => expect(v).toBeCloseTo([4, 2, 3][i], 3));
  }, 60000);

  it('a sketch on a 45° reference plane pulls out square to the plane', () => {
    const face = { origin: { x: 0, y: 0 }, u: { x: 1, y: 0 }, tilt: Math.PI / 4, base: 0 };
    const d: FormaDocument = { ...emptyDocument(), features: [
      { id: 'r', type: 'rect', name: 'R', x: 0, y: 0, w: 1, h: 1, face },
      { id: 'p', type: 'pushpull', name: 'P', target: 'r', distance: 0.5 },
    ] };
    const [spec] = allBodySpecs(d);
    const res = buildBody(replicad, spec);
    expect(res.errors).toEqual([]);
    expect(volume(res.mesh!)).toBeCloseTo(0.5, 4);
    const s2 = Math.SQRT1_2;
    const ys = Array.from(res.mesh!.positions).filter((_, i) => i % 3 === 1);
    expect(Math.min(...ys)).toBeCloseTo(0, 4);
    expect(Math.max(...ys)).toBeCloseTo(1.5 * s2, 4);
    const zs = Array.from(res.mesh!.positions).filter((_, i) => i % 3 === 2);
    expect(Math.min(...zs)).toBeCloseTo(-s2, 4);
    expect(Math.max(...zs)).toBeCloseTo(0.5 * s2, 4);
  });

  it('extrude options: mid plane, draft angle, thin wall', () => {
    const base = (pp: Record<string, unknown>): FormaDocument => ({ ...emptyDocument(), features: [
      { id: 'r', type: 'rect', name: 'R', x: 0, y: 0, w: 2, h: 2, elevation: 1 },
      { id: 'p', type: 'pushpull', name: 'P', target: 'r', distance: 1, ...pp },
    ] });
    // mid plane: 1 m thick, centred on the sketch at height 1
    const mid = buildBody(replicad, allBodySpecs(base({ midplane: true }))[0]);
    const ys = Array.from(mid.mesh!.positions).filter((_, i) => i % 3 === 1);
    expect(Math.min(...ys)).toBeCloseTo(0.5, 4);
    expect(Math.max(...ys)).toBeCloseTo(1.5, 4);
    expect(volume(mid.mesh!)).toBeCloseTo(4, 3);
    // draft 45°: a frustum from 2×2 to 0×0 would be a pyramid; with height 0.5 the top is 1×1
    const dr = buildBody(replicad, allBodySpecs(base({ distance: 0.5, draft: 45 }))[0]);
    expect(dr.errors).toEqual([]);
    // frustum volume h/3 · (A1 + A2 + √(A1·A2)) = 0.5/3 · (4 + 1 + 2)
    expect(volume(dr.mesh!)).toBeCloseTo((0.5 / 3) * 7, 3);
    // thin wall 0.1 m: 2×2 minus 1.8×1.8, 1 m high
    const th = buildBody(replicad, allBodySpecs(base({ thin: 0.1 }))[0]);
    expect(th.errors).toEqual([]);
    expect(volume(th.mesh!)).toBeCloseTo(4 - 3.24, 3);
  });

  it('dome on a box top and a rib in an L bracket', () => {
    const dome: FormaDocument = { ...emptyDocument(), features: [
      { id: 'c', type: 'circle', name: 'C', cx: 0, cy: 0, r: 1 },
      { id: 'p', type: 'pushpull', name: 'P', target: 'c', distance: 0.5 },
      { id: 'd', type: 'dome', name: 'D', target: 'p', height: 0.4 },
    ] };
    const res = buildBody(replicad, allBodySpecs(dome)[0]);
    expect(res.errors).toEqual([]);
    const ys = Array.from(res.mesh!.positions).filter((_, i) => i % 3 === 1);
    expect(Math.max(...ys)).toBeCloseTo(0.9, 2);
    // elliptical dome: about a half ellipsoid (2/3 · π · 1 · 1 · 0.4) on the cylinder (π · 0.5)
    const v = volume(res.mesh!);
    expect(v).toBeGreaterThan(Math.PI * 0.5 + 0.7);
    expect(v).toBeLessThan(Math.PI * 0.5 + ((2 / 3) * Math.PI * 0.4) + 0.05);
    // L bracket: base plate 1 × 0.5 × 0.1, wall 0.1 thick, 0.6 high; rib on the front plane z = 0.25 from wall top to plate end
    const face = { origin: { x: 0, y: 0.25 }, u: { x: 1, y: 0 } };
    const bracket: FormaDocument = { ...emptyDocument(), features: [
      { id: 'b', type: 'rect', name: 'B', x: 0, y: 0, w: 1, h: 0.5 },
      { id: 'pb', type: 'pushpull', name: 'PB', target: 'b', distance: 0.1 },
      { id: 'w', type: 'rect', name: 'W', x: 0, y: 0, w: 0.1, h: 0.5, elevation: 0.1 },
      { id: 'pw', type: 'pushpull', name: 'PW', target: 'w', distance: 0.5 },
      { id: 'u', type: 'boolean', name: 'U', op: 'union', target: 'pb', tool: 'pw' },
      { id: 'l', type: 'polyline', name: 'L', points: [{ x: 0.1, y: 0.6 }, { x: 1, y: 0.1 }], closed: false, face },
      { id: 'rb', type: 'rib', name: 'R', target: 'l', thickness: 0.02 },
    ] };
    const specs = allBodySpecs(bracket);
    expect(specs).toHaveLength(1);
    const br = buildBody(replicad, specs[0]);
    expect(br.errors).toEqual([]);
    // plate 0.05 + wall 0.025 + rib triangle 0.9 · 0.5 / 2 · 0.02
    expect(volume(br.mesh!)).toBeCloseTo(0.05 + 0.025 + 0.0045, 4);
  });

  it('builds a plain box with the right volume and orientation', () => {
    const [spec] = allBodySpecs(plate());
    const res = buildBody(replicad, spec);
    expect(res.errors).toEqual([]);
    expect(volume(res.mesh!)).toBeCloseTo(24, 3);
    // world Y is up: all vertices between 0 and 2; plan y (world z) between 0 and 3
    const ys = Array.from(res.mesh!.positions).filter((_, i) => i % 3 === 1);
    expect(Math.min(...ys)).toBeCloseTo(0);
    expect(Math.max(...ys)).toBeCloseTo(2);
    const zs = Array.from(res.mesh!.positions).filter((_, i) => i % 3 === 2);
    expect(Math.min(...zs)).toBeCloseTo(0);
    expect(Math.max(...zs)).toBeCloseTo(3);
  });

  it('a circle pushed down from the top face drills a hole', () => {
    const doc = plate([
      { id: 'c', type: 'circle', name: 'K', cx: 2, cy: 1.5, r: 0.5, elevation: 2 },
      { id: 'h', type: 'pushpull', name: 'H', target: 'c', distance: -1 },
    ]);
    expect(rebuild(doc).solids).toHaveLength(1);
    expect(rebuild(doc).solids[0].cuts).toHaveLength(1);
    const res = buildBody(replicad, allBodySpecs(doc)[0]);
    expect(res.errors).toEqual([]);
    expect(volume(res.mesh!)).toBeCloseTo(24 - Math.PI * 0.25 * 1, 1);
  });

  it('rounds vertical edges and reports a too-large radius', () => {
    const ok = buildBody(replicad, allBodySpecs(plate([{ id: 'f', type: 'fillet', name: 'F', target: 'p', radius: 0.5, edges: 'vertical', mode: 'round' }]))[0]);
    expect(ok.errors).toEqual([]);
    // 4 corners lose (1 - pi/4) * r² each over the height 2
    expect(volume(ok.mesh!)).toBeCloseTo(24 - 4 * (1 - Math.PI / 4) * 0.25 * 2, 2);
    const bad = buildBody(replicad, allBodySpecs(plate([{ id: 'f', type: 'fillet', name: 'F', target: 'p', radius: 5, edges: 'vertical', mode: 'round' }]))[0]);
    expect(bad.errors).toEqual([{ featureId: 'f', code: 'fillet-radius' }]);
    expect(volume(bad.mesh!)).toBeCloseTo(24, 3);
  });

  it('chamfers top edges', () => {
    const res = buildBody(replicad, allBodySpecs(plate([{ id: 'f', type: 'fillet', name: 'F', target: 'p', radius: 0.2, edges: 'top', mode: 'chamfer' }]))[0]);
    expect(res.errors).toEqual([]);
    expect(volume(res.mesh!)).toBeLessThan(24);
  });

  it('exports STEP and STL', async () => {
    const step = new TextDecoder().decode(await exportBodies(replicad, allBodySpecs(plate()), 'step'));
    expect(step).toContain('ISO-10303-21');
    const stl = await exportBodies(replicad, allBodySpecs(plate()), 'stl');
    expect(stl.byteLength).toBeGreaterThan(84);
  });
  it('exports a body with hole and fillet as STEP and then STL', async () => {
    const doc = plate([
      { id: 'c', type: 'circle', name: 'K', cx: 1, cy: 1, r: 0.3, elevation: 2 },
      { id: 'h', type: 'pushpull', name: 'H', target: 'c', distance: -0.5 },
      { id: 'f', type: 'fillet', name: 'F', target: 'p', radius: 0.2, edges: 'all', mode: 'round' },
    ]);
    const step = await exportBodies(replicad, allBodySpecs(doc), 'step');
    expect(step.byteLength).toBeGreaterThan(1000);
    const stl = await exportBodies(replicad, allBodySpecs(doc), 'stl');
    expect(stl.byteLength).toBeGreaterThan(84);
  });
  it('combines two overlapping bodies: union, subtract, intersect', () => {
    // plate 4×3×2 = 24 m³; second box 2×2×2 overlapping 1×2×2 = 4 m³ of it
    for (const [op, expected] of [['union', 28], ['subtract', 20], ['intersect', 4]] as const) {
      const doc = plate([
        { id: 'r2', type: 'rect', name: 'R2', x: 3, y: 0.5, w: 2, h: 2 },
        { id: 'p2', type: 'pushpull', name: 'P2', target: 'r2', distance: 2 },
        { id: 'b', type: 'boolean', name: 'B', op, target: 'p', tool: 'p2' },
      ]);
      const specs = allBodySpecs(doc);
      expect(specs).toHaveLength(1);
      const res = buildBody(replicad, specs[0]);
      expect(res.errors).toEqual([]);
      expect(volume(res.mesh!)).toBeCloseTo(expected, 2);
    }
  });
  it('shells a body with open top', () => {
    // plate 4×3×2, wall 0.1: inner 3.8×2.8×1.9 removed
    const [spec] = allBodySpecs(plate([{ id: 's', type: 'shell', name: 'S', target: 'p', thickness: 0.1 }]));
    const res = buildBody(replicad, spec);
    expect(res.errors).toEqual([]);
    expect(volume(res.mesh!)).toBeCloseTo(24 - 3.8 * 2.8 * 1.9, 2);
  });

  it('patterns: linear, circular, mirror', () => {
    const base = { type: 'pattern' as const, name: 'M', target: 'p', dx: 5, dy: 0, cx: 4, cy: 0, angle: 360, axis: 'y' as const };
    const cases = [
      [{ ...base, id: 'l', kind: 'linear' as const, count: 3 }, 72],
      [{ ...base, id: 'c', kind: 'circular' as const, count: 4, cx: 10, cy: 1.5 }, 96],
      [{ ...base, id: 'm', kind: 'mirror' as const, count: 2 }, 48],
    ] as const;
    for (const [f, expected] of cases) {
      const [spec] = allBodySpecs(plate([f]));
      const res = buildBody(replicad, spec);
      expect(res.errors).toEqual([]);
      expect(volume(res.mesh!)).toBeCloseTo(expected, 1);
    }
    // mirror at x = 4 (right edge): copy spans x 4..8
    const [spec] = allBodySpecs(plate([{ ...base, id: 'm', kind: 'mirror', count: 2 }]));
    const xs = Array.from(buildBody(replicad, spec).mesh!.positions).filter((_, i) => i % 3 === 0);
    expect(Math.max(...xs)).toBeCloseTo(8);
  });

  it('rejects a shell that is too thick', () => {
    const doc = plate([{ id: 's', type: 'shell', name: 'S', target: 'p', thickness: 1.5 }]);
    expect(rebuild(doc).errors).toEqual([{ featureId: 's', code: 'shell-thickness' }]);
  });
  it('builds walls with a door and closed rooms', () => {
    const d = emptyDocument();
    d.features = [
      { id: 'w', type: 'wall', name: 'W', points: [{ x: 0, y: 0 }, { x: 5, y: 0 }], closed: false, thickness: 0.2, height: 2.5, justify: 'center' },
      { id: 'o', type: 'opening', name: 'T', target: 'w', kind: 'door', segment: 0, offset: 2, width: 1, height: 2.1, sill: 0 },
      { id: 'r', type: 'wall', name: 'R', points: [{ x: 10, y: 0 }, { x: 14, y: 0 }, { x: 14, y: 3 }, { x: 10, y: 3 }], closed: true, thickness: 0.2, height: 2.5, justify: 'center' },
      { id: 'f', type: 'opening', name: 'F', target: 'r', kind: 'window', segment: 0, offset: 2, width: 1, height: 1, sill: 1 },
    ];
    const specs = allBodySpecs(d);
    expect(specs).toHaveLength(2);
    const [wall, room] = specs.map((s) => buildBody(replicad, s));
    expect(wall.errors).toEqual([]);
    expect(volume(wall.mesh!)).toBeCloseTo(2.5 - 2.1 * 0.2, 2);
    expect(room.errors).toEqual([]);
    expect(volume(room.mesh!)).toBeCloseTo(14 * 0.2 * 2.5 - 0.2, 2);
  });
});

describe('roofs and stairs in the kernel', () => {
  const room: FormaDocument['features'][number] = {
    id: 'w', type: 'wall', name: 'W', points: [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 5 }, { x: 0, y: 5 }], closed: true, thickness: 0.2, height: 2.5, justify: 'center',
  };
  it('a gable roof sweeps its cross section along the ridge, in the same place as the viewport', () => {
    const d = emptyDocument();
    d.features = [room, { id: 'r', type: 'roof', name: 'D', target: 'w', kind: 'gable', pitch: 45, overhang: 0, thickness: 0.2, ridge: 'x' }];
    const spec = allBodySpecs(d).find((s) => s.id === 'r')!;
    const res = buildBody(replicad, spec);
    expect(res.errors).toEqual([]);
    const pos = Array.from(res.mesh!.positions);
    const xs = pos.filter((_, i) => i % 3 === 0);
    const ys = pos.filter((_, i) => i % 3 === 1);
    const zs = pos.filter((_, i) => i % 3 === 2);
    expect(Math.min(...xs)).toBeCloseTo(-0.1);
    expect(Math.max(...xs)).toBeCloseTo(8.1);
    expect(Math.min(...zs)).toBeCloseTo(-0.1);
    expect(Math.max(...zs)).toBeCloseTo(5.1);
    expect(Math.min(...ys)).toBeCloseTo(2.5);
    // cross section area × ridge length
    const tv = 0.2 / Math.cos(Math.PI / 4);
    expect(Math.abs(volume(res.mesh!))).toBeCloseTo(5.2 * tv * 8.2, 1);
  });

  it('a stair builds as a valid solid', () => {
    const d = emptyDocument();
    d.features = [{ id: 's', type: 'stair', name: 'T', start: { x: 0, y: 0 }, angle: 90, width: 1, height: 2.75, steps: 16, going: 0.28 }];
    const res = buildBody(replicad, allBodySpecs(d)[0]);
    expect(res.errors).toEqual([]);
    expect(volume(res.mesh!)).toBeGreaterThan(0.5);
    const zs = Array.from(res.mesh!.positions).filter((_, i) => i % 3 === 2);
    expect(Math.max(...zs)).toBeCloseTo(16 * 0.28);
  });
});

describe('free-form: revolve and loft', () => {
  it('a rectangle revolved around its left edge becomes a standing cylinder', () => {
    const d = emptyDocument();
    // 1 m wide, 2 m high: left edge x = 3 is the axis, bottom edge y = 5 stands on the ground
    d.features = [
      { id: 'r', type: 'rect', name: 'R', x: 3, y: 3, w: 1, h: 2 },
      { id: 'v', type: 'revolve', name: 'D', target: 'r', angle: 360 },
    ];
    const res = buildBody(replicad, allBodySpecs(d)[0]);
    expect(res.errors).toEqual([]);
    expect(volume(res.mesh!)).toBeCloseTo(Math.PI * 2, 1);
    const pos = Array.from(res.mesh!.positions);
    const xs = pos.filter((_, i) => i % 3 === 0);
    const ys = pos.filter((_, i) => i % 3 === 1);
    const zs = pos.filter((_, i) => i % 3 === 2);
    expect(Math.min(...ys)).toBeCloseTo(0);
    expect(Math.max(...ys)).toBeCloseTo(2);
    expect(Math.min(...xs)).toBeCloseTo(2, 1);
    expect(Math.max(...xs)).toBeCloseTo(4, 1);
    expect((Math.min(...zs) + Math.max(...zs)) / 2).toBeCloseTo(5, 1);
  });

  it('half a turn gives half the volume; arcs in the profile stay round', () => {
    const d = emptyDocument();
    d.features = [
      { id: 'r', type: 'rect', name: 'R', x: 0, y: 0, w: 1, h: 2 },
      { id: 'v', type: 'revolve', name: 'D', target: 'r', angle: 180 },
    ];
    expect(volume(buildBody(replicad, allBodySpecs(d)[0]).mesh!)).toBeCloseTo(Math.PI, 1);
    // half circle bulging to the right of the axis → sphere of radius 1
    d.features = [
      { id: 'p', type: 'polyline', name: 'P', points: [{ x: 0, y: 0 }, { x: 0, y: 2 }], bulges: [1, 0], closed: true },
      { id: 'v', type: 'revolve', name: 'D', target: 'p', angle: 360 },
    ];
    const sphere = buildBody(replicad, allBodySpecs(d)[0]);
    expect(sphere.errors).toEqual([]);
    expect(Math.abs(volume(sphere.mesh!))).toBeCloseTo((4 / 3) * Math.PI, 1);
  });

  it('a loft from a square on the ground to a square 3 m up is a box; square to circle works', () => {
    const d = emptyDocument();
    d.features = [
      { id: 'a', type: 'rect', name: 'A', x: 0, y: 0, w: 2, h: 2 },
      { id: 'b', type: 'rect', name: 'B', x: 0, y: 0, w: 2, h: 2, elevation: 3 },
      { id: 'l', type: 'loft', name: 'L', target: 'b', tool: 'a' },
    ];
    expect(rebuild(d).solids).toHaveLength(1);
    expect(rebuild(d).solids[0]).toMatchObject({ y0: 0, y1: 3, profileId: 'a' });
    const box = buildBody(replicad, allBodySpecs(d)[0]);
    expect(box.errors).toEqual([]);
    expect(volume(box.mesh!)).toBeCloseTo(12, 2);
    d.features[1] = { id: 'b', type: 'circle', name: 'B', cx: 1, cy: 1, r: 0.5, elevation: 2 };
    const res = buildBody(replicad, allBodySpecs(d)[0]);
    expect(res.errors).toEqual([]);
    const v = volume(res.mesh!);
    expect(v).toBeGreaterThan(Math.PI * 0.25 * 2);
    expect(v).toBeLessThan(8);
    // both sketches at the same height cannot be lofted
    d.features[1] = { id: 'b', type: 'circle', name: 'B', cx: 1, cy: 1, r: 0.5 };
    expect(rebuild(d).errors).toEqual([{ featureId: 'l', code: 'loft-profiles' }]);
  });
});

describe('free-form: sweep and splines', () => {
  it('a circle swept along a straight line is a cylinder lying along the path', () => {
    const d = emptyDocument();
    d.features = [
      { id: 'c', type: 'circle', name: 'K', cx: 10, cy: 10, r: 0.1 },
      { id: 'p', type: 'polyline', name: 'P', points: [{ x: 0, y: 0 }, { x: 4, y: 0 }], closed: false, elevation: 1 },
      { id: 's', type: 'sweep', name: 'S', target: 'c', path: 'p' },
    ];
    const solids = rebuild(d).solids;
    expect(solids).toHaveLength(1);
    expect(rebuild(d).sketches).toHaveLength(0);
    const res = buildBody(replicad, allBodySpecs(d)[0]);
    expect(res.errors).toEqual([]);
    expect(Math.abs(volume(res.mesh!))).toBeCloseTo(Math.PI * 0.01 * 4, 2);
    const pos = Array.from(res.mesh!.positions);
    const xs = pos.filter((_, i) => i % 3 === 0);
    const ys = pos.filter((_, i) => i % 3 === 1);
    expect(Math.min(...xs)).toBeCloseTo(0, 2);
    expect(Math.max(...xs)).toBeCloseTo(4, 2);
    expect(Math.min(...ys)).toBeCloseTo(0.9, 2);
    expect(Math.max(...ys)).toBeCloseTo(1.1, 2);
  });

  it('a square tube follows an L-shaped path and a smooth spline', () => {
    const d = emptyDocument();
    d.features = [
      { id: 'r', type: 'rect', name: 'R', x: 10, y: 10, w: 0.2, h: 0.2 },
      { id: 'p', type: 'polyline', name: 'P', points: [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 2 }], closed: false },
      { id: 's', type: 'sweep', name: 'S', target: 'r', path: 'p' },
    ];
    const l = buildBody(replicad, allBodySpecs(d)[0]);
    expect(l.errors).toEqual([]);
    expect(Math.abs(volume(l.mesh!))).toBeGreaterThan(0.04 * 4.5);
    d.features[1] = { id: 'p', type: 'polyline', name: 'P', points: [{ x: 0, y: 0 }, { x: 2, y: 1 }, { x: 4, y: 0 }, { x: 6, y: 1 }], closed: false, smooth: true };
    const sp = buildBody(replicad, allBodySpecs(d)[0]);
    expect(sp.errors).toEqual([]);
    expect(Math.abs(volume(sp.mesh!))).toBeGreaterThan(0.04 * 6);
  });

  it('a closed spline profile can be pushed up', () => {
    const d = emptyDocument();
    d.features = [
      { id: 'p', type: 'polyline', name: 'P', points: [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 2 }, { x: 0, y: 2 }], closed: true, smooth: true },
      { id: 'u', type: 'pushpull', name: 'U', target: 'p', distance: 1 },
    ];
    const res = rebuild(d);
    expect(res.errors).toEqual([]);
    expect(res.solids[0].outline.length).toBe(48);
    const v = volume(buildBody(replicad, allBodySpecs(d)[0]).mesh!);
    // the curve runs through the corners and bulges out: bigger than the square, smaller than its circumcircle
    expect(v).toBeGreaterThan(4);
    expect(v).toBeLessThan(2 * Math.PI);
  });
});

describe('single picked edges', () => {
  it('rounds only the edges that were clicked, also edges created by a cut', () => {
    // box 4 × 3 × 2: the vertical edge at plan (4, 0) is at world (4, y, 0)
    const one = plate([{ id: 'f', type: 'fillet', name: 'F', target: 'p', radius: 0.5, edges: 'picked', mode: 'round', points: [{ x: 4, y: 1, z: 0 }] }]);
    const res = buildBody(replicad, allBodySpecs(one)[0]);
    expect(res.errors).toEqual([]);
    // one vertical edge rounded: volume loses (1 − π/4) · r² · height
    expect(volume(res.mesh!)).toBeCloseTo(24 - (1 - Math.PI / 4) * 0.25 * 2, 2);
    const none = plate([{ id: 'f', type: 'fillet', name: 'F', target: 'p', radius: 0.5, edges: 'picked', mode: 'round', points: [] }]);
    expect(volume(buildBody(replicad, allBodySpecs(none)[0]).mesh!)).toBeCloseTo(24, 3);
    // the top rim of a drilled hole (radius 0.5 at plan (2, 1.5), top at y = 2)
    const hole = plate([
      { id: 'c', type: 'circle', name: 'K', cx: 2, cy: 1.5, r: 0.5, elevation: 2 },
      { id: 'h', type: 'pushpull', name: 'H', target: 'c', distance: -1 },
      { id: 'f', type: 'fillet', name: 'F', target: 'p', radius: 0.1, edges: 'picked', mode: 'chamfer', points: [{ x: 2.5, y: 2, z: 1.5 }] },
    ]);
    const h = buildBody(replicad, allBodySpecs(hole)[0]);
    expect(h.errors).toEqual([]);
    expect(volume(h.mesh!)).toBeLessThan(24 - Math.PI * 0.25 - 0.01);
  });
  it('thin plate: one picked edge rounds one edge, not its neighbours within 10 mm', () => {
    // 100 × 60 × 8 mm, top edge at the front; the bottom edge is only 8 mm away
    const thin: FormaDocument = {
      ...emptyDocument(),
      features: [
        { id: 'r', type: 'rect', name: 'R', x: 0, y: 0, w: 0.1, h: 0.06 },
        { id: 'p', type: 'pushpull', name: 'P', target: 'r', distance: 0.008 },
        { id: 'f', type: 'fillet', name: 'F', target: 'p', radius: 0.002, edges: 'picked', mode: 'round', points: [{ x: 0.05, y: 0.008, z: 0.06 }] },
      ],
    };
    const [spec] = allBodySpecs(thin);
    const removed = (1 - Math.PI / 4) * 2 ** 2 * 100; // mm³
    expect(bodyProps(replicad, spec).volume * 1e9).toBeCloseTo(48000 - removed, 1);
  });
  it('an edge that is gone is reported; the ones that are left are still rounded', () => {
    const gone = { x: 9, y: 1, z: 0 };
    const build = (points: { x: number; y: number; z: number }[]) => buildBody(replicad, allBodySpecs(plate([{ id: 'f', type: 'fillet', name: 'F', target: 'p', radius: 0.5, edges: 'picked', mode: 'round', points }]))[0]);
    const all = build([gone]);
    expect(all.errors).toEqual([{ featureId: 'f', code: 'edge-lost' }]);
    expect(volume(all.mesh!)).toBeCloseTo(24, 3);
    const some = build([gone, { x: 4, y: 1, z: 0 }]);
    expect(some.errors).toEqual([{ featureId: 'f', code: 'edge-lost' }]);
    expect(volume(some.mesh!)).toBeCloseTo(24 - (1 - Math.PI / 4) * 0.25 * 2, 2);
  });
  it('hole wizard: plain, countersink, counterbore, from the top and from a side', () => {
    const top = { x: 2, y: 2, z: 1.5 };
    const up = { x: 0, y: 1, z: 0 };
    const vol = (h: object) => {
      const [spec] = allBodySpecs(plate([{ id: 'h', type: 'hole', name: 'H', target: 'p', point: top, normal: up, kind: 'simple', diameter: 0.2, ...h } as FormaDocument['features'][number]]));
      const res = buildBody(replicad, spec);
      expect(res.errors).toEqual([]);
      return volume(res.mesh!);
    };
    const cyl = Math.PI * 0.01 * 2; // r 0.1, through 2 m
    expect(vol({})).toBeCloseTo(24 - cyl, 2);
    expect(vol({ depth: 0.5 })).toBeCloseTo(24 - Math.PI * 0.01 * 0.5, 2);
    // counterbore Ø 0.4 × 0.3 deep
    expect(vol({ kind: 'counterbore', headDiameter: 0.4, headDepth: 0.3 })).toBeCloseTo(24 - cyl - Math.PI * (0.04 - 0.01) * 0.3, 2);
    // countersink 90°: cone frustum from r 0.2 to 0.1, 0.1 deep
    const frustum = (Math.PI * 0.1 * (0.04 + 0.02 + 0.01)) / 3 - Math.PI * 0.01 * 0.1;
    expect(vol({ kind: 'countersink', headDiameter: 0.4, angle: 90 })).toBeCloseTo(24 - cyl - frustum, 2);
    // from the front side (plan y = 3, normal +z): through the 3 m depth
    const [side] = allBodySpecs(plate([{ id: 'h', type: 'hole', name: 'H', target: 'p', point: { x: 2, y: 1, z: 3 }, normal: { x: 0, y: 0, z: 1 }, kind: 'simple', diameter: 0.2 }]));
    const rs = buildBody(replicad, side);
    expect(rs.errors).toEqual([]);
    expect(volume(rs.mesh!)).toBeCloseTo(24 - Math.PI * 0.01 * 3, 2);
  });

  it('exports a moved and turned assembly part where the assembly puts it', async () => {
    const d = plate();
    // 4 × 3 × 2 m box, turned 90° about the vertical, lifted 1 m
    d.parts = [{ id: 'a', name: 'A', bodies: ['p'], move: [0, 1, 0], turn: [0, 90, 0] }];
    const stl = new DataView(await exportBodies(replicad, allBodySpecs(d), 'stl'));
    const n = stl.getUint32(80, true);
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let t = 0; t < n; t++)
      for (let v = 0; v < 3; v++)
        for (let k = 0; k < 3; k++) {
          const x = stl.getFloat32(84 + t * 50 + 12 + v * 12 + k * 4, true);
          min[k] = Math.min(min[k], x);
          max[k] = Math.max(max[k], x);
        }
    // OCC/STL axes in mm: x, y (= −plan y), z up. After 90° the footprint is 3 × 4 m, height 1…3 m
    expect(Math.round(max[0] - min[0])).toBe(3000);
    expect(Math.round(max[1] - min[1])).toBe(4000);
    expect(Math.round(min[2])).toBe(1000);
    expect(Math.round(max[2])).toBe(3000);
    // the centre stays at (2, 1.5) in plan
    expect(Math.round((min[0] + max[0]) / 2)).toBe(2000);
    expect(Math.round((min[1] + max[1]) / 2)).toBe(-1500);
  }, 60000);
  it('turns a smoothed (SubD) body with a moved cage point into a closed STEP solid', async () => {
    const outline = [{ x: 0, y: 0 }, { x: 0.2, y: 0 }, { x: 0.2, y: 0.1 }, { x: 0, y: 0.1 }];
    const m = subdMeshData(outline, 0, 0.05, { levels: 2, crease: true, moves: { '6': [0, 0.03, 0] } });
    const mesh = { positions: Array.from(m.positions), indices: Array.from(m.indices) };
    const solid = meshSolid(replicad, mesh);
    const vol = replicad.measureVolume(solid as never);
    expect(Math.abs(vol)).toBeCloseTo(Math.abs(volume(m)), 6);
    const [spec] = allBodySpecs(plate());
    const step = new TextDecoder().decode(await exportBodies(replicad, [{ ...spec, mesh }], 'step'));
    expect(step).toContain('CLOSED_SHELL');
  }, 60000);
});

describe('Phase 11d: split, variable fillet, revolve axis', () => {
  const build = (doc: FormaDocument) => {
    const [spec] = allBodySpecs(doc);
    return buildBody(replicad, spec);
  };
  const split = (axis: 'x' | 'y' | 'z', offset: number, keep: 'below' | 'above' | 'both', gap = 0) =>
    plate([{ id: 's', type: 'split', name: 'S', target: 'p', axis, offset, keep, gap }]);

  it('keeps the side below or above a horizontal plane, or both', () => {
    expect(volume(build(split('y', 0.5, 'below')).mesh!)).toBeCloseTo(6, 3);
    expect(volume(build(split('y', 0.5, 'above')).mesh!)).toBeCloseTo(18, 3);
    const both = build(split('y', 0.5, 'both', 1)).mesh!;
    expect(volume(both)).toBeCloseTo(24, 3);
    let maxY = -Infinity;
    for (let i = 1; i < both.positions.length; i += 3) maxY = Math.max(maxY, both.positions[i]);
    expect(maxY).toBeCloseTo(3, 4);
  });

  it('splits across x and along the plan depth (z) on the right side', () => {
    expect(volume(build(split('x', 3, 'above')).mesh!)).toBeCloseTo(6, 3);
    expect(volume(build(split('z', 1, 'below')).mesh!)).toBeCloseTo(8, 3);
    expect(volume(build(split('z', 1, 'above')).mesh!)).toBeCloseTo(16, 3);
  });

  it('reports a plane that misses the body', () => {
    expect(build(split('y', 5, 'below')).errors).toEqual([{ featureId: 's', code: 'split-plane' }]);
  });

  it('variable fillet: volume lies between the two constant radii', () => {
    const v = (radius: number, radius2?: number) =>
      volume(build(plate([{ id: 'f', type: 'fillet', name: 'F', target: 'p', radius, ...(radius2 ? { radius2 } : {}), edges: 'vertical', mode: 'round' }])).mesh!);
    const small = v(0.1);
    const large = v(0.3);
    const varied = v(0.1, 0.3);
    expect(varied).toBeLessThan(small - 1e-4);
    expect(varied).toBeGreaterThan(large + 1e-4);
  });

  it('revolves around any edge of the sketch, also at a distance', () => {
    const rv = (axisEdge?: 'left' | 'right' | 'top' | 'bottom', axisGap?: number) => {
      const d = emptyDocument();
      d.features = [
        { id: 'r', type: 'rect', name: 'R', x: 1, y: 0, w: 1, h: 2 },
        { id: 'v', type: 'revolve', name: 'V', target: 'r', angle: 360, ...(axisEdge ? { axisEdge } : {}), ...(axisGap ? { axisGap } : {}) },
      ];
      return volume(build(d).mesh!);
    };
    expect(rv() / (Math.PI * 2)).toBeCloseTo(1, 2); // r 1, h 2
    expect(rv('right') / (Math.PI * 2)).toBeCloseTo(1, 2);
    expect(rv('top') / (Math.PI * 4)).toBeCloseTo(1, 2); // r 2, h 1
    expect(rv('bottom') / (Math.PI * 4)).toBeCloseTo(1, 2);
    expect(rv('left', 1) / (Math.PI * (4 - 1) * 2)).toBeCloseTo(1, 2); // ring from r 1 to 2, h 2
  });
});

describe('Phase 11f: sweep with twist and taper', () => {
  const sweepDoc = (twist?: number, scale?: number, closed = false): FormaDocument => {
    const d = emptyDocument();
    d.features = [
      { id: 'pr', type: 'rect', name: 'Profil', x: 5, y: 5, w: 0.2, h: 0.2 },
      { id: 'pa', type: 'polyline', name: 'Pfad', points: [{ x: 0, y: 0 }, { x: 2, y: 0 }, ...(closed ? [{ x: 2, y: 2 }] : [])], closed },
      { id: 'sw', type: 'sweep', name: 'S', target: 'pr', path: 'pa', ...(twist ? { twist } : {}), ...(scale ? { scale } : {}) },
    ];
    return d;
  };
  const vol = (doc: FormaDocument) => {
    const [spec] = allBodySpecs(doc);
    const b = buildBody(replicad, spec);
    expect(b.errors).toEqual([]);
    return volume(b.mesh!);
  };

  it('a twisted square bar keeps its volume', () => {
    expect(vol(sweepDoc()) / 0.08).toBeCloseTo(1, 2);
    expect(vol(sweepDoc(90)) / 0.08).toBeCloseTo(1, 1);
  });

  it('tapering to half the size: frustum volume', () => {
    // a²·L·(1 + k + k²)/3 with k = 0.5
    expect(vol(sweepDoc(undefined, 0.5)) / ((0.08 * 1.75) / 3)).toBeCloseTo(1, 1);
  });

  it('closed paths cannot be twisted', () => {
    expect(rebuild(sweepDoc(90, undefined, true)).errors).toEqual([{ featureId: 'sw', code: 'sweep-twist' }]);
  });
});

describe('Phase 11g: move a flat face', () => {
  const mv = (point: { x: number; y: number; z: number }, normal: { x: number; y: number; z: number }, distance: number) => {
    const [spec] = allBodySpecs(plate([{ id: 'm', type: 'moveface', name: 'M', target: 'p', point, normal, distance }]));
    return buildBody(replicad, spec);
  };
  it('outwards adds material, inwards removes it, on the top and on a side', () => {
    expect(volume(mv({ x: 2, y: 2, z: 1.5 }, { x: 0, y: 1, z: 0 }, 1).mesh!)).toBeCloseTo(36, 3);
    expect(volume(mv({ x: 2, y: 2, z: 1.5 }, { x: 0, y: 1, z: 0 }, -0.5).mesh!)).toBeCloseTo(18, 3);
    expect(volume(mv({ x: 4, y: 1, z: 1.5 }, { x: 1, y: 0, z: 0 }, 1).mesh!)).toBeCloseTo(30, 3);
    // the front face (plan y = 3 → world z = 3)
    expect(volume(mv({ x: 2, y: 1, z: 3 }, { x: 0, y: 0, z: 1 }, 1).mesh!)).toBeCloseTo(32, 3);
  });
  it('a face that is not there any more is reported', () => {
    expect(mv({ x: 2, y: 5, z: 1.5 }, { x: 0, y: 1, z: 0 }, 1).errors).toEqual([{ featureId: 'm', code: 'face-move' }]);
  });
});

describe('Phase 12a: collision check', () => {
  it('finds overlapping bodies, ignores touching and separate ones, and follows assembly placement', () => {
    const d = emptyDocument();
    d.features = [
      { id: 'r1', type: 'rect', name: 'A', x: 0, y: 0, w: 1, h: 1 },
      { id: 'a', type: 'pushpull', name: 'A', target: 'r1', distance: 1 },
      { id: 'r2', type: 'rect', name: 'B', x: 0.5, y: 0.5, w: 1, h: 1 },
      { id: 'b', type: 'pushpull', name: 'B', target: 'r2', distance: 1 },
      { id: 'r3', type: 'rect', name: 'C', x: 1.5, y: 0, w: 1, h: 0.4 },
      { id: 'c', type: 'pushpull', name: 'C', target: 'r3', distance: 1 },
      { id: 'r4', type: 'rect', name: 'D', x: 5, y: 5, w: 1, h: 1 },
      { id: 'dd', type: 'pushpull', name: 'D', target: 'r4', distance: 1 },
    ];
    // A and B share 0.5 × 0.5 × 1; C only touches B's side; D is far away
    const found = interferences(replicad, allBodySpecs(d));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ a: 'a', b: 'b' });
    expect(found[0].volume).toBeCloseTo(0.25, 6);
    // moving part D onto A makes a second collision
    d.parts = [{ id: 'p', name: 'D', bodies: ['dd'], move: [-5, 0, -5] }];
    const again = interferences(replicad, allBodySpecs(d));
    expect(again.map((c) => [c.a, c.b].sort().join('-')).sort()).toEqual(['a-b', 'a-dd', 'b-dd']);
  });
});

describe('Phase 16: mould (core and cavity)', () => {
  const build = (doc: FormaDocument) => {
    const [spec] = allBodySpecs(doc);
    return buildBody(replicad, spec);
  };
  // a box 4 × 3 × 2 hollowed with 0,1 walls, open at the top: parted at its rim (height 2)
  const housing = (gap: number) =>
    plate([
      { id: 's', type: 'shell', name: 'S', target: 'p', thickness: 0.1 },
      { id: 'm', type: 'mold', name: 'M', target: 'p', parting: 2, margin: 0.5, shrink: 0, gap },
    ]);
  const part = 24 - 3.8 * 2.8 * 1.9;
  const piece = (m: { positions: Float32Array; indices: Uint32Array }, lo: number, hi: number) => {
    const keep: number[] = [];
    for (let i = 0; i < m.indices.length; i += 3) {
      const y = (m.positions[m.indices[i] * 3 + 1] + m.positions[m.indices[i + 1] * 3 + 1] + m.positions[m.indices[i + 2] * 3 + 1]) / 3;
      if (y >= lo && y <= hi) keep.push(m.indices[i], m.indices[i + 1], m.indices[i + 2]);
    }
    return volume({ positions: m.positions, indices: new Uint32Array(keep) });
  };

  it('closed: the block minus the part', () => {
    const r = build(housing(0));
    expect(r.errors).toEqual([]);
    expect(volume(r.mesh!)).toBeCloseTo(5 * 4 * 3 - part, 2);
  });

  it('opened: core below, part, cavity on top with the inner pin', () => {
    const r = build(housing(10));
    expect(r.errors).toEqual([]);
    const m = r.mesh!;
    // core: block below the rim without the inside of the housing
    expect(piece(m, -1, 3)).toBeCloseTo(5 * 4 * 2.5 - part - 3.8 * 2.8 * 1.9, 2);
    expect(piece(m, 9, 13)).toBeCloseTo(part, 2);
    // cavity: the lid plus the pin that fills the housing
    expect(piece(m, 19, 23)).toBeCloseTo(5 * 4 * 0.5 + 3.8 * 2.8 * 1.9, 2);
  });

  it('shrinkage grows the hollow, a parting plane outside the block is an error', () => {
    const grown = build(plate([{ id: 'm', type: 'mold', name: 'M', target: 'p', parting: 0, margin: 0.5, shrink: 0.01, gap: 0 }]));
    // the part grows about its centre (4,04 × 3,03 × 2,02), the block keeps its wall around it
    expect(volume(grown.mesh!)).toBeCloseTo(5.04 * 4.03 * 3.02 - 24 * 1.01 ** 3, 2);
    const bad = build(plate([{ id: 'm', type: 'mold', name: 'M', target: 'p', parting: 9, margin: 0.5, shrink: 0, gap: 0 }]));
    expect(bad.errors.map((e) => e.code)).toContain('mold-geometry');
  });
});

describe('Phase 16e: surface between two open lines, thickened', () => {
  it('a flat strip between two parallel lines becomes a plate of the thickness', () => {
    const d = emptyDocument();
    d.features = [
      { id: 'a', type: 'polyline', name: 'A', points: [{ x: 0, y: 0 }, { x: 4, y: 0 }], closed: false },
      { id: 'b', type: 'polyline', name: 'B', points: [{ x: 0, y: 3 }, { x: 4, y: 3 }], closed: false, elevation: 2 },
      { id: 'l', type: 'loft', name: 'L', target: 'a', tool: 'b', thickness: 0.1 },
    ] as FormaDocument['features'];
    const res = rebuild(d);
    expect(res.errors).toEqual([]);
    const [spec] = allBodySpecs(d);
    const r = buildBody(replicad, spec);
    expect(r.errors).toEqual([]);
    // a sloped strip 4 long, √(3² + 2²) wide, 0,1 thick
    expect(Math.abs(volume(r.mesh!))).toBeCloseTo(4 * Math.sqrt(13) * 0.1, 3);
  });

  it('a curved line gives a curved shell', () => {
    const d = emptyDocument();
    d.features = [
      { id: 'a', type: 'polyline', name: 'A', points: [{ x: 0, y: 0 }, { x: 4, y: 0 }], bulges: [0.4], closed: false },
      { id: 'b', type: 'polyline', name: 'B', points: [{ x: 0, y: 0 }, { x: 4, y: 0 }], closed: false, elevation: 2 },
      { id: 'l', type: 'loft', name: 'L', target: 'a', tool: 'b', thickness: 0.05 },
    ] as FormaDocument['features'];
    const [spec] = allBodySpecs(d);
    const r = buildBody(replicad, spec);
    expect(r.errors).toEqual([]);
    expect(Math.abs(volume(r.mesh!))).toBeGreaterThan(4 * 2 * 0.05 * 0.9);
  });

  it('an ellipse sketch is drawn exactly: volume π·rx·ry·h, turned by its angle', () => {
    const e = { cx: 1, cy: 2, rx: 3, ry: 1, rot: Math.PI / 2 };
    const d = emptyDocument();
    d.features = [
      { id: 'el', type: 'polyline', name: 'E', points: ellipsePoints(e), closed: true, ellipse: e },
      { id: 'p', type: 'pushpull', name: 'P', target: 'el', distance: 2 },
    ];
    const [spec] = allBodySpecs(d);
    expect(spec.profile.kind === 'poly' && spec.profile.ellipse).toBeTruthy();
    const k = bodyProps(replicad, spec);
    expect(k.volume).toBeCloseTo(Math.PI * 3 * 1 * 2, 4);
    // turned 90°: long along plan y (OCC y is minus plan y)
    k.center.forEach((v, i) => expect(v).toBeCloseTo([1, -2, 1][i], 6));
    const r = buildBody(replicad, spec);
    const pos = r.mesh!.positions;
    let maxX = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < pos.length; i += 3) {
      maxX = Math.max(maxX, pos[i]);
      maxZ = Math.max(maxZ, pos[i + 2]);
    }
    expect(maxX).toBeCloseTo(2, 3); // cx + ry
    expect(maxZ).toBeCloseTo(5, 3); // plan y: cy + rx
  });
});

describe('sheet metal in the kernel', () => {
  it('an edge flange is fused to the sheet: volume grows by the quarter ring and the flange', () => {
    const t = 0.002;
    const docOf = (flanges?: unknown[]) =>
      ({
        ...emptyDocument(),
        features: [
          { id: 'l', type: 'polyline', name: 'Linie', points: [{ x: 0, y: 0 }, { x: 0.1, y: 0 }], closed: false },
          { id: 's', type: 'pushpull', name: 'Blech', target: 'l', distance: 0.05, sheet: { thickness: t, radius: t, ...(flanges ? { flanges } : {}) } },
        ],
      }) as FormaDocument;
    const plain = buildBody(replicad, allBodySpecs(docOf())[0]);
    const flanged = buildBody(replicad, allBodySpecs(docOf([{ piece: 0, edge: 'top', length: 0.02 }]))[0]);
    expect(flanged.errors).toEqual([]);
    const v0 = volume(plain.mesh!);
    const v1 = volume(flanged.mesh!);
    expect(v0).toBeCloseTo(0.1 * 0.05 * t, 8);
    const ring = (Math.PI / 4) * ((2 * t) ** 2 - t ** 2);
    const flange = (0.02 - 2 * t) * t;
    expect((v1 - v0) / ((ring + flange) * 0.1)).toBeCloseTo(1, 1);
  });
});

describe('modelled threads', () => {
  it('an M6 thread hole cut as a helix: less volume than the tap hole alone, drawings stay plain', () => {
    const docOf = (modelled: boolean) =>
      ({
        ...emptyDocument(),
        features: [
          { id: 'r', type: 'rect', name: 'R', x: 0, y: 0, w: 0.02, h: 0.02 },
          { id: 'p', type: 'pushpull', name: 'P', target: 'r', distance: 0.01 },
          { id: 'h', type: 'hole', name: 'H', target: 'p', point: { x: 0.01, y: 0.01, z: 0.01 }, normal: { x: 0, y: 1, z: 0 }, kind: 'thread', diameter: 0.005, thread: 'M6', ...(modelled ? { modelled: true } : {}) },
        ],
      }) as FormaDocument;
    const plainSpec = allBodySpecs(docOf(false))[0];
    const threadSpec = allBodySpecs(docOf(true))[0];
    expect(threadSpec.holes![0].threadGeo).toEqual({ major: 0.006, pitch: 0.001 });
    expect(plainSpec.holes![0].threadGeo).toBeUndefined();
    const plain = buildBody(replicad, plainSpec);
    const t0 = Date.now();
    const threaded = buildBody(replicad, threadSpec);
    const ms = Date.now() - t0;
    expect(threaded.errors).toEqual([]);
    const v0 = volume(plain.mesh!);
    const v1 = volume(threaded.mesh!);
    // block 20×20×10 minus Ø5 → minus the groove (about the ring between Ø5 and Ø6 half filled)
    expect(v0).toBeCloseTo(0.02 * 0.02 * 0.01 - Math.PI * 0.0025 ** 2 * 0.01, 8);
    const ring = Math.PI * (0.003 ** 2 - 0.0025 ** 2) * 0.01;
    expect(v0 - v1).toBeGreaterThan(ring * 0.25);
    expect(v0 - v1).toBeLessThan(ring * 0.75);
    expect(ms).toBeLessThan(20_000);
    expect(threaded.mesh!.indices.length).toBeGreaterThan(plain.mesh!.indices.length * 5);
  }, 60_000);
});

describe('external threads', () => {
  it('an M8 shaft with a 15 mm modelled thread from its bottom end: the groove takes a good part of the thread ring', () => {
    const docOf = (modelled: boolean) =>
      ({
        ...emptyDocument(),
        features: [
          { id: 'c', type: 'circle', name: 'K', cx: 0, cy: 0, r: 0.004 },
          { id: 'p', type: 'pushpull', name: 'Welle', target: 'c', distance: 0.03 },
        ],
        threads: [{ id: 't', body: 'p', size: 'M8', start: [0, 0, 0], dir: [0, 1, 0], length: 0.015, ...(modelled ? { modelled: true } : {}) }],
      }) as FormaDocument;
    const plainSpec = allBodySpecs(docOf(false))[0];
    const threadSpec = allBodySpecs(docOf(true))[0];
    expect(plainSpec.extThreads).toBeUndefined();
    expect(threadSpec.extThreads).toEqual([{ id: 't', start: { x: 0, y: 0, z: 0 }, dir: { x: 0, y: 1, z: 0 }, major: 0.008, pitch: 0.00125, length: 0.015 }]);
    const plain = buildBody(replicad, plainSpec);
    const threaded = buildBody(replicad, threadSpec);
    expect(threaded.errors).toEqual([]);
    const v0 = volume(plain.mesh!);
    const v1 = volume(threaded.mesh!);
    expect(v0).toBeCloseTo(Math.PI * 0.004 ** 2 * 0.03, 8);
    // thread ring between the root (d − 1.2268·P) and the major diameter over 15 mm
    const rRoot = 0.004 - 0.6134 * 0.00125;
    const ring = Math.PI * (0.004 ** 2 - rRoot ** 2) * 0.015;
    expect(v0 - v1).toBeGreaterThan(ring * 0.3);
    expect(v0 - v1).toBeLessThan(ring * 0.9);
    // the groove really reaches the root diameter (a dropped cut would leave every point at r = 4 mm)
    const p = threaded.mesh!.positions;
    let rMin = 1;
    for (let i = 0; i < p.length; i += 3) rMin = Math.min(rMin, Math.hypot(p[i], p[i + 2]));
    expect(rMin).toBeCloseTo(rRoot, 5);
    expect(threaded.mesh!.indices.length).toBeGreaterThan(plain.mesh!.indices.length * 10);
  }, 120_000);
});

describe('guided loft in the kernel', () => {
  it('a vase: two Ø40 circles, a guide bulging to Ø60, more volume than the plain cylinder', () => {
    const doc = (guide: boolean) =>
      ({
        ...emptyDocument(),
        features: [
          { id: 'a', type: 'circle', name: 'Kreis 1', cx: 0, cy: 0, r: 0.02 },
          { id: 'b', type: 'circle', name: 'Kreis 2', cx: 0, cy: 0, r: 0.02, elevation: 0.1 },
          ...(guide ? [{ id: 'g', type: 'polyline', name: 'Führung', points: [{ x: 0.02, y: 0 }, { x: 0.03, y: 0.05 }, { x: 0.02, y: 0.1 }], closed: false, face: { origin: { x: 0, y: 0 }, u: { x: 1, y: 0 } } }] : []),
          { id: 'l', type: 'loft', name: 'Loft 1', target: 'a', tool: 'b', ...(guide ? { guide: 'g' } : {}) },
        ],
      }) as FormaDocument;
    const plain = buildBody(replicad, allBodySpecs(doc(false))[0]);
    const vase = buildBody(replicad, allBodySpecs(doc(true))[0]);
    expect(vase.errors).toEqual([]);
    const v0 = volume(plain.mesh!);
    const v1 = volume(vase.mesh!);
    expect(v0).toBeCloseTo(Math.PI * 0.02 ** 2 * 0.1, 6);
    expect(v1).toBeGreaterThan(v0 * 1.4);
    expect(v1).toBeLessThan(Math.PI * 0.03 ** 2 * 0.1);
  }, 60_000);
});
