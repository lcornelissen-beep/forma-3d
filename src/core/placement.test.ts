import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { applyToPoint, isPlaced, placementMatrix } from './placement';
import { rebuild } from './rebuild';
import { emptyDocument, type FormaDocument } from './model';

describe('assembly placement', () => {
  it('matches three.js: turn about the centre (Euler XYZ), then move', () => {
    const p = { move: [1, 2, 3] as [number, number, number], turn: [30, -45, 60] as [number, number, number], center: [0.5, 0.25, -1] as [number, number, number] };
    const m = placementMatrix(p);
    const c = new THREE.Vector3(...p.center);
    const ref = new THREE.Matrix4()
      .makeTranslation(c.x + 1, c.y + 2, c.z + 3)
      .multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...p.turn.map((d) => (d * Math.PI) / 180) as [number, number, number], 'XYZ')))
      .multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
    m.forEach((v, i) => expect(v).toBeCloseTo(ref.elements[i], 9));
    // the centre only moves
    expect(applyToPoint(m, 0.5, 0.25, -1).map((v) => Math.round(v * 1e9) / 1e9)).toEqual([1.5, 2.25, 2]);
    expect(isPlaced([0, 0, 0], [0, 0, 0])).toBe(false);
    expect(isPlaced(undefined, [0, 90, 0])).toBe(true);
  });

  it('rebuild gives every body of a moved part the same placement around the part centre', () => {
    const doc: FormaDocument = {
      ...emptyDocument(),
      features: [
        { id: 'r1', type: 'rect', name: 'R1', x: 0, y: 0, w: 2, h: 1 },
        { id: 'p1', type: 'pushpull', name: 'P1', target: 'r1', distance: 1 },
        { id: 'r2', type: 'rect', name: 'R2', x: 3, y: 0, w: 1, h: 1 },
        { id: 'p2', type: 'pushpull', name: 'P2', target: 'r2', distance: 1 },
      ],
      parts: [{ id: 'a', name: 'A', bodies: ['p1'], move: [0, 0.5, 0], turn: [0, 90, 0] }, { id: 'b', name: 'B', bodies: ['p2'] }],
    };
    const solids = rebuild(doc).solids;
    const a = solids.find((s) => s.id === 'p1')!;
    expect(a.place).toEqual({ move: [0, 0.5, 0], turn: [0, 90, 0], center: [1, 0.5, 0.5] });
    expect(solids.find((s) => s.id === 'p2')!.place).toBeUndefined();
  });
});
