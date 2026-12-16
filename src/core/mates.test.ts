import { describe, expect, it } from 'vitest';
import { refAt, solveMates } from './mates';
import { emptyDocument, type FormaDocument } from './model';
import { rebuild } from './rebuild';

function assembly(plateH = 0.01): FormaDocument {
  return {
    ...emptyDocument(),
    features: [
      { id: 'pr', type: 'rect', name: 'Platte', x: 0, y: 0, w: 0.1, h: 0.06 },
      { id: 'plate', type: 'pushpull', name: 'Platte', target: 'pr', distance: plateH },
      { id: 'hc', type: 'circle', name: 'Loch', cx: 0.07, cy: 0.03, r: 0.004, elevation: plateH },
      { id: 'hole', type: 'pushpull', name: 'Loch', target: 'hc', distance: -plateH },
      { id: 'pc', type: 'circle', name: 'Stift', cx: 0.3, cy: 0.2, r: 0.004 },
      { id: 'pin', type: 'pushpull', name: 'Stift', target: 'pc', distance: 0.03 },
    ],
    parts: [
      { id: 'P1', name: 'Platte', bodies: ['plate'] },
      { id: 'P2', name: 'Stift', bodies: ['pin'] },
    ],
  } as FormaDocument;
}

describe('lasting mates', () => {
  it('finds planes and axes under a picked point', () => {
    const d = assembly();
    expect(refAt(d, 'plate', [0.02, 0.01, 0.02], [0, 1, 0])).toEqual({ body: 'plate', feature: 'plate', end: 'y1' });
    expect(refAt(d, 'pin', [0.3, 0, 0.2], [0, -1, 0])).toEqual({ body: 'pin', feature: 'pin', end: 'y0' });
    // on the wall of the round pocket: its axis
    expect(refAt(d, 'plate', [0.074, 0.005, 0.03], [-1, 0, 0])).toEqual({ body: 'plate', feature: 'hole' });
    expect(refAt(d, 'pin', [0.304, 0.01, 0.2], [1, 0, 0])).toEqual({ body: 'pin', feature: 'pin' });
  });

  it('puts the pin on the plate and into the hole, and keeps it there when the plate gets thicker', () => {
    const mates = [
      { id: 'm1', kind: 'stack' as const, part: 'P2', a: { body: 'pin', feature: 'pin', end: 'y0' as const }, b: { body: 'plate', feature: 'plate', end: 'y1' as const } },
      { id: 'm2', kind: 'concentric' as const, part: 'P2', a: { body: 'pin', feature: 'pin' }, b: { body: 'plate', feature: 'hole' } },
    ];
    let d: FormaDocument = { ...assembly(), mates };
    let r = solveMates(d);
    expect(r.broken).toEqual([]);
    const mv = r.doc.parts!.find((p) => p.id === 'P2')!.move!;
    expect(mv[0]).toBeCloseTo(0.07 - 0.3, 9);
    expect(mv[1]).toBeCloseTo(0.01, 9);
    expect(mv[2]).toBeCloseTo(0.03 - 0.2, 9);
    // the pin's solid as placed sits on the plate
    const pin = rebuild(r.doc).solids.find((s) => s.id === 'pin')!;
    expect(pin.place?.move[1]).toBeCloseTo(0.01, 9);

    d = { ...assembly(0.025), mates, parts: r.doc.parts };
    r = solveMates(d);
    expect(r.doc.parts!.find((p) => p.id === 'P2')!.move![1]).toBeCloseTo(0.025, 9);
  });

  it('a mate whose face is gone is reported, the part stays', () => {
    const d: FormaDocument = { ...assembly(), mates: [{ id: 'm', kind: 'stack', part: 'P2', a: { body: 'pin', feature: 'pin', end: 'y0' }, b: { body: 'plate', feature: 'gone', end: 'y1' } }] };
    const r = solveMates(d);
    expect(r.broken).toEqual(['m']);
    expect(r.doc.parts!.find((p) => p.id === 'P2')!.move).toBeUndefined();
  });
});
