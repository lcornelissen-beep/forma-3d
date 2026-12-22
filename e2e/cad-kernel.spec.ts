import { expect, test } from '@playwright/test';

test('cut a hole, round the edges and export STEP/STL with the CAD kernel', async ({ page }) => {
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
  await page.getByTestId('make-fillet').click();
  await expect(history).toContainText('Verrundung 1');
  const radius = page.getByTestId('prop-radius');
  await radius.fill('0,2');
  await radius.press('Enter');
  await expect(history).toContainText('R 0,20 m');
  await page.getByTestId('edges-all').click();
  await page.waitForTimeout(300);
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await expect(history.locator('.has-error')).toHaveCount(0);
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/30-hole-fillet.png' });

  // A radius that is too large is reported in the history, not as a crash
  await radius.fill('3');
  await radius.press('Enter');
  await expect(history.locator('.has-error')).toHaveCount(1, { timeout: 60_000 });
  await expect(history).toContainText('Radius ist zu groß');
  await page.getByTestId('undo').click();
  await expect(history.locator('.has-error')).toHaveCount(0, { timeout: 60_000 });

  // Export STEP via the command palette (found by its name in other programs)
  for (const [q, ext] of [['STEP', 'step'], ['3D-Druck', 'stl']] as const) {
    await page.getByTestId('open-palette').click();
    await page.getByTestId('palette-input').fill(q);
    const dl = page.waitForEvent('download', { timeout: 60_000 });
    await page.keyboard.press('Enter');
    const file = await dl;
    expect(file.suggestedFilename()).toMatch(new RegExp(`\\.${ext}$`));
    const path = await file.path();
    const fs = await import('node:fs');
    const head = fs.readFileSync(path!).subarray(0, 20).toString('latin1');
    if (ext === 'step') expect(head).toContain('ISO-10303-21');
    else expect(fs.statSync(path!).size).toBeGreaterThan(84);
  }
});
