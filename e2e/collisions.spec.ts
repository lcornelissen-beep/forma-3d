import { expect, test } from '@playwright/test';

const model = {
  format: 'forma',
  version: 1,
  name: 'Kollision',
  units: 'm',
  features: [
    { id: 'r1', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 0.04, h: 0.04 },
    { id: 'a', type: 'pushpull', name: 'Grundplatte', target: 'r1', distance: 0.01 },
    { id: 'c1', type: 'circle', name: 'Kreis 1', cx: 0.02, cy: 0.02, r: 0.004 },
    { id: 'b', type: 'pushpull', name: 'Stift', target: 'c1', distance: 0.03 },
  ],
  parts: [
    { id: 'p1', name: 'Platte', bodies: ['a'] },
    { id: 'p2', name: 'Stift', bodies: ['b'] },
  ],
};

test('collision check lists overlapping parts and selects them', async ({ page }) => {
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
  await page.getByTestId('check-collisions').click();
  const list = page.getByTestId('collisions');
  await expect(list).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('collision-0')).toContainText('Grundplatte ↔ Stift');
  // π · 4² · 10 mm³ ≈ 503 mm³
  await expect(page.getByTestId('collision-0')).toContainText('503 mm³');
  const sel = await page.evaluate(() => (window as any).__forma.selection() as string[]);
  expect([...sel].sort()).toEqual(['a', 'b']);
  await page.screenshot({ path: 'test-results/76-collisions.png' });
});
