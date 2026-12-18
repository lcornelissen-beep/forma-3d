import { describe, expect, it } from 'vitest';
import { applyThreadNotes, cleanThread, threadEnds, threadSizeFor } from './threads';
import { emptyDocument, type FormaDocument } from './model';
import type { SolidShape } from './rebuild';
import type { V3 } from './placement';
import { tbInsert, tbItem } from './toolbox/catalog';

describe('external threads', () => {
  it('finds the coarse thread for a shaft diameter', () => {
    expect(threadSizeFor(8)).toBe('M8');
    expect(threadSizeFor(7.9)).toBe('M8');
    expect(threadSizeFor(11.8)).toBe('M12');
    expect(threadSizeFor(8.5)).toBeNull();
    expect(threadSizeFor(40)).toBeNull();
  });

  it('starts at the end of the face away from the body middle', () => {
    const tris: number[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const b = ((i + 1) / 12) * Math.PI * 2;
      const p = (t: number, y: number): V3 => [0.004 * Math.cos(t), y, 0.004 * Math.sin(t)];
      tris.push(...p(a, 0), ...p(a, 0.03), ...p(b, 0.03));
    }
    const up = threadEnds(tris, { axis: [0, 1, 0], center: [0, 0.015, 0] }, [0, 0.04, 0]);
    expect(up.start[1]).toBeCloseTo(0, 9);
    expect(up.dir).toEqual([0, 1, 0]);
    expect(up.length).toBeCloseTo(0.03, 9);
    const down = threadEnds(tris, { axis: [0, 1, 0], center: [0, 0.015, 0] }, [0, -0.01, 0]);
    expect(down.start[1]).toBeCloseTo(0.03, 9);
    expect(down.dir[1]).toBe(-1);
  });

  it('library bolts come with their thread; drawings write the size', () => {
    const r = tbInsert(emptyDocument(), tbItem('iso4017')!, 'M8', { l: 30 }, { x: 0.1, y: 0 }, 'de');
    expect(r.doc.threads).toHaveLength(1);
    expect(r.doc.threads![0]).toMatchObject({ body: r.part.bodies[0], size: 'M8', start: [0.1, 0, 0], dir: [0, 1, 0], length: 0.03 });
    const r2 = tbInsert(emptyDocument(), tbItem('iso4014')!, 'M10', { l: 60 }, { x: 0, y: 0 }, 'de');
    expect(r2.doc.threads![0].length).toBeCloseTo(0.026, 9);
    const solid = { id: 'p' } as unknown as SolidShape;
    const doc: FormaDocument = { ...emptyDocument(), threads: [{ id: 't', body: 'p', size: 'M8', start: [0, 0, 0], dir: [0, 1, 0], length: 0.015 }] };
    type Ax = { center: V3; dir: 'x' | 'y' | 'z'; r: number; from: number; to: number; note?: { d: number; thread?: string } };
    const start: Ax[] = [{ center: [0, 0.015, 0], dir: 'y', r: 0.004, from: 0, to: 0.03, note: { d: 8 } }];
    const axes = applyThreadNotes(doc, [solid], start, (a): Ax => ({ center: a.center, dir: a.dir, r: a.r, from: a.from, to: a.to, note: { d: a.d, thread: a.thread } }));
    expect(axes).toHaveLength(1);
    expect(axes[0].note?.thread).toBe('M8');
    expect(cleanThread({ id: 't', body: 'p', size: 'M7', start: [0, 0, 0], dir: [0, 1, 0], length: 0.01 })).toBeNull();
  });
});
