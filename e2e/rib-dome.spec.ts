import { expect, test } from '@playwright/test';

const face = { origin: { x: 0, y: 0.025 }, u: { x: 1, y: 0 } };
const model = {
  format: 'forma',
  version: 1,
  name: 'Winkel',
  units: 'm',
  features: [
    { id: 'b', type: 'rect', name: 'Platte', x: 0, y: 0, w: 0.1, h: 0.05 },
    { id: 'pb', type: 'pushpull', name: 'Grundplatte', target: 'b', distance: 0.01 },
    { id: 'w', type: 'rect', name: 'Wand', x: 0, y: 0, w: 0.01, h: 0.05, elevation: 0.01 },
    { id: 'pw', type: 'pushpull', name: 'Wand hoch', target: 'w', distance: 0.05 },
    { id: 'u', type: 'boolean', name: 'Vereinen', op: 'union', target: 'pb', tool: 'pw' },
    { id: 'l', type: 'polyline', name: 'Rippenlinie', points: [{ x: 0.01, y: 0.06 }, { x: 0.1, y: 0.01 }], closed: false, face },
    { id: 'c', type: 'circle', name: 'Knopf', cx: 0.2, cy: 0.025, r: 0.02 },
    { id: 'pc', type: 'pushpull', name: 'Knopf hoch', target: 'c', distance: 0.01 },
  ],
};

test('rib from a line in an L bracket, dome on a round knob', async ({ page }) => {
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
  const history = page.getByTestId('history');
  const run = async (q: string) => {
    await page.getByTestId('open-palette').click();
    await page.getByTestId('palette-input').fill(q);
    await page.keyboard.press('Enter');
  };

  await history.getByText('Rippenlinie').click();
  await run('Rippe');
  await expect(history).toContainText('Rippe 1');
  await expect(page.getByTestId('prop-thickness')).toHaveValue('3 mm');
  await expect(history.locator('.has-error')).toHaveCount(0, { timeout: 30_000 });

  await history.getByText('Knopf hoch').click();
  await run('Kuppel');
  await expect(history).toContainText('Kuppel 1');
  await expect(history.locator('.has-error')).toHaveCount(0, { timeout: 30_000 });
  await expect.poll(async () => (await page.evaluate(() => (window as any).__forma.modelSize() as number[]))[1], { timeout: 30_000 }).toBeCloseTo(0.06, 3);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/rib-dome.png' });
});
