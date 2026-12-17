import { describe, expect, it } from 'vitest';
import { crc32, filamentUse, fitsBed, meshesTo3mf, modelXml, printCheck, weldMm } from './threemf';

/** A box in viewport coordinates (m, Y up) as 12 triangles with separate corners per face (like the CAD mesher). */
function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
  const P = (i: number) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
  const quads = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
  const positions: number[] = [];
  const indices: number[] = [];
  for (const q of quads) {
    const b = positions.length / 3;
    for (const i of q) positions.push(...P(i));
    indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  return { positions, indices };
}

describe('3MF and print check', () => {
  it('crc32 of a known string', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('welds the corners so every edge is shared twice', () => {
    const w = weldMm(box(0, 0, 0, 0.02, 0.01, 0.03));
    expect(w.v.length / 3).toBe(8);
    expect(w.t.length / 3).toBe(12);
  });

  it('size, volume, closed and overhangs of a box lying on the bed and of a bridge', () => {
    // 20 × 30 (plan) × 10 high mm: Z up in mm is the viewport height
    const c = printCheck([box(0, 0, 0, 0.02, 0.01, 0.03)]);
    expect(c.size[0]).toBeCloseTo(20, 6);
    expect(c.size[1]).toBeCloseTo(30, 6);
    expect(c.size[2]).toBeCloseTo(10, 6);
    expect(c.volume).toBeCloseTo(6000, 3);
    expect(c.openEdges).toBe(0);
    expect(c.overhang).toBe(0);
    // a second box floating 5 mm above the bed: its bottom (20 × 30) hangs in the air
    const f = printCheck([box(0, 0, 0, 0.02, 0.01, 0.03), box(0.03, 0.005, 0, 0.05, 0.015, 0.03)]);
    expect(f.overhang).toBeCloseTo(600, 3);
    // an open mesh: drop one face
    const open = box(0, 0, 0, 0.01, 0.01, 0.01);
    expect(printCheck([{ positions: open.positions, indices: open.indices.slice(6) }]).openEdges).toBe(4);
  });

  it('writes a ZIP with the model XML in millimetres', () => {
    const xml = modelXml([{ name: 'Teil <1>', ...box(0, 0, 0, 0.02, 0.01, 0.03), color: 0xff8000 }]);
    expect(xml).toContain('unit="millimeter"');
    expect(xml).toContain('name="Teil &lt;1&gt;"');
    expect(xml).toContain('displaycolor="#FF8000"');
    expect(xml.match(/<vertex /g)).toHaveLength(8);
    expect(xml.match(/<triangle /g)).toHaveLength(12);
    expect(xml).toContain('<vertex x="20" y="-30" z="10" />');
    const zip = meshesTo3mf([{ name: 'A', ...box(0, 0, 0, 0.01, 0.01, 0.01) }]);
    const dv = new DataView(zip.buffer);
    expect(dv.getUint32(0, true)).toBe(0x04034b50);
    // end of central directory: 3 entries
    expect(dv.getUint16(zip.length - 22 + 10, true)).toBe(3);
    const text = new TextDecoder().decode(zip);
    expect(text).toContain('[Content_Types].xml');
    expect(text).toContain('3D/3dmodel.model');
  });

  it('filament estimate and bed fit', () => {
    const c = printCheck([box(0, 0, 0, 0.02, 0.01, 0.03)]);
    const use = filamentUse(c, 1.24, 0.15, 1.2);
    // shell 2200 mm² × 1,2 = 2640 mm³, rest 3360 × 0,15 = 504 → 3144 mm³ = 3,9 g
    expect(use.grams).toBeCloseTo(3.899, 2);
    expect(use.metres).toBeCloseTo(3144 / (Math.PI * 0.875 ** 2) / 1000, 4);
    expect(fitsBed([240, 200, 100], [250, 210, 220])).toBe(true);
    expect(fitsBed([200, 240, 100], [250, 210, 220])).toBe(true);
    expect(fitsBed([260, 100, 100], [250, 210, 220])).toBe(false);
  });
});
