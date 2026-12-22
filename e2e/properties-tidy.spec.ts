import { expect, test } from '@playwright/test';

const plate = {
  format: 'forma',
  version: 1,
  name: 'Platte',
  units: 'm',
  features: [
    { id: 'r', type: 'rect', name: 'Umriss', x: 0, y: 0, w: 0.1, h: 0.06 },
    { id: 'pp', type: 'pushpull', name: 'Platte', target: 'r', distance: 0.02 },
    { id: 'h', type: 'hole', name: 'Bohrung', target: 'pp', point: { x: 0.006, y: 0.02, z: 0.03 }, normal: { x: 0, y: 1, z: 0 }, kind: 'simple', diameter: 0.01 },
  ],
};

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.unit.model', 'mm');
    localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
  }, plate);
  await page.reload();
});

test('properties show the main sizes first; the rest is one click away and stays open', async ({ page }) => {
  await page.getByTestId('history').getByText('Platte', { exact: true }).last().click();
  for (const id of ['prop-distance', 'prop-w', 'prop-h', 'material-open', 'make-fillet']) await expect(page.getByTestId(id)).toBeVisible();
  for (const id of ['prop-elevation', 'make-mold', 'prop-layer']) await expect(page.getByTestId(id)).toHaveCount(0);
  await page.getByTestId('props-more').click();
  await expect(page.getByTestId('prop-elevation')).toBeVisible();
  await page.reload();
  await page.getByTestId('history').getByText('Platte', { exact: true }).last().click();
  await expect(page.getByTestId('prop-elevation')).toBeVisible();
});

test('a hole too close to the edge says so and moves itself clear', async ({ page }) => {
  await page.getByTestId('history').getByText('Bohrung', { exact: true }).click();
  const note = page.getByTestId('hole-edge');
  await expect(note).toContainText('Nur noch 1');
  await page.screenshot({ path: 'test-results/hole-edge.png' });
  await page.getByTestId('hole-edge-fix').click();
  await expect(note).toHaveCount(0);
  const x = await page.evaluate(() => (window as any).__forma.features().find((f: any) => f.id === 'h').point.x);
  expect(x).toBeCloseTo(0.01, 4);
});
