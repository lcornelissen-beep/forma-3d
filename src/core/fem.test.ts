import { describe, expect, it } from 'vitest';
import { brickStiffness, generalizedEigen, refineMesh, sampleField, solveModes, solveStatic, voxelize, type FemFace } from './fem';

/** Triangles of an axis-aligned box (outward winding). */
function boxTris(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): number[] {
  const P = (i: number) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
  const quads = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
  const out: number[] = [];
  for (const [a, b, c, d] of quads) out.push(...P(a), ...P(b), ...P(c), ...P(a), ...P(c), ...P(d));
  return out;
}

/** One face of the box as two triangles. */
function faceX(x: number, y0: number, y1: number, z0: number, z1: number): FemFace {
  return { tris: [x, y0, z0, x, y1, z0, x, y1, z1, x, y0, z0, x, y1, z1, x, y0, z1] };
}

describe('voxel FEM', () => {
  it('brick stiffness is symmetric and moves freely as a rigid body', () => {
    const K = brickStiffness(0.3);
    for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) expect(K[i * 24 + j]).toBeCloseTo(K[j * 24 + i], 10);
    // a translation along x produces no forces
    for (let i = 0; i < 24; i++) {
      let s = 0;
      for (let n = 0; n < 8; n++) s += K[i * 24 + n * 3];
      expect(Math.abs(s)).toBeLessThan(1e-12);
    }
  });

  it('fills a box with the right number of cubes', () => {
    const g = voxelize(boxTris(0, 0, 0, 0.1, 0.02, 0.01), 2000);
    const filled = g.cells.reduce((a, c) => a + c, 0);
    const vol = filled * g.h[0] * g.h[1] * g.h[2];
    expect(vol / (0.1 * 0.02 * 0.01)).toBeGreaterThan(0.75);
    expect(vol / (0.1 * 0.02 * 0.01)).toBeLessThan(1.25);
  });

  it('cantilever 100 × 10 × 10 mm steel, 100 N at the tip: deflection within 5 % of F·L³ / 3EI', () => {
    const L = 0.1, b = 0.01;
    const grid = voxelize(boxTris(0, 0, 0, L, b, b), 4000);
    const E = 210e9;
    const F = 100;
    const res = solveStatic({
      grid,
      material: { E, nu: 0.3, yield: 235e6, density: 7850 },
      fixtures: [faceX(0, 0, b, 0, b)],
      loads: [{ ...faceX(L, 0, b, 0, b), force: [0, -F, 0] }],
    });
    expect(res.converged).toBe(true);
    const I = b ** 4 / 12;
    const theory = (F * L ** 3) / (3 * E * I);
    const tip = sampleField(grid, res, L, b / 2, b / 2).d[1];
    expect(Math.abs(-tip - theory) / theory).toBeLessThan(0.05);
    // the reactions carry the load
    expect(res.reaction[1]).toBeCloseTo(F, 0);
    // bending stress M·c/I: at mid-span on the top face 30 MPa (within 5 %); the clamp adds a little
    const sigma = (F * L * (b / 2)) / I;
    const mid = sampleField(grid, res, L / 2, b, b / 2).vm;
    expect(Math.abs(mid / (sigma / 2) - 1)).toBeLessThan(0.05);
    expect(res.maxVm / sigma).toBeGreaterThan(0.95);
    expect(res.maxVm / sigma).toBeLessThan(1.3);
    expect(res.safety).toBeCloseTo(235e6 / res.maxVm, 6);
  });
});

describe('natural frequencies', () => {
  it('small generalized eigenproblem', () => {
    const { values, vectors } = generalizedEigen([[2, 1], [1, 3]], [[1, 0], [0, 2]]);
    // det(A − λB) = (2 − λ)(3 − 2λ) − 1 = 2λ² − 7λ + 5 → λ = 1, 2.5
    expect(values[0]).toBeCloseTo(1, 8);
    expect(values[1]).toBeCloseTo(2.5, 8);
    const [x0, x1] = vectors[0];
    expect(2 * x0 + x1).toBeCloseTo(values[0] * x0, 8);
  });

  it('cantilever 100 × 10 × 10 mm steel: first bending frequency within 5 % of beam theory', () => {
    const L = 0.1, b = 0.01;
    const grid = voxelize(boxTris(0, 0, 0, L, b, b), 1200);
    const res = solveModes({ grid, material: { E: 210e9, nu: 0.3, yield: 235e6, density: 7850 }, fixtures: [faceX(0, 0, b, 0, b)], count: 3 });
    const I = b ** 4 / 12, A = b * b;
    const f1 = ((1.875104 ** 2) / (2 * Math.PI)) * Math.sqrt((210e9 * I) / (7850 * A * L ** 4));
    expect(res.converged).toBe(true);
    expect(res.mass).toBeCloseTo(7850 * L * b * b, 6);
    // square section: the first two modes are the two bending directions (same frequency)
    expect(res.freqs[0] / f1).toBeGreaterThan(0.95);
    expect(res.freqs[0] / f1).toBeLessThan(1.05);
    expect(res.freqs[1] / res.freqs[0]).toBeLessThan(1.02);
    expect(res.freqs[2]).toBeGreaterThan(res.freqs[1] * 1.5);
    expect(res.shapes[0].length).toBe(res.nodes.length);
  }, 30000);
});

describe('display mesh refinement', () => {
  it('splits long edges without cracks', () => {
    const pos = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]);
    const idx = new Uint32Array([0, 1, 2, 0, 2, 3]);
    const r = refineMesh(pos, idx, 0.3);
    // area stays 1, every edge short
    let area = 0;
    for (let t = 0; t < r.indices.length; t += 3) {
      const [a, b, c] = [r.indices[t], r.indices[t + 1], r.indices[t + 2]].map((i) => [r.positions[i * 3], r.positions[i * 3 + 1]]);
      area += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
      for (const [p, q] of [[a, b], [b, c], [c, a]]) expect(Math.hypot(p[0] - q[0], p[1] - q[1])).toBeLessThanOrEqual(0.3 + 1e-9);
    }
    expect(area).toBeCloseTo(1, 9);
    // the shared diagonal is split once: midpoints are shared, no duplicate positions
    const keys = new Set<string>();
    for (let i = 0; i < r.positions.length; i += 3) keys.add(`${r.positions[i].toFixed(6)},${r.positions[i + 1].toFixed(6)}`);
    expect(keys.size).toBe(r.positions.length / 3);
  });
});
