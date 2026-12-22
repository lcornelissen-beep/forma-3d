import { expect, test } from '@playwright/test';

const model = {
  format: 'forma',
  version: 1,
  name: 'Baum',
  units: 'm',
  features: [
    { id: 'r1', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 0.2, h: 0.1 },
    { id: 'p1', type: 'pushpull', name: 'Hochziehen 1', target: 'r1', distance: 0.02 },
    { id: 'c1', type: 'circle', name: 'Kreis 1', cx: 0.4, cy: 0.05, r: 0.03 },
    { id: 'p2', type: 'pushpull', name: 'Hochziehen 2', target: 'c1', distance: 0.08 },
  ],
};

const size = (page: import('@playwright/test').Page) => page.evaluate(() => (window as any).__forma.modelSize() as number[]);

test('feature tree: rollback bar, suppress with children, reorder with dependency check', async ({ page }) => {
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
  const history = page.getByTestId('history');
  await expect.poll(() => size(page)).toEqual([expect.closeTo(0.43, 3), expect.closeTo(0.08, 3), expect.closeTo(0.1, 3)]);

  // rollback bar: keyboard up twice → only the plate is built, the cylinder rows are greyed
  const bar = page.getByTestId('rollback-bar');
  await bar.focus();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect.poll(() => size(page)).toEqual([expect.closeTo(0.2, 3), expect.closeTo(0.02, 3), expect.closeTo(0.1, 3)]);
  await expect(page.getByTestId('feature-3').locator('xpath=..')).toHaveClass(/rolled/);

  // a new sketch lands at the bar, above the rolled-back steps
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(600);
  await page.keyboard.press('c');
  const c = await page.evaluate(() => (window as any).__forma.project(0.1, 0.02, 0.05));
  await page.mouse.click(c.x, c.y);
  await page.keyboard.type('10');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(history).toContainText('Kreis 2');
  const order = await page.evaluate(() => (window as any).__forma.features().map((f: { name: string }) => f.name));
  expect(order.slice(0, 3)).toEqual(['Rechteck 1', 'Hochziehen 1', 'Kreis 2']);

  // drag the bar to the end again: everything is back
  await page.getByTestId('rollback-bar').focus();
  await page.keyboard.press('End');
  await expect.poll(() => size(page)).toEqual([expect.closeTo(0.43, 3), expect.closeTo(0.08, 3), expect.closeTo(0.1, 3)]);

  // suppress the plate's sketch: plate and the circle drawn on it switch off, the cylinder stays
  await page.getByTestId('feature-0').hover();
  await page.getByTestId('suppress-0').click();
  await expect(page.locator('.toast').last()).toContainText('unterdrückt');
  await expect(page.getByTestId('feature-1').locator('xpath=..')).toHaveClass(/child/);
  await expect.poll(() => size(page)).toEqual([expect.closeTo(0.06, 3), expect.closeTo(0.08, 3), expect.closeTo(0.06, 3)]);
  await page.getByTestId('suppress-0').click();
  await expect.poll(() => size(page)).toEqual([expect.closeTo(0.43, 3), expect.closeTo(0.08, 3), expect.closeTo(0.1, 3)]);

  // reorder: a push/pull cannot move above its sketch; the cylinder's sketch can move to the top
  await page.getByTestId('feature-1').focus();
  await page.keyboard.press('Alt+ArrowUp');
  await expect(page.locator('.toast').last()).toContainText('Geht nicht');
  await page.getByTestId('feature-3').dragTo(page.getByTestId('feature-0'));
  const order2 = await page.evaluate(() => (window as any).__forma.features().map((f: { name: string }) => f.name));
  expect(order2[0]).toBe('Kreis 1');

  // one undo step each: undo brings the old order back
  await page.keyboard.press('Control+z');
  const order3 = await page.evaluate(() => (window as any).__forma.features().map((f: { name: string }) => f.name));
  expect(order3[0]).toBe('Rechteck 1');
});
