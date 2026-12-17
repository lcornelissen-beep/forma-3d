import { describe, expect, it } from 'vitest';
import { camGcode, camPaths, drillPaths, offsetPolygon, passDepths, peckDepths, signedArea, tabbedRing, zigzag, type CamOp } from './cam';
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

describe('holding tabs and drilling', () => {
  it('a tabbed ring lifts the tool to the tab height over evenly spread stretches of tab width plus tool', () => {
    const ring = rect(0.04, 0.04);
    const t = tabbedRing(ring, 0.005, 0.0035, 4, 0.004 + 0.006);
    expect(t.pts.length).toBe(t.zs.length);
    // starts and ends at the same corner, at full depth
    expect(t.pts[0]).toEqual(t.pts[t.pts.length - 1]);
    expect(t.zs[0]).toBe(0.005);
    expect(t.zs[t.zs.length - 1]).toBe(0.005);
    // length along the path that stays at tab height: 4 × 10 mm
    let up = 0;
    for (let i = 1; i < t.pts.length; i++) if (t.zs[i] === 0.0035 && t.zs[i - 1] === 0.0035) up += Math.hypot(t.pts[i].x - t.pts[i - 1].x, t.pts[i].y - t.pts[i - 1].y);
    expect(up).toBeCloseTo(0.04, 9);
    // every rise and drop happens on the spot
    let steps = 0;
    for (let i = 1; i < t.pts.length; i++) if (t.zs[i] !== t.zs[i - 1]) {
      steps++;
      expect(t.pts[i]).toEqual(t.pts[i - 1]);
    }
    expect(steps).toBe(8);
  });

  it('outside contour with tabs: only the passes below the tab top get them, the G-code climbs onto them', () => {
    const o = op('outside', { tabs: { count: 3, width: 0.003, height: 0.002 } });
    const res = camPaths(o, rect(0.04, 0.02));
    // passes at 1.67, 3.33 and 5 mm; the tab top is at 3 mm
    expect(res.paths.map((p) => !!p.zs)).toEqual([false, true, true]);
    expect(Math.min(...res.paths[2].zs!)).toBeCloseTo(0.003, 9);
    const g = camGcode([{ op: o, res }]);
    expect(g.match(/^G1 Z-3 F200$/gm)?.length).toBe(6);
    expect(g).toContain('G1 Z-5 F200');
  });

  it('drills in nearest-neighbour order with G81, G83 for pecks, or plain moves', () => {
    const centres = [{ x: 0.05, y: 0 }, { x: 0, y: 0 }, { x: 0.01, y: 0 }];
    const d = op('drill', { tool: 0.005, depth: 0.012, plunge: 150 });
    const res = drillPaths(d, centres);
    expect(res.paths.map((p) => p.pts[0].x)).toEqual([0, 0.01, 0.05]);
    let g = camGcode([{ op: d, res }]);
    expect(g).toContain('G99 G81 X0 Y0 Z-12 R1 F150');
    expect(g).toContain('\nX10 Y0\nX50 Y0\nG80');
    g = camGcode([{ op: { ...d, peck: 0.004 }, res }]);
    expect(g).toContain('G99 G83 X0 Y0 Z-12 R1 Q4 F150');
    expect(peckDepths(0.012, 0.004).map((v) => Math.round(v * 1e9) / 1e9)).toEqual([0.004, 0.008, 0.012]);
    g = camGcode([{ op: { ...d, peck: 0.004, cycles: false }, res }]);
    expect(g).not.toContain('G8');
    // three pecks per hole, back up to 1 mm above the top in between
    expect(g.match(/^G1 Z-12 F150$/gm)?.length).toBe(3);
    expect(g).toContain('G1 Z-4 F150\nG0 Z1\nG0 Z-3\nG1 Z-8 F150');
    expect(drillPaths(d, []).error).toBe('empty');
  });
});

