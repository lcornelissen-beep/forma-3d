import { expect, test, type Page } from '@playwright/test';

const size = (page: Page) => page.evaluate(() => (window as any).__forma.modelSize() as number[]);

test('sketch plane: pick Vorne or Rechts like in SolidWorks, draw on it and extrude', async ({ page }) => {
  test.setTimeout(120_000);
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
  const quick = page.getByTestId('quick-panel');

  // the plane bar shows up with a drawing tool; "Vorne" turns the camera to the front plane
  await page.keyboard.press('r');
  await expect(page.getByTestId('plane-bar')).toBeVisible();
  await expect(page.getByTestId('plane-auto')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('plane-front').click();
  await expect(page.getByTestId('plane-front')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(900);
  await page.mouse.move(cx, cy);
  await page.mouse.click(cx, cy);
  await page.mouse.move(cx + 60, cy - 60);
  await page.keyboard.type('2;1');
  await page.keyboard.press('Enter');
  await expect(quick).toContainText('Wie hoch?');
  await page.screenshot({ path: 'test-results/sketch-plane-front.png' });
  await page.keyboard.type('0.5');
  await page.keyboard.press('Enter');
  await expect(history).toContainText('Hochziehen 1');
  // drawn upright on the front plane: 2 m wide, 1 m high, 0.5 m deep (towards the viewer)
  await expect.poll(async () => (await size(page)).map((v) => Math.round(v * 100) / 100)).toEqual([2, 1, 0.5]);

  // "Rechts": the next sketch stands on the right plane (along -z)
  await page.keyboard.press('Escape');
  await page.keyboard.press('c');
  await page.getByTestId('plane-right').click();
  await page.waitForTimeout(900);
  await page.mouse.move(cx, cy - 150);
  await page.mouse.click(cx, cy - 150);
  await page.mouse.move(cx + 40, cy - 150);
  await page.keyboard.type('0.25');
  await page.keyboard.press('Enter');
  await expect(quick).toContainText('Wie hoch?');
  await page.keyboard.type('3');
  await page.keyboard.press('Enter');
  await expect(history).toContainText('Hochziehen 2');
  // the cylinder runs along x: total width grows to 3 m (x 0..3)
  await expect.poll(async () => Math.round((await size(page))[0] * 100) / 100).toBe(3);

  // back to automatic: the bar remembers the choice per session
  await page.keyboard.press('Escape');
  await page.keyboard.press('l');
  await page.getByTestId('plane-auto').click();
  await expect(page.getByTestId('plane-auto')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  await expect(page.getByTestId('plane-bar')).toHaveCount(0);
});
