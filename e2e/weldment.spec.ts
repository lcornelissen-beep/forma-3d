import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

// a table frame: 1000 × 600 mm rectangle at 780 mm height, plus four legs drawn as one open line each
const model = {
  format: 'forma',
  version: 1,
  name: 'Tisch',
  units: 'm',
  features: [
    { id: 'l', type: 'polyline', name: 'Linie 1', points: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 0.6 }, { x: 0, y: 0.6 }], closed: true, elevation: 0.78 },
    // a portal drawn on a vertical plane (front view), 1000 wide and 800 high
    { id: 'p', type: 'polyline', name: 'Portal', points: [{ x: 1.4, y: 0 }, { x: 1.4, y: 0.8 }, { x: 2.4, y: 0.8 }, { x: 2.4, y: 0 }], closed: false, face: { origin: { x: 0, y: 0.3 }, u: { x: 1, y: 0 } } },
  ],
};

test('a line becomes a mitred steel frame with a cut list; section and joints can change', async ({ page }) => {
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
  await page.getByTestId('make-frame').click();
  await expect(page.getByTestId('history').getByText('Rahmen 1', { exact: true })).toBeVisible();
  // 1000 mm long pieces: square tube 50×50×3 (about 1/20 of the longest piece), mitred
  await expect(page.getByTestId('frame-section')).toHaveValue('shs-50x50x3');
  await expect(page.getByTestId('frame-cut-0')).toContainText('2×');
  await expect(page.getByTestId('frame-cut-0')).toContainText('1050,0');
  await expect(page.getByTestId('frame-cut-0')).toContainText('45° / 45°');

  // rectangular tube, butt joints: each piece gains the tube depth at one end and loses it at the other
  await page.getByTestId('frame-section').selectOption('rhs-60x40x3');
  await page.getByTestId('frame-corner-butt').click();
  await expect(page.getByTestId('frame-cut-0')).toContainText('0° / 0°');
  await expect(page.getByTestId('frame-total')).toContainText('Rechteckrohr 60×40×3');
  await page.getByTestId('frame-corner-miter').click();
  await expect(page.getByTestId('frame-cut-0')).toContainText('45° / 45°');

  await page.getByRole('button', { name: 'Iso', exact: true }).click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/91-weldment.png' });

  // the portal on the vertical plane: IPE 100, posts and beam mitred
  await page.keyboard.press('Escape');
  await page.getByTestId('history').getByText('Portal', { exact: true }).click();
  await page.getByTestId('make-frame').click();
  await page.getByTestId('frame-section').selectOption('ipe-100');
  await expect(page.getByTestId('frame-norm')).toContainText('EN 10365');
  await expect(page.getByTestId('frame-cutlist')).toContainText('45°');
  await page.keyboard.press('Escape');
  await page.getByTestId('history').getByText('Rahmen 1', { exact: true }).click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: 'test-results/92-weldment-steel.png' });
  await expect(page.getByTestId('history')).toContainText('IPE 100');
  await page.getByTestId('history').getByText('Rahmen 1', { exact: true }).click();

  const download = page.waitForEvent('download');
  await page.getByTestId('frame-csv').click();
  const d = await download;
  expect(d.suggestedFilename()).toMatch(/zuschnittsliste\.csv$/);
  const csv = readFileSync(await d.path(), 'utf8');
  expect(csv).toContain('Pos;Profil;Anzahl;Länge mm;Gehrung;kg/Stück;kg gesamt');
  expect(csv).toContain('Rechteckrohr 60×40×3;2;1040,0;45,0° / 45,0°');
  expect(csv).toContain('Rechteckrohr 60×40×3;2;640,0;45,0° / 45,0°');

  // the frame is a body of its own: no errors in the history
  await expect(page.getByTestId('history').locator('[data-error="true"], .error')).toHaveCount(0);
});
