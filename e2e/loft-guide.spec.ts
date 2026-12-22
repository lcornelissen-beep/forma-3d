import { expect, test } from '@playwright/test';

// two Ø40 circles 100 mm apart and a guide line on a vertical plane bulging out to r = 32
const model = {
  format: 'forma',
  version: 1,
  name: 'Vase',
  units: 'm',
  features: [
    { id: 'a', type: 'circle', name: 'Kreis 1', cx: 0, cy: 0, r: 0.02 },
    { id: 'b', type: 'circle', name: 'Kreis 2', cx: 0, cy: 0, r: 0.02, elevation: 0.1 },
    { id: 'g', type: 'polyline', name: 'Führung', points: [{ x: 0.02, y: 0 }, { x: 0.032, y: 0.04 }, { x: 0.026, y: 0.08 }, { x: 0.02, y: 0.1 }], closed: false, smooth: true, face: { origin: { x: 0, y: 0 }, u: { x: 1, y: 0 } } },
  ],
};

test('loft with a guide curve: a vase whose side follows the drawn line', async ({ page }) => {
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
  await history.getByText('Kreis 1', { exact: true }).click();
  await history.getByText('Kreis 2', { exact: true }).click({ modifiers: ['Shift'] });
  await history.getByText('Führung', { exact: true }).click({ modifiers: ['Shift'] });
  await page.getByTestId('make-loft').click();
  await expect(history.getByText('Ausformung 1', { exact: true })).toBeVisible();
  await expect(page.getByTestId('loft-guide')).toHaveValue('g');
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByTestId('fix-0')).toHaveCount(0);
  const size = await page.evaluate(() => (window as any).__forma.modelSize());
  // wider than the Ø40 profiles: the guide pushes the middle out
  expect(Math.max(size[0], size[2])).toBeGreaterThan(0.055);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Iso', exact: true }).click();
  await page.keyboard.press('f');
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/115-loft-guide.png' });

  // without the guide it is a plain cylinder again
  await history.getByText('Ausformung 1', { exact: true }).click();
  await page.getByTestId('loft-guide').selectOption('');
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  const plain = await page.evaluate(() => (window as any).__forma.modelSize());
  expect(Math.max(plain[0], plain[2])).toBeLessThan(0.05);
});
