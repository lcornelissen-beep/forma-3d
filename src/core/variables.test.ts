import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parseLength, referencedNames } from './units';
import { evalVariables } from './variables';
import { deserialize, serialize } from './persistence';
import { emptyDocument, type FormaDocument } from './model';

const mem = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
});
const store = await import('./store');

beforeEach(() => {
  mem.clear();
  store.resetStore({ ...store.createInitialState(), lang: 'de', displayUnit: 'm' }); // typed sizes below are meters
});

const rectDoc = (): FormaDocument => ({ ...emptyDocument('T'), features: [{ id: 'r', type: 'rect', name: 'R', x: 0, y: 0, w: 2, h: 1 }] });

describe('variables and formulas', () => {
  it('parses expressions with variables (case-insensitive, scalars on the right of * and /)', () => {
    const vars = { breite: 4, höhe: 2.5 };
    expect(parseLength('breite', 'm', vars)).toBe(4);
    expect(parseLength('Breite/2', 'm', vars)).toBe(2);
    expect(parseLength('breite + 50cm', 'm', vars)).toBeCloseTo(4.5);
    expect(parseLength('höhe*2', 'mm', vars)).toBe(5);
    expect(parseLength('tiefe', 'm', vars)).toBeNull();
    expect(referencedNames('breite/2 + 20 mm + 1m')).toEqual(['breite']);
  });

  it('evaluates variables in order and reports errors', () => {
    const doc: FormaDocument = {
      ...emptyDocument(),
      variables: [
        { id: 'a', name: 'breite', expr: '4', unit: 'm' },
        { id: 'b', name: 'halb', expr: 'breite/2', unit: 'm' },
        { id: 'c', name: 'Breite', expr: '1', unit: 'm' },
        { id: 'd', name: '2x', expr: '1', unit: 'm' },
        { id: 'e', name: 'kaputt', expr: 'unbekannt', unit: 'm' },
        { id: 'f', name: 'mm_wert', expr: '250', unit: 'mm' },
      ],
    };
    const { values, errors } = evalVariables(doc);
    expect(values).toEqual({ breite: 4, halb: 2, mm_wert: 0.25 });
    expect(errors).toEqual({ c: 'duplicate', d: 'name', e: 'expr' });
  });

  it('a field typed with a variable stays linked; changing or renaming the variable updates it', () => {
    store.commit(rectDoc());
    const id = store.addVariable();
    store.updateVariable(id, { name: 'breite', expr: '4' });
    expect(store.editParam('r', 'w', 'breite/2')).toBe(true);
    let r = store.getState().doc.features[0];
    expect(r).toMatchObject({ w: 2, params: { w: { expr: 'breite/2', unit: 'm' } } });

    store.updateVariable(id, { expr: '10' });
    r = store.getState().doc.features[0];
    expect(r).toMatchObject({ w: 5 });

    store.updateVariable(id, { name: 'b' });
    r = store.getState().doc.features[0];
    expect(r).toMatchObject({ w: 5, params: { w: { expr: 'b/2' } } });

    // one undo step per change
    store.undo();
    expect(store.getState().doc.features[0]).toMatchObject({ params: { w: { expr: 'breite/2' } } });

    // typing a plain number removes the link
    store.editFeature('r', { w: 3 } as never);
    expect(store.getState().doc.features[0]).toMatchObject({ w: 3, params: undefined });
  });

  it('rejects unknown names and survives save and load', () => {
    store.commit(rectDoc());
    expect(store.editParam('r', 'w', 'gibtsnicht')).toBe(false);
    const id = store.addVariable();
    store.updateVariable(id, { name: 'tiefe', expr: '3' });
    store.editParam('r', 'h', 'tiefe');
    const doc = store.getState().doc;
    expect(deserialize(serialize(doc))).toEqual(doc);
  });
});
