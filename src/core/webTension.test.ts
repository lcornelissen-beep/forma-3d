import { describe, expect, it } from 'vitest';
import { sanitizeWebLine, simulateWeb, webReport, type WebLine } from './webTension';

const line = (draw: number): WebLine => ({
  material: 'pet',
  thickness: 50,
  width: 1000,
  speed: 200,
  elements: [
    { id: 'u', kind: 'unwind', name: 'Abwickler', tension: 100, diameter: 152, maxDiameter: 800, span: 800 },
    { id: 'i1', kind: 'idler', name: 'Umlenkwalze 1', diameter: 100, wrap: 90, drag: 1, span: 600 },
    { id: 'd1', kind: 'driven', name: 'Zugwalze', diameter: 200, wrap: 180, span: 1000 },
    { id: 'i2', kind: 'idler', name: 'Umlenkwalze 2', diameter: 100, wrap: 90, drag: 1, span: 600 },
    { id: 'n', kind: 'nip', name: 'Kalander-Nip', diameter: 300, draw, span: 1200 },
    { id: 'w', kind: 'winder', name: 'Wickler', tension: 120, diameter: 152, maxDiameter: 800, taper: 25 },
  ],
});

describe('web tension', () => {
  it('unwind tension plus idler drag, then the draw between driven rollers stretches the web', () => {
    const r = simulateWeb(line(0.5));
    // 50 µm × 1000 mm PET: EA = 4500 MPa × 50 mm² = 225 kN per unit strain
    expect(r.area).toBeCloseTo(50, 6);
    expect(r.spans[0].tension).toBeCloseTo(100, 6);
    expect(r.spans[1].tension).toBeCloseTo(101, 6);
    // 0.5 % draw on PET is a lot: (1.005 · (1 + 101/225000) − 1) · 225000 = 1226.5 N before the nip
    expect(r.spans[3].tension).toBeCloseTo(1226.5, 0);
    expect(r.spans[2].tension).toBeCloseTo(1225.5, 0);
    expect(r.spans[3].issues).toContain('over');
    // the driven roller pulls 1124.5 N more than comes in: torque = ΔT · r
    const d1 = r.rollers.find((x) => x.id === 'd1')!;
    expect(d1.torque).toBeCloseTo((1225.5 - 101) * 0.1, 0);
    expect(d1.power).toBeCloseTo(((1225.5 - 101) * 200) / 60 / 1000, 2);
  });

  it('no draw: the tension stays near the unwind value; the winder tapers', () => {
    const r = simulateWeb(line(0));
    expect(r.spans[3].tension).toBeCloseTo(101, 0);
    expect(r.spans.every((s) => !s.issues.includes('over'))).toBe(true);
    expect(r.winder!.atCore).toBe(120);
    expect(r.winder!.atFull).toBeCloseTo(120 * (1 - 0.25 * (1 - 152 / 800)), 6);
    expect(r.recommended[0]).toBeCloseTo(125, 6); // 2.5 N/m/µm × 50 µm × 1 m
  });

  it('slip, air film and deflection are flagged', () => {
    const l = line(0);
    // a long thin idler at high speed with low tension: air lifts the web, the roller bends
    l.speed = 600;
    l.elements[1] = { ...l.elements[1], diameter: 60, wall: 3, face: 2500, drag: 1 };
    l.elements[0] = { ...l.elements[0], tension: 20 };
    // a driven roller with little wrap that must pull a lot more than comes in
    l.elements[2] = { ...l.elements[2], wrap: 20 };
    l.elements[4] = { ...l.elements[4], draw: 0.3 };
    const r = simulateWeb(l);
    const i1 = r.rollers.find((x) => x.id === 'i1')!;
    expect(i1.issues).toContain('air');
    expect(i1.airFilm).toBeGreaterThan(1.5);
    expect(r.rollers.find((x) => x.id === 'd1')!.issues).toContain('slip');
    expect(r.issues).toBeGreaterThan(0);
    expect(webReport(l, r)).toContain('Kalander-Nip');
  });

  it('a dancer holds its set-point and tells the trim of the next driven roller', () => {
    const l = line(0);
    l.elements.splice(3, 0, { id: 'dn', kind: 'dancer', name: 'Tänzer', tension: 300, wrap: 180, span: 500 });
    const r = simulateWeb(l);
    expect(r.rollers.find((x) => x.id === 'dn')!.tensionOut).toBe(300);
    const nip = r.rollers.find((x) => x.id === 'n')!;
    expect(nip.trim).toBeGreaterThan(0);
  });

  it('a hot zone softens the web: under a set tension it stretches more', () => {
    const l = line(0);
    l.elements[1] = { ...l.elements[1], kind: 'process', name: 'Ofen', temperature: 120, drag: 0 };
    l.elements[3] = { ...l.elements[3], kind: 'process', name: 'Heizzone', temperature: 120, drag: 0 };
    l.elements[0] = { ...l.elements[0], tension: 900 };
    const r = simulateWeb(l);
    expect(r.spans[1].issues).toContain('soft');
    expect(r.spans[1].strain).toBeGreaterThan(r.spans[0].strain * 5);
  });

  it('sanitizes input from files and the AI', () => {
    expect(sanitizeWebLine({ material: 'xx', thickness: 1, width: 1, speed: 1, elements: [] })).toBeNull();
    const ok = sanitizeWebLine({ ...line(0), elements: [...line(0).elements, { kind: 'rocket' }, { kind: 'idler', name: 7, wrap: 'a', span: 300 }] });
    expect(ok!.elements).toHaveLength(7);
    expect(ok!.elements[6].name).toBe('idler');
    expect(ok!.elements[6].wrap).toBeUndefined();
  });
});
