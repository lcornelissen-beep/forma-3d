import { describe, expect, it } from 'vitest';
import { fixFor } from './fixes';
import { emptyDocument, type Feature, type FormaDocument } from './model';
import { rebuild } from './rebuild';

function box(extra: Feature[]): FormaDocument {
  return {
    ...emptyDocument(),
    features: [{ id: 'r', type: 'rect', name: 'R', x: 0, y: 0, w: 0.1, h: 0.06 }, { id: 'p', type: 'pushpull', name: 'P', target: 'r', distance: 0.04 }, ...extra],
  } as FormaDocument;
}
const apply = (doc: FormaDocument, id: string, patch?: Partial<Feature>) => ({ ...doc, features: doc.features.map((f) => (f.id === id ? ({ ...f, ...patch } as Feature) : f)) });

describe('one-click fixes', () => {
  it('too thick a shell: a thickness that works', () => {
    const doc = box([{ id: 's', type: 'shell', name: 'S', target: 'p', thickness: 0.05 }]);
    expect(rebuild(doc).errors).toEqual([{ featureId: 's', code: 'shell-thickness' }]);
    const fix = fixFor(doc, 's', 'shell-thickness');
    expect(fix.key).toBe('fix.thickness');
    expect(fix.length).toBeLessThan(0.03);
    expect(rebuild(apply(doc, 's', fix.patch)).errors).toEqual([]);
  });

  it('a plane outside the body moves into the middle', () => {
    const doc = box([{ id: 'x', type: 'split', name: 'X', target: 'p', axis: 'x', offset: 2, keep: 'below' }]);
    const fix = fixFor(doc, 'x', 'split-plane');
    expect(fix.patch).toEqual({ offset: 0.05 });
  });

  it('fillet radius that fails in the kernel: halve it', () => {
    const doc = box([{ id: 'f', type: 'fillet', name: 'F', target: 'p', radius: 0.03, edges: 'all', mode: 'round' }]);
    const fix = fixFor(doc, 'f', 'fillet-radius');
    expect(fix.key).toBe('fix.radius');
    expect(fix.length).toBeLessThanOrEqual(0.018);
    expect(fix.length).toBeGreaterThan(0);
  });

  it('pattern count out of range is clamped, zero height gets a size', () => {
    const doc = box([{ id: 'n', type: 'pattern', name: 'N', target: 'p', kind: 'linear', count: 500, dx: 0.2, dy: 0, cx: 0, cy: 0, angle: 360, axis: 'y' }]);
    expect(fixFor(doc, 'n', 'pattern-count')).toMatchObject({ key: 'fix.count', count: 200 });
    const flat = { ...doc, features: doc.features.map((f) => (f.id === 'p' ? { ...f, distance: 0 } : f)) } as FormaDocument;
    expect(fixFor(flat, 'p', 'zero-distance')).toMatchObject({ key: 'fix.height', length: 0.05 });
  });

  it('anything else: hide the step for now', () => {
    const doc = box([{ id: 'b', type: 'boolean', name: 'B', op: 'union', target: 'p', tool: 'gone' }]);
    expect(fixFor(doc, 'b', 'boolean-target')).toEqual({ key: 'fix.suppress' });
  });
});
