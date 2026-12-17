import { describe, expect, it } from 'vitest';
import { currentMateAngle, mateKindFor, partCentre, refAt, resolveRef, solveMates } from './mates';
import { applyToPoint, placementMatrix, type V3 } from './placement';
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

describe('flush mates on inclined faces', () => {
  const house = (pitch: number): FormaDocument =>
    ({
      ...emptyDocument(),
      features: [
        { id: 'w', type: 'wall', name: 'Wand', points: [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 6 }, { x: 0, y: 6 }], closed: true, thickness: 0.2, height: 2.5, justify: 'center' },
        { id: 'r', type: 'roof', name: 'Dach', target: 'w', kind: 'gable', pitch, overhang: 0.3, thickness: 0.2, ridge: 'x' },
        { id: 'br', type: 'rect', name: 'Kollektor', x: 20, y: 20, w: 1, h: 0.6 },
        { id: 'box', type: 'pushpull', name: 'Kollektor', target: 'br', distance: 0.05 },
      ],
      parts: [{ id: 'P', name: 'Kollektor', bodies: ['box'] }],
    }) as FormaDocument;
  const solids = (d: FormaDocument) => rebuild({ ...d, parts: d.parts!.map((p) => ({ ...p, move: undefined, turn: undefined })) }).solids;
  /** the roof's upper face on the front (south, plan y small) slope */
  const frontSlope = (d: FormaDocument) => {
    const roof = solids(d).find((s) => s.id === 'r')!;
    for (let i = 0; i < 20; i++) {
      const r = resolveRef(solids(d), { body: 'r', feature: 'r', side: i });
      if (r?.plane && r.plane.n[1] > 0.5 && r.plane.n[2] < -0.3) return { i, plane: r.plane, roof };
    }
    throw new Error('no slope');
  };
  const check = (d: FormaDocument, pitch: number) => {
    const { plane } = frontSlope(d);
    const rad = (pitch * Math.PI) / 180;
    expect(plane.n[1]).toBeCloseTo(Math.cos(rad), 6);
    expect(plane.n[2]).toBeCloseTo(-Math.sin(rad), 6);
    const part = d.parts![0];
    const m = placementMatrix({ move: part.move ?? [0, 0, 0], turn: part.turn ?? [0, 0, 0], center: partCentre(solids(d), part) });
    // the box's bottom, as placed, lies in the roof plane and looks into it
    for (const [x, z] of [[20, 20], [21, 20], [20.5, 20.6]]) {
      const p = applyToPoint(m, x, 0, z);
      expect(Math.abs((p[0] - plane.p[0]) * plane.n[0] + (p[1] - plane.p[1]) * plane.n[1] + (p[2] - plane.p[2]) * plane.n[2])).toBeLessThan(1e-6);
    }
    const up = applyToPoint(m, 20, 1, 20);
    const o = applyToPoint(m, 20, 0, 20);
    const dir = [up[0] - o[0], up[1] - o[1], up[2] - o[2]];
    expect(dir[1]).toBeCloseTo(plane.n[1], 6);
    expect(dir[2]).toBeCloseTo(plane.n[2], 6);
  };

  it('picks the roof slope as a side face and the box bottom as a plane, and makes a flush mate', () => {
    const d = house(30);
    const { i, plane } = frontSlope(d);
    const rb = refAt(d, 'r', plane.p, plane.n);
    expect(rb).toEqual({ body: 'r', feature: 'r', side: i });
    const ra = refAt(d, 'box', [20.5, 0, 20.3], [0, -1, 0]);
    expect(ra).toEqual({ body: 'box', feature: 'box', end: 'y0' });
    expect(mateKindFor(ra!, rb!, false)).toBe('flush');
    // a vertical side of the box is a side face too
    expect(refAt(d, 'box', [21, 0.02, 20.3], [1, 0, 0])).toMatchObject({ body: 'box', feature: 'box', side: expect.any(Number) });
  });

  it('lays the box on the slope and follows when the roof gets steeper', () => {
    const mates = [{ id: 'm', kind: 'flush' as const, part: 'P', a: { body: 'box', feature: 'box', end: 'y0' as const }, b: { body: 'r', feature: 'r', side: frontSlope(house(30)).i } }];
    let d: FormaDocument = { ...house(30), mates };
    let r = solveMates(d);
    expect(r.broken).toEqual([]);
    check(r.doc, 30);
    expect(Math.abs(r.doc.parts![0].turn![0])).toBeCloseTo(30, 4);
    d = { ...house(45), mates, parts: r.doc.parts };
    r = solveMates(d);
    check(r.doc, 45);
    // a gap lifts it off the face along the normal
    d = { ...house(45), mates: [{ ...mates[0], offset: 0.1 }], parts: r.doc.parts };
    r = solveMates(d);
    const { plane } = frontSlope(r.doc);
    const part = r.doc.parts![0];
    const p = applyToPoint(placementMatrix({ move: part.move!, turn: part.turn!, center: partCentre(solids(r.doc), part) }), 20.5, 0, 20.3);
    expect((p[0] - plane.p[0]) * plane.n[0] + (p[1] - plane.p[1]) * plane.n[1] + (p[2] - plane.p[2]) * plane.n[2]).toBeCloseTo(0.1, 6);
  });

  it('keeps a fixed plane for faces that are no side face', () => {
    const d = house(30);
    const r = refAt(d, 'box', [20.5, 0.03, 20.3], [0, 0.6, 0.8] as V3);
    expect(r).toMatchObject({ body: 'box', feature: 'box', plane: { n: [0, 0.6, 0.8] } });
    expect(resolveRef(solids(d), r!)?.plane?.n).toEqual([0, 0.6, 0.8]);
  });
});


describe('angle mates', () => {
  const box = (): FormaDocument =>
    ({
      ...emptyDocument(),
      features: [
        { id: 'br', type: 'rect', name: 'Kasten', x: 0, y: 0, w: 0.2, h: 0.1 },
        { id: 'base', type: 'pushpull', name: 'Kasten', target: 'br', distance: 0.05 },
        { id: 'lr', type: 'rect', name: 'Deckel', x: 0, y: 0, w: 0.2, h: 0.1, elevation: 0.05 },
        { id: 'lid', type: 'pushpull', name: 'Deckel', target: 'lr', distance: 0.01 },
      ],
      parts: [
        { id: 'K', name: 'Kasten', bodies: ['base'] },
        { id: 'D', name: 'Deckel', bodies: ['lid'] },
      ],
    }) as FormaDocument;
  const mate = (angle: number) => ({ id: 'a', kind: 'angle' as const, part: 'D', a: { body: 'lid', feature: 'lid', side: 0 }, b: { body: 'base', feature: 'base', end: 'y1' as const }, angle });

  it('opens the lid to the set angle and keeps the picked face where it was', () => {
    const d0 = box();
    const sol = rebuild({ ...d0 }).solids;
    const side = resolveRef(sol, mate(0).a)!.plane!;
    // a side face stands square on the top: 90°
    expect(currentMateAngle(d0, mate(90))).toBeCloseTo(90, 6);
    for (const deg of [30, 60, 120, 90]) {
      const r = solveMates({ ...d0, mates: [mate(deg)] });
      expect(r.broken).toEqual([]);
      expect(currentMateAngle(r.doc, mate(deg))).toBeCloseTo(deg, 4);
      const part = r.doc.parts!.find((p) => p.id === 'D')!;
      const m = placementMatrix({ move: part.move ?? [0, 0, 0], turn: part.turn ?? [0, 0, 0], center: partCentre(sol, part) });
      const p = applyToPoint(m, ...side.p);
      side.p.forEach((v, i) => expect(p[i]).toBeCloseTo(v, 9));
    }
  });

  it('two faces lying on each other give 0°, and the angle follows the document', () => {
    const d0 = box();
    const flat = { id: 'f', kind: 'angle' as const, part: 'D', a: { body: 'lid', feature: 'lid', end: 'y0' as const }, b: { body: 'base', feature: 'base', end: 'y1' as const }, angle: 0 };
    expect(currentMateAngle(d0, flat)).toBeCloseTo(0, 6);
    const r = solveMates({ ...d0, mates: [{ ...flat, angle: 45 }] });
    expect(currentMateAngle(r.doc, flat)).toBeCloseTo(45, 4);
    // the turn is stored, a second solve changes nothing
    const again = solveMates(r.doc);
    expect(again.doc.parts).toEqual(r.doc.parts);
  });
});
