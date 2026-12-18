import { describe, expect, it } from 'vitest';
import { rebuild } from '../rebuild';
import { emptyDocument, type FormaDocument } from '../model';
import { TOOLBOX, tbBuild, tbDims, tbItem, tbName, tbParams, tbSearch } from './catalog';
import { MATERIALS } from '../materials';

let n = 0;
const id = (p: string) => `${p}${++n}`;

describe('standard parts library', () => {
  it('has many items with unique ids, known materials and valid defaults', () => {
    expect(TOOLBOX.length).toBeGreaterThan(40);
    expect(new Set(TOOLBOX.map((x) => x.id)).size).toBe(TOOLBOX.length);
    for (const x of TOOLBOX) {
      expect(x.sizes, x.id).toContain(x.def);
      expect(MATERIALS.some((m) => m.id === x.material), `${x.id} ${x.material}`).toBe(true);
      for (const q of x.params ?? []) expect(q.values(x.def), `${x.id} ${q.key}`).toContain(q.def(x.def));
    }
  });

  it('every item and size rebuilds without errors (first, default and last size)', () => {
    for (const item of TOOLBOX)
      for (const size of new Set([item.sizes[0], item.def, item.sizes[item.sizes.length - 1]])) {
        const p = tbParams(item, size);
        const { features, bodies } = tbBuild(item, size, p, { x: 0.2, y: -0.1 }, id, 'T');
        const res = rebuild({ ...emptyDocument(), features } as FormaDocument);
        expect(res.errors, `${item.id} ${size}`).toEqual([]);
        expect(res.solids.map((s) => s.id).sort(), `${item.id} ${size}`).toEqual([...bodies].sort());
        expect(tbDims(item, size, p, 'de').length).toBeGreaterThan(3);
      }
  });

  it('M8 × 30 hex bolt: shank 30 mm under a 5.3 mm head, named as on a parts list', () => {
    const item = tbItem('iso4017')!;
    const p = tbParams(item, 'M8', { l: 30 });
    const { features } = tbBuild(item, 'M8', p, { x: 0, y: 0 }, id, 'S');
    const [solid] = rebuild({ ...emptyDocument(), features } as FormaDocument).solids;
    const ys = [solid.y0, solid.y1, ...solid.booleans.flatMap((b) => [b.tool.y0, b.tool.y1])];
    expect(Math.min(...ys)).toBeCloseTo(0, 6);
    expect(Math.max(...ys)).toBeCloseTo(0.0353, 6);
    expect(tbName(item, 'M8', p, 'de')).toBe('Sechskantschraube, Gewinde bis Kopf ISO 4017 – M8 × 30');
    expect(tbDims(item, 'M8', p, 'de')).toContain('Schlüsselweite 13 mm');
  });

  it('a bearing is rings plus a ball set around the same axis', () => {
    const item = tbItem('iso15-62')!;
    const { features, bodies } = tbBuild(item, '6204', {}, { x: 0, y: 0 }, id, 'L');
    const res = rebuild({ ...emptyDocument(), features } as FormaDocument);
    expect(bodies).toHaveLength(2);
    const rings = res.solids.find((s) => s.id === bodies[0])!;
    expect(rings.revolve!.axis.x).toBeCloseTo(0, 9);
    expect(rings.revolve!.axis.y).toBeCloseTo(0, 9);
    expect(rings.y1 - rings.y0).toBeCloseTo(0.014, 6);
    const balls = res.solids.find((s) => s.id === bodies[1])!;
    expect(balls.revolve!.axis.x).toBeCloseTo(0, 9);
    expect(balls.revolve!.axis.y).toBeCloseTo(0, 9);
    expect((balls.y0 + balls.y1) / 2).toBeCloseTo(0.007, 6);
    expect(tbDims(item, '6204', {}, 'de')).toContain('dyn. Tragzahl C kN 13,5');
  });

  it('finds parts by words, standards and sizes', () => {
    expect(tbSearch('M8 Zylinder')[0]).toMatchObject({ item: { id: 'iso4762' }, size: 'M8' });
    expect(tbSearch('6204')[0]).toMatchObject({ item: { id: 'iso15-62' }, size: '6204' });
    expect(tbSearch('DIN 471 25')[0]).toMatchObject({ item: { id: 'din471' }, size: '25' });
    expect(tbSearch('passfeder 8x7')[0]).toMatchObject({ item: { id: 'din6885' }, size: '8×7' });
    expect(tbSearch('DIN912')[0].item.id).toBe('iso4762');
    expect(tbSearch('Zahnrad')[0].item.id).toBe('spur');
    expect(tbSearch('gibt es nicht xyz')).toEqual([]);
  });

  it('gives every screw and stud its external thread', () => {
    for (const item of TOOLBOX.filter((i) => i.cat === 'screws' || i.id === 'din938')) {
      const r = tbBuild(item, item.def, tbParams(item, item.def, {}), { x: 0, y: 0 }, id, item.std);
      expect(r.threads.length, item.id).toBeGreaterThan(0);
      expect(r.threads.every((t) => t.body === r.body && t.size === item.def && t.length > 0)).toBe(true);
    }
    const bolt = tbBuild(tbItem('iso4762')!, 'M10', tbParams(tbItem('iso4762')!, 'M10', { l: 100 }), { x: 0, y: 0 }, id, 'x');
    expect(bolt.threads[0].length).toBeCloseTo(0.032, 6);
  });

  it('takes the nearest allowed length', () => {
    expect(tbParams(tbItem('iso4762')!, 'M8', { l: 33 }).l).toBe(35);
  });
});
