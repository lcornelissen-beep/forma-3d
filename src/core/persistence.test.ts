import { describe, expect, it } from 'vitest';
import { deserialize, serialize } from './persistence';
import { emptyDocument, type Feature } from './model';

/** One feature of every type: a saved file must open again (also the autosave after a reload). */
const all: Feature[] = [
  { id: 'r', type: 'rect', name: 'R', x: 0, y: 0, w: 1, h: 1 },
  { id: 'p', type: 'pushpull', name: 'P', target: 'r', distance: 1 },
  { id: 'c', type: 'circle', name: 'C', cx: 0, cy: 0, r: 1 },
  { id: 'l', type: 'polyline', name: 'L', points: [{ x: 0, y: 0 }, { x: 1, y: 0 }], closed: false },
  { id: 'f', type: 'fillet', name: 'F', target: 'p', radius: 0.1, edges: 'vertical', mode: 'round' },
  { id: 'b', type: 'boolean', name: 'B', target: 'p', tool: 'p', op: 'union' },
  { id: 's', type: 'shell', name: 'S', target: 'p', thickness: 0.01 },
  { id: 'm', type: 'pattern', name: 'M', target: 'p', kind: 'linear', count: 2, dx: 1, dy: 0, cx: 0, cy: 0, angle: 360, axis: 'x' },
  { id: 'w', type: 'wall', name: 'W', points: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }], closed: true, thickness: 0.2, height: 2.5, justify: 'center' },
  { id: 'o', type: 'opening', name: 'O', target: 'w', kind: 'door', segment: 0, offset: 1, width: 1, height: 2, sill: 0 },
  { id: 'sl', type: 'slab', name: 'SL', target: 'w', kind: 'floor', thickness: 0.25 },
  { id: 'rf', type: 'roof', name: 'RF', target: 'w', kind: 'gable', pitch: 35, overhang: 0.5, thickness: 0.25, ridge: 'x' },
  { id: 'st', type: 'stair', name: 'ST', start: { x: 1, y: 1 }, angle: 0, width: 1, height: 2.75, steps: 16, going: 0.28, shape: 'L', turn: 'right' },
  { id: 'rv', type: 'revolve', name: 'RV', target: 'r', angle: 360 },
  { id: 'lo', type: 'loft', name: 'LO', target: 'r', tool: 'c' },
  { id: 'sw', type: 'sweep', name: 'SW', target: 'c', path: 'l' },
  { id: 'h', type: 'hole', name: 'H', target: 'p', point: { x: 0.5, y: 1, z: 0.5 }, normal: { x: 0, y: 1, z: 0 }, kind: 'countersink', diameter: 0.0066, headDiameter: 0.013, angle: 90 },
  { id: 'fp', type: 'fillet', name: 'FP', target: 'p', radius: 0.1, edges: 'picked', mode: 'round', points: [{ x: 0.5, y: 1, z: 0 }] },
];

describe('file format', () => {
  it('opens every feature type it saves', () => {
    const doc = { ...emptyDocument(), features: all };
    expect(deserialize(serialize(doc)).features.map((f) => f.type)).toEqual(all.map((f) => f.type));
  });
  it('still rejects broken features', () => {
    const doc = { ...emptyDocument(), features: [{ ...all[11], pitch: 'steil' } as unknown as Feature] };
    expect(() => deserialize(serialize(doc))).toThrow('error.file.corrupt');
  });
});

describe('drawing title block in the file', () => {
  it('keeps valid fields and drops broken ones', () => {
    const doc = { ...emptyDocument(), sheet: { number: 'X-1', tolerance: 'm' as const, ra: 1.6, revisions: [{ index: 'A', date: '1.1.2027', text: 'neu' }] } };
    expect(deserialize(serialize(doc)).sheet).toEqual(doc.sheet);
    const bad = JSON.parse(serialize(doc));
    bad.sheet = { number: 5, tolerance: 'x', ra: -1, revisions: [{ index: 1 }] };
    expect(deserialize(JSON.stringify(bad)).sheet).toBeUndefined();
  });
});
