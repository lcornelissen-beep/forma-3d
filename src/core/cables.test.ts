import { describe, expect, it } from 'vitest';
import { cableCsv, cablePlan } from './cables';
import { emptyDocument, type FormaDocument } from './model';

const doc: FormaDocument = {
  ...emptyDocument(),
  features: [
    { id: 'cabS', type: 'rect', name: 'Sockel Skizze', x: 10, y: 0, w: 0.8, h: 0.4 } as never,
    { id: 'cab', type: 'pushpull', name: 'Sockel', target: 'cabS', distance: 0.1 } as never,
    { id: 'esS', type: 'rect', name: 'NOT-HALT Gehäuse Skizze', x: 1.96, y: 1, w: 0.08, h: 0.07, elevation: 1.06 } as never,
    { id: 'es', type: 'pushpull', name: 'NOT-HALT Gehäuse', target: 'esS', distance: 0.08 } as never,
  ],
  parts: [
    { id: 'C', name: 'Schaltschrank 800 × 1200 × 400 mm', bodies: ['cab'], fixed: true },
    { id: 'E', name: 'NOT-HALT-Taster (ISO 13850, 1 Stück)', bodies: ['es', 'es'], fixed: true },
    { id: 'M', name: 'Walze', bodies: [], joint: { kind: 'revolute', origin: [2, 1, 0], axis: [0, 0, 1], drive: { mode: 'turn', rpm: 60 } } },
    { id: 'Z', name: 'Schieber', bodies: [], joint: { kind: 'slider', origin: [5, 0.5, 2], axis: [1, 0, 0], drive: { mode: 'stroke', amp: 0.05, period: 2 } } },
  ],
} as FormaDocument;

describe('cables and terminals', () => {
  it('one cable per field device, lengths along the floor from the cabinet', () => {
    const p = cablePlan(doc, 'de');
    expect(p.cables.map((c) => `${c.bmk} ${c.to} ${c.cores}`)).toEqual([
      '-WD0 Verteilung 5G16', '-WD1 -MA1 4G1,5', '-WG1 -QM1 2×0,75', '-WG2 -BG11 3×0,34', '-WG3 -BG12 3×0,34', '-WG4 -SF0.1 5×0,75',
    ]);
    // motor at x 2, height 1: (0.1 + |2 − 10.4| + |0 − 0.2| + 1 + 1.5) · 1.1 = 12.32 → 12.5 m
    expect(p.cables[1].length).toBe(12.5);
    expect(p.cables[1].strip).toBe('-XD1');
  });

  it('terminals: motor U V W PE from the contactor, sensors BN/BK/BU to the PLC input, e-stop to the safety relay', () => {
    const p = cablePlan(doc, 'de');
    const xd1 = p.terminals.filter((t) => t.strip === '-XD1');
    expect(xd1.map((t) => `${t.inside}→${t.outside}`)).toEqual(['-QA1:2→-MA1:U1', '-QA1:4→-MA1:V1', '-QA1:6→-MA1:W1', 'PE-Schiene→-MA1:PE']);
    const bg = p.terminals.filter((t) => t.outside.startsWith('-BG11'));
    expect(bg.map((t) => t.core)).toEqual(['BN', 'BK', 'BU']);
    expect(bg[1].inside).toMatch(/^-KF1:%I/);
    expect(p.terminals.some((t) => t.inside === '-KF0:S12')).toBe(true);
    expect(cableCsv(p, 'de').split('\n')[0]).toBe('Kabel;Ziel;Beschreibung;Typ;Adern;Länge m;Klemmleiste');
  });
});
