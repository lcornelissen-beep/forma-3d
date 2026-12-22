import { expect, test } from '@playwright/test';
import fs from 'node:fs';

test('rounded corners, layers and DXF export/import', async ({ page }) => {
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
  const box = (await page.getByTestId('viewport-canvas').boundingBox())!;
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

  // Rectangle with 50 cm corner radius, pulled up
  await page.keyboard.press('r');
  await click(cx - 250, cy - 150);
  await page.mouse.move(cx - 200, cy - 100);
  await type('4;3');
  // the tool goes back to Select by itself; the new shape stays picked
  const corner = page.getByTestId('prop-corner');
  await corner.fill('50cm');
  await corner.press('Enter');
  await expect(corner).toHaveValue('0,50 m');
  await expect(history).toContainText('4,00 m × 3,00 m');
  await page.getByTestId('tool-pushpull').click();
  await expect(page.getByTestId('tool-pushpull')).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.move(cx - 210, cy - 110);
  await page.waitForTimeout(300);
  await click(cx - 200, cy - 100);
  await type('1');
  await expect(history).toContainText('Hochziehen 1');
  await page.keyboard.press('Escape');

  // New layer "Möbel" becomes active; a circle drawn now lands on it
  await page.getByTestId('layer-add').click();
  const lname = page.getByTestId('layer-name-1');
  await lname.fill('Möbel');
  await lname.press('Enter');
  await expect(page.getByTestId('layer-active-1')).toBeChecked();
  await page.keyboard.press('c');
  await click(cx + 200, cy + 100);
  await page.mouse.move(cx + 230, cy + 100);
  await type('0,8');
  await expect(history).toContainText('Kreis 1');
  await expect(page.getByTestId('prop-layer')).toHaveValue(/layer_/);
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/70-corners-layers.png' });

  // Hide the layer: the circle can no longer be clicked in the model
  await page.getByTestId('layer-visible-1').click();
  await expect(page.getByTestId('properties')).toHaveCount(0);
  await page.getByTestId('layer-visible-1').click();

  // DXF export via the palette, then import the file again
  await page.getByTestId('open-palette').click();
  await page.getByTestId('palette-input').fill('dxf export');
  const dl = page.waitForEvent('download');
  await page.keyboard.press('Enter');
  const file = await dl;
  expect(file.suggestedFilename()).toBe('Unbenannt.dxf');
  const text = fs.readFileSync((await file.path())!, 'utf8');
  expect(text).toContain('POLYLINE');
  expect(text).toContain('CIRCLE');

  const chooser = page.waitForEvent('filechooser', { timeout: 10_000 });
  await page.getByRole('button', { name: /Datei öffnen/ }).click();
  await (await chooser).setFiles({ name: 'plan.dxf', mimeType: 'image/vnd.dxf', buffer: Buffer.from(text) });
  await expect(history).toContainText('Linienzug 1');
  await expect(history).toContainText('Kreis 2');
});
