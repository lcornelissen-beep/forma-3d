import { describe, expect, it } from 'vitest';
import { deviationText, fitDeviations } from './fits';

describe('ISO 286 fits', () => {
  it('gives the table values of common fits', () => {
    expect(fitDeviations('H7', 8)).toEqual({ upper: 0.015, lower: 0 });
    expect(fitDeviations('H7', 25)).toEqual({ upper: 0.021, lower: 0 });
    expect(fitDeviations('h6', 25)).toEqual({ upper: 0, lower: -0.013 });
    expect(fitDeviations('g6', 20)).toEqual({ upper: -0.007, lower: -0.02 });
    expect(fitDeviations('f7', 40)).toEqual({ upper: -0.025, lower: -0.05 });
    expect(fitDeviations('k6', 12)).toEqual({ upper: 0.012, lower: 0.001 });
    expect(fitDeviations('p6', 50)).toEqual({ upper: 0.042, lower: 0.026 });
    // range edges: 10 belongs to 6–10, 10.01 to 10–18
    expect(fitDeviations('H8', 10)?.upper).toBe(0.022);
    expect(fitDeviations('H8', 10.01)?.upper).toBe(0.027);
    expect(fitDeviations('H7', 600)).toBeNull();
  });

  it('prints deviations with sign and comma', () => {
    expect(deviationText(0.015, 'de')).toBe('+0,015');
    expect(deviationText(-0.013, 'en')).toBe('−0.013');
    expect(deviationText(0, 'de')).toBe('0');
  });
});
