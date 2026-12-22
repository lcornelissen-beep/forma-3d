import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

const holes = [[0.015, 0.015], [0.085, 0.015], [0.015, 0.045], [0.085, 0.045]];
const model = {
  format: 'forma',
  version: 1,
  name: 'Lochplatte',
  units: 'm',
  features: [
    { id: 'r', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 0.1, h: 0.06 },
    { id: 'p', type: 'pushpull', name: 'Platte', target: 'r', distance: 0.01 },
    ...holes.flatMap(([x, y], i) => [
      { id: `c${i}`, type: 'circle', name: `Kreis ${i + 1}`, cx: x, cy: y, r: 0.004, elevation: 0.01 },
      { id: `q${i}`, type: 'pushpull', name: `Loch ${i + 1}`, target: `c${i}`, distance: -0.01 },
    ]),
  ],
};

test('drawing takes hole sizes, a fit and hole positions from the model', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.more', '1');
    localStorage.setItem('forma.unit.model', 'mm');
    localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
  }, model);
  await page.reload();
  await page.waitForTimeout(1200);

  // fit H7 on the first hole circle: the deviations show right away
  await page.getByTestId('history').getByText('Kreis 1', { exact: true }).click();
  await page.getByTestId('prop-fit').selectOption('H7');
  await expect(page.getByTestId('fit-note')).toContainText('+0,015 / 0');

  await page.keyboard.press('Escape');
  await page.getByTestId('make-drawing').click();
  await expect(page.getByTestId('drawing-dialog')).toBeVisible({ timeout: 60_000 });
  // title block: number, general tolerance, surface and a change, saved with the model (undo works)
  await page.getByTestId('sheet-number').fill('LP-01');
  await page.getByTestId('sheet-number').press('Enter');
  await page.getByTestId('sheet-material').fill('S235JR');
  await page.getByTestId('sheet-material').press('Enter');
  await page.getByTestId('sheet-tolerance').selectOption('m');
  await page.getByTestId('sheet-ra').selectOption('3.2');
  await page.getByTestId('sheet-change').fill('Erstausgabe');
  await page.getByTestId('sheet-change-add').click();
  await expect(page.getByTestId('sheet-rev-0')).toContainText('Erstausgabe');
  const sheet = await page.evaluate(() => JSON.parse(localStorage.getItem('forma.autosave.v1') ?? '{}').sheet);
  expect(sheet).toMatchObject({ number: 'LP-01', material: 'S235JR', tolerance: 'm', ra: 3.2 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/82-drawing-holes.png' });
  const download = page.waitForEvent('download');
  await page.getByTestId('drawing-download').click();
  const svg = readFileSync(await (await download).path(), 'utf8');
  expect(svg).toContain('data-note="Ø8 H7 (+0,015/0)"');
  expect(svg).toContain('data-note="3× Ø8"');
  expect(svg).toContain('class="dimension running"');
  for (const v of ['LP-01', 'S235JR', 'ISO 2768-m', 'Ra 3,2', 'Erstausgabe']) expect(svg).toContain(v);

  // the same sheet as DXF (R12, layers, 8-bit text)
  const dxfDownload = page.waitForEvent('download');
  await page.getByTestId('drawing-dxf').click();
  const dd = await dxfDownload;
  expect(dd.suggestedFilename()).toMatch(/-zeichnung\.dxf$/);
  const dxf = readFileSync(await dd.path(), 'latin1');
  expect(dxf).toContain('AC1009');
  expect(dxf).toContain('%%c8 H7 (+0,015/0)');
  expect(dxf).toContain('LP-01');
  expect(dxf).toMatch(/\n8\nHIDDEN\n/);
});
