import { describe, expect, it } from 'vitest';
import { LIBRARY_TOPICS, readKnowledge } from './library';

describe('knowledge library', () => {
  it('has the engineering chapters and every chapter reads with its title', () => {
    for (const topic of ['product_development', 'machine_elements', 'electrical_design', 'plant_engineering', 'electrical', 'standard_parts']) {
      expect(LIBRARY_TOPICS).toContain(topic);
    }
    for (const topic of LIBRARY_TOPICS) {
      const r = readKnowledge(topic);
      expect(r.ok).toBe(true);
      expect(r.text.length).toBeGreaterThan(500);
    }
    expect(readKnowledge('product_development').text).toContain('H7/g6');
    expect(readKnowledge('machine_elements').text).toContain('ISO 281');
    expect(readKnowledge('electrical_design').text).toContain('2023/1230');
    expect(readKnowledge('nope').ok).toBe(false);
  });
});
