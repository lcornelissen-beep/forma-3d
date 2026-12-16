import { describe, expect, it } from 'vitest';
import { describeChange } from './undoNames';
import type { FormaDocument } from './model';

const doc = (features: unknown[], name = 'M'): FormaDocument => ({ format: 'forma', version: 1, name, units: 'm', features } as unknown as FormaDocument);
const r1 = { id: 'r1', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 1, h: 1 };

describe('undo list names', () => {
  it('names added, removed and edited steps', () => {
    expect(describeChange(doc([]), doc([r1]))).toEqual({ kind: 'add', name: 'Rechteck 1' });
    expect(describeChange(doc([r1]), doc([]))).toEqual({ kind: 'remove', name: 'Rechteck 1' });
    expect(describeChange(doc([r1]), doc([{ ...r1, w: 2 }]))).toEqual({ kind: 'edit', name: 'Rechteck 1' });
    expect(describeChange(doc([r1]), doc([r1], 'Neu'))).toEqual({ kind: 'edit', name: 'Neu' });
    expect(describeChange(doc([r1]), doc([r1])).kind).toBe('other');
  });
});
