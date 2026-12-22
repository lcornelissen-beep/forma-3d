import { expect, test } from '@playwright/test';

test('hollow a body, then copy it in a circle and mirror it', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.more', '1');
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
  const idle = async () => {
    await page.waitForTimeout(300);
    await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
    await expect(history.locator('.has-error')).toHaveCount(0);
  };

  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(600);
  await page.keyboard.press('r');
  await click(cx - 100, cy - 60);
  await page.mouse.move(cx - 50, cy - 10);
  await type('2;1,5');
  await page.keyboard.press('p');
  await click(cx - 80, cy - 40);
  await type('1');
  await expect(history).toContainText('Hochziehen 1');
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  await history.getByText('Hochziehen 1').click();

  // Shell with 10 cm walls
  await page.getByTestId('make-shell').click();
  await expect(history).toContainText('Wandstärke 1');
  await expect(page.getByTestId('prop-thickness')).toHaveValue('0,10 m');
  await expect(canvas).toHaveAttribute('data-kernel-bodies', '1', { timeout: 60_000 });
  await idle();

  // Circular pattern, 5 copies
  await history.getByText('Hochziehen 1').click();
  await page.getByTestId('make-circular').click();
  await expect(history).toContainText('Kreismuster 1');
  const count = page.getByTestId('prop-count');
  await count.fill('5');
  await count.press('Enter');
  await expect(history).toContainText('5×');
  await idle();
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.getByTestId('zoom-fit').click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/60-shell-circular.png' });

  // Switch the same step to a mirror, then a linear row
  await page.getByTestId('pattern-mirror').click();
  await expect(history).toContainText('Spiegelung 1');
  await idle();
  await page.getByTestId('pattern-linear').click();
  await expect(history).toContainText('Reihe 1');
  await idle();
  await page.getByTestId('zoom-fit').click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/61-shell-linear.png' });

  // Too thick a wall is reported, not a crash
  await history.getByText('Wandstärke 1').click();
  const th = page.getByTestId('prop-thickness');
  await th.fill('2');
  await th.press('Enter');
  await expect(history.locator('.has-error')).toHaveCount(1);
});
