import { describe, expect, it } from 'vitest';
import { emptyDocument, type FormaDocument } from './model';
import { rebuild } from './rebuild';
import { bomCsv, bomRows, explodeOffsets, liveParts } from './bom';

function table(): FormaDocument {
  const d = emptyDocument();
  d.features = [
    // top: 2 × 1 m, 4 cm oak, at 0.7 m
    { id: 'top', type: 'rect', name: 'Platte', x: 0, y: 0, w: 2, h: 1, elevation: 0.7 },
    { id: 'pt', type: 'pushpull', name: 'Tischplatte', target: 'top', distance: 0.04, material: 'oak' },
    // two steel legs 5 × 5 cm
    { id: 'l1', type: 'rect', name: 'L1', x: 0.1, y: 0.1, w: 0.05, h: 0.05 },
    { id: 'p1', type: 'pushpull', name: 'Bein 1', target: 'l1', distance: 0.7, material: 'steel' },
    { id: 'l2', type: 'rect', name: 'L2', x: 1.85, y: 0.1, w: 0.05, h: 0.05 },
    { id: 'p2', type: 'pushpull', name: 'Bein 2', target: 'l2', distance: 0.7, material: 'steel' },
    // loose body without material
    { id: 'b', type: 'rect', name: 'B', x: 3, y: 0, w: 0.2, h: 0.2 },
    { id: 'pb', type: 'pushpull', name: 'Klotz', target: 'b', distance: 0.2 },
  ];
  d.parts = [
    { id: 'part1', name: 'Platte', bodies: ['pt'] },
    { id: 'part2', name: 'Bein', bodies: ['p1'], qty: 4 },
    { id: 'part3', name: 'Verschwunden', bodies: ['gone'] },
  ];
  return d;
}

const plainVolumes = (doc: FormaDocument) => {
  const m = new Map<string, number>();
  for (const s of rebuild(doc).solids) {
    let a = 0;
    const o = s.outline;
    for (let i = 0; i < o.length; i++) a += o[i].x * o[(i + 1) % o.length].y - o[(i + 1) % o.length].x * o[i].y;
    m.set(s.id, (Math.abs(a) / 2) * (s.y1 - s.y0));
  }
  return m;
};

describe('bill of materials', () => {
  it('lists parts with quantity, material, volume and mass, then loose bodies', () => {
    const doc = table();
    const solids = rebuild(doc).solids;
    expect(liveParts(doc, solids).map((p) => p.name)).toEqual(['Platte', 'Bein']);
    const rows = bomRows(doc, solids, plainVolumes(doc));
    expect(rows.map((r) => [r.pos, r.name, r.qty])).toEqual([
      [1, 'Platte', 1],
      [2, 'Bein', 4],
      [3, 'Bein 2', 1],
      [4, 'Klotz', 1],
    ]);
    expect(rows[0].volume).toBeCloseTo(0.08, 6);
    expect(rows[0].mass).toBeCloseTo(56, 3); // 0.08 m³ × 700 kg/m³
    expect(rows[1].mass).toBeCloseTo(0.05 * 0.05 * 0.7 * 7850, 3);
    expect(rows[3].mass).toBeNull(); // no material
    expect(rows[3].volume).toBeCloseTo(0.008, 6);
  });

  it('writes CSV with German number format and total mass', () => {
    const doc = table();
    const rows = bomRows(doc, rebuild(doc).solids, plainVolumes(doc));
    const csv = bomCsv(rows, 'de', (id) => ({ oak: 'Eiche', steel: 'Stahl' })[id] ?? id);
    const lines = csv.replace('﻿', '').trim().split('\r\n');
    expect(lines[0]).toBe('Pos.;Menge;Benennung;Material;Volumen (m³);Masse je Stück (kg);Masse gesamt (kg)');
    expect(lines[1]).toBe('1;1;Platte;Eiche;0,0800;56,00;56,00');
    expect(lines[2]).toBe('2;4;Bein;Stahl;0,0018;13,74;54,95');
    expect(lines[4]).toBe('4;1;Klotz;;0,0080;;');
  });

  it('explodes parts away from the assembly centre', () => {
    const doc = table();
    const solids = rebuild(doc).solids;
    expect(explodeOffsets(doc, solids, 0).size).toBe(0);
    const off = explodeOffsets(doc, solids, 1);
    // the top sits above the centre → moves up; the leg is below and to the left → moves down and left
    expect(off.get('pt')![1]).toBeGreaterThan(0);
    expect(off.get('p1')![1]).toBeLessThan(0);
    expect(off.get('p1')![0]).toBeLessThan(0);
    // loose bodies stay where they are
    expect(off.has('pb')).toBe(false);
    const half = explodeOffsets(doc, solids, 0.5);
    expect(half.get('pt')![1]).toBeCloseTo(off.get('pt')![1] / 2, 9);
  });
});
