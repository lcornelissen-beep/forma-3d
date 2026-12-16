import { expect, test } from '@playwright/test';

const model = {
  format: 'forma',
  version: 1,
  name: 'Kopien',
  units: 'm',
  features: [
    { id: 'r1', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 0.04, h: 0.02 },
    { id: 'a', type: 'pushpull', name: 'Block', target: 'r1', distance: 0.01 },
  ],
  parts: [{ id: 'p1', name: 'Block', bodies: ['a'] }],
};

test('part copies: same shape, own position, counted in the parts list and in the collision check', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.unit.model', 'mm');
    localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
  }, model);
  await page.reload();
  await page.waitForTimeout(1200);
  const size = () => page.evaluate(() => (window as any).__forma.modelSize() as number[]);
  const before = await size();

  await page.getByTestId('part-select-0').click();
  await page.getByTestId('part-copy-add').click();
  await page.getByTestId('part-copy-add').click();
  await expect(page.getByTestId('part-copies')).toContainText('Kopien (2)');
  const parts = await page.evaluate(() => (window as any).__forma.parts());
  expect(parts[0].copies).toHaveLength(2);
  // three blocks side by side: the model gets about three times as wide
  await expect.poll(async () => (await size())[0]).toBeGreaterThan(before[0] * 2.9);

  // the second copy turned by 90° about Z
  await page.getByTestId('part-copy-1-turn').click();
  await expect(page.getByTestId('part-copy-1')).toContainText('90°');

  // copy 1 moved back onto the original → the collision check finds it
  await page.getByTestId('part-copy-0-x').fill('0');
  await page.getByTestId('part-copy-0-x').press('Enter');
  await page.getByRole('button', { name: 'Iso', exact: true }).click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'test-results/80-part-copies.png' });
  await page.getByTestId('check-collisions').click();
  await expect(page.getByTestId('collision-0')).toContainText('Block ↔ Block (Kopie 1)', { timeout: 60_000 });

  // removing a copy
  await page.getByTestId('part-copy-remove-1').click();
  await expect(page.getByTestId('part-copies')).toContainText('Kopien (1)');
});
