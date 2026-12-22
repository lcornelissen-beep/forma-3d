import { expect, test } from '@playwright/test';

const model = {
  format: 'forma',
  version: 1,
  name: 'Fläche',
  units: 'm',
  features: [
    { id: 'r1', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 0.06, h: 0.04 },
    { id: 'p1', type: 'pushpull', name: 'Block', target: 'r1', distance: 0.02 },
    { id: 'f1', type: 'fillet', name: 'Verrundung 1', target: 'p1', radius: 0.004, edges: 'vertical', mode: 'round' },
  ],
};

test('move a flat face of a rounded body outwards and inwards', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.unit.model', 'mm');
    localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
  }, model);
  await page.reload();
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  const P = (x: number, y: number, z: number) => page.evaluate(([x, y, z]) => (window as any).__forma.project(x, y, z) as { x: number; y: number }, [x, y, z]);
  const size = () => page.evaluate(() => (window as any).__forma.modelSize() as number[]);
  const history = page.getByTestId('history');

  // the top face of the (rounded) block
  await page.getByTestId('pick-face').click();
  const q = await P(0.03, 0.02, 0.02);
  await page.mouse.click(q.x, q.y);
  await expect(page.getByTestId('sub-area')).toBeVisible();
  await page.getByTestId('sub-moveface').click();
  await expect(history).toContainText('Fläche verschoben 1');
  const d = page.getByTestId('prop-face-distance');
  await d.fill('10');
  await d.press('Enter');
  await expect.poll(async () => (await size())[1], { timeout: 60_000 }).toBeCloseTo(0.03, 4);
  await d.fill('-5');
  await d.press('Enter');
  await expect.poll(async () => (await size())[1], { timeout: 60_000 }).toBeCloseTo(0.015, 4);
  await expect(history.locator('.has-error')).toHaveCount(0);
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/74-move-face.png' });
});
