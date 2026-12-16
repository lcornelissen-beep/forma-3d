import { describe, expect, it } from 'vitest';
import { emptyDocument, faceAt, faceToWorld, worldToFace, type FormaDocument } from './model';
import { rebuild } from './rebuild';
import { allBodySpecs } from '../kernel/spec';

const doc = (features: FormaDocument['features']) => ({ ...emptyDocument(), features });
// box 0..4 × 0..2 (plan), 0..3 high
const box: FormaDocument['features'] = [
  { id: 'r', type: 'rect', name: 'R', x: 0, y: 0, w: 4, h: 2 },
  { id: 'pp', type: 'pushpull', name: 'PP', target: 'r', distance: 3 },
];

describe('sketches on side faces', () => {
  it('builds a plane from a picked face and maps points both ways', () => {
    // front face of the box: plan y = 2, normal +z (three)
    const f = faceAt({ x: 1.3, y: 1, z: 2 }, { x: 0, y: 0, z: 1 }, 'pp')!;
    expect(f.host).toBe('pp');
    const w = faceToWorld(f, { x: 0.5, y: 1.5 });
    expect(w.z).toBeCloseTo(2);
    expect(w.y).toBeCloseTo(1.5);
    const back = worldToFace(f, w);
    expect(back.x).toBeCloseTo(0.5);
    expect(back.y).toBeCloseTo(1.5);
    // same face from another point gives the same plane
    expect(faceAt({ x: 3.7, y: 2.5, z: 2 }, { x: 0, y: 0, z: 1 })!.origin).toEqual(f.origin);
    expect(faceAt({ x: 0, y: 3, z: 0 }, { x: 0, y: 1, z: 0 })).toBeNull();
  });

  it('pulls a face sketch out as a new body along the face normal', () => {
    const face = faceAt({ x: 4, y: 1, z: 1 }, { x: 1, y: 0, z: 0 }, 'pp')!; // right face x = 4
    const d = doc([
      ...box,
      { id: 's', type: 'rect', name: 'S', x: -1.5, y: 1, w: 1, h: 1, face },
      { id: 'pp2', type: 'pushpull', name: 'PP2', target: 's', distance: 0.5 },
    ]);
    const res = rebuild(d);
    expect(res.errors).toEqual([]);
    const s = res.solids.find((x) => x.id === 'pp2')!;
    expect(s.side).toBeDefined();
    expect(s.y0).toBeCloseTo(1);
    expect(s.y1).toBeCloseTo(2);
    const xs = s.outline.map((p) => p.x);
    expect(Math.min(...xs)).toBeCloseTo(4);
    expect(Math.max(...xs)).toBeCloseTo(4.5);
  });

  it('pushing a face sketch in cuts a pocket into the host body', () => {
    const face = faceAt({ x: 2, y: 1, z: 2 }, { x: 0, y: 0, z: 1 }, 'pp')!; // front face
    const d = doc([
      ...box,
      { id: 'c', type: 'circle', name: 'C', cx: 2, cy: 1.5, r: 0.4, face },
      { id: 'pp2', type: 'pushpull', name: 'PP2', target: 'c', distance: -2 },
    ]);
    const res = rebuild(d);
    expect(res.errors).toEqual([]);
    expect(res.solids).toHaveLength(1);
    const host = res.solids[0];
    expect(host.booleans).toHaveLength(1);
    expect(host.booleans[0].feature.op).toBe('subtract');
    const specs = allBodySpecs(d);
    expect(specs[0].booleans[0].body.side?.length).toBeCloseTo(2.01);
  });

  it('face sketches cannot be revolved or used as plan geometry', () => {
    const face = faceAt({ x: 2, y: 1, z: 2 }, { x: 0, y: 0, z: 1 })!;
    const d = doc([
      { id: 'c', type: 'circle', name: 'C', cx: 2, cy: 1.5, r: 0.4, face },
      { id: 'rv', type: 'revolve', name: 'RV', target: 'c', angle: 360 } as FormaDocument['features'][number],
    ]);
    expect(rebuild(d).errors.map((e) => e.code)).toContain('revolve-profile');
  });
});
