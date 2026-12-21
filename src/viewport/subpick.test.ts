import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { distanceBetween, edgeChain, edgeGraph, edgeInfo, faceInfo, faceRegion, planeRefs, triMesh } from './subpick';

const worldTris = (geo: THREE.BufferGeometry) => {
  const g = geo.index ? geo.toNonIndexed() : geo;
  return Float32Array.from(g.getAttribute('position').array as Float32Array);
};
const segsOf = (geo: THREE.BufferGeometry) => Float32Array.from(new THREE.EdgesGeometry(geo, 25).getAttribute('position').array as Float32Array);

describe('faces, edges and corners of a body', () => {
  it('a box face is its two triangles; the area and normal are right', () => {
    const geo = new THREE.BoxGeometry(0.04, 0.02, 0.03);
    const m = triMesh(worldTris(geo));
    const region = faceRegion(m, 4); // +y face
    expect(region).toHaveLength(2);
    const f = faceInfo(m, region);
    expect(f.area).toBeCloseTo(0.04 * 0.03, 8);
    expect(f.normal![1]).toBeCloseTo(1, 6);
    expect(f.center[1]).toBeCloseTo(0.01, 9);
  });

  it('the curved side of a cylinder is one face, its caps are separate and flat', () => {
    const geo = new THREE.CylinderGeometry(0.01, 0.01, 0.02, 48, 1);
    const m = triMesh(worldTris(geo));
    const side = faceRegion(m, 0);
    expect(side).toHaveLength(96);
    const info = faceInfo(m, side);
    expect(info.normal).toBeUndefined();
    expect(info.area).toBeCloseTo(2 * Math.PI * 0.01 * 0.02, 4);
  });

  it('box edges: 8 corners, an edge stops at its corners', () => {
    const g = edgeGraph(segsOf(new THREE.BoxGeometry(1, 1, 1)));
    expect(g.corners).toHaveLength(8);
    const e = edgeInfo(edgeChain(g, 0));
    expect(e.length).toBeCloseTo(1, 9);
    expect(e.closed).toBe(false);
    expect(e.radius).toBeUndefined();
  });

  it('the rim of a cylinder is one closed edge with its radius', () => {
    const g = edgeGraph(segsOf(new THREE.CylinderGeometry(0.012, 0.012, 0.02, 64, 1)));
    const e = edgeInfo(edgeChain(g, 0));
    expect(e.closed).toBe(true);
    expect(e.pts.length / 3).toBe(64);
    expect(e.radius).toBeCloseTo(0.012, 6);
    expect(e.length).toBeCloseTo(2 * Math.PI * 0.012, 3);
  });

  it('distances: two corners, parallel faces, a corner to a face', () => {
    const v = (x: number, y: number, z: number) => ({ kind: 'vertex', pts: [x, y, z] });
    const d = distanceBetween(v(0, 0, 0), v(0.03, 0.04, 0));
    expect(d.distance).toBeCloseTo(0.05, 9);
    expect(d.delta).toEqual([0.03, 0.04, 0]);
    const top = { kind: 'face', normal: [0, 1, 0] as [number, number, number], center: [0, 0.02, 0] as [number, number, number], tris: [] };
    const bottom = { kind: 'face', normal: [0, -1, 0] as [number, number, number], center: [0.5, 0, 0.3] as [number, number, number], tris: [] };
    expect(distanceBetween(top, bottom)).toEqual({ distance: 0.02, parallel: true });
    expect(distanceBetween(v(1, 0.05, 2), top).distance).toBeCloseTo(0.03, 9);
  });

  it('round edges know their centre; holes measure centre to centre (SolidWorks)', () => {
    const geo = new THREE.CylinderGeometry(0.005, 0.005, 0.02, 48, 1);
    geo.translate(0.03, 0.01, 0.02);
    const g = edgeGraph(segsOf(geo));
    const e = edgeInfo(edgeChain(g, 0));
    expect(e.center![0]).toBeCloseTo(0.03, 6);
    expect(e.center![2]).toBeCloseTo(0.02, 6);
    const hole = (x: number, z: number) => ({ kind: 'edge', pts: [x + 0.005, 0.02, z], radius: 0.005, center: [x, 0.02, z] as [number, number, number] });
    const d = distanceBetween(hole(0, 0), hole(0.03, 0.04));
    expect(d.centers).toBe(true);
    expect(d.distance).toBeCloseTo(0.05, 9);
    // a corner to a hole: to its centre
    expect(distanceBetween({ kind: 'vertex', pts: [0, 0.02, 0.04] }, hole(0.03, 0.04)).distance).toBeCloseTo(0.03, 9);
  });

  it('edges in a face plane: corners, middles and hole centres to sketch on (80 × 80 block)', () => {
    const block = new THREE.BoxGeometry(0.08, 0.02, 0.08);
    block.translate(0.04, 0.01, 0.04);
    const g = edgeGraph(segsOf(block));
    const top = planeRefs(g, [0, 0.02, 0], [0, 1, 0]);
    expect(top.corners).toHaveLength(4);
    expect(top.segs).toHaveLength(4);
    expect(top.mids.map((m) => m.map((v) => Math.round(v * 1000)))).toEqual(expect.arrayContaining([[40, 20, 0], [80, 20, 40]]));
    // a side face: x = 80 mm
    const side = planeRefs(g, [0.08, 0, 0], [1, 0, 0]);
    expect(side.corners).toHaveLength(4);
    expect(side.corners.every((c) => Math.abs(c[0] - 0.08) < 1e-6)).toBe(true);
    // a circle edge on the top: its centre
    const ring = new THREE.CylinderGeometry(0.006, 0.006, 0.02, 48, 1);
    ring.translate(0.02, 0.01, 0.06);
    const r = planeRefs(edgeGraph(segsOf(ring)), [0, 0.02, 0], [0, 1, 0]);
    expect(r.centers).toHaveLength(1);
    expect(r.centers[0][0]).toBeCloseTo(0.02, 6);
    expect(r.centers[0][2]).toBeCloseTo(0.06, 6);
  });
});
