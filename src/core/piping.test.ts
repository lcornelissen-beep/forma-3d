import { describe, expect, it } from 'vitest';
import { buildPlant, designPlant, friction, lineListCsv, pickPipe, pidSheets, PLANT_DEFAULTS } from './piping';
import { addKit } from './machineKit';
import { rebuild } from './rebuild';
import { emptyDocument } from './model';

describe('process plant: piping design', () => {
  it('nominal size from the velocity: 10 m³/h → suction DN 50 (≤ 1,2 m/s), discharge DN 32 (≤ 2,5 m/s)', () => {
    const q = 10 / 3600;
    expect(pickPipe(q, 1.2, 'stainless').dn).toBe(50);
    expect(pickPipe(q, 2.5, 'stainless').dn).toBe(32);
  });

  it('friction factor: laminar 64/Re, smooth turbulent near Blasius', () => {
    expect(friction(1000, 0, 0.05)).toBeCloseTo(0.064, 4);
    // Blasius 0.316 / Re^0.25 at Re 1e5 = 0.0178
    expect(friction(1e5, 0, 0.05)).toBeCloseTo(0.018, 3);
  });

  it('circuit: lines, pump head and power plausible, walls sufficient at PN 16', () => {
    const d = designPlant(PLANT_DEFAULTS, [0, 0, 0], 'de');
    expect(d.lines.map((l) => l.no)).toEqual(['101-DN50-W-1.4404', '102-DN32-W-1.4404', '103-DN32-W-1.4404']);
    for (const l of d.lines) expect(l.v).toBeLessThanOrEqual(2.5);
    // head: about 2 m static + heat exchanger 0.5 bar (5 m) + pipes → 8…20 m
    expect(d.pump.head).toBeGreaterThan(8);
    expect(d.pump.head).toBeLessThan(20);
    expect(d.pump.motor).toBeGreaterThanOrEqual(0.55);
    expect(d.pump.npsha).toBeGreaterThan(8);
    expect(d.wall.every((w) => w.ok)).toBe(true);
    expect(d.notes.join(' ')).toContain('EN 1092-1');
  });

  it('builds the plant as parts in front of the model, replaces an older one, draws the P&ID', () => {
    const base = { ...emptyDocument(), name: 'Kühlung' };
    const one = buildPlant(base, PLANT_DEFAULTS, 'de');
    const doc1 = addKit(one.doc, one.result);
    const names = doc1.parts!.map((p) => p.name);
    for (const t of ['T-101 ', 'P-101 ', 'W-101 ', 'V-101 ', 'V-102 ', 'FI-101 ', 'PI-102 ', 'LSL-101 ', '102-DN32-W-1.4404 ']) expect(names.some((n) => n.startsWith(t))).toBe(true);
    expect(rebuild(doc1).errors.length).toBe(0);
    expect(doc1.plant).toEqual(PLANT_DEFAULTS);
    const two = buildPlant(doc1, { ...PLANT_DEFAULTS, kind: 'transfer', flow: 20 }, 'de');
    const doc2 = addKit(two.doc, two.result);
    expect(doc2.parts!.filter((p) => p.name.startsWith('P-101 ')).length).toBe(1);
    expect(doc2.parts!.some((p) => p.name.startsWith('T-102 '))).toBe(true);
    expect(doc2.parts!.some((p) => p.name.startsWith('W-101 '))).toBe(false);
    const sheets = pidSheets(one.design, 'Kühlung', 'de', '2026-12-18');
    expect(sheets.map((s) => s.title)).toEqual(['R&I-Fließschema', 'Rohrleitungs- und Ausrüstungsliste']);
    expect(sheets[0].svg).toContain('P-101');
    expect(sheets[0].svg).toContain('LSL');
    expect(sheets[1].svg).toContain('103-DN32-W-1.4404');
    expect(lineListCsv(one.design, 'de').split('\n').length).toBe(4);
  });
});
