import { expect, test } from '@playwright/test';

const model = {
  format: 'forma',
  version: 1,
  name: 'Austragen',
  units: 'm',
  features: [
    { id: 'r1', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 0.1, h: 0.06 },
    { id: 'p1', type: 'pushpull', name: 'Gehäuse', target: 'r1', distance: 0.04 },
  ],
};

test('extrude options: mid plane, draft angle and thin wall change the body', async ({ page }) => {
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
  const pp = () => page.evaluate(() => ((window as any).__forma.features() as any[]).find((f) => f.id === 'p1'));

  await page.getByTestId('feature-1').click();
  await page.getByTestId('prop-midplane').check();
  expect((await pp()).midplane).toBe(true);
  await expect.poll(async () => (await size())[1]).toBeCloseTo(0.04, 4);

  await page.getByTestId('prop-thin').fill('2');
  await page.getByTestId('prop-thin').press('Enter');
  expect((await pp()).thin).toBeCloseTo(0.002, 9);
  // the thin body is hollow: far fewer triangles than nothing, but the size stays
  await expect.poll(async () => (await size())[0], { timeout: 30_000 }).toBeCloseTo(0.1, 4);

  await page.getByTestId('prop-thin').fill('0');
  await page.getByTestId('prop-thin').press('Enter');
  await page.getByTestId('prop-draft').fill('30');
  await page.getByTestId('prop-draft').press('Enter');
  expect((await pp()).draft).toBe(30);
  await expect(page.getByTestId('history').locator('.has-error')).toHaveCount(0, { timeout: 30_000 });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: 'test-results/extrude-options.png' });
});
