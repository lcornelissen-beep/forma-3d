import { describe, expect, it } from 'vitest';
import type { DetectedWall } from './pdfplan';
import { planPoint, suggestPlanRegion, textLinesOutside, textsIn, tiles, viewTitles, wallCandidates, wallClusters, type PageText } from './planRegions';

const w = (ax: number, ay: number, bx: number, by: number, t = 0.3): DetectedWall => ({ a: { x: ax, y: ay }, b: { x: bx, y: by }, thickness: t });
/** a closed box of walls (metres, plan y down as from toMeters) */
const room = (x: number, y: number, a: number, b: number) => [w(x, y, x + a, y), w(x + a, y, x + a, y + b), w(x + a, y + b, x, y + b), w(x, y + b, x, y)];

describe('plan sheets with several views', () => {
  it('finds view titles by their size and words', () => {
    const texts: PageText[] = [
      ...Array.from({ length: 20 }, (_, i) => ({ str: `Text ${i}`, x: i * 10, y: 50, h: 7 })),
      { str: 'Obergeschoss', x: 500, y: 100, h: 40 },
      { str: 'Schnitt A-A', x: 200, y: 900, h: 40 },
      { str: 'Schnitt A-A', x: 205, y: 902, h: 40 },
      { str: 'Nordansicht', x: 800, y: 900, h: 30 },
      { str: 'Grundrisse Dachgeschoss', x: 1000, y: 50, h: 7 }, // title block: small
    ];
    expect(viewTitles(texts).map((t) => [t.kind, t.label])).toEqual([['plan', 'Obergeschoss'], ['section', 'Schnitt A-A'], ['elevation', 'Nordansicht']]);
  });

  it('groups walls per view and frames the one with the most walls', () => {
    const mpp = (0.0254 / 72) * 50;
    // floor plan: 12 × 9 m with an inner wall, at about 20…32 m right, 10…19 m down; section: a few walls far left
    const plan = [...room(20, 10, 12, 9), w(26, 10, 26, 19, 0.175)];
    const section = [w(2, 10, 2, 14), w(9, 10, 9, 14)];
    const cl = wallClusters([...plan, ...section]);
    expect(cl).toHaveLength(3);
    expect(cl[0].walls).toHaveLength(5);
    const r = suggestPlanRegion([...plan, ...section], mpp, { width: 5000, height: 5000 })!;
    // in points: x around 20 m / mpp … 32 m / mpp, y (up) around −19 m … −10 m → clamped to the page
    expect(r.x0 * mpp).toBeLessThan(20);
    expect(r.x0 * mpp).toBeGreaterThan(18);
    expect(r.x1 * mpp).toBeGreaterThan(32);
    expect(r.x1 * mpp).toBeLessThan(34);
  });

  it('gives texts and wall candidates in plan metres from the frame\'s top left', () => {
    const mpp = 0.01;
    const r = { x0: 100, y0: 100, x1: 600, y1: 400 };
    expect(planPoint(r, mpp)(100, 400)).toEqual({ x: 0, y: 0 });
    expect(planPoint(r, mpp)(600, 100)).toEqual({ x: 5, y: 3 });
    expect(textsIn([{ str: ' 3,01 ', x: 200, y: 300, h: 7 }, { str: '3,01', x: 200, y: 300, h: 7 }, { str: 'outside', x: 50, y: 50, h: 7 }], r, mpp)).toEqual(['1.00;1.00;3,01']);
    // toMeters: x = pt·mpp, y = −pt·mpp
    expect(wallCandidates([w(1, -4, 6, -4, 0.3)], r, mpp)).toEqual(['0.00,0.00 → 5.00,0.00 t=0.30']);
    expect(textLinesOutside([{ str: 'Dachaufbau:', x: 10, y: 90, h: 7 }, { str: 'Stehfalz', x: 10, y: 80, h: 7 }, { str: 'in', x: 200, y: 300, h: 7 }], [r])).toBe('Dachaufbau:\nStehfalz');
  });

  it('cuts a big frame into tiles the AI can read, or lowers the resolution', () => {
    const t = tiles({ x0: 0, y0: 0, x1: 1200, y1: 600 }, 2, 1500);
    expect([t.cols, t.rows]).toEqual([2, 1]);
    expect(t.rects[0]).toEqual({ x0: 0, x1: 600, y0: 0, y1: 600 });
    const big = tiles({ x0: 0, y0: 0, x1: 4000, y1: 3000 }, 3, 1500, 6);
    expect(big.rects.length).toBeLessThanOrEqual(6);
    expect(big.pxPerPt).toBeLessThan(3);
  });
});
