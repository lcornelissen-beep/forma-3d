import { describe, expect, it } from 'vitest';
import { activeFeatures, emptyDocument, inactiveReason, moveFeature, normalizeHistory, type FormaDocument } from './model';
import { rebuild } from './rebuild';
import { deserialize, serialize } from './persistence';

function doc(): FormaDocument {
  const d = emptyDocument();
  d.features = [
    { id: 'r', type: 'rect', name: 'R', x: 0, y: 0, w: 4, h: 3 },
    { id: 'p', type: 'pushpull', name: 'P', target: 'r', distance: 2 },
    { id: 'f', type: 'fillet', name: 'F', target: 'p', radius: 0.2, edges: 'all', mode: 'round' },
    { id: 'c', type: 'circle', name: 'K', cx: 8, cy: 0, r: 1 },
  ];
  return d;
}

describe('feature tree', () => {
  it('rollback builds only the steps above the bar', () => {
    const d = { ...doc(), rollback: 1 };
    expect(activeFeatures(d).map((f) => f.id)).toEqual(['r']);
    expect(rebuild(d).solids).toHaveLength(0);
    expect(rebuild(d).sketches).toHaveLength(1);
    expect(inactiveReason(d, 'p')).toBe('rolled');
  });
  it('suppressing a body switches off its children, without errors', () => {
    const d = { ...doc(), suppressed: ['p'] };
    expect(activeFeatures(d).map((f) => f.id)).toEqual(['r', 'c']);
    expect(rebuild(d).errors).toEqual([]);
    expect(inactiveReason(d, 'p')).toBe('suppressed');
    expect(inactiveReason(d, 'f')).toBe('child');
    expect(inactiveReason(d, 'c')).toBeNull();
  });
  it('reordering keeps dependencies: a step never moves above what it is built on', () => {
    const d = doc();
    expect(moveFeature(d, 'f', 0)).toBeNull();
    expect(moveFeature(d, 'r', 3)).toBeNull();
    expect(moveFeature(d, 'c', 0)!.features.map((f) => f.id)).toEqual(['c', 'r', 'p', 'f']);
    expect(moveFeature(d, 'c', 3)).toBeNull(); // no change
  });
  it('new steps are inserted at the rollback bar, deleted ones leave the lists', () => {
    const prev = { ...doc(), rollback: 2, suppressed: ['c'] };
    const next = { ...prev, features: [...prev.features, { id: 'h', type: 'circle' as const, name: 'H', cx: 1, cy: 1, r: 0.2, elevation: 2 }] };
    const n = normalizeHistory(prev, next);
    expect(n.features.map((f) => f.id)).toEqual(['r', 'p', 'h', 'f', 'c']);
    expect(n.rollback).toBe(3);
    const del = normalizeHistory(n, { ...n, features: n.features.filter((f) => f.id !== 'c' && f.id !== 'f') });
    expect(del.suppressed).toBeUndefined();
    expect(del.rollback).toBeUndefined();
  });
  it('saves and loads parts, views, suppressed steps and the rollback bar', () => {
    const d: FormaDocument = {
      ...doc(),
      suppressed: ['c'],
      rollback: 3,
      parts: [{ id: 'pt', name: 'Platte', bodies: ['p'], qty: 2, move: [0, 1, 0] }],
      views: [{ id: 'v', name: 'Ansicht', pos: [1, 2, 3], target: [0, 0, 0] }],
    };
    const back = deserialize(serialize(d));
    expect(back.parts).toEqual(d.parts);
    expect(back.views).toEqual(d.views);
    expect(back.suppressed).toEqual(['c']);
    expect(back.rollback).toBe(3);
  });
});
