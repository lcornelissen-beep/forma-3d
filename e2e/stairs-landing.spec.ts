import { expect, test } from '@playwright/test';

test('stairs with L and U landings and a spiral stair', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.unit.model', 'm');
    localStorage.setItem('forma.unit.arch', 'm');
  });
  await page.reload();
  const box = (await page.getByTestId('viewport-canvas').boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const history = page.getByTestId('history');
  const size = () => page.evaluate(() => (window as any).__forma.modelSize() as number[]);
  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(600);

  await page.keyboard.press('t');
  await page.mouse.move(cx - 100, cy);
  await page.mouse.click(cx - 100, cy);
  await expect(history).toContainText('Treppe 1');
  await expect(page.getByTestId('stair-shape-straight')).toHaveClass(/on/);
  const straight = await size();
  expect(straight[1]).toBeCloseTo(2.75, 1);

  // L with a landing: the stair gets wider (second flight turns 90°) and shorter
  await page.getByTestId('stair-shape-L').click();
  await expect(page.getByTestId('stair-shape-L')).toHaveClass(/on/);
  await expect(page.getByTestId('stair-turn-left')).toHaveClass(/on/);
  await expect.poll(async () => (await size())[0]).toBeLessThan(straight[0] - 1);
  const l = await size();
  expect(l[2]).toBeGreaterThan(2);
  await page.getByTestId('stair-turn-right').click();
  await expect(page.getByTestId('stair-turn-right')).toHaveClass(/on/);

  // U: two flights side by side, 2 × 1 m + gap wide
  await page.getByTestId('stair-shape-U').click();
  await expect.poll(async () => (await size())[2]).toBeCloseTo(2.1, 1);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/stair-u.png' });

  // spiral stair around a column, still climbing the whole storey
  await history.getByText('Treppe 1').click();
  await page.getByTestId('stair-shape-spiral').click();
  await expect(page.getByTestId('stair-shape-spiral')).toHaveClass(/on/);
  await expect.poll(async () => (await size())[1]).toBeCloseTo(2.75, 1);
  const sp = await size();
  expect(sp[0]).toBeLessThanOrEqual(2.21);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/stair-spiral.png' });

  // undo goes back through the shapes
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await size())[2]).toBeCloseTo(2.1, 1);
});
