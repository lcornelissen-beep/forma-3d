import { describe, expect, it } from 'vitest';
import { DRAWING_INSTRUCTIONS, tileRects } from './drawingAttach';

describe('reading a technical drawing', () => {
  it('a normal sheet goes as one image, a large one also in four overlapping quarters', () => {
    expect(tileRects(1600, 1100)).toHaveLength(0);
    const q = tileRects(5000, 3500);
    expect(q).toHaveLength(4);
    // the quarters overlap and together cover the sheet
    expect(q[1].x).toBeLessThan(q[0].x + q[0].w);
    expect(q[3].x + q[3].w).toBeGreaterThanOrEqual(5000);
    expect(q[3].y + q[3].h).toBeGreaterThanOrEqual(3500);
  });
  it('asks Claude to read in the professional order and to cross-check', () => {
    for (const term of ['title block', 'first-angle', 'DIN EN ISO 7519', 'Holzliste', 'Regeldachneigung', 'Cross-check', 'ask_choice', 'show_plan'])
      expect(DRAWING_INSTRUCTIONS).toContain(term);
  });
});
