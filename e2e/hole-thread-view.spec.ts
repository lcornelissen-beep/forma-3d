import { expect, test } from '@playwright/test';

// a 60 × 40 × 20 mm block with a tapped M8 hole and a counterbore M6
const model = {
  format: 'forma',
  version: 1,
  name: 'Gewinde',
  units: 'mm',
  features: [
    { id: 'r', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 0.06, h: 0.04 },
    { id: 'pp', type: 'pushpull', name: 'Hochziehen 1', target: 'r', distance: 0.02 },
    { id: 'h1', type: 'hole', name: 'Bohrung 1', target: 'pp', point: { x: 0.02, y: 0.02, z: 0.02 }, normal: { x: 0, y: 1, z: 0 }, kind: 'thread', diameter: 0.0068, thread: 'M8', depth: 0.016 },
    { id: 'h2', type: 'hole', name: 'Bohrung 2', target: 'pp', point: { x: 0.045, y: 0.02, z: 0.02 }, normal: { x: 0, y: 1, z: 0 }, kind: 'counterbore', diameter: 0.0066, headDiameter: 0.011, headDepth: 0.0064, thread: 'M6' },
  ],
};

test('tapped holes show a cosmetic thread; the hole window shows the screw', async ({ page }) => {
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
  const canvas = page.getByTestId('viewport-canvas');
  await expect(canvas).toHaveAttribute('data-hole-decor', '1/0');
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await page.evaluate(() => (window as any).__forma.lookAt([0.075, 0.075, 0.085], [0.03, 0.012, 0.02]));
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/thread-cosmetic.png' });

  // open the hole window for the counterbore: the cap screw appears in it
  await page.getByTestId('history').getByText('Bohrung 2', { exact: true }).dblclick();
  await expect(page.getByTestId('quick-panel')).toBeVisible();
  await expect(canvas).toHaveAttribute('data-hole-decor', '1/1');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/screw-ghost.png' });
});
