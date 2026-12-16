import { beforeEach, describe, expect, it, vi } from 'vitest';
import { patternOffsets, rebuild } from './rebuild';
import type { FormaDocument, PolylineFeature } from './model';
import { emptyDocument } from './model';

const mem = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
});
const store = await import('./store');

const line = (points: { x: number; y: number }[], closed = false): PolylineFeature => ({ id: 'l', type: 'polyline', name: 'L', points, closed });

describe('patternOffsets', () => {
  it('points: one copy per point, relative to the body centre, without the centre itself or duplicates', () => {
    const p = line([{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 0 }, { x: 4, y: 1 }]);
    expect(patternOffsets('points', p, 2, { x: 0, y: 0 })).toEqual([{ x: 2, y: 0 }, { x: 4, y: 1 }]);
  });

  it('curve: copies spread evenly along an open line', () => {
    const p = line([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }]);
    const o = patternOffsets('curve', p, 5, undefined);
    expect(o).toHaveLength(4);
    expect(o[0]).toEqual({ x: 2, y: 0 });
    expect(o[1]).toEqual({ x: 4, y: 0 });
    expect(o[2]).toEqual({ x: 4, y: 2 });
    expect(o[3]).toEqual({ x: 4, y: 4 });
  });

  it('curve: a closed outline does not put the last copy on the first', () => {
    const p = line([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }], true);
    const o = patternOffsets('curve', p, 4, undefined);
    expect(o).toHaveLength(3);
    expect(o[0].x).toBeCloseTo(1);
    expect(o[0].y).toBeCloseTo(0);
    expect(o[2].x).toBeCloseTo(0);
    expect(o[2].y).toBeCloseTo(1);
  });

  it('curve: fewer than two copies gives nothing', () => {
    expect(patternOffsets('curve', line([{ x: 0, y: 0 }, { x: 1, y: 0 }]), 1, undefined)).toEqual([]);
  });
});

function bodyAndLine(): FormaDocument {
  return {
    ...emptyDocument(),
    features: [
      { id: 'r', type: 'rect', name: 'R', x: -0.5, y: -0.5, w: 1, h: 1 },
      { id: 'pp', type: 'pushpull', name: 'PP', target: 'r', distance: 1 },
      { id: 'l', type: 'polyline', name: 'L', points: [{ x: 0, y: 0 }, { x: 5, y: 0 }], closed: false },
    ],
  } as FormaDocument;
}

describe('rebuild with a path pattern', () => {
  it('passes the offsets on to the body', () => {
    const doc = bodyAndLine();
    doc.features.push({ id: 'p', type: 'pattern', name: 'P', target: 'pp', kind: 'curve', path: 'l', count: 3, dx: 0, dy: 0, cx: 0, cy: 0, angle: 360, axis: 'y' });
    const res = rebuild(doc);
    expect(res.errors).toEqual([]);
    const body = res.solids.find((s) => s.id === 'pp')!;
    expect(body.patterns[0].offsets).toEqual([{ x: 2.5, y: 0 }, { x: 5, y: 0 }]);
  });

  it('reports a missing line', () => {
    const doc = bodyAndLine();
    doc.features.push({ id: 'p', type: 'pattern', name: 'P', target: 'pp', kind: 'points', path: 'gone', count: 2, dx: 0, dy: 0, cx: 0, cy: 0, angle: 360, axis: 'y' });
    expect(rebuild(doc).errors).toContainEqual({ featureId: 'p', code: 'pattern-path' });
  });
});

describe('store.addPathPattern', () => {
  beforeEach(() => {
    mem.clear();
    store.resetStore({ ...store.createInitialState(), lang: 'de', displayUnit: 'm' });
  });

  it('needs a body and a free line in the selection', () => {
    store.setState({ doc: bodyAndLine(), selection: ['pp'] });
    expect(store.addPathPattern('curve')).toBe(false);
    store.setState({ selection: ['pp', 'l'] });
    expect(store.addPathPattern('curve')).toBe(true);
    const f = store.getState().doc.features.at(-1)!;
    expect(f).toMatchObject({ type: 'pattern', kind: 'curve', target: 'pp', path: 'l', count: 5 });
  });
});
