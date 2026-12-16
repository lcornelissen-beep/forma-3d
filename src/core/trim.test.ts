import { describe, expect, it } from 'vitest';
import { emptyDocument, type FormaDocument, type PolylineFeature } from './model';
import { trimAt } from './trim';

let n = 0;
const nid = () => `new${++n}`;
const doc = (features: FormaDocument['features']) => ({ ...emptyDocument(), features });
const poly = (d: FormaDocument, id: string) => d.features.find((f) => f.id === id) as PolylineFeature;

describe('trim', () => {
  it('cuts the piece of a line between two crossing lines', () => {
    const d = doc([
      { id: 'h', type: 'polyline', name: 'H', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }], closed: false },
      { id: 'v1', type: 'polyline', name: 'V1', points: [{ x: 3, y: -1 }, { x: 3, y: 1 }], closed: false },
      { id: 'v2', type: 'polyline', name: 'V2', points: [{ x: 6, y: -1 }, { x: 6, y: 1 }], closed: false },
    ]);
    const r = trimAt(d, 'h', { x: 4.5, y: 0.05 }, nid, 'H2')!;
    expect(poly(r, 'h').points).toEqual([{ x: 0, y: 0 }, { x: 3, y: 0 }]);
    const second = r.features.find((f) => f.name === 'H2') as PolylineFeature;
    expect(second.points).toEqual([{ x: 6, y: 0 }, { x: 10, y: 0 }]);
    // clicking the end piece only shortens the line
    const r2 = trimAt(d, 'h', { x: 8, y: 0 }, nid, 'X')!;
    expect(poly(r2, 'h').points).toEqual([{ x: 0, y: 0 }, { x: 6, y: 0 }]);
    expect(r2.features).toHaveLength(3);
  });

  it('removes a whole segment of a chain when nothing crosses it', () => {
    const d = doc([{ id: 'p', type: 'polyline', name: 'P', points: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 8, y: 3 }], closed: false }]);
    const r = trimAt(d, 'p', { x: 4, y: 1.5 }, nid, 'P2')!;
    expect(poly(r, 'p').points).toEqual([{ x: 0, y: 0 }, { x: 4, y: 0 }]);
    expect((r.features[1] as PolylineFeature).points).toEqual([{ x: 4, y: 3 }, { x: 8, y: 3 }]);
  });

  it('opens a closed outline where it is cut by a rectangle', () => {
    const d = doc([
      { id: 'q', type: 'polyline', name: 'Q', points: [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 4 }, { x: 0, y: 4 }], closed: true },
      { id: 'r', type: 'rect', name: 'R', x: 2, y: -1, w: 2, h: 2 },
    ]);
    const r = trimAt(d, 'q', { x: 3, y: 0 }, nid, 'Q2')!;
    const q = poly(r, 'q');
    expect(q.closed).toBe(false);
    expect(q.points[0]).toEqual({ x: 4, y: 0 });
    expect(q.points[q.points.length - 1]).toEqual({ x: 2, y: 0 });
    expect(q.points).toHaveLength(6);
  });

  it('leaves profiles of bodies and other sketch types alone', () => {
    const d = doc([
      { id: 'q', type: 'polyline', name: 'Q', points: [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 4 }], closed: true },
      { id: 'pp', type: 'pushpull', name: 'PP', target: 'q', distance: 1 },
      { id: 'c', type: 'circle', name: 'C', cx: 0, cy: 0, r: 1 },
    ]);
    expect(trimAt(d, 'q', { x: 3, y: 0 }, nid, 'x')).toBeNull();
    expect(trimAt(d, 'c', { x: 1, y: 0 }, nid, 'x')).toBeNull();
  });
});
