import { expect, test, type Page } from '@playwright/test';

async function fresh(page: Page) {
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.lang', 'de');
  });
  await page.reload();
  await expect(page.getByTestId('start-card')).toBeVisible();
}

test('start card opens a ready model, undo brings the empty part back', async ({ page }) => {
  await fresh(page);
  await page.getByTestId('start-example-bearing').click();
  await expect(page.locator('.history-item').first()).toBeVisible();
  await expect(page.locator('.docname')).toHaveValue('Lagerbock');
  await expect(page.getByTestId('start-card')).toHaveCount(0);
  await page.getByTestId('undo').click();
  await expect(page.getByTestId('start-card')).toBeVisible();
});

test('typing right after Ctrl+K finds the box by an everyday word', async ({ page }) => {
  await fresh(page);
  await page.keyboard.press('Control+k');
  await page.keyboard.type('kiste');
  await expect(page.getByTestId('palette-input')).toHaveValue('kiste');
  await page.keyboard.press('Enter');
  await expect(page.locator('.history-name', { hasText: 'Quader 1' })).toBeVisible();
});

test('first steps: the tutorial follows what the app really asks', async ({ page }) => {
  await fresh(page);
  await page.getByTestId('start-tutorial').click();
  await page.keyboard.press('r');
  await page.mouse.click(760, 420);
  await page.keyboard.type('100;60');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('tutorial')).toContainText('Schritt 3');
  await page.keyboard.type('50');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('tutorial')).toContainText('Schritt 4');
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('everything stays inside the screen and the model stays visible', async ({ page }) => {
    await fresh(page);
    await page.getByTestId('start-example-bearing').tap();
    await expect(page.getByTestId('select-bar')).toBeVisible();
    // the panel is closed, the model has the screen
    await expect(page.getByTestId('history')).toHaveCount(0);
    for (const sel of ['.topbar', '.toolbar', '[data-testid="select-bar"]', '.gizmo']) {
      const b = (await page.locator(sel).boundingBox())!;
      expect(b.x, sel).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width, sel).toBeLessThanOrEqual(390);
    }
    // no two buttons of the top bar overlap
    const xs = await page.locator('.topbar button:visible').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.left, r.right]));
    for (let i = 1; i < xs.length; i++) expect(xs[i][0]).toBeGreaterThanOrEqual(xs[i - 1][1] - 0.5);
    await page.getByTestId('toggle-panels').tap();
    await expect(page.getByTestId('history')).toBeVisible();
  });
});
