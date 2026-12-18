import { describe, expect, it } from 'vitest';
import { buildCabinet, cabinetPlan } from './cabinet';
import { addKit } from './machineKit';
import { rebuild } from './rebuild';
import { emptyDocument, type FormaDocument, type Part } from './model';

const machine = (motors: number, cylinders: number): FormaDocument => {
  const parts: Part[] = [];
  for (let i = 0; i < motors; i++) parts.push({ id: `M${i}`, name: `Walze ${i + 1}`, bodies: [], joint: { kind: 'revolute', origin: [0, 0, 0], axis: [0, 0, 1], drive: { mode: 'turn', rpm: 60 } } });
  for (let i = 0; i < cylinders; i++) parts.push({ id: `C${i}`, name: `Schieber ${i + 1}`, bodies: [], joint: { kind: 'slider', origin: [0, 0, 0], axis: [1, 0, 0], drive: { mode: 'stroke', amp: 0.05, period: 2 } } });
  return { ...emptyDocument(), parts, features: [{ id: 'r', type: 'rect', name: 'Gestell', x: 0, y: -0.5, w: 4, h: 1 } as never] } as FormaDocument;
};

describe('control cabinet from the circuit diagram', () => {
  it('small machine: one standard size, 4 rails, spare ≥ 20 %, no cooling', () => {
    const p = cabinetPlan(machine(2, 1), 'de');
    expect(p.size).toEqual([600, 1200, 400]);
    expect(p.rows.length).toBe(4);
    expect(p.spare).toBeGreaterThanOrEqual(0.2);
    expect(p.rows[0].map((d) => d.bmk)).toEqual(['-QB0', '-FC0', '-TB1', '-KF0', '-FC1', '-FC2']);
    expect(p.rows[1].map((d) => d.bmk)).toEqual(['-QA1', '-QA2']);
    // from the cable plan: 5 supply + 2 × 4 motor + 2 sensors × 3 + 1 valve × 2 (buttons and lamp sit in the door)
    expect(p.terminals).toBe(5 + 8 + 6 + 2);
    expect(p.heat.cooling).toBe('none');
    expect(p.notes.join(' ')).toContain('IEC/TR 60890');
  });

  it('big machine: wider cabinet, rows split, heat checked', () => {
    const p = cabinetPlan(machine(14, 6), 'en');
    expect(p.size[0]).toBe(1200);
    expect(p.rows.length).toBeGreaterThan(4);
    for (const r of p.rows) expect(r.reduce((s, d) => s + d.w, 0)).toBeLessThanOrEqual((1200 - 180) * 0.8 + 1);
    expect(p.heat.loss).toBeGreaterThan(50);
  });

  it('builds as fixed parts beside the machine, every device named with its designation', () => {
    const doc = machine(2, 1);
    const { result } = buildCabinet(doc, 'de');
    const after = addKit(doc, result);
    // built again: the old one is replaced in place, nothing doubles
    const again = buildCabinet(after, 'de');
    const twice = addKit(again.doc, again.result);
    expect(twice.parts!.length).toBe(after.parts!.length);
    expect(twice.features.length).toBe(after.features.length);
    const names = (after.parts ?? []).map((p) => p.name);
    expect(names.some((n) => n.startsWith('Schaltschrank 600 × 1200 × 400'))).toBe(true);
    expect(names.some((n) => n.startsWith('-QA1 Schütz AC-3'))).toBe(true);
    expect(names.some((n) => n.startsWith('-KF1 SPS-CPU'))).toBe(true);
    const res = rebuild(after);
    expect(res.errors.length).toBe(0);
    // right of the machine (x > 4 m)
    const cab = res.solids.filter((s) => result.features.some((f) => f.id === s.id));
    expect(cab.length).toBeGreaterThan(20);
    expect(Math.min(...cab.flatMap((s) => s.outline.map((p) => p.x)))).toBeGreaterThan(4.7);
  });
});
