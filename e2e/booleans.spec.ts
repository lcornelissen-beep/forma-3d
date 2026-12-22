import { expect, test } from '@playwright/test';

test('combine two bodies: subtract, then switch to union and intersect', async ({ page }) => {
  test.setTimeout(120_000);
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
  const canvas = page.getByTestId('viewport-canvas');
  const box = (await canvas.boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const history = page.getByTestId('history');
  const click = async (x: number, y: number) => {
    await page.mouse.move(x, y);
    await page.mouse.click(x, y);
  };
  const type = async (v: string) => {
    await page.keyboard.type(v);
    await page.keyboard.press('Enter');
  };

  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(600);

  // Two overlapping rectangles on the ground
  await page.keyboard.press('r');
  await click(cx - 300, cy - 200);
  await page.mouse.move(cx - 250, cy - 150);
  await type('6;4');
  await page.keyboard.press('r');
  await click(cx - 200, cy - 110);
  await page.mouse.move(cx - 150, cy - 60);
  await type('6;4');
  await expect(history).toContainText('Rechteck 2');
  await page.keyboard.press('Escape');

  // Pull both up: 2 m and 3 m
  await page.keyboard.press('p');
  await click(cx - 250, cy - 160);
  await type('2');
  await expect(history).toContainText('Hochziehen 1');
  await page.keyboard.press('Escape');
  await page.keyboard.press('p');
  await click(cx + 240, cy + 180);
  await type('3');
  await expect(history).toContainText('Hochziehen 2');

  // Select both bodies (Shift+click) and subtract the second from the first
  await page.keyboard.press('v');
  await history.getByText('Hochziehen 1').click();
  await history.getByText('Hochziehen 2').click({ modifiers: ['Shift'] });
  await page.getByTestId('combine-subtract').click();
  await expect(history).toContainText('Abzug 1');
  await expect(canvas).toHaveAttribute('data-kernel-bodies', '1', { timeout: 60_000 });
  await expect(history.locator('.has-error')).toHaveCount(0);
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/40-subtract.png' });

  // The operation can be changed later
  await page.getByTestId('op-union').click();
  await expect(history).toContainText('Vereinigung 1');
  await page.waitForTimeout(300);
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.waitForTimeout(800);
  await page.getByRole('button', { name: 'Vorne' }).click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/41-union-front.png' });
  await page.getByTestId('op-intersect').click();
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await expect(history.locator('.has-error')).toHaveCount(0);

  // Undo back to two separate bodies
  await page.getByTestId('undo').click();
  await page.getByTestId('undo').click();
  await page.getByTestId('undo').click();
  await expect(history).not.toContainText('Abzug 1');
});
