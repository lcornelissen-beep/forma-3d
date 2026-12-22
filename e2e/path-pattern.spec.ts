import { expect, test } from '@playwright/test';

const model = {
  format: 'forma',
  version: 1,
  name: 'Muster entlang Linie',
  units: 'm',
  features: [
    { id: 'r1', type: 'rect', name: 'Rechteck 1', x: -0.01, y: -0.01, w: 0.02, h: 0.02 },
    { id: 'p1', type: 'pushpull', name: 'Würfel', target: 'r1', distance: 0.02 },
    { id: 'l1', type: 'polyline', name: 'Pfad', points: [{ x: 0, y: 0 }, { x: 0.1, y: 0 }, { x: 0.1, y: 0.06 }], closed: false },
  ],
};

test('copy a body at the points of a line and evenly along it', async ({ page }) => {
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
  await page.waitForTimeout(1200);
  const size = () => page.evaluate(() => (window as any).__forma.modelSize() as number[]);
  const history = page.getByTestId('history');

  await history.getByText('Würfel').click();
  await history.getByText('Pfad').click({ modifiers: ['Shift'] });
  await page.getByTestId('make-curve-pattern').click();
  await expect(history).toContainText('Kurvenmuster 1');
  await expect(history.locator('.has-error')).toHaveCount(0);
  // copies run from the start of the line to its end: 0.1 + 0.02 wide, 0.06 + 0.02 deep
  await expect.poll(async () => (await size())[0], { timeout: 60_000 }).toBeCloseTo(0.12, 3);
  await expect.poll(async () => (await size())[2], { timeout: 60_000 }).toBeCloseTo(0.08, 3);
  await page.getByTestId('zoom-fit').click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/70-curve-pattern.png' });

  // the same step switched to "at points": the corners of the line
  await page.getByTestId('pattern-points').click();
  await expect(history).toContainText('Punktmuster 1');
  await expect(history.locator('.has-error')).toHaveCount(0);
  await expect.poll(async () => (await size())[0], { timeout: 60_000 }).toBeCloseTo(0.12, 3);
  await expect(page.getByTestId('pattern-path')).toContainText('Pfad');
});
