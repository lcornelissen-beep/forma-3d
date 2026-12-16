import { describe, expect, it } from 'vitest';
import { detectWalls, metersPerPoint, multiply, pathSegments, toMeters, wallsFromPlan, apply, IDENTITY, type Seg } from './pdfplan';

const S = (ax: number, ay: number, bx: number, by: number): Seg => ({ a: { x: ax, y: ay }, b: { x: bx, y: by } });
const rect = (x0: number, y0: number, x1: number, y1: number): Seg[] => [S(x0, y0, x1, y0), S(x1, y0, x1, y1), S(x1, y1, x0, y1), S(x0, y1, x0, y0)];
const r2 = (v: number) => Math.round(v * 100) / 100;

describe('pdf floor plan → walls', () => {
  it('reads path ops with the current matrix and knows the paper scale', () => {
    const segs = pathSegments([0, 0, 0, 1, 10, 0, 1, 10, 5, 4], [2, 0, 0, 2, 100, 50]);
    expect(segs).toHaveLength(3);
    expect(segs[0]).toEqual(S(100, 50, 120, 50));
    expect(segs[2]).toEqual(S(120, 60, 100, 50));
    // cm then translate: scale first, then move
    const m = multiply([2, 0, 0, 2, 0, 0], [1, 0, 0, 1, 10, 0]);
    expect(apply(m, 1, 1)).toEqual({ x: 12, y: 2 });
    expect(apply(IDENTITY, 3, 4)).toEqual({ x: 3, y: 4 });
    // 1:100 → 1 pt = 3.53 cm
    expect(metersPerPoint(100)).toBeCloseTo(0.0352778, 6);
  });

  it('a house outline drawn as two rectangles plus an inner wall with a door gap', () => {
    // outer face 10 × 8 m, walls 30 cm; inner wall 11.5 cm at x = 5 with a 1 m door gap
    const segs = [
      ...rect(0, 0, 10, 8),
      ...rect(0.3, 0.3, 9.7, 7.7),
      S(4.9425, 0.3, 4.9425, 3), S(5.0575, 0.3, 5.0575, 3),
      S(4.9425, 4, 4.9425, 7.7), S(5.0575, 4, 5.0575, 7.7),
      // a short tick is ignored
      S(1, 1, 1.1, 1.1),
    ];
    const walls = detectWalls(segs);
    const thick = walls.filter((w) => r2(w.thickness) === 0.3);
    const inner = walls.filter((w) => Math.abs(w.thickness - 0.115) < 1e-6);
    expect(thick).toHaveLength(4);
    expect(inner).toHaveLength(2);
    // outer walls meet on their axes at the corners (0.15 in from the outer face)
    const xs = thick.flatMap((w) => [w.a.x, w.b.x]).map(r2);
    expect(Math.min(...xs)).toBe(0.15);
    expect(Math.max(...xs)).toBe(9.85);
    // the inner wall runs into the outer wall's axis (T-junction), the door gap stays open
    const lower = inner.find((w) => Math.min(w.a.y, w.b.y) < 1)!;
    expect(r2(Math.min(lower.a.y, lower.b.y))).toBe(0.15);
    expect(r2(Math.max(lower.a.y, lower.b.y))).toBe(3);
  });

  it('a layered wall drawn with three lines becomes one thick wall', () => {
    const segs = [S(0, 0, 6, 0), S(0, 0.175, 6, 0.175), S(0, 0.365, 6, 0.365)];
    const walls = detectWalls(segs);
    expect(walls).toHaveLength(1);
    expect(r2(walls[0].thickness)).toBe(0.37);
    expect(r2(walls[0].a.y)).toBe(0.18);
  });

  it('turns detected walls into FORMA walls at the origin, plan y pointing down', () => {
    const m = toMeters([S(0, 0, 100, 0)], 0.01);
    expect(m[0].b).toEqual({ x: 1, y: -0 });
    let n = 0;
    const f = wallsFromPlan(
      [
        { a: { x: 5, y: 5 }, b: { x: 9, y: 5 }, thickness: 0.3 },
        { a: { x: 9, y: 5 }, b: { x: 9, y: 8 }, thickness: 0.2449 },
      ],
      { height: 2.55, elevation: 0, name: (i) => `Wand ${i}`, newId: () => `w${++n}` },
    );
    expect(f[0].points).toEqual([{ x: 0, y: 0 }, { x: 4, y: 0 }]);
    expect(f[1].thickness).toBe(0.245);
    expect(f[1].name).toBe('Wand 2');
    expect(f.every((w) => w.type === 'wall' && !w.closed && w.height === 2.55)).toBe(true);
  });

  it('walls meeting end to end with the same thickness become one chain; a loop is a closed room', () => {
    const walls = detectWalls([...rect(0, 0, 10, 8), ...rect(0.3, 0.3, 9.7, 7.7)]);
    let n = 0;
    const f = wallsFromPlan(walls, { height: 2.5, elevation: 0, name: (i) => `W${i}`, newId: () => `w${++n}` });
    expect(f).toHaveLength(1);
    expect(f[0].closed).toBe(true);
    expect(f[0].points).toHaveLength(4);
    expect(f[0].thickness).toBe(0.3);
  });
});
