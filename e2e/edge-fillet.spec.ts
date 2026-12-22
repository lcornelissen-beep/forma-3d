import { expect, test, type Page } from '@playwright/test';

const project = (page: Page, x: number, y: number, z: number) =>
  page.evaluate(([a, b, c]) => (window as unknown as { __forma: { project: (x: number, y: number, z: number) => { x: number; y: number } } }).__forma.project(a, b, c), [x, y, z]);

test('round single picked edges of a box', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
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
  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(600);
  await page.keyboard.press('r');
  await page.mouse.move(cx - 150, cy - 100);
  await page.mouse.click(cx - 150, cy - 100);
  await page.mouse.move(cx - 100, cy - 50);
  await page.keyboard.type('4;3');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await page.keyboard.press('p');
  await page.mouse.move(cx - 110, cy - 60);
  await page.waitForTimeout(200);
  await page.mouse.click(cx - 100, cy - 50);
  await page.keyboard.type('2');
  await page.keyboard.press('Enter');
  await expect(history).toContainText('Push/Pull 1');
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  await history.getByText('Rechteck 1').click();
  const num = async (id: string) => Number((await page.getByTestId(id).inputValue()).replace(' m', '').replace(',', '.'));
  const x0 = await num('prop-x');
  const z0 = await num('prop-y');

  // rounding with single edges: pick the front vertical edge and the front top edge
  await history.getByText('Push/Pull 1').click();
  await page.getByTestId('make-fillet').click();
  await page.getByTestId('edges-picked').click();
  await expect(page.getByTestId('pick-edges')).toHaveClass(/on/);
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.waitForTimeout(800);
  const radius = page.getByTestId('prop-radius');
  await radius.fill('30cm');
  await radius.press('Enter');
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  const vertical = await project(page, x0 + 4, 1, z0 + 3);
  await page.mouse.move(vertical.x, vertical.y);
  await page.mouse.click(vertical.x, vertical.y);
  await expect(page.getByTestId('edge-count')).toContainText('1 Kanten');
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  const top = await project(page, x0 + 1.5, 2, z0 + 3);
  await page.mouse.move(top.x, top.y);
  await page.mouse.click(top.x, top.y);
  await expect(page.getByTestId('edge-count')).toContainText('2 Kanten');
  await page.waitForTimeout(300);
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await expect(history.locator('.has-error')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('pick-edges')).not.toHaveClass(/on/);
  await page.screenshot({ path: 'test-results/99-edge-fillet.png' });

  // the model is still there after a reload
  await page.reload();
  await expect(history).toContainText('Verrundung 1');
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await expect(history.locator('.has-error')).toHaveCount(0);
});
