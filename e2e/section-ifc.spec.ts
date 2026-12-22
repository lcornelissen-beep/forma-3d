import { expect, test } from '@playwright/test';
import fs from 'node:fs';

test('section plane through a house and IFC export', async ({ page }) => {
  test.setTimeout(150_000);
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
  await page.keyboard.press('w');
  await click(cx - 250, cy - 150);
  await page.mouse.move(cx - 150, cy - 150);
  await type('6');
  await page.mouse.move(cx + 245, cy);
  await type('4');
  await page.mouse.move(cx, cy + 180);
  await type('6');
  await click(cx - 250, cy - 150);
  await expect(history).toContainText('Wand 1');
  await page.keyboard.press('Escape');
  await page.keyboard.press('d');
  await click(cx - 200, cy - 150);
  await page.keyboard.press('n');
  await click(cx + 245, cy);
  await click(cx - 60, cy + 180);
  await expect(history).toContainText('Fenster 2');
  await page.keyboard.press('v');
  await page.keyboard.press('t');
  await click(cx - 190, cy + 120);
  await expect(history).toContainText('Treppe 1');
  await page.keyboard.press('v');
  await history.getByText('Wand 1').click();
  await page.getByTestId('wall-add-floor').click();
  await history.getByText('Wand 1').click();
  await page.getByTestId('wall-add-roof').click();
  await expect(history).toContainText('Dach 1');
  await page.waitForTimeout(300);
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await page.keyboard.press('Escape');

  // horizontal section 1 m above the floor
  await page.getByTestId('section-toggle').click();
  await page.getByTestId('section-enable').check();
  await expect(canvas).toHaveAttribute('data-section', 'y:1.00');
  await page.getByTestId('section-toggle').click();
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.waitForTimeout(800);
  await page.mouse.click(box.x + 150, box.y + box.height - 150);
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/99-section.png' });
  // vertical section north–south
  await page.getByTestId('section-toggle').click();
  await page.getByTestId('section-axis-z').click();
  await expect(canvas).toHaveAttribute('data-section', /^z:/);
  await page.getByTestId('section-enable').uncheck();
  await expect(canvas).toHaveAttribute('data-section', '');
  await page.getByTestId('section-toggle').click();

  // IFC export
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.getByTestId('export-ifc').click()]);
  expect(download.suggestedFilename()).toMatch(/\.ifc$/);
  const text = fs.readFileSync((await download.path())!, 'utf8');
  expect(text).toContain("FILE_SCHEMA(('IFC4'));");
  expect((text.match(/IFCWALL\(/g) ?? []).length).toBe(3);
  expect((text.match(/IFCWINDOW\(/g) ?? []).length).toBe(2);
  expect(text).toContain('IFCDOOR(');
  expect(text).toContain('IFCROOF(');
  expect(text).toContain('IFCSTAIR(');
  expect(text).toContain('IFCSLAB(');
});
