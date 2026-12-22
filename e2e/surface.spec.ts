import { expect, test } from '@playwright/test';

// two open lines 3 m long: an arc on the ground and a straight line 1,2 m higher and 2 m back
const model = {
  format: 'forma',
  version: 1,
  name: 'Schale',
  units: 'm',
  features: [
    { id: 'a', type: 'polyline', name: 'Traufe', points: [{ x: 0, y: 0 }, { x: 3, y: 0 }], bulges: [0.3], closed: false },
    { id: 'b', type: 'polyline', name: 'First', points: [{ x: 0, y: -2 }, { x: 3, y: -2 }], closed: false, elevation: 1.2 },
  ],
};

test('surface between two open lines, thickened into a curved shell', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
  }, model);
  await page.reload();
  await page.waitForTimeout(1200);
  const history = page.getByTestId('history');
  const size = () => page.evaluate(() => (window as any).__forma.modelSize() as number[]);

  await history.getByText('Traufe', { exact: true }).click();
  await history.getByText('First', { exact: true }).click({ modifiers: ['Shift'] });
  await page.getByTestId('make-surface').click();
  await expect(history).toContainText('Fläche 1');
  await expect(history.locator('.has-error')).toHaveCount(0);
  // 3 m wide, 2 m deep (the arc bulges back towards the upper line) plus the thickness, 1,2 m high
  await expect.poll(async () => (await size())[2], { timeout: 60_000 }).toBeGreaterThan(1.99);
  expect((await size())[2]).toBeLessThan(2.1);
  const s = await size();
  expect(s[0]).toBeGreaterThan(2.99);
  expect(s[1]).toBeGreaterThan(1.2);
  expect(s[1]).toBeLessThan(1.3);
  await expect(page.getByTestId('prop-surface-thickness')).toBeVisible();
  await page.getByTestId('prop-surface-thickness').fill('5');
  await page.getByTestId('prop-surface-thickness').press('Enter');
  await expect(history.locator('.has-error')).toHaveCount(0, { timeout: 60_000 });
  await page.getByRole('button', { name: 'Iso', exact: true }).click();
  await page.getByTestId('zoom-fit').click();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: 'test-results/105-surface.png' });
});
