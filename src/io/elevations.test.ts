import { beforeAll, describe, expect, it } from 'vitest';
import * as replicad from 'replicad';
import opencascade from 'replicad-opencascadejs';
import { fileURLToPath } from 'node:url';
import { mkdirSync, writeFileSync } from 'node:fs';
import { projectBodies } from '../kernel/occ';
import { allBodySpecs } from '../kernel/spec';
import { emptyDocument, type FormaDocument } from '../core/model';
import { buildArchSheet, levelText } from './elevations';

beforeAll(async () => {
  const wasm = fileURLToPath(new URL('../../node_modules/replicad-opencascadejs/dist/replicad_single.wasm', import.meta.url));
  const oc = await (opencascade as unknown as (o: object) => Promise<unknown>)({ locateFile: () => wasm });
  replicad.setOC(oc as never);
}, 60000);

/** 10 × 8 m block, 5.5 m high, with a 2 × 2 m courtyard cut into the north side. */
function house(): FormaDocument {
  const d = emptyDocument();
  d.name = 'Haus';
  d.features = [
    { id: 'r', type: 'rect', name: 'R', x: 0, y: 0, w: 10, h: 8 },
    { id: 'p', type: 'pushpull', name: 'P', target: 'r', distance: 5.5 },
    { id: 'c', type: 'rect', name: 'C', x: 4, y: 0, w: 2, h: 2, elevation: 5.5 },
    { id: 'q', type: 'pushpull', name: 'Q', target: 'c', distance: -3 },
  ];
  return d;
}

describe('architectural sheet', () => {
  it('formats levels', () => {
    expect(levelText(0, 'de')).toBe('±0,00');
    expect(levelText(2.75, 'de')).toBe('+2,75');
    expect(levelText(-0.5, 'en')).toBe('−0.50');
  });

  it('draws four elevations, a section with cut outlines, levels and a key plan at 1:100', () => {
    const cut = { axis: 'z' as const, pos: 1 };
    const views = projectBodies(replicad as never, allBodySpecs(house()), ['front', 'right', 'back', 'left', 'section', 'top'], cut);
    const section = views.find((v) => v.view === 'section')!;
    expect(section.cut?.length).toBeGreaterThan(0);
    const sheet = buildArchSheet(views, { title: 'Haus', date: '16.12.2026', lang: 'de', levels: [0, 2.75], cut });
    expect(sheet.scaleLabel).toBe('1:100');
    for (const label of ['Ansicht Süd', 'Ansicht Ost', 'Ansicht Nord', 'Ansicht West', 'Schnitt A-A', 'Lageplan mit Schnittführung']) expect(sheet.svg).toContain(label);
    expect(sheet.svg).toContain('data-level="±0,00"');
    expect(sheet.svg).toContain('data-level="+2,75"');
    expect(sheet.svg).toContain('data-level="+5,50"');
    expect(sheet.svg).toContain('class="cut"');
    expect(sheet.svg).toContain('class="section-line"');
    expect(sheet.svg).toContain('>10000<');
    mkdirSync('test-results', { recursive: true });
    writeFileSync('test-results/arch-sheet.svg', sheet.svg);
  });

  it('cuts along x when asked', () => {
    const cut = { axis: 'x' as const, pos: 5 };
    const views = projectBodies(replicad as never, allBodySpecs(house()), ['section', 'top'], cut);
    const sec = views[0];
    expect(Math.round(sec.box[2] - sec.box[0])).toBe(8000);
    // the courtyard (plan y 0–2 m, north) is cut: its floor at 2.5 m shows in the cut outline
    expect(sec.cut!.join(' ')).toMatch(/-2500/);
    const sheet = buildArchSheet(views, { title: 'Haus', date: '', lang: 'en', levels: [0], cut });
    expect(sheet.svg).toContain('Section A-A');
    expect(sheet.svg).toContain('data-axis="x"');
  });
});
