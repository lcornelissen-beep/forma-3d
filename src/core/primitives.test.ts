import { describe, expect, it } from 'vitest';
import { emptyDocument, newId, type FormaDocument } from './model';
import { freeSpot, PRIMITIVES, primitiveFeatures } from './primitives';
import { rebuild } from './rebuild';
import { solidBox } from './bom';

const add = (doc: FormaDocument, kind: (typeof PRIMITIVES)[number], size = 0.1): FormaDocument => ({
  ...doc, features: [...doc.features, ...primitiveFeatures(doc, kind, size, freeSpot(doc, size), { body: kind, sketch: 's' }, newId)],
});

describe('basic bodies', () => {
  for (const kind of PRIMITIVES)
    it(`${kind} stands on the ground and has the asked size`, () => {
      const r = rebuild(add(emptyDocument('x'), kind));
      expect(r.errors).toEqual([]);
      expect(r.solids).toHaveLength(1);
      const b = solidBox(r.solids[0])!;
      expect(b.min[1]).toBeCloseTo(0, 3);
      expect(b.max[1]).toBeCloseTo(0.1, 3);
      expect(b.max[0] - b.min[0]).toBeCloseTo(0.1, 2);
    });
  it('the next body gets its own place and number', () => {
    const doc = add(add(emptyDocument('x'), 'box'), 'box');
    const [a, b] = rebuild(doc).solids.map((s) => solidBox(s)!);
    expect(b.min[0]).toBeGreaterThan(a.max[0]);
    expect(doc.features.map((f) => f.name)).toContain('box 2');
  });
});
