import { expect, test } from '@playwright/test';

const model = {
  format: 'forma',
  version: 1,
  name: 'Gewindeblock',
  units: 'm',
  features: [
    { id: 'r', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 0.03, h: 0.03 },
    { id: 'p', type: 'pushpull', name: 'Block', target: 'r', distance: 0.012 },
    { id: 'h', type: 'hole', name: 'Gewinde M8', target: 'p', point: { x: 0.015, y: 0.012, z: 0.015 }, normal: { x: 0, y: 1, z: 0 }, kind: 'thread', diameter: 0.0068, thread: 'M8' },
  ],
};

test('a thread hole can be cut as real helical geometry', async ({ page }) => {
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
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await page.getByTestId('history').getByText('Gewinde M8', { exact: true }).click();
  const box = page.getByTestId('hole-modelled');
  await expect(box).not.toBeChecked();
  await box.check();
  const hole = await page.evaluate(() => JSON.parse(localStorage.getItem('forma.autosave.v1') ?? '{}').features.find((f: { id: string }) => f.id === 'h'));
  expect(hole.modelled).toBe(true);
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByTestId('fix-0')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Iso', exact: true }).click();
  await page.keyboard.press('f');
  await page.waitForTimeout(800);
  // closer: the thread in the hole
  const q = await page.evaluate(() => (window as any).__forma.project(0.015, 0.012, 0.015) as { x: number; y: number });
  await page.mouse.move(q.x, q.y);
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -200);
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/114-thread-geometry.png' });
});
