import { expect, test } from '@playwright/test';

const model = {
  format: 'forma',
  version: 1,
  name: 'Teilen',
  units: 'm',
  features: [
    { id: 'r1', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 0.08, h: 0.04 },
    { id: 'p1', type: 'pushpull', name: 'Block', target: 'r1', distance: 0.04 },
  ],
};

test('split a body, keep one side, and give a fillet a variable radius', async ({ page }) => {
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
  const size = () => page.evaluate(() => (window as any).__forma.modelSize() as number[]);
  const history = page.getByTestId('history');

  await history.getByText('Block').click();
  await page.getByTestId('make-split').click();
  await expect(history).toContainText('Teilung 1');
  await expect(history.locator('.has-error')).toHaveCount(0);
  // both halves, the upper one lifted by a quarter of the height (10 mm)
  await expect.poll(async () => (await size())[1], { timeout: 60_000 }).toBeCloseTo(0.05, 4);
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.getByTestId('zoom-fit').click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/71-split-both.png' });

  await page.getByTestId('keep-below').click();
  await expect.poll(async () => (await size())[1], { timeout: 60_000 }).toBeCloseTo(0.02, 4);
  await page.getByTestId('split-x').click();
  await page.getByTestId('prop-split-offset').fill('20');
  await page.getByTestId('prop-split-offset').press('Enter');
  await expect.poll(async () => (await size())[0], { timeout: 60_000 }).toBeCloseTo(0.02, 4);
  // a plane outside the body is reported, not a crash
  await page.getByTestId('prop-split-offset').fill('200');
  await page.getByTestId('prop-split-offset').press('Enter');
  await expect(history.locator('.has-error')).toHaveCount(1, { timeout: 60_000 });
  // one-click fix: the plane goes back into the middle of the body
  await expect(history.locator('.fix-btn')).toHaveText('Ebene in die Körpermitte legen');
  await page.screenshot({ path: 'test-results/72-fix-button.png' });
  await history.locator('.fix-btn').click();
  await expect(history.locator('.has-error')).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByTestId('prop-split-offset')).toHaveValue('40 mm');

  // variable fillet on the block
  await history.getByText('Block').click();
  await page.getByTestId('make-fillet').click();
  await expect(history).toContainText('Verrundung');
  await page.getByTestId('prop-variable').check();
  await expect(page.getByTestId('prop-radius2')).toBeVisible();
  await expect(history.locator('.has-error')).toHaveCount(0, { timeout: 60_000 });
});
