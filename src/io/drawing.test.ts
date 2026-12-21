import { beforeAll, describe, expect, it } from 'vitest';
import * as replicad from 'replicad';
import opencascade from 'replicad-opencascadejs';
import { fileURLToPath } from 'node:url';
import { mkdirSync, writeFileSync } from 'node:fs';
import { projectBodies } from '../kernel/occ';
import { allBodySpecs } from '../kernel/spec';
import { emptyDocument, type FormaDocument } from '../core/model';
import { buildSheet, centerlines, dimText, noteText, scaleLabel, tolText, viewSnaps } from './drawing';
import { drawingAxes } from '../core/axes';
import { rebuild } from '../core/rebuild';
import { dxfBytes, sheetToDxf } from './sheetDxf';
import { importDxf } from './dxf';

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

  it('projects back and right elevations and vertical sections from the right side', () => {
    const rel = (v: { box: number[]; visible: string[]; hidden: string[] }, which: 'visible' | 'hidden') =>
      v[which].flatMap((d) => [...d.matchAll(/[ML] (-?[\d.]+)/g)].map((m) => Number(m[1]) - v.box[0]));
    const specs = allBodySpecs(part());
    const [back, right] = projectBodies(replicad as never, specs, ['back', 'right']);
    // from the north, west (hole at x 70–130) is on the right
    expect(Math.min(...rel(back, 'hidden'))).toBeGreaterThan(260);
    expect(Math.max(...rel(back, 'hidden'))).toBeLessThan(340);
    // from the east, north (hole at plan y 50–110) is on the right
    expect(Math.min(...rel(right, 'hidden'))).toBeGreaterThan(180);
    expect(Math.max(...rel(right, 'hidden'))).toBeLessThan(260);
    // section through the hole centre, seen from the south: the cut hole walls are visible lines
    const [secZ] = projectBodies(replicad as never, specs, ['section'], { axis: 'z', pos: 0.08 });
    expect(Math.round(secZ.box[2] - secZ.box[0])).toBe(400);
    const inner = rel(secZ, 'visible').filter((x) => x > 1 && x < 399);
    expect(inner.some((x) => Math.abs(x - 70) < 1)).toBe(true);
    expect(inner.some((x) => Math.abs(x - 130) < 1)).toBe(true);
    expect(secZ.hidden).toHaveLength(0);
    const [secX] = projectBodies(replicad as never, specs, ['section'], { axis: 'x', pos: 0.1 });
    const innerX = rel(secX, 'visible').filter((x) => x > 1 && x < 299);
    expect(innerX.some((x) => Math.abs(x - 190) < 1)).toBe(true);
    expect(innerX.some((x) => Math.abs(x - 250) < 1)).toBe(true);
  });

  it('a small part (80 × 80 × 20 mm) is drawn at 2:1, not 1:1', () => {
    const d = emptyDocument();
    d.name = 'Block';
    d.features = [
      { id: 'r', type: 'rect', name: 'R', x: 0, y: 0, w: 0.08, h: 0.08 },
      { id: 'p', type: 'pushpull', name: 'P', target: 'r', distance: 0.02 },
    ];
    const sheet = buildSheet(projectBodies(replicad as never, allBodySpecs(d)), { title: 'Block', date: '21.12.2026', lang: 'de' });
    expect(sheet.scaleLabel).toBe('2:1');
    expect(sheet.svg).toContain('>80<');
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

  it('section A-A: hatched cut faces, section line in the top view, centerlines of the hole', () => {
    const doc = part();
    const axes = drawingAxes(doc, rebuild(doc).solids);
    expect(axes).toHaveLength(1);
    expect(axes[0]).toMatchObject({ dir: 'y', r: 0.03 });
    const views = projectBodies(replicad as never, allBodySpecs(doc), ['section', 'top', 'left', 'iso'], { axis: 'z', pos: 0.08 });
    const sheet = buildSheet(views, { title: 'Lagerbock', date: '', lang: 'de', section: { pos: 0.08 }, axes });
    expect(sheet.svg).toContain('Schnitt A-A');
    expect(sheet.svg).toContain('class="hatch"');
    expect(sheet.svg).toContain('<pattern id="hatch"');
    expect(sheet.svg).toContain('class="section-line"');
    expect(sheet.svg.match(/class="centerlines"/g)).toHaveLength(3);
    // top view: a cross over the hole (center 100/80 mm); front: a vertical axis line at x = 100
    const top = views.find((v) => v.view === 'top')!;
    expect(centerlines(top, axes, 0.2)).toContain('M 100 37.5 L 100 122.5');
    const front = views.find((v) => v.view === 'section')!;
    expect(centerlines(front, axes, 0.2)).toMatch(/M 100 -?[\d.]+ L 100 -?[\d.]+/);
    writeFileSync('test-results/drawing-section.svg', sheet.svg);
  });

  it('takes hole sizes, fits and positions from the model: one callout per kind, baseline dimensions', () => {
    const d = emptyDocument();
    d.name = 'Platte';
    const holes = [[0.015, 0.015], [0.085, 0.015], [0.015, 0.045], [0.085, 0.045]];
    d.features = [
      { id: 'r', type: 'rect', name: 'R', x: 0, y: 0, w: 0.1, h: 0.06 },
      { id: 'p', type: 'pushpull', name: 'P', target: 'r', distance: 0.01 },
      ...holes.flatMap(([x, y], i) => [
        { id: `c${i}`, type: 'circle' as const, name: 'C', cx: x, cy: y, r: 0.004, elevation: 0.01, fit: 'H7' as const },
        { id: `q${i}`, type: 'pushpull' as const, name: 'Q', target: `c${i}`, distance: -0.01 },
      ]),
      { id: 'c9', type: 'circle', name: 'C', cx: 0.05, cy: 0.03, r: 0.006, elevation: 0.01 },
      { id: 'q9', type: 'pushpull', name: 'Q', target: 'c9', distance: -0.004 },
    ];
    const axes = drawingAxes(d, rebuild(d).solids);
    expect(axes).toHaveLength(5);
    const sheet = buildSheet(projectBodies(replicad as never, allBodySpecs(d)), { title: 'Platte', date: '', lang: 'de', axes });
    expect(sheet.svg).toContain('data-note="4× Ø8 H7 (+0,015/0)"');
    expect(sheet.svg).toContain('data-note="Ø12 × 4 tief"');
    // positions from the left edge (15, 50, 85) and from the back edge (15, 30, 45)
    const dims = [...sheet.svg.matchAll(/class="dim"[^>]*>([\d,]+)</g)].map((m) => m[1]);
    for (const v of ['15', '50', '85', '30', '45']) expect(dims).toContain(v);
    writeFileSync('test-results/drawing-holes.svg', sheet.svg);
    // the same sheet as DXF: hole callout as text, centrelines on their own layer, lines readable again
    const dxf = sheetToDxf(sheet.svg);
    expect(dxf).toContain('4× %%c8 H7 (+0,015/0)');
    expect(dxf.match(/\n8\nCENTER\n/g)?.length).toBeGreaterThan(8);
    expect(importDxf(dxf).length).toBeGreaterThan(10);
    writeFileSync('test-results/drawing-holes.dxf', dxfBytes(dxf));
  });

  it('fills the title block, prints general tolerance, surface and the change list', () => {
    const views = projectBodies(replicad as never, allBodySpecs(part()));
    const info = { number: 'FB-1001', material: 'S235JR', drawnBy: 'LC', tolerance: 'm' as const, ra: 3.2, revisions: [{ index: 'A', date: '16.12.2026', text: 'Bohrung Ø60', by: 'LC' }, { index: 'B', date: '17.12.2026', text: 'Fase ergänzt' }] };
    const sheet = buildSheet(views, { title: 'Lagerbock', date: '17.12.2026', lang: 'de', info });
    for (const v of ['FB-1001', 'S235JR', 'ISO 2768-m', 'Ra 3,2', 'Fase ergänzt', 'Zeichnungsnummer']) expect(sheet.svg).toContain(v);
    expect(sheet.svg).toMatch(/data-testid="sheet-rev">B</);
    expect(sheet.svg).toContain('class="revisions"');
    expect(sheet.svg).toContain('class="surface"');
    writeFileSync('test-results/drawing-titleblock.svg', sheet.svg);
  });

  it('snaps to corners and hole centres; manual dimensions and GD&T frames end up on the sheet', () => {
    const views = projectBodies(replicad as never, allBodySpecs(part()));
    const top = views.find((v) => v.view === 'top')!;
    const snaps = viewSnaps(top);
    const xs = snaps.map((p) => p[0]);
    const ys = snaps.map((p) => p[1]);
    const x0 = Math.min(...xs);
    const y0 = Math.min(...ys);
    // the Ø60 hole's centre sits 100 mm from the left edge
    expect(snaps.some((p) => Math.abs(p[0] - x0 - 100) < 0.05)).toBe(true);
    expect(snaps.some((p) => Math.abs(p[0] - x0) < 1e-6 && Math.abs(p[1] - y0) < 1e-6)).toBe(true);
    const info = {
      dims: [{ view: 'top' as const, a: [x0, y0] as [number, number], b: [x0 + 100, y0 + 50] as [number, number], dir: 'h' as const, off: -8 }],
      notes: [
        { kind: 'datum' as const, view: 'top' as const, p: [x0, y0] as [number, number], letter: 'A' },
        { kind: 'gdt' as const, view: 'top' as const, p: [x0 + 100, y0 + 50] as [number, number], sym: 'position' as const, value: 0.05, datum: 'A' },
      ],
    };
    const sheet = buildSheet(views, { title: 'Lagerbock', date: '17.12.2026', lang: 'de', info });
    expect(sheet.svg).toContain('class="dimension manual"');
    expect(sheet.svg).toContain('data-datum="A"');
    expect(sheet.svg).toContain('data-gdt="position"');
    expect(sheet.svg).toContain('Ø0,05');
    expect(sheet.snaps!.some((s) => s.view === 'top')).toBe(true);
    expect(tolText(0.005, 'de')).toBe('0,005');
    expect(tolText(0.1, 'en')).toBe('0.1');
  });

  it('item balloons point at the parts in the isometric view', () => {
    const d = emptyDocument();
    d.features = [
      { id: 'r', type: 'rect', name: 'R', x: 0, y: 0, w: 0.1, h: 0.1 },
      { id: 'a', type: 'pushpull', name: 'Platte', target: 'r', distance: 0.01 },
      { id: 'c', type: 'circle', name: 'C', cx: 0.05, cy: 0.05, r: 0.01, elevation: 0.01 },
      { id: 'b', type: 'pushpull', name: 'Stift', target: 'c', distance: 0.08 },
      { id: 'r2', type: 'rect', name: 'R', x: 0.3, y: 0, w: 0.1, h: 0.1 },
      { id: 'k', type: 'pushpull', name: 'Klotz', target: 'r2', distance: 0.01 },
    ];
    d.parts = [
      { id: 'P1', name: 'Platte', bodies: ['a'] },
      { id: 'P2', name: 'Stift', bodies: ['b'] },
      { id: 'P3', name: 'Klotz', bodies: ['k'] },
    ];
    const views = projectBodies(replicad as never, allBodySpecs(d));
    const iso = views.find((v) => v.view === 'iso')!;
    // the pin stands on the plate: same place across, higher up (smaller SVG y); the block lies further along +x: right
    expect(iso.anchors!.b[0]).toBeCloseTo(iso.anchors!.a[0], 0);
    expect(iso.anchors!.b[1]).toBeLessThan(iso.anchors!.a[1] - 20);
    expect(iso.anchors!.k[0]).toBeGreaterThan(iso.anchors!.a[0] + 100);
    // anchors lie inside the view box
    for (const [u, w] of Object.values(iso.anchors!)) {
      expect(u).toBeGreaterThan(iso.box[0]);
      expect(u).toBeLessThan(iso.box[2]);
      expect(w).toBeGreaterThan(iso.box[1]);
      expect(w).toBeLessThan(iso.box[3]);
    }
    const bom = [
      { pos: 1, name: 'Platte', qty: 1, materials: [], volume: null, mass: null, bodies: ['a'] },
      { pos: 2, name: 'Stift', qty: 1, materials: [], volume: null, mass: null, bodies: ['b'] },
      { pos: 3, name: 'Klotz', qty: 1, materials: [], volume: null, mass: null, bodies: ['k'] },
    ];
    const sheet = buildSheet(views, { title: 'Baugruppe', date: '', lang: 'de', bom });
    expect(sheet.svg.match(/class="balloon"/g)).toHaveLength(3);
    const cx = (n: number) => Number(new RegExp(`data-item="${n}">.*?<circle cx="([\\d.]+)"[^>]*r="3.5"`).exec(sheet.svg)![1]);
    expect(cx(3)).toBeGreaterThan(cx(1));
    writeFileSync('test-results/drawing-balloons.svg', sheet.svg);
  });

  it('enlarges a hole that is tiny at the sheet scale in a detail view', () => {
    const d = emptyDocument();
    d.features = [
      { id: 'r', type: 'rect', name: 'R', x: 0, y: 0, w: 0.5, h: 0.12 },
      { id: 'p', type: 'pushpull', name: 'P', target: 'r', distance: 0.02 },
      { id: 'c', type: 'circle', name: 'C', cx: 0.05, cy: 0.06, r: 0.0015, elevation: 0.02 },
      { id: 'q', type: 'pushpull', name: 'Q', target: 'c', distance: -0.02 },
      { id: 'c2', type: 'circle', name: 'C', cx: 0.25, cy: 0.06, r: 0.02, elevation: 0.02 },
      { id: 'q2', type: 'pushpull', name: 'Q', target: 'c2', distance: -0.02 },
    ];
    const axes = drawingAxes(d, rebuild(d).solids);
    const sheet = buildSheet(projectBodies(replicad as never, allBodySpecs(d)), { title: 'Leiste', date: '', lang: 'de', axes });
    expect(sheet.scale).toBeLessThan(1);
    expect(sheet.svg).toMatch(/data-detail="Z \(\d+:\d+\)"/);
    expect(sheet.svg).toContain('clip-path="url(#detail-z)"');
    expect(sheet.svg).toContain('>Ø3<');
    writeFileSync('test-results/drawing-detail.svg', sheet.svg);
    // DXF keeps only what lies inside the detail circle
    const [cx, cy, R] = /data-clip="([\d.]+) ([\d.]+) ([\d.]+)"/.exec(sheet.svg)!.slice(1).map(Number);
    const dxf = sheetToDxf(sheet.svg);
    writeFileSync('test-results/drawing-detail.dxf', dxfBytes(dxf));
    const vis = [...dxf.matchAll(/VERTEX\n8\nVISIBLE\n10\n(-?[\d.]+)\n20\n(-?[\d.]+)/g)].map((mm) => [Number(mm[1]), 297 - Number(mm[2])]);
    const near = vis.filter(([x, y]) => Math.hypot(x - cx, y - cy) < R * 1.05);
    expect(near.length).toBeGreaterThan(4);
    for (const [x, y] of near) expect(Math.hypot(x - cx, y - cy)).toBeLessThan(R + 0.01);
    // nothing of the enlarged view sticks out of the sheet
    const coords = [...dxf.matchAll(/\n(10|20|11|21)\n(-?[\d.]+)/g)].map((mm) => [mm[1], Number(mm[2])] as const);
    for (const [k, val] of coords) {
      expect(val).toBeGreaterThanOrEqual(-0.01);
      expect(val).toBeLessThanOrEqual(k === '10' || k === '11' ? 420.01 : 297.01);
    }
    // a big hole needs no detail
    const big = buildSheet(projectBodies(replicad as never, allBodySpecs(part())), { title: 'x', date: '', lang: 'de', axes: drawingAxes(part(), rebuild(part()).solids) });
    expect(big.svg).not.toContain('data-detail');
  });

  it('writes hole callouts', () => {
    expect(noteText({ d: 6.8, thread: 'M8', depth: 12 }, 'de')).toBe('M8 × 12 tief');
    expect(noteText({ d: 9, head: { kind: 'counterbore', d: 15, depth: 9 } }, 'en')).toBe("Ø9, C'bore Ø15 × 9 deep");
    expect(noteText({ d: 9, head: { kind: 'countersink', d: 18, angle: 90 } }, 'de')).toBe('Ø9, Senkung 90° Ø18');
    expect(noteText({ d: 25, fit: 'h6' }, 'en')).toBe('Ø25 h6 (0/−0.013)');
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
