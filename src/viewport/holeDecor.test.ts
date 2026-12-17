import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { emptyDocument, type HoleFeature } from '../core/model';
import { buildHoleDecor } from './holeDecor';

const hole: HoleFeature = {
  id: 'h1', type: 'hole', name: 'M12', target: 'b1', point: { x: 0.1, y: 0.05, z: 0 }, normal: { x: 0, y: 1, z: 0 },
  kind: 'thread', diameter: 0.0102, depth: 0.03, thread: 'M12',
} as HoleFeature;

describe('hole decor', () => {
  it('moves with the assembly part of its body', () => {
    const doc = { ...emptyDocument(), features: [hole] };
    const at = (g: THREE.Group) => new THREE.Box3().setFromObject(g).getCenter(new THREE.Vector3());
    const still = at(buildHoleDecor(doc, () => null, null));
    const lift = new THREE.Matrix4().makeTranslation(0, 0.26, 0);
    const moved = at(buildHoleDecor(doc, () => null, null, (b) => (b === 'b1' ? lift : null)));
    expect(moved.y - still.y).toBeCloseTo(0.26, 6);
    expect(moved.x).toBeCloseTo(still.x, 6);
  });
});
