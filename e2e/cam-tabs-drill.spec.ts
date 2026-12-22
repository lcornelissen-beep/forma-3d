import { expect, test } from '@playwright/test';
import fs from 'node:fs';

// a plate 100 × 80 mm with four 6 mm holes near the corners
const hole = (id: string, cx: number, cy: number) => ({ id, type: 'circle', name: `Loch ${id}`, cx, cy, r: 0.003 });
const model = {
  format: 'forma',
  version: 1,
  name: 'Platte',
  units: 'm',
  features: [{ id: 'r2', type: 'rect', name: 'Platte', x: 0, y: 0, w: 0.1, h: 0.08 }, hole('a', 0.01, 0.01), hole('b', 0.09, 0.01), hole('c', 0.09, 0.07), hole('d', 0.01, 0.07)],
};

test('milling: holding tabs on the outside contour and drilling all holes with a canned cycle', async ({ page }) => {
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

  await history.getByText('Platte', { exact: true }).click();
  await page.getByTestId('make-cam').click();
  await expect(page.getByTestId('cam-op-0')).toBeVisible();
  // the plate is a rectangle: drilling needs a circle
  await expect(page.getByTestId('cam-add-drill')).toBeDisabled();
  await page.getByTestId('cam-kind-0-outside').click();
  await page.getByTestId('cam-depth-0').fill('10');
  await page.getByTestId('cam-depth-0').press('Enter');
  await page.getByTestId('cam-tabs-0').check();
  await expect(page.getByTestId('cam-tab-count-0')).toHaveValue('4');
  await page.getByTestId('cam-tab-height-0').fill('2');
  await page.getByTestId('cam-tab-height-0').press('Enter');

  // one hole picked: all four of the same size are drilled, 6 mm drill
  await history.getByText('Loch a', { exact: true }).click();
  await page.getByTestId('cam-add-drill').click();
  await expect(page.getByTestId('cam-op-1')).toContainText('Bohren 1');
  await expect(page.getByTestId('cam-tool-1')).toHaveValue('6');
  await expect(page.getByTestId('cam-stats-1')).toContainText('4 Bohrungen');
  await page.getByTestId('cam-depth-1').fill('12');
  await page.getByTestId('cam-depth-1').press('Enter');
  await page.getByTestId('cam-peck-1').fill('4');
  await page.getByTestId('cam-peck-1').press('Enter');

  await page.getByRole('button', { name: 'Iso', exact: true }).click();
  await page.getByTestId('zoom-fit').click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/cam-tabs-drill.png' });

  const dl = page.waitForEvent('download', { timeout: 30_000 });
  await page.getByTestId('cam-gcode').click();
  const g = fs.readFileSync((await (await dl).path())!, 'utf8');
  // tabs 2 mm high: only the last pass (10 mm) climbs onto them, four times; plus the plunge of the 8 mm pass
  expect(g.match(/^G1 Z-8 F200$/gm)?.length).toBe(5);
  expect(g).toMatch(/G99 G83 X\d+(\.\d+)? Y\d+(\.\d+)? Z-12 R1 Q4 F200/);
  expect(g).toContain('G80');

  // without cycles (GRBL): plain moves only
  await page.getByTestId('cam-cycles-1').uncheck();
  const dl2 = page.waitForEvent('download', { timeout: 30_000 });
  await page.getByTestId('cam-gcode').click();
  const g2 = fs.readFileSync((await (await dl2).path())!, 'utf8');
  expect(g2).not.toContain('G83');
  expect(g2.match(/^G1 Z-12 F200$/gm)?.length).toBe(4);
});
