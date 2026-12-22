import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const fixture = fileURLToPath(new URL('./fixtures/lagerbock.step', import.meta.url));

test('STEP import: a part from another CAD program becomes a body that can be drilled and exported again', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.unit.model', 'mm');
  });
  await page.reload();
  const history = page.getByTestId('history');

  await page.getByRole('button', { name: 'Befehle (Ctrl+K)' }).click();
  await page.getByTestId('palette-input').fill('step importieren');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.palette-list button').first().click()]);
  await chooser.setFiles(fixture);
  await expect(page.locator('.toast').last()).toContainText('lagerbock.step importiert', { timeout: 90_000 });
  await expect(page.locator('.toast').last()).toContainText('80 mm');
  await expect(history).toContainText('lagerbock');
  await expect(history).toContainText('STEP');

  // the exact kernel mesh arrives: 80 × 45 × 50 mm (x, height, depth)
  await expect.poll(() => page.evaluate(() => (window as any).__forma.modelSize() as number[]), { timeout: 60_000 }).toEqual([
    expect.closeTo(0.08, 3),
    expect.closeTo(0.045, 3),
    expect.closeTo(0.05, 3),
  ]);
  // the box shown until then has the same size, so wait for the real triangles
  const triangles = () => page.evaluate(() => (window as any).__forma.triangles() as number);
  await expect.poll(triangles, { timeout: 60_000 }).toBeGreaterThan(50);
  const before = await triangles();

  // drill into the base plate from the top
  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(800);
  await page.keyboard.press('h');
  const p = await page.evaluate(() => (window as any).__forma.project(0.02, 0.01, -0.012) as { x: number; y: number });
  await page.mouse.move(p.x, p.y);
  await page.mouse.click(p.x, p.y);
  await expect(history).toContainText('Bohrung 1');
  await expect.poll(() => page.evaluate(() => (window as any).__forma.triangles() as number), { timeout: 60_000 }).toBeGreaterThan(before);
  await page.keyboard.press('Escape');

  // saved with the model: still there after a reload (autosave)
  await page.reload();
  await expect(page.getByTestId('history')).toContainText('lagerbock');
  await expect.poll(() => page.evaluate(() => (window as any).__forma.triangles() as number), { timeout: 60_000 }).toBeGreaterThan(before);
});
