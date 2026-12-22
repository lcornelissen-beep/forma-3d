import { expect, test } from '@playwright/test';

test('trim: click a piece between two crossing lines to cut it out', async ({ page }) => {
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
  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(600);

  const line = async (x1: number, y1: number, x2: number, y2: number) => {
    await page.keyboard.press('l');
    await page.mouse.move(x1, y1);
    await page.mouse.click(x1, y1);
    await page.mouse.move(x2, y2);
    await page.mouse.click(x2, y2);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
  };
  await line(cx - 250, cy, cx + 250, cy);
  await line(cx - 100, cy - 150, cx - 100, cy + 90);
  await line(cx + 100, cy - 150, cx + 100, cy + 150);
  await expect(history).toContainText('Linienzug 3');

  // snapping: hovering a crossing snaps to the intersection, a plain line point snaps "on line"
  await page.keyboard.press('l');
  await page.mouse.move(cx - 98, cy + 3);
  await expect(page.locator('.snap-chip')).toHaveText('Schnittpunkt');
  await page.mouse.move(cx + 37, cy + 3);
  await expect(page.locator('.snap-chip')).toHaveText('Auf Linie');
  await page.keyboard.press('Escape');
  await page.screenshot({ path: 'test-results/trim-before.png' });

  // trim the middle piece of the horizontal line: it splits into two lines
  await page.keyboard.press('x');
  await expect(page.locator('.hintbar')).toContainText(/Trimmen|abschneiden|Stück/i);
  await page.mouse.move(cx, cy);
  await page.mouse.click(cx, cy);
  await expect(history).toContainText('Linienzug 4');

  // trim the upper end of the left vertical line: it just gets shorter
  await page.mouse.move(cx - 100, cy - 100);
  await page.mouse.click(cx - 100, cy - 100);
  await expect(history).not.toContainText('Linienzug 5');

  // clicking empty space only explains the tool
  await page.mouse.move(cx + 300, cy - 250);
  await page.mouse.click(cx + 300, cy - 250);
  await expect(page.locator('.hintbar')).toBeVisible();
  await page.screenshot({ path: 'test-results/trim-after.png' });
  await page.keyboard.press('Escape');

  // undo brings the piece back
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await expect(history).not.toContainText('Linienzug 4');
});
