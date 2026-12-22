import { expect, test } from '@playwright/test';

test('stack on a top face, offset a contour, edit a dimension in the model', async ({ page }) => {
  test.setTimeout(90_000); // ~25 s alone, slower with 4 parallel workers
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
  const box = (await page.getByTestId('viewport-canvas').boundingBox())!;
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

  // Ground floor 6 × 4 m, 3 m high
  await page.keyboard.press('r');
  await click(cx - 300, cy - 200);
  await page.mouse.move(cx - 250, cy - 150);
  await type('6;4');
  await page.keyboard.press('p');
  await click(cx - 250, cy - 150);
  await type('3');
  await expect(history).toContainText('Hochziehen 1');

  // Second rectangle drawn on the top face → elevation 3 m
  await page.keyboard.press('r');
  await click(cx - 220, cy - 120);
  await page.mouse.move(cx - 150, cy - 50);
  await type('2;2');
  await expect(history).toContainText('Rechteck 2');
  // the tool goes back to Select by itself; the new shape stays picked
  await expect(page.getByTestId('prop-elevation')).toHaveValue('3,00 m');

  await page.keyboard.press('p');
  await click(cx - 160, cy - 60);
  await type('2');
  await expect(history).toContainText('Hochziehen 2');

  // Offset the upper box outline inward by 20 cm
  await page.keyboard.press('o');
  await click(cx - 160, cy - 60);
  await expect(page.getByTestId('measure-box')).toBeVisible();
  await type('-20cm');
  await expect(history).toContainText('Rechteck 3');
  await expect(page.getByTestId('prop-elevation')).toHaveValue('5,00 m');

  // Select the ground floor and edit its width directly in the model
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await click(cx + 150, cy + 100);
  await page.getByTestId('dim-rect-w').click();
  await page.getByTestId('dim-input').fill('8');
  await page.getByTestId('dim-input').press('Enter');
  await expect(history.locator('li').first()).toContainText('8,00 m × 4,00 m');
  await page.screenshot({ path: 'test-results/30-dims-top.png' });

  await page.getByRole('button', { name: 'Iso' }).click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'test-results/31-stacked-iso.png' });
});
