import { describe, expect, it } from 'vitest';
import { meshesToStl, parseStl } from './stl';

describe('STL', () => {
  // unit cube 0..0.1 m in viewport coordinates (two triangles per face)
  const p = [0, 0, 0, 0.1, 0, 0, 0.1, 0.1, 0, 0, 0.1, 0, 0, 0, 0.1, 0.1, 0, 0.1, 0.1, 0.1, 0.1, 0, 0.1, 0.1];
  const idx = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5];
  it('reads its own binary STL back with welded corners', () => {
    const back = parseStl(new Uint8Array(meshesToStl([{ positions: p, indices: idx }])));
    expect(back.indices).toHaveLength(36);
    expect(back.positions).toHaveLength(24);
    for (let i = 0; i < back.positions.length; i++) expect(back.positions[i]).toBeGreaterThanOrEqual(-1e-6);
    expect(Math.max(...back.positions)).toBeCloseTo(0.1, 6);
  });
  it('reads ASCII STL (mm, Z up → metres, Y up)', () => {
    const text = 'solid t\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 10 0 0\nvertex 0 20 5\nendloop\nendfacet\nendsolid t\n';
    const m = parseStl(new TextEncoder().encode(text));
    expect(m.indices).toEqual([0, 1, 2]);
    expect(m.positions.slice(6)).toEqual([0, 0.005, -0.02]);
  });
});
