import { describe, expect, it } from 'vitest';
import { catmullClark, extrusionCage, meshVolume, subdMeshData, subdivide } from './subd';

const square = [
  { x: 0, y: 0 },
  { x: 2, y: 0 },
  { x: 2, y: 2 },
  { x: 0, y: 2 },
];

describe('Catmull-Clark subdivision', () => {
  it('builds an outward-wound cage of an extrusion', () => {
    const cage = extrusionCage(square, 0, 2, false);
    expect(cage.verts).toHaveLength(8);
    expect(cage.faces).toHaveLength(6);
    expect(meshVolume(cage)).toBeCloseTo(8, 9);
    // clockwise outline gives the same cage orientation
    expect(meshVolume(extrusionCage([...square].reverse(), 0, 2, false))).toBeCloseTo(8, 9);
  });

  it('splits every face into quads and shrinks a cube towards a smooth blob', () => {
    const cage = extrusionCage(square, 0, 2, false);
    const one = catmullClark(cage);
    expect(one.faces).toHaveLength(24);
    expect(one.faces.every((f) => f.length === 4)).toBe(true);
    expect(one.verts).toHaveLength(8 + 6 + 12);
    const three = subdivide(cage, 3);
    expect(three.faces).toHaveLength(6 * 4 ** 3);
    const v = meshVolume(three);
    // limit surface of a cube cage lies well inside the cube but encloses more than the inscribed sphere
    expect(v).toBeLessThan(8 * 0.8);
    expect(v).toBeGreaterThan((4 / 3) * Math.PI * 0.6 ** 3);
    // symmetric around the centre
    const ys = three.verts.map((p) => p[1]);
    expect(Math.min(...ys) + Math.max(...ys)).toBeCloseTo(2, 6);
  });

  it('keeps creased rims sharp: flat top and bottom, rounded in plan', () => {
    const m = subdivide(extrusionCage(square, 0, 2, true), 3);
    const ys = m.verts.map((p) => p[1]);
    expect(Math.max(...ys)).toBeCloseTo(2, 9);
    expect(Math.min(...ys)).toBeCloseTo(0, 9);
    // every vertex on the top lies at the full height (the cap stays flat)
    const xs = m.verts.map((p) => p[0]);
    expect(Math.max(...xs)).toBeLessThan(2);
    const v = meshVolume(m);
    expect(v).toBeGreaterThan(meshVolume(subdivide(extrusionCage(square, 0, 2, false), 3)));
    expect(v).toBeLessThan(8);
    // the crease edges survive subdivision: 2 rings × 4 edges × 2³
    expect(m.creases.size).toBe(2 * 4 * 8);
  });

  it('handles non-convex outlines (L shape) without inverting', () => {
    const L = [
      { x: 0, y: 0 },
      { x: 3, y: 0 },
      { x: 3, y: 1 },
      { x: 1, y: 1 },
      { x: 1, y: 3 },
      { x: 0, y: 3 },
    ];
    const cage = extrusionCage(L, 0, 1, true);
    expect(meshVolume(cage)).toBeCloseTo(5, 9);
    const v = meshVolume(subdivide(cage, 2));
    expect(v).toBeGreaterThan(2.5);
    expect(v).toBeLessThan(5);
  });

  it('extra rings keep the cage closer to the original walls', () => {
    const loose = meshVolume(subdivide(extrusionCage(square, 0, 2, false, 0), 3));
    const tight = meshVolume(subdivide(extrusionCage(square, 0, 2, false, 2), 3));
    expect(tight).toBeGreaterThan(loose);
  });

  it('produces a triangle mesh with unit normals pointing outwards', () => {
    const d = subdMeshData(square, 0, 2, { levels: 2, crease: true });
    expect(d.indices.length % 3).toBe(0);
    expect(d.positions.length).toBe(d.normals.length);
    // top centre vertex normal points up
    let best = -1;
    let bestY = -Infinity;
    for (let i = 0; i < d.positions.length; i += 3) {
      const score = d.positions[i + 1] - Math.hypot(d.positions[i] - 1, d.positions[i + 2] - 1);
      if (score > bestY) {
        bestY = score;
        best = i;
      }
    }
    expect(d.normals[best + 1]).toBeGreaterThan(0.99);
    expect(d.edges.length).toBe(2 * 4 * 4 * 6);
  });
});

describe('STL of smoothed bodies', () => {
  it('writes a closed, outward-facing binary STL in millimeters', async () => {
    const { meshesToStl, stlVolume } = await import('../io/stl');
    const m = subdivide(extrusionCage(square, 0, 2, true), 2);
    const d = subdMeshData(square, 0, 2, { levels: 2, crease: true });
    const stl = meshesToStl([d]);
    expect(new DataView(stl).getUint32(80, true)).toBe(d.indices.length / 3);
    expect(stlVolume(stl) / 1e9).toBeCloseTo(meshVolume(m), 3);
  });
});

describe('SubD cage editing', () => {
  it('moves single cage points and drags them through the draft', async () => {
    const { extrusionCage } = await import('./subd');
    const { applyDraft } = await import('./draft');
    const { emptyDocument } = await import('./model');
    const outline = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
    const plain = extrusionCage(outline, 0, 1, true, 0);
    const moved = extrusionCage(outline, 0, 1, true, 0, { '5': [0, 0.5, 0.25], '99': [1, 1, 1] });
    expect(moved.verts[5]).toEqual([plain.verts[5][0], plain.verts[5][1] + 0.5, plain.verts[5][2] + 0.25]);
    expect(moved.verts[4]).toEqual(plain.verts[4]);

    const doc = emptyDocument();
    doc.features = [
      { id: 'r', type: 'rect', name: 'R', x: 0, y: 0, w: 1, h: 1 },
      { id: 'p', type: 'pushpull', name: 'P', target: 'r', distance: 1, subd: { levels: 2, crease: true, moves: { '5': [0, 0.5, 0] } } },
    ];
    const ctx = { newId: (x: string) => x, rectName: '', pushPullName: '', polylineName: '', circleName: '' };
    const next = applyDraft(doc, { kind: 'cage', featureId: 'p', vertex: 5, start: [0, 0.5, 0], delta: [0.1, 0, 0] }, ctx)!;
    expect((next.features[1] as { subd: { moves: Record<string, number[]> } }).subd.moves['5']).toEqual([0.1, 0.5, 0]);
    // dragging back to the start removes the entry
    const back = applyDraft(doc, { kind: 'cage', featureId: 'p', vertex: 5, start: [0, 0.5, 0], delta: [0, -0.5, 0] }, ctx)!;
    expect((back.features[1] as { subd: { moves?: unknown } }).subd.moves).toBeUndefined();
  });
});
