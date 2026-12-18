import { describe, expect, it } from 'vitest';
import { flowReport, sanitizeFlow, simulateFlow, stationCapacity, type FlowLine } from './flowSim';

const line = (): FlowLine => ({
  product: 'Spender',
  hours: 2,
  stations: [
    { id: 'src', name: 'Coil', kind: 'source', cycle: 0 },
    { id: 'a', name: 'Stanzen', kind: 'process', cycle: 6, buffer: 10 },
    { id: 'b', name: 'Biegen', kind: 'process', cycle: 12, buffer: 10 },
    { id: 'c', name: 'Schweißen', kind: 'process', cycle: 8, buffer: 10 },
    { id: 'snk', name: 'Versand', kind: 'sink', cycle: 0 },
  ],
});

describe('material flow', () => {
  it('the slowest station sets the output and is the bottleneck', () => {
    const r = simulateFlow(line());
    // 12 s at the bending press → 300 per hour, a little less while the line fills
    expect(r.perHour).toBeGreaterThan(290);
    expect(r.perHour).toBeLessThanOrEqual(300);
    expect(r.bottleneck).toBe(1);
    expect(r.stations[1].working).toBeGreaterThan(95);
    // before the bottleneck: blocked, after it: waiting for parts
    expect(r.stations[0].blocked).toBeGreaterThan(40);
    expect(r.stations[2].starved).toBeGreaterThan(25);
    expect(r.stations[0].bufferMax).toBe(10);
    expect(r.lineCycle).toBeCloseTo(12, 0);
    expect(r.oee).toBeGreaterThan(95);
    expect(r.moves.length).toBeGreaterThan(10);
  });

  it('a second press doubles the bottleneck; then welding is the limit', () => {
    const l = line();
    l.stations[2].machines = 2;
    const r = simulateFlow(l);
    expect(r.perHour).toBeGreaterThan(420);
    expect(r.bottleneck).toBe(2);
  });

  it('breakdowns, scrap, changeovers and demand', () => {
    const l = line();
    l.hours = 8;
    l.demand = 2400;
    l.stations[2] = { ...l.stations[2], mtbf: 30, mttr: 10, scrap: 2 };
    l.stations[1] = { ...l.stations[1], setup: 15, lot: 500 };
    const r = simulateFlow(l);
    expect(r.stations[1].down).toBeGreaterThan(10);
    expect(r.stations[1].scrapped).toBeGreaterThan(0);
    expect(r.stations[0].setup).toBeGreaterThan(0);
    expect(r.takt).toBeCloseTo(12, 6);
    expect(r.meetsDemand).toBe(false);
    expect(stationCapacity(l.stations[2])).toBeCloseTo((3600 / 12) * 0.75 * 0.98, 3);
    // same seed, same result
    expect(simulateFlow(l).good).toBe(r.good);
    expect(flowReport(l, r)).toContain('[BOTTLENECK]');
  });

  it('batch stations wait for a full batch', () => {
    const l = line();
    l.stations[2] = { ...l.stations[2], name: 'Ofen', cycle: 120, batch: 12 };
    const r = simulateFlow(l);
    // the oven (12 pieces per 120 s = 360/h) replaces bending and is the limit; the buffer in front holds a full batch
    expect(r.perHour).toBeGreaterThan(320);
    expect(r.perHour).toBeLessThanOrEqual(360);
    expect(r.bottleneck).toBe(1);
    expect(r.stations[0].bufferCap).toBe(12);
  });

  it('sanitizes input', () => {
    expect(sanitizeFlow({ stations: [{ kind: 'source' }] })).toBeNull();
    const s = sanitizeFlow({ product: 'X', stations: [{ name: 'A', cycle: 5, buffer: -2, machines: 2 }, { cycle: 'x' }] });
    expect(s!.stations).toHaveLength(1);
    expect(s!.stations[0].buffer).toBeUndefined();
    expect(s!.stations[0].machines).toBe(2);
  });

  it('decides scrap once per piece, also when the piece waits for room behind a blocked station', () => {
    const line: FlowLine = { product: 'x', hours: 8, stations: [
      { id: 'a', name: 'schnell', kind: 'process', cycle: 1, scrap: 5, buffer: 2 },
      { id: 'b', name: 'langsam', kind: 'process', cycle: 10 },
    ] };
    const r = simulateFlow(line);
    const a = r.stations[0];
    expect(a.blocked).toBeGreaterThan(50);
    const share = (a.scrapped / a.done) * 100;
    expect(share).toBeGreaterThan(3);
    expect(share).toBeLessThan(7);
  });
});
