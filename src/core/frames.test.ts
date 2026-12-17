import { describe, expect, it } from 'vitest';
import { SECTIONS, cutList, cutListCsv, frameMembers, memberPoint, sectionById, sectionShape } from './frames';
import { rebuild } from './rebuild';
import { emptyDocument, type FormaDocument } from './model';

const up = { x: 0, y: 1, z: 0 };
// a 1000 × 600 mm rectangle in plan at 0.8 m height (table frame)
const rect = [
  { x: 0, y: 0.8, z: 0 },
  { x: 1, y: 0.8, z: 0 },
  { x: 1, y: 0.8, z: 0.6 },
  { x: 0, y: 0.8, z: 0.6 },
];

describe('weldment sections', () => {
  it('areas match the tables (EN 10219 / EN 10365) within a few percent', () => {
    // SHS 40×40×3: 4.21 cm²; CHS 48.3×3.2: 4.53 cm²; IPE 120: 13.2 cm²; L 50×50×5: 4.80 cm²; UPE 100: 12.5 cm²
    const table: Record<string, number> = { 'shs-40x40x3': 4.21, 'chs-48.3x3.2': 4.53, 'ipe-120': 13.2, 'l-50x50x5': 4.8, 'upe-100': 12.5 };
    for (const [id, cm2] of Object.entries(table)) {
      const a = sectionShape(sectionById(id)!).area * 1e4;
      expect(Math.abs(a - cm2) / cm2, id).toBeLessThan(0.04);
    }
    for (const s of SECTIONS) expect(sectionShape(s).area, s.id).toBeGreaterThan(0);
  });
});

describe('weldment members', () => {
  it('mitres a closed rectangle: 4 members, 45° cuts, long-point lengths', () => {
    const f = frameMembers(rect, true, { section: 'shs-40x40x3' }, up)!;
    expect(f.members).toHaveLength(4);
    for (const m of f.members) {
      expect(m.cut0?.angle).toBeCloseTo(45, 6);
      expect(m.cut1?.angle).toBeCloseTo(45, 6);
      // section stands upright in a plan frame
      expect(m.up.y).toBeCloseTo(1, 9);
    }
    // long side: 1000 + 2 × 20 mm
    expect(f.members[0].cutLength).toBeCloseTo(1.04, 9);
    expect(f.members[1].cutLength).toBeCloseTo(0.64, 9);
    // the outer corner of member 0's end lies on the mitre plane: at (1.02, z = −0.02)
    const outer = memberPoint(f.members[0], 0.02, 0, f.members[0].length);
    const inner = memberPoint(f.members[0], -0.02, 0, f.members[0].length);
    expect(inner.x).toBeCloseTo(0.98, 9);
    expect(outer.x).toBeCloseTo(1.02, 9);
    expect(outer.z).toBeCloseTo(-0.02, 9);
    const rows = cutList([f]);
    expect(rows.map((r) => [r.qty, Math.round(r.length * 1000)])).toEqual([[2, 1040], [2, 640]]);
    // weight: 3.2 m centre line × 4.21 cm² × 7850 ≈ 10.6 kg
    const kg = rows.reduce((a, r) => a + r.mass * r.qty, 0);
    expect(kg).toBeGreaterThan(10.2);
    expect(kg).toBeLessThan(11);
    const csv = cutListCsv(rows, 'de');
    expect(csv.split('\n')[0]).toBe('Pos;Profil;Anzahl;Länge mm;Gehrung;kg/Stück;kg gesamt');
    expect(csv).toContain('Quadratrohr 40×40×3;2;1040,0;45,0° / 45,0°');
  });

  it('butt joints: the incoming member runs through, the next one starts at its face', () => {
    const f = frameMembers(rect, true, { section: 'shs-40x40x3', corner: 'butt' }, up)!;
    for (const m of f.members) expect(m.cut0 ?? m.cut1).toBeUndefined();
    // each member gains 20 mm at its end and loses 20 mm at its start
    expect(f.members[0].cutLength).toBeCloseTo(1, 9);
    expect(f.members[0].start.x).toBeCloseTo(0.02, 9);
  });

  it('a portal on a vertical plane: posts and beam keep the section height in the plane', () => {
    const pts = [{ x: 0, y: 0, z: 0 }, { x: 0, y: 2, z: 0 }, { x: 3, y: 2, z: 0 }, { x: 3, y: 0, z: 0 }];
    const f = frameMembers(pts, false, { section: 'ipe-200' }, { x: 0, y: 0, z: 1 })!;
    expect(f.members).toHaveLength(3);
    // open ends are square
    expect(f.members[0].cut0).toBeUndefined();
    expect(f.members[2].cut1).toBeUndefined();
    // x (flange width) points out of the plane for every member
    for (const m of f.members) expect(Math.abs(m.x.z)).toBeCloseTo(1, 9);
    // the beam's web is vertical
    expect(f.members[1].up.y).toBeCloseTo(1, 9);
  });

  it('rejects a line that turns back on itself', () => {
    expect(frameMembers([{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0.5, y: 0, z: 0 }], false, { section: 'shs-40x40x3' }, up)).toBeNull();
  });

  it('rebuilds a frame feature into one fixed steel body with its bounding box', () => {
    const doc = {
      ...emptyDocument(),
      features: [
        { id: 'l', type: 'polyline', name: 'Linie', points: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 0.6 }, { x: 0, y: 0.6 }], closed: true, elevation: 0.8 },
        { id: 'f', type: 'pushpull', name: 'Rahmen 1', target: 'l', distance: 0.01, frame: { section: 'shs-40x40x3' } },
      ],
    } as FormaDocument;
    const res = rebuild(doc);
    expect(res.errors).toEqual([]);
    const s = res.solids[0];
    expect(s.frame?.members).toHaveLength(4);
    expect(s.material).toBe('steel');
    expect(s.y0).toBeCloseTo(0.78, 9);
    expect(s.y1).toBeCloseTo(0.82, 9);
    expect(Math.min(...s.outline.map((p) => p.x))).toBeCloseTo(-0.02, 9);
  });
});

describe('fillet welds', () => {
  const L = [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 1, y: 0, z: 0.6 }];
  const up = { x: 0, y: 1, z: 0 };

  it('puts a bead on the inner side of an L butt joint, none where the tubes end flush', () => {
    const f = frameMembers(L, false, { section: 'shs-40x40x3', corner: 'butt', weld: 0.003 }, up)!;
    expect(f.welds!.length).toBeGreaterThan(0);
    // inner side of the 40 mm tube: 28 mm straight plus parts of the two rounded corners, not the flush top, bottom and outside
    expect(f.weldLength!).toBeGreaterThan(0.028);
    expect(f.weldLength!).toBeLessThan(0.028 + 2 * (Math.PI * 0.006) / 2);
    const z = 0.003 * Math.SQRT2;
    for (const w of f.welds!) {
      const [a, b, c] = w.tri;
      // legs a·√2 long, one along the incoming member (+z), one on the face of the running member
      expect(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)).toBeCloseTo(z, 9);
      expect(Math.hypot(c.x - a.x, c.y - a.y, c.z - a.z)).toBeCloseTo(z, 9);
      expect(b.z - a.z).toBeCloseTo(z, 9);
      // the face leg stays on the running member (ends at x = 1 + 20 mm, ±20 mm high)
      expect(c.x).toBeLessThanOrEqual(1.02 + 1e-9);
      expect(Math.abs(c.y)).toBeLessThanOrEqual(0.02 + 1e-9);
      // the root lies on the face of the running member (x = 1 − 20 mm)
      expect(a.z).toBeCloseTo(0.02, 9);
    }
  });

  it('a closed frame gets a bead at every corner; mitres and no weld give none', () => {
    const rect = [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 1, y: 0, z: 0.6 }, { x: 0, y: 0, z: 0.6 }];
    const one = frameMembers(L, false, { section: 'shs-40x40x3', corner: 'butt', weld: 0.003 }, up)!.weldLength!;
    const f = frameMembers(rect, true, { section: 'shs-40x40x3', corner: 'butt', weld: 0.003 }, up)!;
    expect(f.weldLength!).toBeCloseTo(4 * one, 9);
    expect(frameMembers(rect, true, { section: 'shs-40x40x3', weld: 0.003 }, up)!.welds).toBeUndefined();
    expect(frameMembers(rect, true, { section: 'shs-40x40x3', corner: 'butt' }, up)!.welds).toBeUndefined();
  });

  it('an IPE against an IPE: beads also in the inner corners of the flanges', () => {
    const f = frameMembers(L, false, { section: 'ipe-120', corner: 'butt', weld: 0.004 }, up)!;
    expect(f.welds!.length).toBeGreaterThan(2);
  });
});
