import { describe, expect, it } from 'vitest';
import { EXAMPLES, exampleDocument } from './examples';
import { deserialize, serialize } from './persistence';
import { rebuild } from './rebuild';

describe('example models', () => {
  for (const { id } of EXAMPLES)
    it(`${id} builds without errors and survives saving`, () => {
      for (const lang of ['de', 'en'] as const) {
        const doc = exampleDocument(id, lang);
        const res = rebuild(doc);
        expect(res.errors).toEqual([]);
        expect(res.solids.length).toBeGreaterThan(0);
        expect(deserialize(serialize(doc)).features).toEqual(doc.features);
      }
    });
});
