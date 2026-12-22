import { expect, test } from '@playwright/test';
import fs from 'node:fs';

// a tray 200 × 60 × 40 mm with 2 mm walls, open at the top
const model = {
  format: 'forma',
  version: 1,
  name: 'Schale',
  units: 'm',
  features: [
    { id: 'r1', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 0.2, h: 0.06 },
    { id: 'p1', type: 'pushpull', name: 'Schale', target: 'r1', distance: 0.04, material: 'black' },
    { id: 's1', type: 'shell', name: 'Aushöhlen 1', target: 'p1', thickness: 0.002 },
  ],
};

test('3D print: fits the printer, closed, material, overhangs, 3MF for the slicer', async ({ page }) => {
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
  await page.getByRole('button', { name: 'Iso', exact: true }).click();

  await page.getByTestId('open-palette').click();
  await page.getByTestId('palette-input').fill('druckvorbereitung');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('print-panel')).toBeVisible();
  await expect(page.getByTestId('print-results')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('print-size')).toHaveText('200 × 60 × 40 mm');
  await expect(page.getByTestId('print-closed')).toHaveText('ja');
  // 200·60·40 − 196·56·38 = 62 912 mm³
  await expect(page.getByTestId('print-volume')).toHaveText('62,9 cm³');
  await expect(page.getByTestId('print-overhang')).toHaveText('0,0 cm²');
  await page.getByTestId('print-printer').selectOption('mk4');
  await expect(page.getByTestId('print-verdict')).toHaveText('Druckbar ohne Stützen');
  await expect(page.getByTestId('print-weight')).toContainText('g ·');
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/103-print.png' });
  // too long for a small printer
  await page.getByTestId('print-printer').selectOption('mini');
  await expect(page.getByTestId('print-verdict')).toHaveText('Zu groß für Prusa MINI');

  await page.getByTestId('print-show-overhang').click();
  await expect(page.locator('canvas').first()).toHaveAttribute('data-analysis', 'overhang');
  await expect(page.getByTestId('analysis-bar')).toContainText('braucht Stützen');

  const dl = page.waitForEvent('download', { timeout: 60_000 });
  await page.getByTestId('print-3mf').click();
  const file = await dl;
  expect(file.suggestedFilename()).toBe('Schale.3mf');
  const bytes = fs.readFileSync((await file.path())!);
  expect(bytes.readUInt32LE(0)).toBe(0x04034b50);
  const text = bytes.toString('utf8');
  expect(text).toContain('unit="millimeter"');
  expect(text).toContain('name="Schale"');
  expect(text).toContain('displaycolor="#2B2D31"');
});
