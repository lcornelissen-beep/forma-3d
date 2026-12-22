import { expect, test, type Page } from '@playwright/test';

const part = {
  format: 'forma', version: 1, name: 'Halter', units: 'm',
  features: [
    { id: 'r1', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 0.12, h: 0.06 },
    { id: 'p1', type: 'pushpull', name: 'Grundplatte', target: 'r1', distance: 0.015 },
  ],
};

async function open(page: Page) {
  await page.goto('/');
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.unit.model', 'mm');
    localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
  }, part);
  await page.reload();
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
}

/** Every visible button of the top bar lies inside the window, and none covers another. */
async function topbarFits(page: Page, width: number) {
  const boxes = await page.locator('.topbar button:visible').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ l: r.left, r: r.right, t: r.top, b: r.bottom })));
  expect(boxes.length).toBeGreaterThan(8);
  for (const b of boxes) expect(b.r).toBeLessThanOrEqual(width);
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const [a, c] = [boxes[i], boxes[j]];
    const overlap = Math.min(a.r, c.r) - Math.max(a.l, c.l) > 1 && Math.min(a.b, c.b) - Math.max(a.t, c.t) > 1;
    expect(overlap, `top bar buttons ${i} and ${j} overlap`).toBe(false);
  }
}

test.describe('tablet portrait', () => {
  test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true });
  test('finger use: touch hints, no key letters, the top bar fits and the axis cube keeps clear of the toolbar', async ({ page }) => {
    test.setTimeout(120_000);
    await open(page);
    await page.touchscreen.tap(410, 900);
    await expect(page.locator('html')).toHaveAttribute('data-input', 'touch');
    await expect(page.getByTestId('nav-hint')).toContainText('ein Finger');
    await expect(page.locator('.tool kbd').first()).toBeHidden();
    await topbarFits(page, 820);
    const cube = (await page.getByTestId('gizmo').boundingBox())!;
    const bar = (await page.locator('nav.toolbar').boundingBox())!;
    expect(cube.y + cube.height).toBeLessThanOrEqual(bar.y);
    // tools get a finger-sized height
    const tool = (await page.getByTestId('tool-rect').boundingBox())!;
    expect(tool.height).toBeGreaterThanOrEqual(44);
    // a mouse click switches back to the mouse hints
    await page.mouse.click(410, 900);
    await expect(page.locator('html')).toHaveAttribute('data-input', 'mouse');
    await expect(page.getByTestId('nav-hint')).toContainText('Maus');
  });
});

test.describe('tablet landscape', () => {
  test.use({ viewport: { width: 1180, height: 820 }, hasTouch: true });
  test('the status line says tap instead of click; the top bar fits with finger-sized buttons', async ({ page }) => {
    test.setTimeout(120_000);
    await open(page);
    await page.touchscreen.tap(590, 700);
    await expect(page.locator('.hintbar')).toContainText('Tippen wählt');
    await page.getByTestId('tool-rect').tap();
    await expect(page.locator('.hintbar')).toContainText('tippen');
    await expect(page.locator('.hintbar')).not.toContainText('klicken');
    const icon = (await page.getByTestId('zoom-fit').boundingBox())!;
    expect(icon.width).toBeGreaterThanOrEqual(38);
    await topbarFits(page, 1180);
    await page.screenshot({ path: 'test-results/136-tablet.png' });
  });
});
