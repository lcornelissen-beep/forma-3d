import { describe, expect, it } from 'vitest';
import { ENGINEERING, FINISHES, MATERIALS, finishesFor, materialById, splitMaterial, sunDirection } from './materials';
import { translate } from '../i18n';
import { femMaterial } from './fem';
import { matGroup } from './designCheck';
import { knownMaterial } from '../ai/assistant';
import kitSrc from './machineKit.ts?raw';
import elemSrc from './machineElements.ts?raw';
import asmSrc from './machineAssemblies.ts?raw';
import cabSrc from './cabinet.ts?raw';
import { rebuild } from './rebuild';
import { emptyDocument } from './model';

describe('materials and sun', () => {
  it('library entries are unique and complete', () => {
    expect(new Set(MATERIALS.map((m) => m.id)).size).toBe(MATERIALS.length);
    expect(materialById('brick')?.pattern).toBe('brick');
    expect(materialById('nope')).toBeUndefined();
  });

  it('engineering grades and finishes: values, names in both languages, finishes only where they fit', () => {
    for (const m of ENGINEERING) {
      expect(m.grade && m.group && m.E && m.yield && m.rm && m.density).toBeTruthy();
      expect(m.rm!).toBeGreaterThanOrEqual(m.yield!);
      for (const lang of ['de', 'en'] as const) expect(translate(lang, `mat.${m.id}`)).not.toBe(`mat.${m.id}`);
    }
    for (const f of FINISHES) for (const lang of ['de', 'en'] as const) expect(translate(lang, `finish.${f.id}`)).not.toBe(`finish.${f.id}`);
    // powder coated S355: look of the coating, mass and strength of the steel
    const coated = materialById('s355+ral5010')!;
    expect(coated.color).toBe(0x0e4c92);
    expect(coated.density).toBe(7850);
    expect(femMaterial('s355+ral5010').m.yield).toBe(355e6);
    expect(femMaterial('7075').m.E).toBe(72e9);
    expect(splitMaterial('6082+anodized-black')).toEqual({ base: '6082', finish: 'anodized-black' });
    const ids = (m: string) => finishesFor(materialById(m)).map((f) => f.id);
    expect(ids('6082')).toContain('anodized');
    expect(ids('6082')).not.toContain('zinc-blue');
    expect(ids('c45')).toContain('zinc-blue');
    expect(ids('c45')).not.toContain('anodized');
    expect(ids('pa6')).toEqual(FINISHES.filter((f) => !f.metal).map((f) => f.id));
    expect(ids('glass')).toEqual([]);
    expect(matGroup('gjl250+ral7016')).toBe('cast');
    expect(matGroup('1.4301')).toBe('steel');
    expect(knownMaterial('c45+ground')).toBe(true);
    expect(knownMaterial('pa6+anodized')).toBe(false);
  });

  it('every material the machine kit uses exists, with a finish that fits', () => {
    const used = new Set([kitSrc, elemSrc, asmSrc, cabSrc].flatMap((src) => [...src.matchAll(/'([a-z0-9.-]+\+[a-z0-9-]+)'/g)].map((m) => m[1])));
    expect(used.size).toBeGreaterThan(15);
    for (const id of used) expect(knownMaterial(id), id).toBe(true);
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
