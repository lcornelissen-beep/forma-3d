import { describe, expect, it } from 'vitest';
import { formatLength, parseDims, parseLength } from './units';

describe('parseLength', () => {
  it.each([
    ['2,5', 2.5],
    ['2.5m', 2.5],
    ['250 mm', 0.25],
    ['25cm', 0.25],
    ['1m + 20cm', 1.2],
    ['=3/2', 1.5],
    ['(2+1)*2', 6],
    ['-1,5', -1.5],
    [' 3 ', 3],
  ])('%s → %s m', (input, expected) => {
    expect(parseLength(input)).toBeCloseTo(expected, 9);
  });

  it('uses the default unit for bare numbers', () => {
    expect(parseLength('250', 'mm')).toBeCloseTo(0.25);
    expect(parseLength('2m', 'mm')).toBeCloseTo(2);
  });

  it.each(['', 'abc', '2m3', '1/0', '(1+2', '2 * 3m', '5 km'])('rejects %j', (input) => {
    expect(parseLength(input)).toBeNull();
  });
});

describe('parseDims', () => {
  it('parses width;depth and variants', () => {
    expect(parseDims('4;3')).toEqual([4, 3]);
    expect(parseDims('4 x 3')).toEqual([4, 3]);
    expect(parseDims('400cm×3m')).toEqual([4, 3]);
    expect(parseDims('5')).toEqual([5]);
  });
  it('rejects broken input', () => {
    expect(parseDims('4;')).toBeNull();
    expect(parseDims('4;3;2')).toBeNull();
    expect(parseDims('a;b')).toBeNull();
  });
});

describe('formatLength', () => {
  it('formats per locale and unit', () => {
    expect(formatLength(2.5, 'm', 'de')).toBe('2,50 m');
    expect(formatLength(2.5, 'm', 'en')).toBe('2.50 m');
    expect(formatLength(0.25, 'mm', 'de')).toBe('250 mm');
    expect(formatLength(-0, 'm', 'de')).toBe('0,00 m');
  });
});
