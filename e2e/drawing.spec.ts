import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

test('technical drawing: A3 sheet with three views, iso, dimensions; save as SVG', async ({ page }) => {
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

  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(600);

  // Block 6 × 4 m, 1 m high
  await page.keyboard.press('r');
  await click(cx - 300, cy - 200);
  await page.mouse.move(cx - 250, cy - 150);
  await type('6;4');
  await page.keyboard.press('p');
  await click(cx - 250, cy - 150);
  await type('1');
  await expect(history).toContainText('Hochziehen 1');

  // Circle on the top face, pushed down 50 cm → hole
  await page.keyboard.press('c');
  await click(cx - 200, cy - 110);
  await page.mouse.move(cx - 180, cy - 110);
  await type('0,5');
  await expect(history).toContainText('Kreis 1');
  // the tool goes back to Select by itself; the new shape stays picked
  await expect(page.getByTestId('prop-elevation')).toHaveValue('1,00 m');
  await page.keyboard.press('p');
  await click(cx - 200, cy - 110);
  await type('-0,5');
  await expect(history).toContainText('Hochziehen 2');
  await expect(page.getByTestId('prop-distance')).toHaveValue('0,50 m'); // shown as depth
  await expect(canvas).toHaveAttribute('data-kernel-bodies', '1', { timeout: 60_000 });
  await expect(history.locator('.has-error')).toHaveCount(0);

  // Select the block and round its vertical edges
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  await history.getByText('Hochziehen 1').click();
  // fillet the vertical edges so the drawing shows arcs too
  await page.getByTestId('make-fillet').click();
  await expect(history).toContainText('Verrundung 1');
  await page.keyboard.press('Escape');

  await page.getByTestId('make-drawing').click();
  const dialog = page.getByTestId('drawing-dialog');
  await expect(dialog).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('drawing-scale')).toContainText('1:50');
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/99-drawing.png' });

  const download = page.waitForEvent('download');
  await page.getByTestId('drawing-download').click();
  const d = await download;
  expect(d.suggestedFilename()).toMatch(/-zeichnung\.svg$/);
  const svg = readFileSync(await d.path(), 'utf8');
  for (const v of ['front', 'top', 'left', 'iso']) expect(svg).toContain(`data-view="${v}"`);
  expect(svg).toContain('Vorderansicht');
  expect(svg).toContain('>6000<');
  expect(svg).toContain('>4000<');
  expect(svg).toContain('>1000<');
  expect(svg).toContain('stroke-dasharray');
  // front view as section A-A: hatched, with the section line in the top view and centerlines
  await page.getByTestId('drawing-section').click();
  await expect(page.getByTestId('drawing-section')).toHaveAttribute('aria-pressed', 'true', { timeout: 60_000 });
  const download2 = page.waitForEvent('download');
  await page.getByTestId('drawing-download').click();
  const svg2 = readFileSync(await (await download2).path(), 'utf8');
  expect(svg2).toContain('Schnitt A-A');
  expect(svg2).toContain('class="hatch"');
  expect(svg2).toContain('class="section-line"');
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/99-drawing-section.png' });
  await page.getByTestId('drawing-close').click();
  await expect(dialog).toHaveCount(0);
});
