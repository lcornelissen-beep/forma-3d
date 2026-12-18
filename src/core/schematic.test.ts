import { describe, expect, it } from 'vitest';
import { schematic, schematicSummary } from './schematic';
import { emptyDocument, type FormaDocument, type Part } from './model';

const machine = (motors: number, cylinders: number): FormaDocument => {
  const parts: Part[] = [{ id: 'F', name: 'Gestell', bodies: [], fixed: true }];
  for (let i = 0; i < motors; i++) parts.push({ id: `M${i}`, name: `Walze ${i + 1}`, bodies: [], joint: { kind: 'revolute', origin: [0, 0, 0], axis: [0, 0, 1], drive: { mode: 'turn', rpm: 60 } } });
  for (let i = 0; i < cylinders; i++) parts.push({ id: `C${i}`, name: `Schieber ${i + 1}`, bodies: [], joint: { kind: 'slider', origin: [0, 0, 0], axis: [1, 0, 0], drive: { mode: 'stroke', amp: 0.05, period: 2 } } });
  return { ...emptyDocument(), name: 'Testanlage', parts } as FormaDocument;
};

describe('circuit diagram from the machine', () => {
  it('sheets: main circuits, 24 V and E-stop, inputs, outputs, device list', () => {
    const s = schematic(machine(2, 1), 'de', { date: '2026-12-18' });
    expect(s.sheets.map((x) => x.title)).toEqual(['Einspeisung und Hauptstromkreise', 'Steuerspannung DC 24 V und Not-Halt', 'SPS Eingänge', 'SPS Ausgänge', 'Betriebsmittelliste', 'Klemmenplan', 'Kabelliste']);
    for (const [i, sh] of s.sheets.entries()) {
      expect(sh.svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="420mm" height="297mm"/);
      expect(sh.svg).toContain(`Blatt ${i + 1} von 7`);
    }
    const main = s.sheets[0].svg;
    for (const t of ['-QB0', '-TB1', '-FC1', '-FC2', '-QA1', '-QA2', '-MA1', '-MA2', '3~']) expect(main).toContain(t);
    expect(s.sheets[2].svg).toContain('%I0.0');
    expect(s.sheets[3].svg).toContain('%Q0.0');
  });

  it('cross references: contactor contacts point to the coil and back', () => {
    const s = schematic(machine(2, 1), 'de');
    // outputs: -PF1 %Q0.0 col 0, -QA1 col 1, -QA2 col 2, -QM1 col 3 on sheet 4; main contacts -QA1 on 1.2
    expect(s.sheets[0].svg).toContain('/4.1');
    expect(s.sheets[3].svg).toContain('/1.2');
    const qa1 = s.devices.filter((d) => d.bmk === '-QA1').map((d) => d.at);
    expect(qa1.sort()).toEqual(['/1.2', '/4.1']);
    expect(s.devices.find((d) => d.bmk === '-MM1')?.at).toBe('/4.3');
  });

  it('many drives spread over more sheets; the device list is sorted and the summary counts', () => {
    const s = schematic(machine(12, 8), 'en');
    expect(s.sheets[0].title).toBe('Feed and main circuits');
    expect(s.sheets[1].title).toBe('Main circuits (continued)');
    expect(s.sheets.filter((x) => x.title.startsWith('PLC inputs')).length).toBe(2); // 3 + 16 sensors
    expect(s.sheets.filter((x) => x.title.startsWith('PLC outputs')).length).toBe(3); // 1 + 12 + 8
    expect(s.devices.find((d) => d.bmk === '-MA12')?.at).toBe('/2.4');
    expect(schematicSummary(s, 'en')).toMatch(/^Circuit diagram with 12 sheets/);
  });
});
