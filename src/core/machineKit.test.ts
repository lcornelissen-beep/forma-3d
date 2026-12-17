import { describe, expect, it } from 'vitest';
import { addKit, buildMachine, components, Kit } from './machineKit';
import { emptyDocument } from './model';
import { rebuild } from './rebuild';
import { apply, cycleTime, jointValue, motionMatrix } from './motion';
import { deserialize, serialize } from './persistence';

describe('machine kit', () => {
  it('builds a slitter rewinder that rebuilds without errors, every part fixed and named', () => {
    const res = buildMachine('slitter_rewinder', {}, 'de');
    const doc = addKit(emptyDocument('m'), res);
    const r = rebuild(doc);
    expect(r.errors).toEqual([]);
    const bodies = new Set(r.solids.map((s) => s.id));
    for (const p of doc.parts!) {
      expect(p.fixed).toBe(true);
      for (const b of p.bodies) expect(bodies.has(b)).toBe(true);
    }
    // real machine elements, not a plate with rods
    const names = doc.parts!.map((p) => p.name).join('\n');
    for (const w of ['Seitenwand', 'Abwicklung', 'Tänzer', 'Messerwelle', 'Aufwickelwelle', 'Schutzzaun', 'NOT-HALT', 'Schaltschrank', 'Lichtvorhang', 'Jumbowagen', 'Bandförderer']) expect(names).toContain(w);
    expect(res.notes.join(' ')).toMatch(/ISO 13857/);
    // sequence with real times
    expect(doc.motionSteps!.length).toBe(5);
    expect(cycleTime(doc)).toBeGreaterThan(40);
    for (const s of doc.motionSteps!) expect(s.parts.length).toBeGreaterThan(0);
  });

  it('builds the whole tape line with the slitter inside', () => {
    const doc = addKit(emptyDocument('m'), buildMachine('tape_line', {}, 'en'));
    expect(rebuild(doc).errors).toEqual([]);
    const names = doc.parts!.map((p) => p.name).join('\n');
    expect(names).toMatch(/goods in/);
    expect(names).toMatch(/coating line/);
    expect(names).toMatch(/upper rewind shaft/);
    expect(names).toMatch(/traffic routes/);
  });

  it('keeps joints and sequence through save and load', () => {
    const doc = addKit(emptyDocument('m'), buildMachine('slitter_rewinder', {}, 'de'));
    const back = deserialize(serialize(doc));
    expect(back.parts!.filter((p) => p.joint).length).toBe(doc.parts!.filter((p) => p.joint).length);
    expect(back.motionSteps!.length).toBe(5);
  });

  it('components: roller with bearings turns, cylinder rod slides', () => {
    const { result, errors } = components(new Kit('de'), [
      { type: 'roller', name: 'Walze', at: [1, 1, 0], radius: 0.05, length: 0.6, inner: 0.8, rpm: 60 },
      { type: 'pneumatic_cylinder', name: 'Hub', at: [0, 0.5, 0], axis: 'y', bore: 0.04, stroke: 0.1 },
      { type: 'nope' as 'box', name: 'x' },
    ]);
    expect(errors.length).toBe(1);
    const doc = addKit(emptyDocument('m'), result);
    expect(rebuild(doc).errors).toEqual([]);
    const roller = doc.parts!.find((p) => p.name === 'Walze')!;
    expect(jointValue(doc, roller, 1)).toBeCloseTo(2 * Math.PI, 6);
    const rod = doc.parts!.find((p) => p.name.includes('Kolbenstange'))!;
    // half a period: fully out
    const m = motionMatrix(doc, rod, 2);
    expect(apply(m, [0, 0, 0])[1]).toBeCloseTo(0.1, 6);
  });
});

describe('motion', () => {
  it('turns about the axis through the origin and carries parts on a parent', () => {
    const doc = emptyDocument('m');
    doc.parts = [
      { id: 'arm', name: 'Arm', bodies: [], joint: { kind: 'revolute', origin: [0, 0, 0], axis: [0, 0, 1], drive: { mode: 'turn', rpm: 15 } } },
      { id: 'roll', name: 'Rolle', bodies: [], joint: { kind: 'revolute', origin: [1, 0, 0], axis: [0, 0, 1], on: 'arm' } },
    ];
    // 15 rpm: a quarter turn after one second
    const p = apply(motionMatrix(doc, doc.parts[1], 1), [1, 0, 0]);
    expect(p[0]).toBeCloseTo(0, 6);
    expect(p[1]).toBeCloseTo(1, 6);
    // slowed down for the screen
    expect(jointValue(doc, doc.parts[0], 1, { maxRpm: 5 })).toBeCloseTo((5 / 60) * 2 * Math.PI, 6);
  });

  it('in sequence mode a part moves only during its step', () => {
    const doc = emptyDocument('m');
    doc.parts = [{ id: 'r', name: 'R', bodies: [], joint: { kind: 'revolute', origin: [0, 0, 0], axis: [0, 0, 1], drive: { mode: 'turn', rpm: 60 } } }];
    doc.motionSteps = [
      { id: 'a', name: 'warten', start: 0, duration: 2, parts: [] },
      { id: 'b', name: 'drehen', start: 2, duration: 1, parts: ['r'] },
    ];
    expect(jointValue(doc, doc.parts[0], 1.5, { sequence: true })).toBe(0);
    expect(jointValue(doc, doc.parts[0], 3, { sequence: true })).toBeCloseTo(2 * Math.PI, 6);
    expect(jointValue(doc, doc.parts[0], 4.5, { sequence: true })).toBeCloseTo(2 * Math.PI, 6);
  });
});
