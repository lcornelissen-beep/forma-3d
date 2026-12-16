import { describe, expect, it } from 'vitest';
import { roofFaces, roofFacesText } from './roofFaces';
import type { RoofFeature, WallFeature } from './model';

const wall: WallFeature = { id: 'w', type: 'wall', name: 'W', points: [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 6 }, { x: 0, y: 6 }], closed: true, thickness: 0.2, height: 2.5, justify: 'center' };
const roof = (o: Partial<RoofFeature>): RoofFeature => ({ id: 'r', type: 'roof', name: 'Dach 1', target: 'w', kind: 'gable', pitch: 30, overhang: 0.5, thickness: 0.25, ridge: 'x', ...o });

describe('roof faces for the Roiguard generator', () => {
  it('gable roof: two rectangles, eave = ridge = length with overhang, rafter along the slope', () => {
    const f = roofFaces(roof({}), wall);
    expect(f.map((x) => x.side)).toEqual(['front', 'back']);
    // outer size 8.2 × 6.2, plus 0.5 overhang each side → 9.2 long, 7.2 wide
    expect(f[0].eave).toBeCloseTo(9.2, 6);
    expect(f[0].ridge).toBeCloseTo(9.2, 6);
    expect(f[0].rafter).toBeCloseTo(3.6 / Math.cos(Math.PI / 6), 6);
    expect(f[0].area).toBeCloseTo(9.2 * 3.6 / Math.cos(Math.PI / 6), 6);
  });
  it('ridge along y swaps the sides, shed and flat roofs are one face', () => {
    const g = roofFaces(roof({ ridge: 'y' }), wall);
    expect(g.map((x) => x.side)).toEqual(['left', 'right']);
    expect(g[0].eave).toBeCloseTo(7.2, 6);
    expect(g[0].rafter).toBeCloseTo(4.6 / Math.cos(Math.PI / 6), 6);
    const shed = roofFaces(roof({ kind: 'shed', pitch: 10 }), wall);
    expect(shed).toHaveLength(1);
    expect(shed[0].rafter).toBeCloseTo(7.2 / Math.cos(Math.PI / 18), 6);
    const flat = roofFaces(roof({ kind: 'flat' }), wall);
    expect(flat[0].pitch).toBe(0);
    expect(flat[0].area).toBeCloseTo(9.2 * 7.2, 6);
  });
  it('copies as a tab separated list with German decimals', () => {
    const txt = roofFacesText(roofFaces(roof({}), wall), (s) => s);
    expect(txt.split('\n')).toHaveLength(3);
    expect(txt).toContain('Dach 1 front\tRechteck\t9,200\t9,200\t4,157');
  });
});

describe('L-shaped roofs', () => {
  // L: 10 × 6 main block (x 0–10, y 0–6) and a 4 m wide wing to the south (x 6–10, y 6–11)
  const L: WallFeature = { ...wall, points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 11 }, { x: 6, y: 11 }, { x: 6, y: 6 }, { x: 0, y: 6 }], thickness: 0.2 };
  it('main roof faces plus a trapezoid pair for the wing', () => {
    const f = roofFaces(roof({ overhang: 0.5 }), L);
    expect(f).toHaveLength(4);
    const [front, back, w1, w2] = f;
    // main: outer 10.2 × 6.2 plus overhang → 11.2 long, span 7.2
    expect(back.form).toBe('rechteck');
    expect(back.eave).toBeCloseTo(11.2, 6);
    // the wing joins the front (south) face: rectangle with a valley cut-out
    expect(front.form).toBe('kehle');
    const cos = Math.cos(Math.PI / 6);
    const ww = 4.2 + 1; // wing outer width plus overhang on both sides
    expect(front.area).toBeCloseTo(11.2 * (3.6 / cos) - (ww * (ww / 2 / cos)) / 2, 6);
    // wing: 5 m from the main wall face to its outer face → eave 5, ridge 5 + half the width
    expect(w1.form).toBe('trapez');
    expect(w1.wing).toBe(1);
    expect([w1.side, w2.side]).toEqual(['left', 'right']);
    expect(w1.eave).toBeCloseTo(5, 6);
    expect(w1.ridge).toBeCloseTo(5 + ww / 2, 6);
    expect(w1.rafter).toBeCloseTo(ww / 2 / cos, 6);
    expect(roofFacesText(f, (s) => s)).toContain('Dach 1 Anbau 1 left\tTrapez\t5,000');
  });
});
