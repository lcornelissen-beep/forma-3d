import { expect, test } from '@playwright/test';

test('line tool closes a triangle, circle with typed radius, both pulled up', async ({ page }) => {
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

  // Triangle with the line tool, closed by clicking the start point
  await page.keyboard.press('l');
  const pts: [number, number][] = [[cx - 200, cy - 120], [cx + 100, cy - 120], [cx - 50, cy + 130]];
  for (const [x, y] of pts) {
    await page.mouse.move(x, y);
    await page.mouse.click(x, y);
  }
  await page.mouse.move(pts[0][0] + 3, pts[0][1] + 2);
  await expect(page.locator('.snap-chip')).toHaveText('Form schließen');
  await page.screenshot({ path: 'test-results/10-closing.png' });
  await page.mouse.click(pts[0][0] + 3, pts[0][1] + 2);
  await expect(history).toContainText('Linienzug 1');

  // Circle with typed radius
  await page.keyboard.press('c');
  await page.mouse.move(cx + 300, cy);
  await page.mouse.click(cx + 300, cy);
  await page.mouse.move(cx + 340, cy);
  await page.keyboard.type('1,5');
  await page.keyboard.press('Enter');
  await expect(history).toContainText('Kreis 1');
  await expect(history).toContainText('r 1,50 m');

  // Pull both up
  await page.keyboard.press('p');
  await page.mouse.move(cx - 50, cy - 40);
  await page.mouse.click(cx - 50, cy - 40);
  await page.keyboard.type('3');
  await page.keyboard.press('Enter');
  await expect(history).toContainText('3,00 m');

  // like SolidWorks, Hochziehen ends after one pull: pick it again for the second
  await page.keyboard.press('p');
  await page.mouse.move(cx + 300, cy + 10);
  await page.mouse.click(cx + 300, cy + 10);
  await page.keyboard.type('2');
  await page.keyboard.press('Enter');
  await expect(history).toContainText('Hochziehen 2');

  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'test-results/11-solids.png' });

  // Open polyline cannot be pulled: hint explains why
  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(600);
  await page.keyboard.press('l');
  await page.mouse.click(cx - 300, cy + 200);
  await page.mouse.move(cx - 150, cy + 220);
  await page.mouse.click(cx - 150, cy + 220);
  await page.keyboard.press('Escape');
  await expect(history).toContainText('Linienzug 2');
  await page.keyboard.press('p');
  await page.mouse.move(cx - 225, cy + 210);
  await page.mouse.click(cx - 225, cy + 210);
  await expect(page.locator('.hintbar')).toContainText('nicht geschlossen');
});
