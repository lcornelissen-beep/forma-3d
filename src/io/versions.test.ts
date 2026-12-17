import { describe, expect, it } from 'vitest';
import { diffDocs } from './versions';
import { emptyDocument, type FormaDocument } from '../core/model';

describe('versions', () => {
  it('lists added, removed and changed steps and changed variables', () => {
    const a: FormaDocument = { ...emptyDocument(), features: [
      { id: 'r', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 1, h: 1 },
      { id: 'p', type: 'pushpull', name: 'Block', target: 'r', distance: 1 },
      { id: 'c', type: 'circle', name: 'Kreis 1', cx: 0, cy: 0, r: 1 },
    ], variables: [{ id: 'v', name: 'breite', expr: '4 m', unit: 'm' }] };
    const b: FormaDocument = { ...a, features: [
      { id: 'r', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 2, h: 1 },
      { id: 'p', type: 'pushpull', name: 'Block', target: 'r', distance: 1 },
      { id: 's', type: 'shell', name: 'Aushöhlen 1', target: 'p', thickness: 0.1 },
    ], variables: [{ id: 'v', name: 'breite', expr: '5 m', unit: 'm' }, { id: 'w', name: 'tiefe', expr: '2 m', unit: 'm' }] };
    const d = diffDocs(a, b);
    expect(d.added).toEqual(['Aushöhlen 1']);
    expect(d.removed).toEqual(['Kreis 1']);
    expect(d.changed).toEqual(['Rechteck 1']);
    expect(d.variables).toEqual(['breite: 4 m → 5 m', 'tiefe: – → 2 m']);
    expect(diffDocs(a, a)).toEqual({ added: [], removed: [], changed: [], variables: [] });
  });
});
