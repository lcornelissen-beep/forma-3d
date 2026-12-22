import { expect, test } from '@playwright/test';

test('variables drive linked dimensions', async ({ page }) => {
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
  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(600);

  await page.keyboard.press('r');
  await page.mouse.move(cx - 200, cy - 100);
  await page.mouse.click(cx - 200, cy - 100);
  await page.mouse.move(cx - 150, cy - 50);
  await page.keyboard.type('3;2');
  await page.keyboard.press('Enter');
  await expect(history).toContainText('Rechteck 1');

  // Variable breite = 4 m
  await page.getByTestId('var-add').click();
  const name = page.getByTestId('var-name-0');
  await name.fill('breite');
  await name.press('Enter');
  const expr = page.getByTestId('var-expr-0');
  await expr.fill('4');
  await expr.press('Enter');
  await expect(page.getByTestId('var-value-0')).toHaveText('4,00 m');

  // Width = breite/2, depth = breite - 50 cm
  await history.getByText('Rechteck 1').click();
  const w = page.getByTestId('prop-w');
  await w.fill('breite/2');
  await w.press('Enter');
  await expect(w).toHaveValue('2,00 m');
  await expect(page.getByTestId('prop-w-formula')).toHaveText('ƒ breite/2');
  const h = page.getByTestId('prop-h');
  await h.fill('breite - 50cm');
  await h.press('Enter');
  await expect(h).toHaveValue('3,50 m');

  // Change the variable → both follow
  await expr.fill('6');
  await expr.press('Enter');
  await expect(w).toHaveValue('3,00 m');
  await expect(h).toHaveValue('5,50 m');
  await expect(history).toContainText('3,00 m × 5,50 m');
  await page.screenshot({ path: 'test-results/50-variables.png' });

  // Unknown names are rejected with a message, nothing changes
  await w.fill('tiefe');
  await w.press('Enter');
  await expect(page.locator('.field-error')).toBeVisible();
  await w.press('Escape');
  await expect(history).toContainText('3,00 m × 5,50 m');
});
