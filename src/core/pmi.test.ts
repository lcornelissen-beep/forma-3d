import { describe, expect, it } from 'vitest';
import { applyPmiFits, cleanPmi, cylinderOf, faceAnchor, nextDatum, pmiSheetNotes, pmiText, toBody, toWorld, type PmiNote } from './pmi';
import { emptyDocument, type FormaDocument } from './model';
import type { SolidShape } from './rebuild';
import type { V3 } from './placement';
import type { Fit } from './fits';

/** Side of a cylinder along y (radius r, centre cx/cz, y0..y1) as triangles; inward normals for a bore. */
function cylTris(r: number, cx: number, cz: number, y0: number, y1: number, bore = false, seg = 24): number[] {
  const out: number[] = [];
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2;
    const a1 = ((i + 1) / seg) * Math.PI * 2;
    const p = (a: number, y: number): V3 => [cx + r * Math.cos(a), y, cz + r * Math.sin(a)];
    // counter-clockwise seen from outside → outward normal
    let t1: V3[] = [p(a0, y0), p(a0, y1), p(a1, y1)];
    let t2: V3[] = [p(a0, y0), p(a1, y1), p(a1, y0)];
    if (bore) {
      t1 = [t1[0], t1[2], t1[1]];
      t2 = [t2[0], t2[2], t2[1]];
    }
    out.push(...t1.flat(), ...t2.flat());
  }
  return out;
}

describe('tolerances on the model (PMI)', () => {
  it('finds round faces: shaft and bore, axis, diameter; flat faces are not round', () => {
    const shaft = cylinderOf(cylTris(0.01, 0.05, -0.02, 0, 0.04));
    expect(shaft).not.toBeNull();
    expect(shaft!.radius).toBeCloseTo(0.01, 4);
    expect(Math.abs(shaft!.axis[1])).toBeCloseTo(1, 3);
    expect(shaft!.center[0]).toBeCloseTo(0.05, 4);
    expect(shaft!.center[2]).toBeCloseTo(-0.02, 4);
    expect(shaft!.hole).toBe(false);
    const bore = cylinderOf(cylTris(0.0125, 0, 0, 0, 0.02, true));
    expect(bore!.hole).toBe(true);
    expect(bore!.radius).toBeCloseTo(0.0125, 4);
    const flat = [0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1, 1, 0, 1, 1, 0, 0, 1, 0, 1, 2, 0, 0];
    expect(cylinderOf(flat)).toBeNull();
    // anchor of a shaft sits on its surface, normal outwards
    const a = faceAnchor({ tris: cylTris(0.01, 0, 0, 0, 0.04) })!;
    expect(a.cyl).not.toBeNull();
    expect(Math.hypot(a.p[0], a.p[2])).toBeCloseTo(0.01, 4);
    expect(a.n[0] * a.p[0] + a.n[2] * a.p[2]).toBeGreaterThan(0);
  });

  it('writes notes like a drawing: fit with deviations, frames, datum, surface', () => {
    const base = { id: 'n', body: 'b', p: [0, 0, 0] as V3, n: [0, 1, 0] as V3 };
    const cyl = { d: 20, axis: [0, 1, 0] as V3, c: [0, 0, 0] as V3, hole: true };
    expect(pmiText({ ...base, kind: 'fit', fit: 'H7', cyl }, 'de')).toBe('⌀20 H7 (+0,021/0)');
    expect(pmiText({ ...base, kind: 'fit', fit: 'g6', cyl: { ...cyl, hole: false } }, 'en')).toBe('⌀20 g6 (−0.007/−0.020)');
    expect(pmiText({ ...base, kind: 'gdt', sym: 'perpendicularity', value: 0.02, datum: 'A' }, 'de')).toBe('⊥ 0,02 | A');
    expect(pmiText({ ...base, kind: 'datum', letter: 'B' }, 'de')).toBe('B');
    expect(pmiText({ ...base, kind: 'surface', ra: 0.8 }, 'de')).toBe('Ra 0,8');
    const doc: FormaDocument = { ...emptyDocument(), pmi: [{ ...base, kind: 'datum', letter: 'A' }] };
    expect(nextDatum(doc)).toBe('B');
    expect(cleanPmi({ ...base, kind: 'gdt', sym: 'flatness', value: 0.05 })).not.toBeNull();
    expect(cleanPmi({ ...base, kind: 'gdt', sym: 'nope', value: 0.05 })).toBeNull();
    expect(cleanPmi({ ...base, kind: 'fit', fit: 'H7' })).toBeNull();
  });

  it('keeps notes in body coordinates when the part is moved and turned', () => {
    const place = { move: [0.1, 0, 0.2] as V3, turn: [0, 90, 0] as V3, center: [0, 0, 0] as V3 };
    const w = toWorld(place, [0.01, 0.02, 0], [1, 0, 0]);
    const b = toBody(place, w.p, w.n);
    expect(b.p[0]).toBeCloseTo(0.01, 9);
    expect(b.p[1]).toBeCloseTo(0.02, 9);
    expect(b.n[0]).toBeCloseTo(1, 9);
  });

  it('hands fits to the drawing axes and places frames on the views', () => {
    const solid = { id: 'b', y0: 0, y1: 0.04 } as unknown as SolidShape;
    const notes: PmiNote[] = [
      { id: '1', body: 'b', kind: 'fit', fit: 'H7', p: [0.01, 0.04, 0], n: [-1, 0, 0], cyl: { d: 20, axis: [0, 1, 0], c: [0, 0.02, 0], hole: true } },
      { id: '2', body: 'b', kind: 'fit', fit: 'g6', p: [0.05, 0.02, 0], n: [1, 0, 0], cyl: { d: 8, axis: [1, 0, 0], c: [0.05, 0.02, 0.01], hole: false } },
      { id: '3', body: 'b', kind: 'gdt', sym: 'flatness', value: 0.05, p: [0.02, 0.04, 0.01], n: [0, 1, 0] },
      { id: '4', body: 'b', kind: 'datum', letter: 'A', p: [0.02, 0.02, 0.03], n: [0, 0, 1] },
    ];
    const doc: FormaDocument = { ...emptyDocument(), pmi: notes };
    type Ax = { center: V3; dir: 'x' | 'y' | 'z'; r: number; from: number; to: number; note?: { d: number; fit?: Fit } };
    const start: Ax[] = [{ center: [0, 0.02, 0], dir: 'y', r: 0.01, from: 0, to: 0.04, note: { d: 20 } }];
    const axes = applyPmiFits(doc, [solid], start, (a): Ax => ({ center: a.center, dir: a.dir, r: a.r, from: a.from, to: a.to, note: { d: a.d, fit: a.fit } }));
    expect(axes).toHaveLength(2);
    expect(axes[0].note?.fit).toBe('H7');
    expect(axes[1]).toMatchObject({ dir: 'x', note: { d: 8, fit: 'g6' } });
    const sheet = pmiSheetNotes(doc, [solid]);
    expect(sheet).toEqual([
      { kind: 'gdt', view: 'front', p: [20, -40], sym: 'flatness', value: 0.05, out: [0, -1] },
      { kind: 'datum', view: 'top', p: [20, 30], letter: 'A', out: [0, 1] },
    ]);
  });
});
