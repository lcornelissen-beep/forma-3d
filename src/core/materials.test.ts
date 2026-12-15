import { describe, expect, it } from 'vitest';
import { MATERIALS, materialById, sunDirection } from './materials';
import { rebuild } from './rebuild';
import { emptyDocument } from './model';

describe('materials and sun', () => {
  it('library entries are unique and complete', () => {
    expect(new Set(MATERIALS.map((m) => m.id)).size).toBe(MATERIALS.length);
    expect(materialById('brick')?.pattern).toBe('brick');
    expect(materialById('nope')).toBeUndefined();
  });

  it('sun rises in the east, is highest around 13:00 in the south and sets in the west', () => {
    const morning = sunDirection(7);
    const noon = sunDirection(13);
    const evening = sunDirection(19);
    expect(morning.x).toBeGreaterThan(0.5); // east = +X
    expect(evening.x).toBeLessThan(-0.5);
    expect(noon.y).toBeGreaterThan(morning.y);
    expect(noon.z).toBeGreaterThan(0); // south = +Z (plan y down)
    for (const d of [morning, noon, evening]) expect(Math.hypot(d.x, d.y, d.z)).toBeCloseTo(1);
  });

  it('bodies carry their material; windows are marked as glass', () => {
    const doc = emptyDocument();
    doc.features = [
      { id: 'w', type: 'wall', name: 'W', points: [{ x: 0, y: 0 }, { x: 5, y: 0 }], closed: false, thickness: 0.24, height: 2.55, justify: 'center', material: 'brick' },
      { id: 'f', type: 'opening', name: 'F', target: 'w', kind: 'window', segment: 0, offset: 2, width: 1.2, height: 1.2, sill: 0.9 },
      { id: 'r', type: 'rect', name: 'R', x: 0, y: 2, w: 1, h: 1 },
      { id: 'p', type: 'pushpull', name: 'P', target: 'r', distance: 1, material: 'oak' },
    ];
    const res = rebuild(doc);
    expect(res.solids.map((s) => s.material)).toEqual(['brick', 'oak']);
    expect(res.solids[0].cuts[0].glass).toBe(true);
  });
});
