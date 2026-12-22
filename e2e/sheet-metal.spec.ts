import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

// a Z bracket cross-section: 30 mm flange, 80 mm web, 30 mm flange, drawn as an open line
const model = {
  format: 'forma',
  version: 1,
  name: 'Halter',
  units: 'm',
  features: [{ id: 'l', type: 'polyline', name: 'Linie 1', points: [{ x: 0, y: 0.03 }, { x: 0, y: 0 }, { x: 0.08, y: 0 }, { x: 0.08, y: -0.03 }], closed: false }],
};

test('an open line becomes a bent sheet; the flat pattern downloads as DXF with bend lines', async ({ page }) => {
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

  await page.getByTestId('history').getByText('Linie 1', { exact: true }).click();
  await page.getByTestId('make-sheet').click();
  await expect(page.getByTestId('history').getByText('Blech 1', { exact: true })).toBeVisible();
  await expect(page.getByTestId('sheet-flat')).toContainText('2 Biegungen');
  const before = await page.getByTestId('sheet-flat').textContent();

  // thicker sheet: a different flat length, the body follows
  await page.getByTestId('sheet-thickness').fill('3');
  await page.getByTestId('sheet-thickness').press('Enter');
  await expect(page.getByTestId('sheet-flat')).not.toHaveText(before ?? '');
  const sheet = await page.evaluate(() => JSON.parse(localStorage.getItem('forma.autosave.v1') ?? '{}').features.find((f: { sheet?: unknown }) => f.sheet)?.sheet);
  expect(sheet).toMatchObject({ thickness: 0.003, radius: 0.002 });

  // own K-factor instead of DIN 6935
  await page.getByTestId('sheet-din').uncheck();
  await expect(page.getByTestId('sheet-k')).toBeVisible();

  await page.getByRole('button', { name: 'Iso', exact: true }).click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/90-sheet-metal.png' });

  const download = page.waitForEvent('download');
  await page.getByTestId('sheet-dxf').click();
  const d = await download;
  expect(d.suggestedFilename()).toMatch(/abwicklung\.dxf$/);
  const dxf = readFileSync(await d.path(), 'latin1');
  expect(dxf).toContain('\nBEND\n');
  expect(dxf).toContain('AUF 90');
  expect(dxf).toContain('AB 90');

  // undo removes the sheet again
  await page.keyboard.press('Escape');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Control+z');
  await expect(page.getByTestId('history').getByText('Blech 1', { exact: true })).toHaveCount(0);
});
