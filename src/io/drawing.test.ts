import { beforeAll, describe, expect, it } from 'vitest';
import * as replicad from 'replicad';
import opencascade from 'replicad-opencascadejs';
import { fileURLToPath } from 'node:url';
import { mkdirSync, writeFileSync } from 'node:fs';
import { projectBodies } from '../kernel/occ';
import { allBodySpecs } from '../kernel/spec';
import { emptyDocument, type FormaDocument } from '../core/model';
import { buildSheet, dimText, scaleLabel } from './drawing';

beforeAll(async () => {
  const wasm = fileURLToPath(new URL('../../node_modules/replicad-opencascadejs/dist/replicad_single.wasm', import.meta.url));
  const oc = await (opencascade as unknown as (o: object) => Promise<unknown>)({ locateFile: () => wasm });
  replicad.setOC(oc as never);
}, 60000);

/** 400 × 300 × 200 mm block with a Ø 60 hole near the back-left corner. */
function part(): FormaDocument {
  const d = emptyDocument();
  d.name = 'Lagerbock';
  d.features = [
    { id: 'r', type: 'rect', name: 'R', x: 0, y: 0, w: 0.4, h: 0.3 },
    { id: 'p', type: 'pushpull', name: 'P', target: 'r', distance: 0.2 },
    { id: 'c', type: 'circle', name: 'C', cx: 0.1, cy: 0.08, r: 0.03, elevation: 0.2 },
    { id: 'q', type: 'pushpull', name: 'Q', target: 'c', distance: -0.1 },
  ];
  return d;
}

describe('technical drawing', () => {
  it('projects first-angle views with hidden lines only where edges are hidden', () => {
    const views = projectBodies(replicad as never, allBodySpecs(part()));
    const byName = Object.fromEntries(views.map((v) => [v.view, v]));
    const size = (n: string) => [byName[n].box[2] - byName[n].box[0], byName[n].box[3] - byName[n].box[1]].map(Math.round);
    expect(size('front')).toEqual([400, 200]);
    expect(size('top')).toEqual([400, 300]);
    expect(size('left')).toEqual([300, 200]);
    // the hole is seen from above: visible circle (arc path) in the top view
    expect(byName.top.visible.some((d) => d.includes('A 30 30'))).toBe(true);
    expect(byName.top.hidden).toHaveLength(0);
    // in the front view the hole is hidden: its two walls appear dashed, the outline does not
    expect(byName.front.hidden.length).toBeGreaterThanOrEqual(2);
    expect(byName.front.hidden.some((d) => d.startsWith('M 0 0 L 0 -200'))).toBe(false);
    // left view (seen from the west): the hole (north, plan y 50–110 mm) sits on the left half
    const xs = byName.left.hidden.flatMap((d) => [...d.matchAll(/[ML] (-?[\d.]+)/g)].map((m) => Number(m[1])));
    expect(Math.min(...xs)).toBeGreaterThan(40);
    expect(Math.max(...xs)).toBeLessThan(120);
  });

  it('lays out an A3 sheet with a standard scale, dimensions and a title block', () => {
    const views = projectBodies(replicad as never, allBodySpecs(part()));
    const sheet = buildSheet(views, { title: 'Lagerbock', date: '16.12.2026', lang: 'de' });
    expect(sheet.scaleLabel).toBe('1:5');
    expect(sheet.svg).toContain('width="420mm"');
    expect(sheet.svg).toContain('Vorderansicht');
    expect(sheet.svg).toContain('Seitenansicht von links');
    expect(sheet.svg).toContain('>400<');
    expect(sheet.svg).toContain('>200<');
    expect(sheet.svg).toContain('>300<');
    expect(sheet.svg).toContain('Lagerbock');
    expect(sheet.svg).toContain('stroke-dasharray');
    mkdirSync('test-results', { recursive: true });
    writeFileSync('test-results/drawing-unit.svg', sheet.svg);
  });

  it('picks smaller scales for buildings and formats values', () => {
    expect(scaleLabel(1 / 50)).toBe('1:50');
    expect(scaleLabel(2)).toBe('2:1');
    expect(dimText(1234.56, 'de')).toBe('1234,6');
    expect(dimText(400, 'en')).toBe('400');
    const d = part();
    d.features = [
      { id: 'r', type: 'rect', name: 'R', x: 0, y: 0, w: 12, h: 9 },
      { id: 'p', type: 'pushpull', name: 'P', target: 'r', distance: 6 },
    ];
    const sheet = buildSheet(projectBodies(replicad as never, allBodySpecs(d)), { title: 'Haus', date: '', lang: 'en' });
    expect(sheet.scaleLabel).toBe('1:100');
  });
});
