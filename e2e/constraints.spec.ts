import { expect, test } from '@playwright/test';

test('sketch relations: square up a sloppy outline, fully define it, driving dimensions, conflicts', async ({ page }) => {
  test.setTimeout(90_000);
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

  // sloppy quadrilateral (no snapping to axes: clearly off by a few pixels)
  await page.keyboard.press('l');
  const pts: [number, number][] = [[cx - 230, cy - 110], [cx + 140, cy - 92], [cx + 125, cy + 120], [cx - 215, cy + 104]];
  for (const [x, y] of pts) {
    await page.mouse.move(x, y);
    await page.mouse.click(x, y);
  }
  await page.mouse.move(pts[0][0] + 3, pts[0][1] + 2);
  await page.mouse.click(pts[0][0] + 3, pts[0][1] + 2);
  await expect(history).toContainText('Linienzug 1');
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  await history.getByText('Linienzug 1').click();

  const status = page.getByTestId('constraint-status');
  await expect(status).toHaveText('Noch 8 Freiheitsgrade');
  const seg = page.getByTestId('constraint-seg');
  for (const [i, kind] of [[0, 'horizontal'], [1, 'vertical'], [2, 'horizontal'], [3, 'vertical']] as const) {
    await seg.selectOption(String(i));
    await page.getByTestId(`c-${kind}`).click();
  }
  await expect(status).toHaveText('Noch 4 Freiheitsgrade');
  await expect(page.getByTestId('constraint-list').locator('li')).toHaveCount(4);
  // now a true rectangle: opposite sides have the same length
  const segLen = async (i: number) => (await page.getByTestId(`dim-seg-${i}`).textContent())!;
  expect(await segLen(0)).toBe(await segLen(2));
  expect(await segLen(1)).toBe(await segLen(3));

  // lengths + a fixed corner → fully defined
  await seg.selectOption('0');
  await page.getByTestId('c-length').click();
  await seg.selectOption('1');
  await page.getByTestId('c-length').click();
  await page.getByTestId('c-fix').click();
  await expect(status).toHaveText('Vollständig bestimmt');
  await page.screenshot({ path: 'test-results/99-constraints.png' });

  // driving dimension: typing 5 m on the bottom edge keeps the rectangle
  await page.getByTestId('dim-seg-0').click();
  await page.getByTestId('dim-input').fill('5');
  await page.getByTestId('dim-input').press('Enter');
  await expect(page.getByTestId('dim-seg-0')).toHaveText('5,00 m');
  await expect(page.getByTestId('dim-seg-2')).toHaveText('5,00 m');
  await expect(status).toHaveText('Vollständig bestimmt');

  // a conflicting relation is refused and nothing changes
  await seg.selectOption('0');
  await page.getByTestId('c-vertical').click();
  await expect(page.locator('.toast')).toContainText('widerspricht');
  await expect(page.getByTestId('constraint-list').locator('li')).toHaveCount(7);

  // removing the length frees one degree again; undo brings it back
  await page.getByTestId('c-remove-4').click();
  await expect(status).toHaveText('Noch 1 Freiheitsgrad');
  await page.keyboard.press('Control+z');
  if (!(await status.isVisible())) await history.getByText('Linienzug 1').click();
  await expect(status).toHaveText('Vollständig bestimmt');
});
