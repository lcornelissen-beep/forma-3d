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

test('a selected part and its copy are dragged level with the left mouse', async ({ page }) => {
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
  const at = (x: number, y: number, z: number) => page.evaluate(([a, b, c]) => (window as any).__forma.project(a, b, c), [x, y, z]);
  const parts = () => page.evaluate(() => (window as any).__forma.parts());

  // select the block, then drag it 50 mm along X
  const p0 = await at(0.02, 0.01, 0.01);
  await page.mouse.click(p0.x, p0.y);
  await expect.poll(async () => page.evaluate(() => (window as any).__forma.selection())).toEqual(['a']);
  const p1 = await at(0.07, 0.01, 0.01);
  await page.mouse.move(p0.x, p0.y);
  await page.mouse.down();
  await page.mouse.move((p0.x + p1.x) / 2, (p0.y + p1.y) / 2, { steps: 4 });
  await expect(page.getByTestId('measure-box')).toBeVisible();
  await page.mouse.move(p1.x, p1.y, { steps: 4 });
  await page.mouse.up();
  const moved = (await parts())[0].move;
  expect(moved[0]).toBeGreaterThan(0.045);
  expect(moved[0]).toBeLessThan(0.055);
  expect(moved[1]).toBe(0);
  expect(Math.abs(moved[2])).toBeLessThan(0.003);

  // a copy is dragged on its own; the original stays
  await page.getByTestId('part-select-0').click();
  await page.getByTestId('part-copy-add').click();
  const c = (await parts())[0].copies[0].move;
  // whole model in view
  await page.getByRole('button', { name: 'Iso', exact: true }).click();
  await page.waitForTimeout(800);
  await page.keyboard.press('Escape');
  await page.getByTestId('part-select-0').click();
  const q0 = await at(0.02 + c[0], 0.01, 0.01 + c[2]);
  const q1 = await at(0.02 + c[0], 0.01, 0.05 + c[2]);
  await page.mouse.move(q0.x, q0.y);
  await page.mouse.down();
  await page.mouse.move(q1.x, q1.y, { steps: 6 });
  await page.mouse.up();
  const after = await parts();
  expect(after[0].move).toEqual(moved);
  expect(after[0].copies[0].move[2]).toBeGreaterThan(0.035);
  await page.screenshot({ path: 'test-results/81-part-drag.png' });
  // one undo step puts the copy back
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await parts())[0].copies[0].move[2]).toBeLessThan(0.001);
});
