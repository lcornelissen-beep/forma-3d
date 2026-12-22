import { expect, test } from '@playwright/test';

test('spline tool draws a smooth curve, a circle is swept along it into a pipe', async ({ page }) => {
  test.setTimeout(150_000);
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
  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(600);

  // Spline through four points, finished with Esc
  await page.keyboard.press('s');
  await expect(page.getByTestId('tool-spline')).toHaveAttribute('aria-pressed', 'true');
  await click(cx - 300, cy + 100);
  await click(cx - 150, cy - 60);
  await click(cx, cy + 100);
  await click(cx + 150, cy - 60);
  await page.keyboard.press('Escape');
  await expect(history).toContainText('Spline 1');

  // Profile circle r = 15 cm
  await page.keyboard.press('c');
  await click(cx + 320, cy + 220);
  await page.mouse.move(cx + 340, cy + 220);
  await page.keyboard.type('0,15');
  await page.keyboard.press('Enter');
  await expect(history).toContainText('Kreis 1');
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');

  // lift the path 0,5 m, check the smooth option, then sweep
  await history.getByText('Spline 1').click();
  await expect(page.getByTestId('prop-smooth')).toBeChecked();
  const elev = page.getByTestId('prop-elevation');
  await elev.fill('0,5');
  await elev.press('Enter');
  await expect(elev).toHaveValue('0,50 m');
  await history.getByText('Kreis 1').click({ modifiers: ['Shift'] });
  await page.getByTestId('make-sweep').click();
  await expect(history).toContainText('Sweep 1');
  await page.getByTestId('material-open').click();
  await page.getByTestId('material-aluminium').click();
  await page.getByTestId('material-close').click();
  await page.waitForTimeout(300);
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await expect(history.locator('.has-error')).toHaveCount(0);
  await expect(canvas).toHaveAttribute('data-kernel-bodies', '1');

  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/99-spline-sweep.png' });
});
