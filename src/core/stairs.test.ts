import { describe, expect, it } from 'vitest';
import { sideFootprint, sideHeights, stairParts, STAIR_GAP } from './arch';
import { emptyDocument, type StairFeature } from './model';
import { rebuild } from './rebuild';
import { exportPlanSvg } from '../io/plan';

const stair = (patch: Partial<StairFeature> = {}): StairFeature => ({
  id: 's', type: 'stair', name: 'Treppe', start: { x: 0, y: 0 }, angle: 0, width: 1, height: 2.75, steps: 16, going: 0.27, ...patch,
});
const bounds = (pts: { x: number; y: number }[]) => ({
  x0: Math.min(...pts.map((p) => p.x)), x1: Math.max(...pts.map((p) => p.x)),
  y0: Math.min(...pts.map((p) => p.y)), y1: Math.max(...pts.map((p) => p.y)),
});
const all = (p: NonNullable<ReturnType<typeof stairParts>>) => [...p.sides.flatMap(sideFootprint), ...p.blocks.flatMap((b) => b.outline)];
const top = (p: NonNullable<ReturnType<typeof stairParts>>) => Math.max(...p.sides.map((x) => sideHeights(x).y1), ...p.blocks.map((b) => b.y1));

describe('stairs with landings and spiral stairs', () => {
  it('L stair: two flights and a square landing, turning left or right', () => {
    const p = stairParts(stair({ shape: 'L' }))!;
    expect(p.sides).toHaveLength(2);
    expect(p.blocks).toHaveLength(1);
    expect(top(p)).toBeCloseTo(2.75);
    // landing at half height, after 8 risers
    expect(p.blocks[0].y1).toBeCloseTo((2.75 / 16) * 8);
    const b = bounds(all(p));
    expect(b.x1).toBeCloseTo(7 * 0.27 + 1); // flight 1 + landing
    expect(b.y0).toBeCloseTo(-0.5);
    expect(b.y1).toBeGreaterThan(0.5 + 7 * 0.27); // flight 2 goes to +y (left of +x)
    const r = bounds(all(stairParts(stair({ shape: 'L', turn: 'right' }))!));
    expect(r.y0).toBeLessThan(-0.5 - 7 * 0.27);
    expect(p.treads).toHaveLength(16);
  });

  it('U stair: flight 2 walks back beside flight 1', () => {
    const p = stairParts(stair({ shape: 'U' }))!;
    const b = bounds(all(p));
    expect(b.y1 - b.y0).toBeCloseTo(2 + STAIR_GAP);
    expect(b.x0).toBeCloseTo(-0.27); // the top tread of flight 2 reaches one going past the start
    expect(top(p)).toBeCloseTo(2.75);
  });

  it('spiral stair: one tread per riser around a column', () => {
    const p = stairParts(stair({ shape: 'spiral' }))!;
    expect(p.blocks).toHaveLength(17);
    expect(p.sides).toHaveLength(0);
    expect(top(p)).toBeCloseTo(2.75);
    const b = bounds(all(p));
    expect(b.x1).toBeLessThanOrEqual(1.1 + 1e-9);
  });

  it('rebuild makes one body per part, the first with the stair id; the plan draws treads', () => {
    const doc = { ...emptyDocument(), features: [stair({ shape: 'U' })] };
    const res = rebuild(doc);
    expect(res.errors).toEqual([]);
    expect(res.solids.map((s) => s.id)).toEqual(['s', 's:part1', 's:part2']);
    expect(res.solids.every((s) => s.profileId === 's')).toBe(true);
    const svg = exportPlanSvg(doc, 's0', { title: 'T', storey: 'EG', scale: '1:100', date: '', area: (m) => m, length: (m) => String(m) });
    expect((svg.match(/<line/g) ?? []).length).toBeGreaterThanOrEqual(16);
  });

  it('too few steps for a landing is an error', () => {
    const res = rebuild({ ...emptyDocument(), features: [stair({ shape: 'L', steps: 3 })] });
    expect(res.errors[0].code).toBe('stair-geometry');
  });
});
