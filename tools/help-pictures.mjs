/**
 * Takes the picture strips of the help and the pictures of the AI examples from the running app.
 *   npm run build && npx vite preview --port 4173 &
 *   node tools/help-pictures.mjs [http://localhost:4173/] [only this strip]
 * The pictures carry no words (labels are hidden), so both languages share them.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? '@playwright/test');

const URL = process.argv[2] ?? 'http://localhost:4173/';
const ONLY = process.argv[3];
const OUT = new globalThis.URL('../src/assets/help/', import.meta.url).pathname;
const W = 560;
const H = 360;

const rect = (id, x, y, w, h, more = {}) => ({ id, type: 'rect', name: id, x, y, w, h, ...more });
const circle = (id, cx, cy, r, more = {}) => ({ id, type: 'circle', name: id, cx, cy, r, ...more });
const pull = (id, target, distance, more = {}) => ({ id, type: 'pushpull', name: id, target, distance, ...more });
const up = { x: 0, y: 1, z: 0 };
const plate = [rect('r', -0.05, -0.03, 0.1, 0.06), pull('p', 'r', 0.02)];
const steel = [plate[0], { ...plate[1], material: 'aluminium' }];
const hole = (id, x, z, more = {}) => ({ id, type: 'hole', name: id, target: 'p', point: { x, y: 0.02, z }, normal: up, kind: 'simple', diameter: 0.012, ...more });
const walls = { id: 'w', type: 'wall', name: 'w', points: [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 5 }, { x: 0, y: 5 }], closed: true, thickness: 0.3, height: 2.6, justify: 'right', material: 'plaster' };
const window_ = (id, segment, offset) => ({ id, type: 'opening', name: id, target: 'w', kind: 'window', segment, offset, width: 1.3, height: 1.3, sill: 0.9 });
const profile = {
  id: 'pr', type: 'polyline', name: 'pr', closed: true,
  points: [{ x: 0, y: 0 }, { x: 0.042, y: 0 }, { x: 0.038, y: -0.19 }, { x: 0.052, y: -0.24 }, { x: 0.047, y: -0.24 }, { x: 0.033, y: -0.19 }, { x: 0.0375, y: -0.006 }, { x: 0, y: -0.006 }],
  bulges: [0, -0.38, 0.22, 0, -0.22, 0.39, 0, 0],
};
const vase = { id: 'v', type: 'revolve', name: 'v', target: 'pr', angle: 360, axisEdge: 'left', material: 'glazeBlue' };
const pin = [circle('c', 0.03, 0, 0.018), pull('q', 'c', 0.045, { name: ' ' })];
const small = [rect('r', -0.06, -0.012, 0.018, 0.024), pull('p', 'r', 0.03, { material: 'aluminium' })];
const row = (kind, more) => ({ id: 'm', type: 'pattern', name: 'm', target: 'p', kind, count: 4, dx: 0.034, dy: 0, cx: 0, cy: 0, angle: 360, axis: 'x', ...more });
const at = (page, x, y, z) => page.evaluate((p) => window.__forma.project(...p), [x, y, z]);
const click = async (page, x, y, z) => {
  const q = await at(page, x, y, z);
  await page.mouse.move(q.x, q.y);
  await page.mouse.click(q.x, q.y);
  return q;
};

/** strip → pictures: document, workspace, what happens before the picture, camera */
const STRIPS = {
  input: [
    { doc: [], cam: [[0.17, 0.2, 0.25], [0.075, 0, 0.055]], act: async (p) => { await p.keyboard.press('r'); await click(p, 0, 0, 0); const q = await at(p, 0.09, 0, 0.06); await p.mouse.move(q.x, q.y); await p.keyboard.type('100'); } },
    { doc: [], cam: [[0.17, 0.2, 0.25], [0.075, 0, 0.055]], act: async (p) => { await p.keyboard.press('r'); await click(p, 0, 0, 0); const q = await at(p, 0.09, 0, 0.06); await p.mouse.move(q.x, q.y); await p.keyboard.type('100'); await p.keyboard.press('Tab'); await p.keyboard.type('60'); } },
    { doc: [rect('r', 0, 0, 0.1, 0.06)], cam: [[0.17, 0.2, 0.25], [0.075, 0, 0.055]] },
  ],
  pull: [
    { doc: plate, act: async (p) => { await click(p, 0, 0.02, 0); } },
    { doc: plate, act: async (p) => { await click(p, 0, 0.02, 0); await p.waitForTimeout(500); const b = await p.getByTestId('face-arrow').boundingBox(); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.down(); await p.mouse.move(b.x + b.width / 2, b.y - 30, { steps: 4 }); } },
    { doc: [plate[0], pull('p', 'r', 0.045)] },
  ],
  hole: [
    { doc: steel, act: async (p) => { await p.keyboard.press('h'); const q = await at(p, 0.025, 0.02, 0.005); await p.mouse.move(q.x, q.y); } },
    { doc: [...steel, hole('h', 0.025, 0)] },
    { doc: [...steel, hole('h', 0.025, 0, { kind: 'counterbore', diameter: 0.009, headDiameter: 0.02, headDepth: 0.008 }), hole('g', -0.025, 0, { diameter: 0.0102, thread: 'M12' })] },
  ],
  round: [
    { doc: steel, act: async (p) => { await click(p, 0, 0.02, 0); } },
    { doc: [...steel, { id: 'f', type: 'fillet', name: 'f', target: 'p', radius: 0.014, edges: 'vertical', mode: 'round' }] },
    { doc: [...steel, { id: 'f', type: 'fillet', name: 'f', target: 'p', radius: 0.014, edges: 'vertical', mode: 'round' }, { id: 'g', type: 'fillet', name: 'g', target: 'p', radius: 0.003, edges: 'top', mode: 'chamfer' }] },
  ],
  combine: [
    { doc: [...plate, ...pin], act: async (p) => { await click(p, -0.03, 0.02, 0.01); await p.keyboard.down('Shift'); await click(p, 0.03, 0.045, 0); await p.keyboard.up('Shift'); } },
    { doc: [...plate, ...pin, { id: 'b', type: 'boolean', name: 'b', op: 'union', target: 'p', tool: 'q' }] },
    { doc: [...plate, ...pin, { id: 'b', type: 'boolean', name: 'b', op: 'subtract', target: 'p', tool: 'q' }] },
  ],
  pattern: [
    { doc: small, cam: [[0.07, 0.12, 0.17], [-0.035, 0.014, 0]], act: async (p) => { await click(p, -0.051, 0.03, 0); } },
    { doc: [...small, row('linear')], cam: [[0.1, 0.12, 0.17], [0, 0.01, 0]] },
    { doc: [...small, row('circular', { count: 8 })], cam: [[0.1, 0.12, 0.17], [0, 0.01, 0]] },
  ],
  house: [
    { ws: 'arch', doc: [{ ...walls, closed: false }], cam: [[13, 9, 15], [3, 0.6, 2.5]] },
    { ws: 'arch', doc: [walls, window_('f1', 2, 1.6), window_('f2', 1, 2.5), { id: 'd', type: 'opening', name: 'd', target: 'w', kind: 'door', segment: 2, offset: 4.2, width: 1.1, height: 2.1, sill: 0 }], cam: [[13, 9, 15], [3, 0.6, 2.5]] },
    { ws: 'arch', doc: [walls, window_('f1', 2, 1.6), window_('f2', 1, 2.5), { id: 'd', type: 'opening', name: 'd', target: 'w', kind: 'door', segment: 2, offset: 4.2, width: 1.1, height: 2.1, sill: 0 }, { id: 'o', type: 'roof', name: 'o', target: 'w', kind: 'gable', pitch: 38, overhang: 0.5, thickness: 0.25, ridge: 'x', material: 'roofTiles' }], cam: [[16, 7.5, 18.5], [3, 2.2, 2.5]] },
  ],
  turn: [
    { doc: [profile], cam: [[0.18, 0.42, 0.16], [0.02, 0, -0.115]] },
    { doc: [profile, { ...vase, angle: 200 }], cam: [[0.4, 0.34, 0.45], [0, 0.12, 0]] },
    { doc: [profile, vase], cam: [[0.4, 0.34, 0.45], [0, 0.12, 0]] },
  ],
  material: [
    { doc: [...plate, hole('h', 0.025, 0)] },
    { doc: [...steel, hole('h', 0.025, 0)] },
    { doc: [plate[0], { ...plate[1], material: 'oak' }, hole('h', 0.025, 0)] },
  ],
  ai: [
    { doc: [rect('r', -0.1, -0.05, 0.2, 0.1), pull('p', 'r', 0.01, { material: 'aluminium' }), ...[[-0.085, -0.035], [0.085, -0.035], [0.085, 0.035], [-0.085, 0.035]].map(([x, z], i) => ({ ...hole(`h${i}`, x, z), point: { x, y: 0.01, z } }))], cam: [[0.2, 0.23, 0.29], [0, 0, 0]] },
    { doc: [rect('a', -0.06, -0.08, 0.12, 0.008), pull('p', 'a', 0.12, { material: 's235' }), rect('b', -0.06, -0.072, 0.12, 0.13, { elevation: 0.05 }), pull('q', 'b', 0.008, { material: 's235' }), rect('c', -0.004, -0.072, 0.008, 0.08), pull('t', 'c', 0.05, { material: 's235' })], cam: [[0.27, 0.23, 0.32], [0, 0.055, -0.02]] },
  ],
};

const CSS = `.app > *:not(.viewport):not(.measure):not(.action-bar):not(.face-arrow), .viewport .gizmo, .viewport .nav-hint, .topbar, .toast, .kernel-busy { visibility: hidden !important; }
  .measure label, .measure small, .action-bar .named span, .action-bar label > span, .action-bar .scrub { display: none !important; }
  .measure, .measure * { visibility: visible !important; }
  * { animation: none !important; transition: none !important; }`;
const POINTER = `<svg id="__p" width="22" height="26" viewBox="0 0 16 19" style="position:fixed;z-index:9999;pointer-events:none;left:-50px"><path d="M1 1v14l4-3.6L7.6 18l2.8-1.2L7.9 10.700H13.500z" fill="#fff" stroke="#111" stroke-width="1.3" stroke-linejoin="round"/></svg>`;

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.PW_CHROME, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function shoot(name, frames) {
  const page = await browser.newPage({ viewport: { width: 960, height: 720 } });
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => console.log(name, e.message.split('\n')[0]));
  await page.goto(URL);
  for (const [i, f] of frames.entries()) {
    await page.evaluate(({ doc, ws }) => {
      localStorage.clear();
      for (const [k, v] of Object.entries({ lang: 'de', tutorialDone: '1', level: 'pro', theme: 'light', stage: 'on', depthShade: 'on', workspace: ws ?? 'model' })) localStorage.setItem(`forma.${k}`, v);
      if (doc?.length) localStorage.setItem('forma.autosave.v1', JSON.stringify({ format: 'forma', version: 1, name: 'x', units: 'm', features: doc }));
    }, { doc: f.doc, ws: f.ws });
    await page.reload();
    await page.addStyleTag({ content: CSS });
    await page.evaluate((svg) => {
      document.body.insertAdjacentHTML('beforeend', svg);
      window.addEventListener('pointermove', (e) => Object.assign(document.getElementById('__p').style, { left: `${e.clientX}px`, top: `${e.clientY}px` }), true);
    }, POINTER);
    await page.waitForTimeout(1200);
    const cam = f.cam ?? [[0.13, 0.13, 0.16], [0, 0.012, 0]];
    await page.evaluate((c) => window.__forma.lookAt(...c), cam);
    await page.waitForTimeout(300);
    await f.act?.(page);
    await page.waitForTimeout(1200);
    // a body that came late from the kernel has moved the view once more
    await page.evaluate((c) => window.__forma.lookAt(...c), cam);
    await page.waitForTimeout(1300);
    const png = await page.screenshot({ clip: { x: (960 - W) / 2, y: (720 - H) / 2, width: W, height: H } });
    const webp = await page.evaluate(async (b64) => {
      const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
      c.getContext('2d').drawImage(img, 0, 0);
      return c.toDataURL('image/webp', 0.8).split(',')[1];
    }, png.toString('base64'));
    writeFileSync(`${OUT}${name}-${i + 1}.webp`, Buffer.from(webp, 'base64'));
  }
  await page.close();
}

const names = Object.keys(STRIPS).filter((n) => !ONLY || ONLY.split(',').includes(n));
while (names.length) await Promise.all(names.splice(0, 2).map((n) => shoot(n, STRIPS[n]).catch((e) => console.log(n, e.message.split('\n')[0]))));
await browser.close();
