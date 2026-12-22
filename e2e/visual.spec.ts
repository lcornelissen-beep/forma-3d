/**
 * Visual regression of the 20 most important screens (UI only: the 3D view, axis triad,
 * dimension labels and the action bar move with the camera and are masked).
 * Update after an intended change: npx playwright test e2e/visual.spec.ts --update-snapshots
 */
import { expect, test, type Page } from '@playwright/test';

test.use({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });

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
    { id: 'o2', type: 'opening', name: 'Fenster 1', target: 'w1', kind: 'window', segment: 0, offset: 7, width: 1.26, height: 1.385, sill: 0.9 },
    { id: 'rf1', type: 'roof', name: 'Dach 1', target: 'w1', kind: 'gable', pitch: 35, overhang: 0.5, thickness: 0.3, ridge: 'x' },
    { id: 'st1', type: 'stair', name: 'Treppe 1', start: { x: 2, y: 6 }, angle: 0, width: 1, height: 2.75, steps: 16, going: 0.27 },
  ],
};

async function open(page: Page, doc: object | null, o: { ws: 'model' | 'arch'; theme?: string; lang?: string }) {
  await page.goto('/');
  await page.evaluate(
    ([d, opt]) => {
      localStorage.clear();
      localStorage.setItem('forma.pin', '1');
      localStorage.setItem('forma.level', 'pro');
      localStorage.setItem('forma.lang', opt.lang ?? 'de');
      localStorage.setItem('forma.theme', opt.theme ?? 'dark');
      localStorage.setItem('forma.tutorialDone', '1');
      localStorage.setItem('forma.workspace', opt.ws);
      if (d) localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
    },
    [doc, o] as const,
  );
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
}

async function shot(page: Page, name: string) {
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await page.waitForTimeout(250);
  await expect(page).toHaveScreenshot(`${name}.png`, {
    mask: [page.getByTestId('viewport-canvas'), page.getByTestId('gizmo'), page.locator('.dim-layer'), page.getByTestId('action-bar'), page.locator('.toast')],
    maxDiffPixelRatio: 0.01,
  });
}

test('visual: start, palette, help, assistant', async ({ page }) => {
  await open(page, null, { ws: 'model' });
  await shot(page, '01-start');
  await page.keyboard.press('Control+k');
  await shot(page, '02-palette');
  await page.getByTestId('palette-input').fill('wie mache ich eine bohrung');
  await shot(page, '03-palette-question');
  await page.keyboard.press('Escape');
  await page.keyboard.press('?');
  await shot(page, '04-help');
  await page.getByTestId('help-tab-tutorials').click();
  await shot(page, '05-help-tutorials');
  await page.getByTestId('help-tab-keys').click();
  await shot(page, '06-help-keys');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+j');
  await shot(page, '07-assistant');
});

test('visual: part', async ({ page }) => {
  await open(page, part, { ws: 'model' });
  const history = page.getByTestId('history');
  for (const [name, state] of [
    ['Hochziehen 1', '08-part-body'],
    ['Bohrung 1', '09-part-hole'],
    ['Verrundung 1', '10-part-fillet'],
    ['Rechteck 1', '11-part-sketch'],
  ]) {
    await history.getByText(name, { exact: true }).click();
    await shot(page, state);
  }
  await page.keyboard.press('Escape');
  await page.keyboard.press('r');
  await shot(page, '12-tool-rect');
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  await page.getByTestId('toggle-panels').click();
  await shot(page, '13-panels-hidden');
});

test('visual: house', async ({ page }) => {
  await open(page, house, { ws: 'arch' });
  await shot(page, '14-house');
  const history = page.getByTestId('history');
  for (const [name, state] of [
    ['Raum 1', '15-house-wall'],
    ['Fenster 1', '16-house-window'],
    ['Dach 1', '17-house-roof'],
    ['Treppe 1', '18-house-stair'],
  ]) {
    await history.getByText(name, { exact: true }).click();
    await shot(page, state);
  }
  await page.getByTestId('prop-name').fill('Treppe EG');
  await page.keyboard.press('Enter');
  await page.getByTestId('undo-list-toggle').click();
  await shot(page, '19-undo-list');
});

test('visual: light theme, English', async ({ page }) => {
  await open(page, part, { ws: 'model', theme: 'light', lang: 'en' });
  await page.getByTestId('history').getByText('Bohrung 1', { exact: true }).click();
  await shot(page, '20-light-en-hole');
});
