import { expect, test } from '@playwright/test';
import { statSync } from 'node:fs';

test('camera tour: save views, fly to one, play the tour, export a WebM video', async ({ page }) => {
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
  await page.keyboard.press('r');
  await click(cx - 100, cy - 80);
  await page.mouse.move(cx - 60, cy - 40);
  await type('4;3');
  await expect(history).toContainText('Rechteck 1');
  await page.keyboard.press('Escape');
  await page.keyboard.press('p');
  await click(cx - 80, cy - 60);
  await type('2,5');
  await expect(history).toContainText('Hochziehen 1');
  await page.keyboard.press('Escape');

  const views = page.getByTestId('views');
  // empty section: collapsed with a count of 0, the explanation sits on the + button
  await expect(page.getByTestId('views-toggle')).toContainText('0');
  await expect(page.getByTestId('view-add')).toHaveAttribute('title', /Speichere mit \+/);
  await expect(page.getByTestId('tour-play')).toHaveCount(0);
  const camPos = () => page.evaluate(() => (window as any).__forma.project(0, 0, 0));
  for (const name of ['Iso', 'Vorne', 'Rechts']) {
    await page.getByRole('button', { name, exact: true }).click();
    await page.waitForTimeout(700);
    await page.getByTestId('view-add').click();
  }
  await expect(page.getByTestId('view-name-2')).toHaveValue('Ansicht 3');
  // undo removes the last view, redo brings it back
  await page.keyboard.press('Control+z');
  await expect(page.getByTestId('view-name-2')).toHaveCount(0);
  await page.keyboard.press('Control+Shift+z');
  await expect(page.getByTestId('view-name-2')).toHaveValue('Ansicht 3');

  // clicking a saved view flies back to it
  const before = await camPos();
  await page.getByTestId('view-go-0').click();
  await page.waitForTimeout(900);
  expect(await camPos()).not.toEqual(before);

  await page.getByTestId('tour-play').click();
  await expect(canvas).toHaveAttribute('data-tour', 'playing');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/99-tour.png' });
  await expect(canvas).toHaveAttribute('data-tour', 'done', { timeout: 15_000 });

  const download = page.waitForEvent('download', { timeout: 30_000 });
  await page.getByTestId('tour-video').click();
  const d = await download;
  expect(d.suggestedFilename()).toMatch(/\.webm$/);
  const file = await d.path();
  expect(statSync(file).size).toBeGreaterThan(10_000);
  await expect(page.getByText(/\.webm gespeichert/)).toBeVisible();
});
