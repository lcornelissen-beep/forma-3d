import { expect, test } from '@playwright/test';

const model = {
  format: 'forma',
  version: 1,
  name: 'Teil',
  units: 'm',
  features: [
    { id: 'r1', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 0.06, h: 0.04 },
    { id: 'p1', type: 'pushpull', name: 'Block', target: 'r1', distance: 0.02 },
    { id: 'c1', type: 'circle', name: 'Kreis 1', cx: 0.1, cy: 0.02, r: 0.012 },
    { id: 'p2', type: 'pushpull', name: 'Zylinder', target: 'c1', distance: 0.03 },
  ],
};

test('pick single faces, edges and corners of a body; distance between two; round a picked edge', async ({ page }) => {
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
  const panel = page.getByTestId('subsel-panel');

  // the filter bar is there while selecting
  await expect(page.getByTestId('select-bar')).toBeVisible();
  await expect(page.getByTestId('pick-body')).toHaveAttribute('aria-pressed', 'true');

  // a face: the top of the block, 60 × 40 mm
  await page.getByTestId('pick-face').click();
  let q = await P(0.03, 0.02, 0.02);
  await page.mouse.click(q.x, q.y);
  await expect(page.getByTestId('sub-area')).toHaveText('2.400 mm²');
  await expect(panel).toContainText('oben');

  // an edge: the rim of the cylinder, a circle
  await page.getByTestId('pick-edge').click();
  await expect(panel).toHaveCount(0);
  q = await P(0.112, 0.03, 0.02);
  await page.mouse.click(q.x, q.y);
  await expect(page.getByTestId('sub-radius')).toHaveText('12 mm');

  // corners: one, then a second with Shift → the distance between them
  await page.getByTestId('pick-vertex').click();
  q = await P(0.06, 0.02, 0.04);
  await page.mouse.click(q.x + 2, q.y + 2);
  await expect(page.getByTestId('sub-x')).toHaveText('60 mm');
  await expect(page.getByTestId('sub-z')).toHaveText('20 mm');
  q = await P(0, 0.02, 0.04);
  await page.keyboard.down('Shift');
  await page.mouse.click(q.x - 2, q.y + 2);
  await page.keyboard.up('Shift');
  await expect(page.getByTestId('sub-distance')).toHaveText('60 mm');

  // Esc: first the picked corners go, then the filter is back on whole bodies
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('pick-body')).toHaveAttribute('aria-pressed', 'true');

  // round one picked edge of the block (a top edge along x): a fillet with that edge, sized for the part
  await page.getByTestId('pick-edge').click();
  q = await P(0.03, 0.02, 0.04);
  await page.mouse.click(q.x, q.y);
  await expect(page.getByTestId('sub-length')).toHaveText('60 mm');
  await page.getByTestId('sub-fillet').click();
  const fillet = await page.evaluate(() => ((window as any).__forma.features() as any[]).find((f) => f.type === 'fillet'));
  expect(fillet.target).toBe('p1');
  expect(fillet.points).toHaveLength(1);
  // a tenth of the smallest side (20 mm) → 2 mm, not 10 cm
  expect(fillet.radius).toBeCloseTo(0.002, 9);
});
