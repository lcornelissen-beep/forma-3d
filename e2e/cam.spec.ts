import { expect, test } from '@playwright/test';
import fs from 'node:fs';

// a pocket outline 60 × 40 mm with 5 mm corner radius, and a plate outline 100 × 80 mm
const model = {
  format: 'forma',
  version: 1,
  name: 'Platte',
  units: 'm',
  features: [
    { id: 'r1', type: 'rect', name: 'Tasche', x: 0.02, y: 0.02, w: 0.06, h: 0.04, cornerRadius: 0.005 },
    { id: 'r2', type: 'rect', name: 'Platte', x: 0, y: 0, w: 0.1, h: 0.08 },
  ],
};

test('milling: pocket and outside contour, toolpaths in the view, G-code', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.unit.model', 'mm');
    localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
  }, model);
  await page.reload();
  await page.waitForTimeout(1200);
  const history = page.getByTestId('history');

  await history.getByText('Tasche', { exact: true }).click();
  await page.getByTestId('make-cam').click();
  await expect(page.getByTestId('cam-panel')).toBeVisible();
  await expect(page.getByTestId('cam-op-0')).toContainText('Tasche 1');
  // 6 mm cutter, 5 mm deep in 2 mm steps: 3 passes
  await expect(page.getByTestId('cam-stats-0')).toContainText('3 Durchgänge');
  await page.getByTestId('cam-depth-0').fill('6');
  await page.getByTestId('cam-depth-0').press('Enter');
  await expect(page.getByTestId('cam-stats-0')).toContainText('3 Durchgänge');
  await page.getByTestId('cam-tool-0').fill('50');
  await page.getByTestId('cam-tool-0').press('Enter');
  await expect(page.getByTestId('cam-error-0')).toContainText('passt nicht');
  await page.getByTestId('cam-tool-0').fill('6');
  await page.getByTestId('cam-tool-0').press('Enter');
  await expect(page.getByTestId('cam-stats-0')).toBeVisible();

  // the plate is cut out along its outside, 10 mm deep
  await history.getByText('Platte', { exact: true }).click();
  await page.getByTestId('cam-add-outside').click();
  await expect(page.getByTestId('cam-op-1')).toContainText('Außenkontur 1');
  await page.getByTestId('cam-depth-1').fill('10');
  await page.getByTestId('cam-depth-1').press('Enter');
  await expect(page.getByTestId('cam-stats-1')).toContainText('5 Durchgänge');
  await expect(page.getByTestId('cam-total')).toContainText('min');

  await page.getByRole('button', { name: 'Iso', exact: true }).click();
  await page.getByTestId('zoom-fit').click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/104-cam.png' });

  const dl = page.waitForEvent('download', { timeout: 30_000 });
  await page.getByTestId('cam-gcode').click();
  const file = await dl;
  expect(file.suggestedFilename()).toBe('Platte.nc');
  const g = fs.readFileSync((await file.path())!, 'utf8');
  expect(g).toContain('G21 G90 G17');
  expect(g).toContain('(Tasche 1: pocket, tool D6)');
  expect(g).toContain('(Außenkontur 1: outside, tool D6)');
  expect(g).toContain('G1 Z-10 F200');
  // outside contour: X from 0 (front left of the toolpath box) to 106 mm
  const xs = [...g.matchAll(/X(-?[\d.]+)/g)].map((m) => Number(m[1]));
  expect(Math.min(...xs)).toBe(0);
  expect(Math.max(...xs)).toBeCloseTo(106, 2);

  // saved with the model, undo removes the last operation
  const cam = await page.evaluate(() => JSON.parse(localStorage.getItem('forma.autosave.v1') ?? '{}').cam);
  expect(cam).toHaveLength(2);
});
