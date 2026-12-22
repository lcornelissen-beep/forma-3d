import { expect, test } from '@playwright/test';

test('free-form: revolve a sketch into a cup, loft a square into a circle', async ({ page }) => {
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
  const type = async (v: string) => {
    await page.keyboard.type(v);
    await page.keyboard.press('Enter');
  };
  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(600);

  // half silhouette 1 × 1,5 m → revolved around its left edge, then hollowed into a cup
  await page.keyboard.press('r');
  await click(cx - 300, cy - 150);
  await page.mouse.move(cx - 250, cy - 100);
  await type('1;1,5');
  await expect(history).toContainText('Rechteck 1');
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  await history.getByText('Rechteck 1').click();
  await page.getByTestId('make-revolve').click();
  await expect(history).toContainText('Drehkörper 1');
  await expect(history.locator('li', { hasText: 'Drehkörper 1' })).toContainText('360°');
  await expect(canvas).toHaveAttribute('data-kernel-bodies', '1', { timeout: 60_000 });
  const angle = page.getByTestId('prop-angle');
  await angle.fill('270');
  await angle.press('Enter');
  await expect(history.locator('li', { hasText: 'Drehkörper 1' })).toContainText('270°');
  await angle.fill('360');
  await angle.press('Enter');
  await page.getByTestId('material-open').click();
  await page.getByTestId('material-steel').click();
  await page.getByTestId('material-close').click();
  await page.getByTestId('make-shell').click();
  await expect(history).toContainText('Wandstärke');

  // square on the ground, circle 2 m up → loft
  await page.keyboard.press('Escape');
  await page.keyboard.press('r');
  await click(cx + 60, cy - 60);
  await page.mouse.move(cx + 100, cy - 20);
  await type('2;2');
  await expect(history).toContainText('Rechteck 2');
  await page.keyboard.press('c');
  await click(cx + 142, cy + 23);
  await page.mouse.move(cx + 172, cy + 23);
  await type('0,6');
  await expect(history).toContainText('Kreis 1');
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  await history.getByText('Kreis 1').click();
  const elev = page.getByTestId('prop-elevation');
  await elev.fill('2');
  await elev.press('Enter');
  await expect(elev).toHaveValue('2,00 m');
  await history.getByText('Rechteck 2').click({ modifiers: ['Shift'] });
  await page.getByTestId('make-loft').click();
  await expect(history).toContainText('Ausformung 1');
  await expect(history.locator('li', { hasText: 'Ausformung 1' })).toContainText('2,00 m');
  await page.getByTestId('material-open').click();
  await page.getByTestId('material-oak').click();
  await page.getByTestId('material-close').click();

  await page.waitForTimeout(300);
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await expect(history.locator('.has-error')).toHaveCount(0);
  await expect(canvas).toHaveAttribute('data-kernel-bodies', '2');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/99-freeform.png' });
});
