import { expect, test } from '@playwright/test';

const model = {
  format: 'forma',
  version: 1,
  name: 'Rahmen mit Kehlnähten',
  units: 'm',
  features: [{ id: 'l', type: 'polyline', name: 'Linie 1', points: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 0.6 }, { x: 0, y: 0.6 }], closed: true, elevation: 0 }],
};

test('fillet welds at butt joints: seams as geometry and the seam length', async ({ page }) => {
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
  await expect(page.getByTestId('frame-weld-0')).toHaveClass(/on/);
  const tris0 = await page.evaluate(() => (window as any).__forma.triangles() as number);

  // a4 seams: switches to butt joints and shows the seam length
  await page.getByTestId('frame-weld-4').click();
  await expect(page.getByTestId('frame-corner-butt')).toHaveClass(/on/);
  await expect(page.getByTestId('frame-weld-length')).toContainText('Nahtlänge');
  await expect(page.getByTestId('frame-weld-length')).toContainText('a = 4 mm');
  await expect(page.getByTestId('frame-cut-0')).toContainText('0° / 0°');
  // the beads are real geometry: more triangles than the bare frame
  await expect.poll(() => page.evaluate(() => (window as any).__forma.triangles() as number)).toBeGreaterThan(tris0);
  await expect(page.getByTestId('history').locator('[data-error="true"], .error')).toHaveCount(0);

  // close look at an inner corner
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Iso', exact: true }).click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/weld-frame.png' });
  await page.evaluate(() => (window as any).__forma.lookAt([0.82, 0.12, 0.42], [0.975, 0, 0.575]));
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/weld-corner.png' });

  // off again: no seams
  await page.getByTestId('history').getByText('Rahmen 1', { exact: true }).click();
  await page.getByTestId('frame-weld-0').click();
  await expect(page.getByTestId('frame-weld-length')).toHaveCount(0);
});
