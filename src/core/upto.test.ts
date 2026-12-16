import { describe, expect, it } from 'vitest';
import { rebuild } from './rebuild';
import { emptyDocument, type Feature, type FormaDocument } from './model';
import { fixFor } from './fixes';

function doc(extra: Feature[]): FormaDocument {
  return {
    ...emptyDocument(),
    features: [
      // a plate from 0.1 to 0.12 above the ground
      { id: 'pr', type: 'rect', name: 'Platte', x: 0, y: 0, w: 0.2, h: 0.2, elevation: 0.1 },
      { id: 'pp', type: 'pushpull', name: 'Platte', target: 'pr', distance: 0.02 },
      ...extra,
    ],
  } as FormaDocument;
}

describe('extrude up to a body', () => {
  it('grows from the sketch to the underside of the body above', () => {
    const d = doc([
      { id: 'c', type: 'circle', name: 'K', cx: 0.1, cy: 0.1, r: 0.01 },
      { id: 'b', type: 'pushpull', name: 'Bolzen', target: 'c', distance: 0.03, upTo: 'pp' },
    ]);
    const res = rebuild(d);
    expect(res.errors).toEqual([]);
    const boss = res.solids.find((s) => s.id === 'b')!;
    expect(boss.y0).toBeCloseTo(0, 9);
    expect(boss.y1).toBeCloseTo(0.1, 9);
  });

  it('down to the top of a body below', () => {
    const d = doc([
      { id: 'c', type: 'circle', name: 'K', cx: 0.1, cy: 0.1, r: 0.01, elevation: 0.3 },
      { id: 'b', type: 'pushpull', name: 'Stütze', target: 'c', distance: 0.03, upTo: 'pp' },
    ]);
    const boss = rebuild(d).solids.find((s) => s.id === 'b')!;
    expect(boss.y0).toBeCloseTo(0.12, 9);
    expect(boss.y1).toBeCloseTo(0.3, 9);
  });

  it('a sketch inside the body height is an error with a fix', () => {
    const d = doc([
      { id: 'c', type: 'circle', name: 'K', cx: 0.5, cy: 0.1, r: 0.01, elevation: 0.11 },
      { id: 'b', type: 'pushpull', name: 'X', target: 'c', distance: 0.03, upTo: 'pp' },
    ]);
    expect(rebuild(d).errors).toEqual([{ featureId: 'b', code: 'upto-target' }]);
    expect(fixFor(d, 'b', 'upto-target')).toMatchObject({ key: 'fix.upto' });
  });
});
