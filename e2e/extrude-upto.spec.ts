import { expect, test } from '@playwright/test';

const model = {
  format: 'forma',
  version: 1,
  name: 'Bis Körper',
  units: 'm',
  features: [
    { id: 'pr', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 0.2, h: 0.2, elevation: 0.1 },
    { id: 'pp', type: 'pushpull', name: 'Platte', target: 'pr', distance: 0.02 },
    { id: 'c', type: 'circle', name: 'Kreis 1', cx: 0.1, cy: 0.1, r: 0.01 },
    { id: 'b', type: 'pushpull', name: 'Bolzen', target: 'c', distance: 0.03 },
  ],
};

test('extrude a boss up to the underside of a plate', async ({ page }) => {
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
  const history = page.getByTestId('history');
  await history.getByText('Bolzen').click();
  await page.getByTestId('prop-upto').selectOption('pp');
  await expect(history).toContainText('→ Platte');
  await expect(history.locator('.has-error')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.getByTestId('zoom-fit').click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/75-extrude-upto.png' });
  const top = await page.evaluate(() => (window as any).__forma.modelSize() as number[]);
  expect(top[1]).toBeCloseTo(0.12, 4);
});
