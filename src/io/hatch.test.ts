import { describe, expect, it } from 'vitest';
import { closedLoops, parsePath } from './hatch';

describe('section hatching loops', () => {
  it('parses replicad paths', () => {
    expect(parsePath('M 70 80 A 30 30 0 0 1 130 80 A 30 30 0 0 1 70 80 Z')![0].segs).toHaveLength(2);
    expect(parsePath('M 0 0 H 4')).toBeNull();
  });
  it('chains loose pieces (some reversed, some twice) into closed loops', () => {
    const d = closedLoops(['M 0 0 L 0 -200', 'M 70 -200 L 0 -200', 'M 70 0 L 70 -200', 'M 70 0 L 0 0', 'M 70 0 L 70 -200', 'M 400 -200 L 130 -200', 'M 400 0 L 130 0 L 130 -200', 'M 400 0 L 400 -200']);
    const loops = d.split('Z').filter((x) => x.trim());
    expect(loops).toHaveLength(2);
    expect(d).toContain('M 0 0 L 0 -200 L 70 -200 L 70 0 L 0 0 Z');
  });
  it('keeps circles and flips arc direction when a piece runs backwards', () => {
    const circle = closedLoops(['M 70 80 A 30 30 0 0 1 130 80 A 30 30 0 0 1 70 80 Z']);
    expect(circle).toBe('M 70 80 A 30 30 0 0 1 130 80 A 30 30 0 0 1 70 80 Z');
    const half = closedLoops(['M 0 0 A 10 10 0 0 1 20 0', 'M 0 0 L 20 0']);
    expect(half).toBe('M 0 0 A 10 10 0 0 1 20 0 L 0 0 Z');
    expect(closedLoops(['M 0 0 L 5 0'])).toBe('');
  });
});
