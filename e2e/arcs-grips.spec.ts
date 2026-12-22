import { expect, test } from '@playwright/test';

test('tangent arc in a polyline, drag a grip, quick menu', async ({ page }) => {
  test.setTimeout(90_000); // ~25 s alone, slower with 4 parallel workers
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
  const click = async (x: number, y: number) => {
    await page.mouse.move(x, y);
    await page.mouse.click(x, y);
  };

  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(600);

  // Line → Tab → tangent arc → Tab → line → close
  await page.keyboard.press('l');
  await click(cx - 220, cy - 100);
  await click(cx, cy - 100);
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('tool-arc')).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.move(cx + 100, cy);
  await page.screenshot({ path: 'test-results/20-arc-preview.png' });
  await click(cx, cy + 100);
  await page.keyboard.press('Tab');
  await click(cx - 220, cy + 100);
  await click(cx - 220 + 2, cy - 100 + 2);
  await expect(history).toContainText('Linienzug 1');

  // Pull it up
  await page.keyboard.press('p');
  await click(cx - 100, cy);
  await page.keyboard.type('1,5');
  await page.keyboard.press('Enter');
  await expect(history).toContainText('Hochziehen 1');

  // Select and drag a corner grip
  await page.keyboard.press('Escape');
  await click(cx - 100, cy);
  await expect(page.getByTestId('properties')).toBeVisible();
  const lengthBefore = await history.locator('li').first().locator('.history-summary').textContent();
  await page.mouse.move(cx - 220, cy - 100);
  await page.mouse.down();
  await page.mouse.move(cx - 260, cy - 140, { steps: 5 });
  await page.mouse.move(cx - 300, cy - 180, { steps: 5 });
  await page.screenshot({ path: 'test-results/21-grip-drag.png' });
  await page.mouse.up();
  await expect(history.locator('li').first().locator('.history-summary')).not.toHaveText(lengthBefore!);

  // Right-click on empty space opens the quick menu
  await page.keyboard.press('Escape');
  await page.mouse.click(cx + 350, cy + 200, { button: 'right' });
  await expect(page.getByTestId('context-menu').getByRole('menuitem').first()).toBeVisible();
  await page.screenshot({ path: 'test-results/22-context-menu.png' });
  await page.getByRole('menuitem', { name: /Kreis/ }).click();
  await expect(page.getByTestId('tool-circle')).toHaveAttribute('aria-pressed', 'true');

  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'test-results/23-rounded-solid.png' });
});
