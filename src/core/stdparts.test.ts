import { describe, expect, it } from 'vitest';
import { STD_KINDS, STD_SIZES, defaultLength, stdFeatures, stdLengths, stdName } from './stdparts';
import { rebuild } from './rebuild';
import { emptyDocument, type FormaDocument } from './model';

let n = 0;
const id = (p: string) => `${p}${++n}`;

describe('standard parts', () => {
  it('every kind and size rebuilds to exactly one body without errors', () => {
    for (const kind of STD_KINDS)
      for (const size of Object.keys(STD_SIZES)) {
        const { features, body } = stdFeatures(kind, size, defaultLength(size), { x: 0.1, y: 0.2 }, id, 'T');
        const doc: FormaDocument = { ...emptyDocument(), features };
        const res = rebuild(doc);
        expect(res.errors, `${kind} ${size}`).toEqual([]);
        expect(res.solids.map((s) => s.id)).toEqual([body]);
      }
  });

  it('M8 × 30 hex bolt: 30 mm shank under a 5.3 mm head', () => {
    const { features } = stdFeatures('bolt', 'M8', 30, { x: 0, y: 0 }, id, 'S');
    const [solid] = rebuild({ ...emptyDocument(), features }).solids;
    expect(solid.y0).toBeCloseTo(0.03, 9);
    expect(solid.y1).toBeCloseTo(0.0353, 9);
    expect(solid.booleans[0].tool.y0).toBeCloseTo(0, 9);
  });

  it('lengths, defaults and names', () => {
    expect(stdLengths('M8')).toEqual([16, 20, 25, 30, 35, 40, 45, 50, 60]);
    expect(defaultLength('M8')).toBe(25);
    expect(stdName('bolt', 'M8', 30, 'Sechskantschraube ISO 4017')).toBe('Sechskantschraube ISO 4017 – M8 × 30');
    expect(stdName('nut', 'M8', 30, 'Sechskantmutter ISO 4032')).toBe('Sechskantmutter ISO 4032 – M8');
  });
});
