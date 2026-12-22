import { expect, test } from '@playwright/test';

const model = {
  format: 'forma',
  version: 1,
  name: 'Gedrehte Säule',
  units: 'm',
  features: [
    { id: 'pr', type: 'rect', name: 'Profil', x: 0.3, y: 0.3, w: 0.03, h: 0.03 },
    { id: 'pa', type: 'polyline', name: 'Pfad', points: [{ x: 0, y: 0 }, { x: 0.2, y: 0 }], closed: false },
    { id: 'sw', type: 'sweep', name: 'Säule', target: 'pr', path: 'pa' },
  ],
};

test('twist a sweep and let it taper', async ({ page }) => {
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
  const size = () => page.evaluate(() => (window as any).__forma.modelSize() as number[]);
  const history = page.getByTestId('history');
  await expect.poll(async () => (await size())[0], { timeout: 60_000 }).toBeCloseTo(0.2, 3);

  await history.getByText('Säule').click();
  await page.getByTestId('prop-twist').fill('180');
  await page.getByTestId('prop-twist').press('Enter');
  await page.getByTestId('prop-end-scale').fill('50');
  await page.getByTestId('prop-end-scale').press('Enter');
  await page.waitForTimeout(300);
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await expect(history.locator('.has-error')).toHaveCount(0);
  // still 200 mm long; turned square: at most its diagonal across
  await expect.poll(async () => (await size())[0], { timeout: 60_000 }).toBeCloseTo(0.2, 3);
  expect((await size())[1]).toBeLessThan(0.043);
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.getByTestId('zoom-fit').click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/73-sweep-twist.png' });
});
