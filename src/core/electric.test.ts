import { describe, expect, it } from 'vitest';
import { devicesOf, grafcet, signalCsv, signalsAt } from './electric';
import { emptyDocument, type FormaDocument } from './model';

const doc: FormaDocument = {
  ...emptyDocument(),
  parts: [
    { id: 'P1', name: 'Gestell', bodies: [], fixed: true },
    { id: 'P2', name: 'Schieber', bodies: [], joint: { kind: 'slider', origin: [0, 0, 0], axis: [1, 0, 0], drive: { mode: 'stroke', amp: 0.05, period: 2 } } },
    { id: 'P3', name: 'Walze', bodies: [], joint: { kind: 'revolute', origin: [0, 0, 0], axis: [0, 0, 1], drive: { mode: 'turn', rpm: 60 } } },
  ],
  motionSteps: [
    { id: 's1', name: 'Schieben', start: 0, duration: 2, parts: ['P2'] },
    { id: 's2', name: 'Abrollen', start: 2, duration: 2, parts: ['P3'] },
  ],
} as FormaDocument;

describe('machine electrics from the motion study', () => {
  it('devices with IEC 81346 designations and PLC addresses', () => {
    const d = devicesOf(doc, 'de');
    expect(d.map((x) => `${x.bmk}${x.addr ? ' ' + x.addr : ''}`)).toEqual([
      '-SF1 %I0.0', '-SF2 %I0.1', '-SF0 %I0.2', '-PF1 %Q0.0', '-QM1 %Q0.1', '-MM1', '-BG11 %I0.3', '-BG12 %I0.4', '-QA1 %Q0.2', '-MA1',
    ]);
  });

  it('signals follow the sequence: valve, end switches, motor contactor', () => {
    const d = devicesOf(doc, 'de');
    const at = (t: number) => signalsAt(doc, d, t);
    expect(at(0.5)).toMatchObject({ qm1: true, bg11: false, bg12: false, qa1: false, pf1: true, sf0: true });
    expect(at(1.0)).toMatchObject({ qm1: false, bg12: true });
    expect(at(3)).toMatchObject({ qm1: false, bg11: true, qa1: true, ma1: true });
    // next cycle: the valve again
    expect(at(4.5)).toMatchObject({ qm1: true, qa1: false });
    expect(signalsAt(doc, d, 1, false)).toMatchObject({ qm1: false, pf1: false, qa1: false, bg11: true });
  });

  it('GRAFCET: initial step waits for start, the cylinder step ends on its retracted switch', () => {
    const d = devicesOf(doc, 'de');
    const g = grafcet(doc, d, 'de');
    expect(g.map((s) => s.n)).toEqual([0, 1, 2]);
    expect(g[0].transition).toContain('-SF1 Start');
    expect(g[1].actions).toEqual(['-QM1 ausfahren, dann zurück']);
    expect(g[1].transition).toBe('-BG11 eingefahren');
    expect(g[2].actions).toEqual(['-QA1 ein']);
    expect(g[2].transition).toContain('Zeit 2 s abgelaufen');
  });

  it('signal list as CSV', () => {
    const csv = signalCsv(devicesOf(doc, 'de'), 'de');
    expect(csv.split('\n')[0]).toBe('BMK;Betriebsmittel;Funktion;Adresse;Richtung');
    expect(csv).toContain('-BG12;Näherungsschalter;Schieber ausgefahren;%I0.4;Eingang');
  });
});
