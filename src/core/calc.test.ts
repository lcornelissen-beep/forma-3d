import { describe, expect, it } from 'vitest';
import { bearingLife, boltJoint, shaftCheck, toleranceStack } from './calc';

describe('engineering calculators', () => {
  it('tolerance stack: a 50 mm housing minus a 30 mm and a 19.8 mm part leaves a gap; worst case and statistical', () => {
    const r = toleranceStack([
      { name: 'Gehäuse', dir: 1, nominal: 50, upper: 0.1, lower: 0 },
      { name: 'Welle', dir: -1, nominal: 30, upper: 0, lower: -0.05 },
      { name: 'Buchse', dir: -1, nominal: 19.8, upper: 0.02, lower: -0.02 },
    ]);
    expect(r.nominal).toBeCloseTo(0.2, 9);
    expect(r.max).toBeCloseTo(0.2 + 0.1 + 0.05 + 0.02, 9);
    expect(r.min).toBeCloseTo(0.2 - 0.02, 9);
    expect(r.tolWorst).toBeCloseTo(0.19, 9);
    expect(r.tolRss).toBeCloseTo(Math.sqrt(0.1 ** 2 + 0.05 ** 2 + 0.04 ** 2), 9);
    expect(r.tolRss).toBeLessThan(r.tolWorst);
  });

  it('bolted joint: M8 and M10 8.8 at µ 0.12 come out near the VDI 2230 table values', () => {
    const base = { cls: '8.8' as const, muG: 0.12, muK: 0.12, FA: 0, FQ: 0, muT: 0.15, q: 1, alphaA: 1.6 };
    const m8 = boltJoint({ ...base, size: 'M8' })!;
    expect(m8.As).toBeCloseTo(36.6, 0);
    // tables: about 17–19 kN and 23–25 Nm (editions differ slightly)
    expect(m8.FMzul / 1000).toBeGreaterThan(16);
    expect(m8.FMzul / 1000).toBeLessThan(19.5);
    expect(m8.MA).toBeGreaterThan(20);
    expect(m8.MA).toBeLessThan(26);
    const m10 = boltJoint({ ...base, size: 'M10' })!;
    expect(m10.FMzul / 1000).toBeGreaterThan(25.5);
    expect(m10.FMzul / 1000).toBeLessThan(31);
    // a transverse load of 1 kN on one joint face with µT 0.15 needs 6.7 kN clamp load
    const q = boltJoint({ ...base, size: 'M8', FQ: 1000 })!;
    expect(q.FKerf).toBeCloseTo(6667, 0);
    expect(q.safety).toBeCloseTo(q.FMmin / q.FKerf, 9);
    expect(q.boltOk).toBe(true);
    expect(boltJoint({ ...base, size: 'M7' })).toBeNull();
  });

  it('bearing life ISO 281: 6204 with 1 kN radial at 1500 rpm, and the axial load term', () => {
    const r = bearingLife('6204', 1000, 0, 1500)!;
    expect(r.P).toBe(1000);
    expect(r.L10).toBeCloseTo(13.5 ** 3, 3);
    expect(r.L10h).toBeCloseTo((13.5 ** 3 * 1e6) / (60 * 1500), 0);
    const a = bearingLife('6204', 1000, 500, 1500)!;
    // f0·Fa/C0 = 13·500/6550 ≈ 0.99 → e ≈ 0.28, Fa/Fr = 0.5 > e: X = 0.56, Y ≈ 1.57
    expect(a.X).toBe(0.56);
    expect(a.Y).toBeGreaterThan(1.55);
    expect(a.Y).toBeLessThan(1.6);
    expect(a.P).toBeCloseTo(560 + a.Y * 500, 6);
    expect(a.L10h).toBeLessThan(r.L10h);
    expect(bearingLife('9999', 1, 0, 1)).toBeNull();
  });

  it('shaft: Ø20 C45E with 50 Nm and 30 Nm bending; stresses, safety, twist and the smallest diameter', () => {
    const r = shaftCheck(20, 50, 30, 'C45E', 200)!;
    expect(r.tau).toBeCloseTo((16 * 50000) / (Math.PI * 8000), 6);
    expect(r.sigma).toBeCloseTo((32 * 30000) / (Math.PI * 8000), 6);
    expect(r.safetyFatigue).toBeCloseTo(350 / r.sigmaV, 9);
    expect(r.twist).toBeCloseTo(((50000 * 200) / (81000 * ((Math.PI * 20 ** 4) / 32))) * (180 / Math.PI), 6);
    // at d = dMin the fatigue safety is exactly 2
    expect(shaftCheck(r.dMin, 50, 30, 'C45E', 200)!.safetyFatigue).toBeCloseTo(2, 6);
  });
});
