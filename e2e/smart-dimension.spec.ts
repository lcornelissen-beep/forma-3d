import { expect, test } from '@playwright/test';

const plate = {
  format: 'forma',
  version: 1,
  name: 'Platte',
  units: 'm',
  features: [
    { id: 'r', type: 'rect', name: 'Quader', x: 0, y: 0, w: 0.05, h: 0.045 },
    { id: 'pp', type: 'pushpull', name: 'Platte', target: 'r', distance: 0.01 },
    { id: 's', type: 'rect', name: 'Skizze', x: 0.0095, y: 0.009, w: 0.031, h: 0.027, elevation: 0.01 },
  ],
};

async function open(page: import('@playwright/test').Page) {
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
  await page.waitForTimeout(1500);
  await page.evaluate(() => (window as any).__forma.lookAt([0.025, 0.09, 0.0225001], [0.025, 0.01, 0.0225]));
  await page.waitForTimeout(500);
}
const P = (page: import('@playwright/test').Page, x: number, y: number, z: number) => page.evaluate(([a, b, c]) => (window as any).__forma.project(a, b, c), [x, y, z]) as Promise<{ x: number; y: number }>;
const sketch = (page: import('@playwright/test').Page) => page.evaluate(() => (window as any).__forma.features().find((f: any) => f.id === 's'));

test('Smart Dimension like SolidWorks: click an edge, place the dimension, type the value; point to body corner moves the sketch', async ({ page }) => {
  await open(page);
  // the size labels of a selected sketch sit beside the edges, the grips on the corners
  await page.getByTestId('history').getByText('Skizze', { exact: true }).click();
  await expect(page.getByTestId('dim-rect-w')).toBeVisible();
  const top = await P(page, 0.025, 0.01, 0.009);
  const lbl = await page.getByTestId('dim-rect-w').boundingBox();
  expect(top.y - (lbl!.y + lbl!.height / 2)).toBeGreaterThan(18);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  await page.keyboard.press('b');
  const q = await P(page, 0.025, 0.01, 0.036);
  await page.mouse.move(q.x, q.y);
  await expect(page.getByTestId('viewport-canvas')).toHaveAttribute('data-dim-hover', 'seg');
  await page.mouse.click(q.x, q.y);
  await page.mouse.move(q.x, q.y + 50, { steps: 4 });
  await expect(page.getByTestId('dim-preview')).toContainText('31');
  await page.mouse.click(q.x, q.y + 50);
  await page.getByTestId('dim-input').fill('25');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await sketch(page)).w).toBeCloseTo(0.025, 6);
  await expect(page.getByTestId('dim-placed-0')).toHaveText('25 mm');

  // position: sketch corner to the body corner, placed above → horizontal distance, typed 10 mm
  const c = await P(page, 0.0095, 0.01, 0.009);
  await page.mouse.move(c.x, c.y);
  await page.mouse.click(c.x, c.y);
  const o = await P(page, 0, 0.01, 0);
  await page.mouse.move(o.x, o.y, { steps: 3 });
  await expect(page.getByTestId('viewport-canvas')).toHaveAttribute('data-dim-hover', 'ref');
  await page.mouse.click(o.x, o.y);
  await page.mouse.move((c.x + o.x) / 2, o.y - 30, { steps: 4 });
  await page.mouse.click((c.x + o.x) / 2, o.y - 30);
  await page.getByTestId('dim-input').fill('10');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await sketch(page)).x).toBeCloseTo(0.01, 6);
  await expect(page.getByTestId('dim-placed-1')).toHaveText('10 mm');

  // a placed dimension edits the sketch again and can be removed
  await page.keyboard.press('Escape');
  await page.getByTestId('dim-placed-0').click();
  await page.getByTestId('dim-input').fill('20');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await sketch(page)).w).toBeCloseTo(0.02, 6);
  await page.getByTestId('dim-placed-1').click();
  await page.getByTestId('dim-remove').click();
  await expect.poll(async () => (await sketch(page)).dims.length).toBe(1);
  await page.screenshot({ path: 'test-results/smart-dimension.png' });
});

test('a hole snaps onto the corner of a rectangle sketched on the face', async ({ page }) => {
  await open(page);
  await page.keyboard.press('h');
  const c = await P(page, 0.0095, 0.01, 0.009);
  await page.mouse.move(c.x + 4, c.y + 3);
  await page.mouse.click(c.x + 4, c.y + 3);
  await expect.poll(() => page.evaluate(() => (window as any).__forma.features().filter((f: any) => f.type === 'hole').length)).toBe(1);
  const hole = await page.evaluate(() => (window as any).__forma.features().find((f: any) => f.type === 'hole'));
  expect(hole.point.x).toBeCloseTo(0.0095, 6);
  expect(hole.point.z).toBeCloseTo(0.009, 6);
});
