import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { emptyDocument } from '../core/model';
import { machinedLook } from './materials';
import { Stage, stageKind } from './stage';

const doc = emptyDocument('t');

describe('surroundings', () => {
  it('fit the work: part, house, machine', () => {
    expect(stageKind(doc, 'model', 0.2)).toBe('studio');
    expect(stageKind(doc, 'arch', 10)).toBe('meadow');
    expect(stageKind(doc, 'model', 6)).toBe('hall');
  });
  it('are painted behind the model: no depth, never picked, before every body', () => {
    const s = new Stage();
    s.update({ kind: 'hall', theme: 'light', sun: new THREE.Vector3(1, 1, 0), low: 0 }, new THREE.Box3(new THREE.Vector3(-1, -0.5, -1), new THREE.Vector3(1, 2, 1)));
    s.group.updateMatrixWorld(true);
    for (const o of s.group.children as THREE.Mesh[]) {
      const m = o.material as THREE.Material;
      expect([m.depthTest, m.depthWrite, m.transparent]).toEqual([false, false, false]);
      expect(o.renderOrder).toBeLessThan(0);
    }
    const ray = new THREE.Raycaster(new THREE.Vector3(0, 5, 0), new THREE.Vector3(0, -1, 0));
    expect(ray.intersectObjects(s.group.children)).toHaveLength(0);
  });
});

describe('traces of machining', () => {
  it('show on bare metal, not under a coat', () => {
    expect(machinedLook('s355')).toBe('brushed');
    expect(machinedLook('s355+milled')).toBe('milled');
    expect(machinedLook('s355+ral5010')).toBeNull();
    expect(machinedLook('s355+polished')).toBeNull();
    expect(machinedLook('oak')).toBeNull();
    expect(machinedLook(undefined)).toBeNull();
  });
});
