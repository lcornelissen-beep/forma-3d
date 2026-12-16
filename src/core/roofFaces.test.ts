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
