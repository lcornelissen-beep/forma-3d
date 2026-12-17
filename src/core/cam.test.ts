import { describe, expect, it } from 'vitest';
import { camGcode, camPaths, offsetPolygon, passDepths, signedArea, zigzag, type CamOp } from './cam';
import type { Vec2 } from './model';

const rect = (w: number, h: number): Vec2[] => [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
const op = (kind: CamOp['kind'], extra: Partial<CamOp> = {}): CamOp => ({ id: 'c', name: 'Tasche 1', kind, target: 'r', tool: 0.006, depth: 0.005, stepdown: 0.002, stepover: 0.4, feed: 800, plunge: 200, rpm: 18000, ...extra });

describe('CAM 2,5D', () => {
  it('offsets a rectangle outwards with round corners and inwards with sharp ones', () => {
    const out = offsetPolygon(rect(0.04, 0.02), 0.003)!;
    // area of a rectangle grown by r with round corners: (w + 2r)(h + 2r) − (4 − π) r²
    expect(signedArea(out)).toBeCloseTo((0.046 * 0.026 - (4 - Math.PI) * 0.003 ** 2), 7);
    const inn = offsetPolygon(rect(0.04, 0.02), -0.003)!;
    expect(signedArea(inn)).toBeCloseTo(0.034 * 0.014, 10);
    // clockwise input gives the same result
    expect(signedArea(offsetPolygon([...rect(0.04, 0.02)].reverse(), -0.003)!)).toBeCloseTo(0.034 * 0.014, 10);
  });

  it('a tool too big for the pocket is reported', () => {
    expect(offsetPolygon(rect(0.04, 0.02), -0.011)).toBeNull();
    expect(camPaths(op('pocket', { tool: 0.022 }), rect(0.04, 0.02)).error).toBe('tool-too-big');
  });

  it('an L-shaped pocket: the zigzag keeps the tool radius from every edge', () => {
    const L: Vec2[] = [{ x: 0, y: 0 }, { x: 0.04, y: 0 }, { x: 0.04, y: 0.015 }, { x: 0.015, y: 0.015 }, { x: 0.015, y: 0.04 }, { x: 0, y: 0.04 }];
    const r = 0.003;
    const lines = zigzag(L, r, 0.0024);
    expect(lines.length).toBeGreaterThan(10);
    const dist = (p: Vec2, a: Vec2, b: Vec2) => {
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / ((b.x - a.x) ** 2 + (b.y - a.y) ** 2)));
      return Math.hypot(p.x - a.x - t * (b.x - a.x), p.y - a.y - t * (b.y - a.y));
    };
    for (const l of lines)
      for (const p of l) {
        const d = Math.min(...L.map((a, i) => dist(p, a, L[(i + 1) % L.length])));
        expect(d).toBeGreaterThan(r - 1e-6);
      }
    // the inner corner is rounded off by the tool, the finish pass stays simple
    expect(offsetPolygon(L, -r)).not.toBeNull();
  });

  it('depth passes and G-code', () => {
    expect(passDepths(0.005, 0.002)).toEqual([0.005 / 3, (0.005 * 2) / 3, 0.005]);
    const res = camPaths(op('outside'), rect(0.04, 0.02));
    expect(res.error).toBeUndefined();
    expect(res.paths).toHaveLength(3);
    // outside contour runs clockwise (climb milling)
    expect(signedArea(res.paths[0].pts)).toBeLessThan(0);
    const g = camGcode([{ op: op('outside'), res }]);
    expect(g).toContain('G21 G90 G17');
    expect(g).toContain('S18000 M3');
    expect(g).toContain('G1 Z-5 F200');
    expect(g).toContain('M30');
    // X0 Y0 at the front left of the tool path box: no negative coordinates
    const xs = [...g.matchAll(/X(-?[\d.]+)/g)].map((m) => Number(m[1]));
    expect(Math.min(...xs)).toBe(0);
    expect(Math.max(...xs)).toBeCloseTo(46, 3);
    expect(res.minutes).toBeGreaterThan(0);
    const pocket = camPaths(op('pocket'), rect(0.04, 0.02));
    expect(pocket.paths.filter((p) => !p.closed).length).toBeGreaterThan(9);
  });
});
