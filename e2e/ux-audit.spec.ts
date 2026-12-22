/**
 * UX audit: visits the main screen states in several window sizes, themes and languages,
 * takes screenshots (test-results/ux-audit/) and checks every state for
 *  - texts cut off or wrapped inside buttons, chips and labels,
 *  - panels that run outside the window,
 *  - accessibility violations (axe-core, WCAG 2.2 AA; serious + critical).
 * Findings go to test-results/ux-audit/findings.json.
 */
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = 'test-results/ux-audit';
const STRICT = process.env.UX_AUDIT_REPORT !== '1';

const part = {
  format: 'forma',
  version: 1,
  name: 'Platte',
  units: 'm',
  features: [
    { id: 'r1', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 0.2, h: 0.1 },
    { id: 'p1', type: 'pushpull', name: 'Hochziehen 1', target: 'r1', distance: 0.02 },
    { id: 'h1', type: 'hole', name: 'Bohrung 1', target: 'p1', point: { x: 0.03, y: 0.02, z: 0.03 }, normal: { x: 0, y: 1, z: 0 }, kind: 'counterbore', diameter: 0.0066, headDiameter: 0.011, headDepth: 0.0065, thread: 'M6' },
    { id: 'f1', type: 'fillet', name: 'Verrundung 1', target: 'p1', radius: 0.005, edges: 'vertical', mode: 'round' },
  ],
};

const house = {
  format: 'forma',
  version: 1,
  name: 'Haus',
  units: 'm',
  storeys: [{ id: 's0', name: 'Erdgeschoss', height: 2.75 }],
  features: [
    { id: 'w1', type: 'wall', name: 'Raum 1', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 8 }, { x: 0, y: 8 }], closed: true, thickness: 0.3, height: 2.75, justify: 'right' },
    { id: 'o1', type: 'opening', name: 'Tür 1', target: 'w1', kind: 'door', segment: 0, offset: 3, width: 1.01, height: 2.135, sill: 0 },
    { id: 'o2', type: 'opening', name: 'Fenster 1', target: 'w1', kind: 'window', segment: 0, offset: 7, width: 1.26, height: 1.385, sill: 0.9 },
    { id: 'sl1', type: 'slab', name: 'Bodenplatte 1', target: 'w1', kind: 'floor', thickness: 0.2 },
    { id: 'sl2', type: 'slab', name: 'Decke 1', target: 'w1', kind: 'ceiling', thickness: 0.2 },
    { id: 'rf1', type: 'roof', name: 'Dach 1', target: 'w1', kind: 'gable', pitch: 35, overhang: 0.5, thickness: 0.3, ridge: 'x' },
    { id: 'st1', type: 'stair', name: 'Treppe 1', start: { x: 2, y: 6 }, angle: 0, width: 1, height: 2.75, steps: 16, going: 0.27 },
  ],
};

interface Finding {
  state: string;
  size: string;
  theme: string;
  lang: string;
  kind: 'clipped' | 'wrapped' | 'offscreen' | 'overlap' | 'axe';
  what: string;
}
const findings: Finding[] = [];

async function open(page: Page, doc: object | null, o: { theme: string; lang: string; ws: 'model' | 'arch' }) {
  await page.goto('/');
  await page.evaluate(
    ([d, opt]) => {
      localStorage.clear();
      localStorage.setItem('forma.pin', '1');
      localStorage.setItem('forma.level', 'pro');
      localStorage.setItem('forma.lang', opt.lang);
      localStorage.setItem('forma.theme', opt.theme);
      localStorage.setItem('forma.tutorialDone', '1');
      localStorage.setItem('forma.workspace', opt.ws);
      if (d) localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
    },
    [doc, o] as const,
  );
  await page.reload();
  await page.waitForTimeout(400);
}

/** Texts that do not fit: cut off (scrollWidth > clientWidth) or a one-line control that wraps. */
async function layoutProblems(page: Page) {
  return page.evaluate(() => {
    const out: { kind: 'clipped' | 'wrapped' | 'offscreen' | 'overlap'; what: string }[] = [];
    const label = (el: Element) => `${el.tagName.toLowerCase()}${el.getAttribute('data-testid') ? `[${el.getAttribute('data-testid')}]` : ''}.${(el.className && typeof el.className === 'string' ? el.className : '').split(' ')[0]} "${(el.textContent ?? '').trim().slice(0, 40)}"`;
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none';
    };
    for (const el of document.querySelectorAll('button, .chip, label, .tool-label, .history-name, kbd, .btn, select')) {
      if (!visible(el)) continue;
      const h = el as HTMLElement;
      if (h.scrollWidth > h.clientWidth + 1 && getComputedStyle(h).overflow !== 'visible') out.push({ kind: 'clipped', what: label(el) });
      // a button or chip whose own text breaks onto a second line (each text node checked alone,
      // so an icon above a label or a shortcut badge does not count as a line break)
      if ((el.matches('button, .chip, .btn') && !el.matches('.history-item, .palette-list button, .btn-link, .ai-examples button')) && el.textContent?.trim()) {
        const walker = document.createTreeWalker(h, NodeFilter.SHOW_TEXT);
        let wrapped = false;
        for (let n = walker.nextNode(); n && !wrapped; n = walker.nextNode()) {
          if (!n.textContent?.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(n);
          const rects = [...range.getClientRects()].filter((r) => r.width > 0);
          const tops = new Set(rects.map((r) => Math.round(r.top / 4)));
          if (tops.size > 1) wrapped = true;
        }
        if (wrapped) out.push({ kind: 'wrapped', what: label(el) });
      }
    }
    // chips cut off by a parent that hides overflow
    for (const el of document.querySelectorAll('.chip, button, input')) {
      if (!visible(el)) continue;
      const r = el.getBoundingClientRect();
      let p = el.parentElement;
      while (p && p !== document.body) {
        const st = getComputedStyle(p);
        if (st.overflowX !== 'visible') {
          const pr = p.getBoundingClientRect();
          if (r.right > pr.right + 1 || r.left < pr.left - 1) out.push({ kind: 'clipped', what: `${label(el)} in ${label(p)}` });
          break;
        }
        p = p.parentElement;
      }
    }
    for (const el of document.querySelectorAll('.floating, .dialog, .panel')) {
      if (!visible(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || r.left < -1 || r.top < -1) out.push({ kind: 'offscreen', what: label(el) });
    }
    // floating bars and panels must not cover each other
    const boxes = [...document.querySelectorAll('.floating, .dialog, .hintbar, .gizmo')].filter(visible).filter((el) => !el.parentElement?.closest('.floating, .dialog'));
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i].getBoundingClientRect();
        const b = boxes[j].getBoundingClientRect();
        if (boxes[i].closest('.overlay') || boxes[j].closest('.overlay')) continue;
        if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push({ kind: 'overlap', what: `${label(boxes[i])} × ${label(boxes[j])}` });
      }
    return out;
  });
}

async function check(page: Page, state: string, ctx: { size: string; theme: string; lang: string }, shot = true) {
  const t0 = Date.now();
  if (process.env.UX_DEBUG) console.log('check', state);
  await page.waitForTimeout(300);
  for (const p of await layoutProblems(page)) findings.push({ state, ...ctx, ...p });
  if (ctx.theme === 'dark' && ctx.lang === 'de') {
    const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).exclude('canvas').analyze();
    for (const v of axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'))
      findings.push({ state, ...ctx, kind: 'axe', what: `${v.id} (${v.nodes.length}×): ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}` });
  }
  if (shot) await page.screenshot({ path: `${OUT}/${ctx.size}-${ctx.theme}-${ctx.lang}-${state}.png` });
  if (process.env.UX_DEBUG) console.log('done', state, Date.now() - t0);
}

const SIZES = [
  { name: 'laptop', width: 1280, height: 720 },
  { name: 'desktop', width: 1920, height: 1080 },
  { name: 'tablet', width: 1180, height: 820 },
];
const COMBOS = [
  { theme: 'dark', lang: 'de' },
  { theme: 'light', lang: 'en' },
];

for (const size of SIZES)
  for (const combo of COMBOS)
    test(`UX audit ${size.name} ${combo.theme} ${combo.lang}`, async ({ page }) => {
      test.setTimeout(240_000);
      // colours are judged at rest: on slow machines axe otherwise measures halfway through a fade
      await page.emulateMedia({ reducedMotion: 'reduce' });
      mkdirSync(OUT, { recursive: true });
      await page.setViewportSize({ width: size.width, height: size.height });
      const ctx = { size: size.name, ...combo };
      const t = (de: string, en: string) => (combo.lang === 'de' ? de : en);

      // empty start, modelling and architecture
      await open(page, null, { ...combo, ws: 'model' });
      await check(page, '01-start-model', ctx);
      await page.keyboard.press('Control+k');
      await check(page, '02-palette', ctx);
      await page.keyboard.press('Escape');
      await page.keyboard.press('?');
      await check(page, '03-help', ctx);
      await page.keyboard.press('Escape');

      // part: select body, hole, fillet, sketch
      await open(page, part, { ...combo, ws: 'model' });
      const history = page.getByTestId('history');
      for (const [name, state] of [
        ['Hochziehen 1', '10-part-body'],
        ['Bohrung 1', '11-part-hole'],
        ['Verrundung 1', '12-part-fillet'],
        ['Rechteck 1', '13-part-sketch'],
      ]) {
        await history.getByText(name, { exact: true }).click();
        await check(page, state, ctx);
      }
      await page.keyboard.press('Escape');
      await page.keyboard.press('r');
      await check(page, '14-tool-rect', ctx);
      await page.keyboard.press('Escape');
      await page.keyboard.press('Control+j');
      await check(page, '15-assistant', ctx);
      await page.keyboard.press('Control+j');

      // house: wall, opening, roof, stair
      await open(page, house, { ...combo, ws: 'arch' });
      await check(page, '20-house', ctx);
      for (const [name, state] of [
        ['Raum 1', '21-house-wall'],
        [t('Fenster 1', 'Fenster 1'), '22-house-window'],
        ['Dach 1', '23-house-roof'],
        ['Treppe 1', '24-house-stair'],
      ]) {
        await history.getByText(name, { exact: true }).click();
        await check(page, state, ctx);
      }
      await page.keyboard.press('Escape');
      // drawing a wall: toolbar, hint and measurements box side by side
      await page.keyboard.press('w');
      const vb = (await page.getByTestId('viewport-canvas').boundingBox())!;
      await page.mouse.move(vb.x + vb.width / 2, vb.y + vb.height / 2);
      await page.mouse.click(vb.x + vb.width / 2, vb.y + vb.height / 2);
      await page.mouse.move(vb.x + vb.width / 2 + 120, vb.y + vb.height / 2 + 40);
      await check(page, '26-arch-wall-draw', ctx);
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      await page.keyboard.press('v');
      await page.getByTestId('arch-sheet').click();
      await expect(page.getByTestId('drawing-dialog')).toBeVisible({ timeout: 60_000 });
      await check(page, '25-arch-sheet', ctx);
    });

test.afterAll(() => {
  mkdirSync(OUT, { recursive: true });
  // unique problems per state (sizes/themes merged into a list)
  const merged = new Map<string, Finding & { where: string[] }>();
  for (const f of findings) {
    const key = `${f.kind}|${f.state}|${f.what}`;
    const where = `${f.size}/${f.theme}/${f.lang}`;
    const m = merged.get(key);
    if (m) m.where.push(where);
    else merged.set(key, { ...f, where: [where] });
  }
  writeFileSync(`${OUT}/findings-${process.pid}.json`, JSON.stringify([...merged.values()], null, 2));
  if (STRICT) expect([...merged.values()].map((f) => `${f.kind} ${f.state}: ${f.what} @ ${f.where.join(', ')}`)).toEqual([]);
});
