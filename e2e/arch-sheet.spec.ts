import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

test('architecture sheet: four elevations, section A-A with levels and a key plan', async ({ page }) => {
  test.setTimeout(180_000);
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
  await page.keyboard.press('g');
  await page.mouse.move(cx - 150, cy - 100);
  await page.mouse.click(cx - 150, cy - 100);
  await page.mouse.move(cx - 100, cy - 50);
  await page.keyboard.type('8;6');
  await page.keyboard.press('Enter');
  await expect(history).toContainText('Decke 1');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  await page.getByTestId('arch-sheet').click();
  const dialog = page.getByTestId('drawing-dialog');
  await expect(dialog).toBeVisible({ timeout: 90_000 });
  await expect(dialog).toContainText('Ansichten und Schnitt');
  await expect(page.getByTestId('drawing-scale')).toContainText('1:100');
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/arch-sheet.png' });

  const download = page.waitForEvent('download');
  await page.getByTestId('drawing-download').click();
  const d = await download;
  expect(d.suggestedFilename()).toMatch(/-ansichten-schnitt\.svg$/);
  const svg = readFileSync(await d.path(), 'utf8');
  for (const label of ['Ansicht Süd', 'Ansicht Ost', 'Ansicht Nord', 'Ansicht West', 'Schnitt A-A', 'Lageplan mit Schnittführung']) expect(svg).toContain(label);
  expect(svg).toContain('data-level="±0,00"');
  expect(svg).toContain('class="cut"');
  expect(svg).toContain('class="section-line"');
  await page.getByTestId('drawing-close').click();
  await expect(dialog).toHaveCount(0);
});
