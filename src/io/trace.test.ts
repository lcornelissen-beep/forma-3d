import { describe, expect, it } from 'vitest';
import { traceLines } from './pdfplan';
import { planRoof } from '../core/store';

describe('plan tracing', () => {
  it('joins touching segments into lines, drops duplicates and dots, keeps every other line', () => {
    const s = (ax: number, ay: number, bx: number, by: number) => ({ a: { x: ax, y: ay }, b: { x: bx, y: by } });
    const lines = traceLines([s(0, 0, 1, 0), s(1, 0, 1, 1), s(1, 0, 0, 0), s(5, 5, 5.001, 5), s(3, 3, 4, 3), s(0, 0, 0, 1)]);
    expect(lines).toHaveLength(2);
    const long = lines.find((l) => l.length === 4)!;
    expect(long).toEqual([{ x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }]);
  });

  it('puts a gable roof with tiles on the largest closed wall, ridge along the long side', () => {
    const wall = (id: string, w: number, h: number) => ({ id, type: 'wall' as const, name: id, points: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }], closed: true, thickness: 0.3, height: 2.6, justify: 'center' as const });
    const roof = planRoof([wall('small', 3, 2), wall('house', 6, 11)]);
    expect(roof).toMatchObject({ type: 'roof', target: 'house', kind: 'gable', ridge: 'y', material: 'roofTiles' });
    expect(planRoof([])).toBeNull();
  });
});
