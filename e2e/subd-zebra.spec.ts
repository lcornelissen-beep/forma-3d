import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

test('SubD: smooth a pulled box, sharp rims, zebra analysis, STL export of the smooth mesh', async ({ page }) => {
  test.setTimeout(120_000);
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
  const tris = () => page.evaluate(() => (window as any).__forma.triangles() as number);
  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(600);
  await page.keyboard.press('r');
  await click(cx - 100, cy - 80);
  await page.mouse.move(cx - 60, cy - 40);
  await type('2;2');
  await page.keyboard.press('Escape');
  await page.keyboard.press('p');
  await click(cx - 80, cy - 60);
  await type('1,5');
  await expect(history).toContainText('Hochziehen 1');
  await page.keyboard.press('Escape');
  const plain = await tris();
  expect(plain).toBeLessThan(20);

  await page.keyboard.press('v');
  await history.getByText('Hochziehen 1').click();
  await expect(page.getByTestId('subd-0')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('subd-3').click();
  await expect(page.getByTestId('subd-3')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('subd-crease')).toBeChecked();
  await expect.poll(tris).toBeGreaterThan(500);
  const smooth = await tris();
  await page.getByTestId('subd-4').click();
  await expect.poll(tris).toBeGreaterThan(smooth * 3);
  await page.getByTestId('subd-3').click();
  await page.getByTestId('subd-crease').uncheck();
  await page.getByTestId('subd-rings').fill('1');
  await page.getByTestId('subd-rings').press('Enter');
  // undo restores the previous step, the body stays smoothed
  await page.keyboard.press('Control+z');
  if (!(await page.getByTestId('subd-rings').isVisible())) await history.getByText('Hochziehen 1').click();
  await expect(page.getByTestId('subd-rings')).toHaveValue('0');
  await expect(page.getByTestId('subd-3')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.waitForTimeout(700);
  await page.screenshot({ path: 'test-results/99-subd.png' });

  // zebra analysis
  await page.getByTestId('zebra-toggle').click();
  await expect(canvas).toHaveAttribute('data-zebra', '');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/99-zebra.png' });
  await page.getByTestId('zebra-toggle').click();
  await expect(canvas).not.toHaveAttribute('data-zebra', '');

  // STL contains the smooth mesh
  const download = page.waitForEvent('download', { timeout: 30_000 });
  await page.keyboard.press('Control+k');
  await page.keyboard.type('stl');
  await page.keyboard.press('Enter');
  const d = await download;
  expect(d.suggestedFilename()).toMatch(/\.stl$/);
  const buf = readFileSync(await d.path());
  const triangles = buf.readUInt32LE(80);
  expect(triangles).toBeGreaterThan(500);
  expect(buf.length).toBe(84 + triangles * 50);
});
