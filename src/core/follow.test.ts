import { describe, expect, it } from 'vitest';
import { followBodies } from './follow';
import { emptyDocument, updateFeature, type Feature, type FormaDocument, type HoleFeature } from './model';

const mm = 0.001;
const up = { x: 0, y: 1, z: 0 };
const hole = (id: string, x: number, y: number, z: number, more: Partial<HoleFeature> = {}): Feature => ({ id, type: 'hole', name: id, target: 'p', point: { x: x * mm, y: y * mm, z: z * mm }, normal: up, kind: 'simple', diameter: 9 * mm, ...more });
const doc = (extra: Feature[], w = 100, h = 60, t = 10): FormaDocument => ({
  ...emptyDocument(),
  features: [{ id: 'r', type: 'rect', name: 'R', x: 0, y: 0, w: w * mm, h: h * mm }, { id: 'p', type: 'pushpull', name: 'P', target: 'r', distance: t * mm }, ...extra],
});
const at = (d: FormaDocument, id: string) => {
  const { x, y, z } = (d.features.find((f) => f.id === id) as HoleFeature).point;
  return [x, y, z].map((v) => Math.round(v * 1e5) / 100);
};
const edit = (d: FormaDocument, id: string, patch: object) => followBodies(d, updateFeature(d, id, patch as Partial<Feature>)).doc;

describe('features follow the body they sit on', () => {
  it('wider and thicker plate: corner holes keep the edge distance, the middle one stays in the middle', () => {
    const d = doc([hole('a', 10, 10, 10), hole('b', 90, 10, 50), hole('m', 50, 10, 30, { depth: 5 * mm, diameter: 12 * mm })]);
    const n = edit(edit(d, 'r', { w: 0.14 }), 'p', { distance: 0.015 });
    expect(at(n, 'a')).toEqual([10, 15, 10]);
    expect(at(n, 'b')).toEqual([130, 15, 50]);
    expect(at(n, 'm')).toEqual([70, 15, 30]);
  });
  it('an evenly spaced row keeps its spacing', () => {
    const n = edit(doc([10, 30, 50].map((x) => hole(`h${x}`, x, 10, 10))), 'r', { w: 0.14 });
    expect([10, 30, 50].map((x) => at(n, `h${x}`)[0])).toEqual([10, 30, 50]);
    const c = edit(doc([30, 50, 70].map((x) => hole(`h${x}`, x, 10, 10))), 'r', { w: 0.14 });
    expect([30, 50, 70].map((x) => at(c, `h${x}`)[0])).toEqual([50, 70, 90]);
  });
  it('bolt circle on a flange stays when the flange grows', () => {
    const d: FormaDocument = { ...emptyDocument(), features: [{ id: 'r', type: 'circle', name: 'C', cx: 0, cy: 0, r: 0.05 }, { id: 'p', type: 'pushpull', name: 'P', target: 'r', distance: 0.01 }, hole('a', 28, 10, 28)] };
    expect(at(edit(d, 'r', { r: 0.06 }), 'a')).toEqual([28, 10, 28]);
  });
  it('side hole and picked edge stay on their faces', () => {
    const d = doc([hole('s', 100, 5, 30, { normal: { x: 1, y: 0, z: 0 } }), { id: 'f', type: 'fillet', name: 'F', target: 'p', radius: 0.002, edges: 'picked', mode: 'round', points: [{ x: 0.05, y: 0.01, z: 0.06 }] }]);
    const n = edit(edit(d, 'r', { w: 0.14, h: 0.08 }), 'p', { distance: 0.02 });
    expect(at(n, 's')).toEqual([140, 10, 40]);
    expect(n.features.find((f) => f.id === 'f')).toMatchObject({ points: [{ x: 0.07, y: 0.02, z: 0.08 }] });
  });
  it('a rounded hole rim, a thread and a tolerance go with their hole, not with the nearer edge', () => {
    const d: FormaDocument = {
      ...doc([hole('m', 50, 10, 30, { diameter: 20 * mm }), { id: 'f', type: 'fillet', name: 'F', target: 'p', radius: 0.001, edges: 'picked', mode: 'chamfer', points: [{ x: 0.06, y: 0.01, z: 0.03 }, { x: 0.04, y: 0, z: 0.03 }] }]),
      pmi: [{ id: 'n', kind: 'surface', ra: 1.6, body: 'p', p: [0.04, 0.005, 0.03], n: [1, 0, 0] }],
    };
    const n = edit(d, 'r', { w: 0.14 });
    expect(n.features.find((f) => f.id === 'f')).toMatchObject({ points: [{ x: 0.08, y: 0.01, z: 0.03 }, { x: 0.06, y: 0, z: 0.03 }] });
    expect(n.pmi![0].p).toEqual([0.06, 0.005, 0.03]);
    expect(edit(d, 'p', { distance: 0.02 }).features.find((f) => f.id === 'f')).toMatchObject({ points: [{ x: 0.06, y: 0.02, z: 0.03 }, { x: 0.04, y: 0, z: 0.03 }] });
  });
  it('a merged boss and the hole on top of it go along', () => {
    const boss: Feature[] = [
      { id: 'c', type: 'circle', name: 'C', cx: 0.05, cy: 0.03, r: 0.015, elevation: 0.01 },
      { id: 'b', type: 'pushpull', name: 'B', target: 'c', distance: 0.02 },
      { id: 'u', type: 'boolean', name: 'U', op: 'union', target: 'p', tool: 'b' },
      hole('t', 50, 30, 30),
    ];
    const n = edit(edit(doc(boss), 'r', { w: 0.14 }), 'p', { distance: 0.015 });
    expect(n.features.find((f) => f.id === 'c')).toMatchObject({ cx: 0.07, cy: 0.03, elevation: 0.015 });
    expect(at(n, 't')).toEqual([70, 35, 30]);
  });
  it('a pocket keeps its depth when the plate gets thicker', () => {
    const d = doc([{ id: 'c', type: 'rect', name: 'C', x: 0.08, y: 0.02, w: 0.01, h: 0.02, elevation: 0.01 }, { id: 'q', type: 'pushpull', name: 'Q', target: 'c', distance: -0.004 }]);
    const n = edit(edit(d, 'p', { distance: 0.02 }), 'r', { w: 0.14 });
    expect(n.features.find((f) => f.id === 'c')).toMatchObject({ x: 0.12, y: 0.02, elevation: 0.02 });
  });
  it('a distance placed on a sketch keeps its value and wins over the nearer edge', () => {
    const d = doc([
      { id: 'c', type: 'rect', name: 'C', x: 0.02, y: 0.02, w: 0.01, h: 0.02, elevation: 0.01, dims: [{ kind: 'dist', axis: 'x', pt: 1, to: 0.1, off: 0.01 }] },
      { id: 'q', type: 'pushpull', name: 'Q', target: 'c', distance: -0.004 },
    ]);
    expect(edit(d, 'r', { w: 0.14 }).features.find((f) => f.id === 'c')).toMatchObject({ x: 0.06, y: 0.02, dims: [{ to: 0.14 }] });
  });
  it('a hand-set drawing dimension over the width shows the new width', () => {
    const d = { ...doc([]), sheet: { dims: [{ view: 'top' as const, a: [0, 0] as [number, number], b: [100, 0] as [number, number], dir: 'h' as const, off: -8 }] } };
    expect(edit(d, 'r', { w: 0.14 }).sheet!.dims![0]).toMatchObject({ a: [0, 0], b: [140, 0] });
  });
  it('what the edit itself moved, and unrelated edits, stay as they are', () => {
    const d = doc([hole('a', 90, 10, 10)]);
    expect(at(edit(d, 'a', { point: { x: 0.08, y: 0.01, z: 0.01 } }), 'a')).toEqual([80, 10, 10]);
    const same = updateFeature(d, 'r', { name: 'X' });
    expect(followBodies(d, same)).toEqual({ doc: same, count: 0 });
  });
});
