import { describe, expect, it } from 'vitest';
import { sheetStop } from './sheet';

describe('property sheet on the phone', () => {
  it('settles on the nearest of three heights', () => {
    expect([0.1, 0.2, 0.3, 0.5, 0.6, 0.9].map((s) => sheetStop(s))).toEqual([0, 0, 1, 1, 2, 2]);
  });
  it('follows a quick flick to the next height', () => {
    expect(sheetStop(0.38, 0.9)).toBe(2);
    expect(sheetStop(0.34, -0.9)).toBe(0);
    expect(sheetStop(0.75, 0.9)).toBe(2);
    expect(sheetStop(0.1, -0.9)).toBe(0);
  });
});
