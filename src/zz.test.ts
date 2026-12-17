import { it } from 'vitest';
import { appendFileSync } from 'node:fs';
import { sampleField, solveStatic, voxelize } from './core/fem';
function boxTris(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): number[] {
  const P = (i: number) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
  const quads = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
  const out: number[] = [];
  for (const [a, b, c, d] of quads) out.push(...P(a), ...P(b), ...P(c), ...P(a), ...P(c), ...P(d));
  return out;
}
const fx = (x: number, b: number) => ({ tris: [x, 0, 0, x, b, 0, x, b, b, x, 0, 0, x, b, b, x, 0, b] });
it('x', () => {
  for (const target of [500, 4000, 12000]) {
    const L = 0.1, b = 0.01;
    const grid = voxelize(boxTris(0, 0, 0, L, b, b), target);
    const t0 = performance.now();
    const res = solveStatic({ grid, material: { E: 210e9, nu: 0.3, yield: 235e6, density: 7850 }, fixtures: [fx(0, b)], loads: [{ ...fx(L, b), force: [0, -100, 0] }] });
    const th = (100 * L ** 3) / (3 * 210e9 * (b ** 4 / 12));
    const mid = sampleField(grid, res, L / 2, b, b / 2).vm;
    appendFileSync('/tmp/fem.log', `${target} ms ${Math.round(performance.now() - t0)} ratio ${(-sampleField(grid, res, L, b / 2, b / 2).d[1] / th).toFixed(4)} vmMax ${(res.maxVm / 6e7).toFixed(3)} midTop ${(mid / 3e7).toFixed(3)}\n`);
  }
});
