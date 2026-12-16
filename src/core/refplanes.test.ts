import { describe, expect, it } from 'vitest';
import { emptyDocument, faceAt, faceAxes, faceToWorld, sameFace, worldToFace, type FormaDocument } from './model';
import { rebuild } from './rebuild';
import { workPlaneFace } from './store';
import { sideFootprint, sideHeights } from './arch';

const doc = (features: FormaDocument['features']) => ({ ...emptyDocument(), features });
const s2 = Math.SQRT1_2;

describe('reference planes and sloped faces (phase 10f)', () => {
  it('a 45° roof face becomes a sloped sketch plane; points map both ways', () => {
    // face rising towards −z (plan y), outward normal up and towards +z
    const f = faceAt({ x: 1, y: 2, z: 0.5 }, { x: 0, y: s2, z: s2 }, 'roof')!;
    expect(f.tilt).toBeCloseTo(Math.PI / 4, 9);
    const ax = faceAxes(f);
    // u, v, n orthonormal
    const dot = (a: typeof ax.u, b: typeof ax.u) => a.x * b.x + a.y * b.y + a.z * b.z;
    expect(dot(ax.u, ax.v)).toBeCloseTo(0, 12);
    expect(dot(ax.u, ax.n)).toBeCloseTo(0, 12);
    expect(dot(ax.v, ax.n)).toBeCloseTo(0, 12);
    expect(dot(ax.n, ax.n)).toBeCloseTo(1, 12);
    expect(ax.n.y).toBeCloseTo(s2, 9);
    // the picked point lies on the plane, sketch y runs up the slope
    const p = worldToFace(f, { x: 1, y: 2, z: 0.5 });
    const w = faceToWorld(f, p);
    expect(w.x).toBeCloseTo(1, 9);
    expect(w.y).toBeCloseTo(2, 9);
    expect(w.z).toBeCloseTo(0.5, 9);
    const up = faceToWorld(f, { x: p.x, y: p.y + 1 });
    expect(up.y - 2).toBeCloseTo(s2, 9);
    expect(up.z - 0.5).toBeCloseTo(-s2, 9);
    // another point of the same face gives the same plane
    expect(sameFace(f, faceAt({ x: -3, y: 2.5, z: 0 }, { x: 0, y: s2, z: s2 })!)).toBe(true);
    expect(sameFace(f, faceAt({ x: -3, y: 2.6, z: 0 }, { x: 0, y: s2, z: s2 })!)).toBe(false);
  });

  it('flat top faces stay plan sketches', () => {
    expect(faceAt({ x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: 0 })).toBeNull();
    expect(faceAt({ x: 0, y: 1, z: 0 }, { x: 0.01, y: 1, z: 0 })).toBeNull();
  });

  it('vertical faces keep the old form (no tilt, no base)', () => {
    const f = faceAt({ x: 4, y: 1, z: 1 }, { x: 1, y: 0, z: 0 })!;
    expect(f.tilt).toBeUndefined();
    expect(f.base).toBeUndefined();
  });

  it('offset and angled main planes', () => {
    const front = workPlaneFace('front', 0.05)!;
    expect(faceToWorld(front, { x: 0.01, y: 0.02 })).toEqual({ x: 0.01, y: 0.02, z: 0.05 });
    const right = workPlaneFace('right', 0.03)!;
    expect(faceToWorld(right, { x: 0, y: 0 }).x).toBeCloseTo(0.03, 12);
    const tilted = workPlaneFace('front', 0, 30)!;
    expect(faceAxes(tilted).n.y).toBeCloseTo(0.5, 9);
    // top plane turned by 20°: normal leans 20° from straight up
    const top = workPlaneFace('top', 0.1, 20)!;
    const n = faceAxes(top).n;
    expect(Math.acos(n.y) * (180 / Math.PI)).toBeCloseTo(20, 6);
    // the offset is measured along the normal
    const o = faceAxes(top).o;
    expect(o.x * n.x + o.y * n.y + o.z * n.z).toBeCloseTo(0.1, 9);
    expect(workPlaneFace('top', 0.1, 0)).toBeNull();
  });

  it('pulls a sketch on a sloped face out square to the face', () => {
    const face = workPlaneFace('front', 0, 45)!;
    const d = doc([
      { id: 'r', type: 'rect', name: 'R', x: 0, y: 0, w: 1, h: 1, face },
      { id: 'pp', type: 'pushpull', name: 'PP', target: 'r', distance: 0.5 },
    ]);
    const res = rebuild(d);
    expect(res.errors).toEqual([]);
    const solid = res.solids[0];
    expect(solid.side?.tilt).toBeCloseTo(Math.PI / 4, 9);
    // corners: the far top corner sits at height (1·cos45 + 0.5·sin45)
    expect(solid.y1).toBeCloseTo(1.5 * s2, 9);
    expect(solid.y0).toBeCloseTo(0, 9);
    const { y0, y1 } = sideHeights(solid.side!);
    expect([y0, y1]).toEqual([solid.y0, solid.y1]);
    const fp = sideFootprint(solid.side!);
    const zs = fp.map((p) => p.y);
    expect(Math.min(...zs)).toBeCloseTo(-s2, 9);
    expect(Math.max(...zs)).toBeCloseTo(0.5 * s2, 9);
  });
});
