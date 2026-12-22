import { expect, test } from '@playwright/test';

const doc = {
  format: 'forma',
  version: 1,
  name: 'Form',
  units: 'm',
  features: [
    { id: 'r1', type: 'rect', name: 'Grundriss', x: 0, y: 0, w: 1, h: 1 },
    { id: 'p1', type: 'pushpull', name: 'Körper', target: 'r1', distance: 1, subd: { levels: 3, crease: true } },
  ],
};

test('SubD cage: drag a control point, the smooth body follows, reset, STEP contains the shape', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.more', '1');
    localStorage.setItem('forma.unit.model', 'm');
    localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
  }, doc);
  await page.reload();
  const history = page.getByTestId('history');
  await expect(history).toContainText('Körper');
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.waitForTimeout(800);
  await history.getByText('Körper', { exact: true }).click();
  const moves = () => page.evaluate(() => (window as any).__forma.features().find((f: any) => f.id === 'p1').subd.moves as Record<string, number[]> | undefined);

  // the top corner nearest to the viewer
  const corner = await page.evaluate(() => {
    const f = (window as any).__forma;
    const pts = [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]].map(([x, y, z]) => ({ ...f.project(x, y, z), w: [x, y, z] }));
    return pts.sort((a: any, b: any) => b.y - a.y)[0] as { x: number; y: number };
  });
  await page.mouse.move(corner.x, corner.y);
  await page.mouse.down();
  await page.mouse.move(corner.x, corner.y - 40, { steps: 5 });
  await page.mouse.move(corner.x, corner.y - 90, { steps: 5 });
  await expect(page.getByTestId('measure-box')).toContainText('Verschiebung');
  await page.mouse.up();
  await expect.poll(async () => Object.keys((await moves()) ?? {}).length).toBe(1);
  const off = Object.values((await moves())!)[0];
  expect(off[1]).toBeGreaterThan(0.1); // pulled up
  await page.screenshot({ path: 'test-results/99-subd-cage.png' });
  await page.getByRole('button', { name: 'Vorne' }).click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/99-subd-cage-front.png' });
  await page.getByRole('button', { name: 'Iso' }).click();

  // STEP now contains the smooth body as a closed faceted solid
  const download = page.waitForEvent('download', { timeout: 60_000 });
  await page.keyboard.press('Control+k');
  await page.keyboard.type('step');
  await page.keyboard.press('Enter');
  const file = await (await download).path();
  const text = (await import('node:fs')).readFileSync(file!, 'latin1');
  expect(text).toContain('CLOSED_SHELL');

  // undo, redo, reset
  await page.keyboard.press('Control+z');
  await expect.poll(moves).toBeUndefined();
  await page.keyboard.press('Control+Shift+z');
  await expect.poll(async () => Object.keys((await moves()) ?? {}).length).toBe(1);
  if (!(await page.getByTestId('subd-cage-reset').isVisible())) await history.getByText('Körper', { exact: true }).click();
  await page.getByTestId('subd-cage-reset').click();
  await expect.poll(moves).toBeUndefined();
});
