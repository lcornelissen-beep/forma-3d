import { expect, test } from '@playwright/test';

const model = {
  format: 'forma',
  version: 1,
  name: 'Verknüpfung',
  units: 'm',
  features: [
    { id: 'pr', type: 'rect', name: 'Platte', x: 0, y: 0, w: 0.1, h: 0.06 },
    { id: 'plate', type: 'pushpull', name: 'Platte', target: 'pr', distance: 0.01 },
    { id: 'pc', type: 'rect', name: 'Klotz', x: 0.2, y: 0.1, w: 0.02, h: 0.02 },
    { id: 'blk', type: 'pushpull', name: 'Klotz', target: 'pc', distance: 0.02 },
  ],
  parts: [
    { id: 'P1', name: 'Platte', bodies: ['plate'] },
    { id: 'P2', name: 'Klotz', bodies: ['blk'] },
  ],
};

test('a lasting mate keeps a block on the plate when the plate gets thicker', async ({ page }) => {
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
  const P = (x: number, y: number, z: number) => page.evaluate(([x, y, z]) => (window as any).__forma.project(x, y, z) as { x: number; y: number }, [x, y, z]);
  const parts = () => page.evaluate(() => (window as any).__forma.parts() as any[]);

  await page.getByTestId('part-select-1').click();
  await page.getByTestId('part-mate').click();
  // first the block's top, then the plate's top: the block turns over and lies on the plate
  let q = await P(0.21, 0.02, 0.11);
  await page.mouse.click(q.x, q.y);
  q = await P(0.03, 0.01, 0.03);
  await page.mouse.click(q.x, q.y);
  await expect(page.getByTestId('mate-list')).toContainText('Klotz (oben) liegt auf Platte (oben)');
  let blk = (await parts()).find((p) => p.id === 'P2');
  const y0 = blk.move[1];

  // the plate gets 15 mm thicker: the block follows
  await page.getByTestId('history').getByText('Platte').nth(1).click();
  const d = page.getByTestId('prop-distance');
  await d.fill('25');
  await d.press('Enter');
  await expect.poll(async () => (await parts()).find((p) => p.id === 'P2').move[1]).toBeCloseTo(y0 + 0.015, 6);

  // a gap of 5 mm
  await page.getByTestId('part-select-1').click();
  await page.getByTestId('mate-offset-0').fill('5');
  await page.getByTestId('mate-offset-0').press('Enter');
  await expect.poll(async () => (await parts()).find((p) => p.id === 'P2').move[1]).toBeCloseTo(y0 + 0.02, 6);
  await page.screenshot({ path: 'test-results/78-mates.png' });
});
