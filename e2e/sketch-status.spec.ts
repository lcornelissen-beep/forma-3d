import { expect, test } from '@playwright/test';

/** Sketch relations shown like SolidWorks: glyphs beside the lines, blue / black / red by how well the sketch is defined. */
const doc = {
  format: 'forma',
  version: 1,
  name: 'Platte',
  units: 'm',
  features: [
    { id: 'r', type: 'rect', name: 'Quader', x: 0, y: 0, w: 0.05, h: 0.045 },
    { id: 'pp', type: 'pushpull', name: 'Platte', target: 'r', distance: 0.01 },
    { id: 's', type: 'rect', name: 'Skizze', x: 0.01, y: 0.009, w: 0.025, h: 0.027, elevation: 0.01, dims: [{ kind: 'dist', axis: 'x', pt: 0, to: 0, off: -0.011 }] },
    {
      id: 'l', type: 'polyline', name: 'Kontur', closed: true, elevation: 0.01,
      points: [{ x: 0.06, y: 0 }, { x: 0.09, y: 0 }, { x: 0.09, y: 0.02 }, { x: 0.06, y: 0.02 }],
      constraints: [{ type: 'horizontal', seg: 0 }, { type: 'vertical', seg: 1 }, { type: 'horizontal', seg: 2 }, { type: 'vertical', seg: 3 }, { type: 'equal', a: 0, b: 1 }],
    },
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
  }, doc);
  await page.reload();
  await page.waitForTimeout(1500);
  await page.evaluate(() => (window as any).__forma.lookAt([0.045, 0.13, 0.0225001], [0.045, 0.01, 0.0225]));
  await page.waitForTimeout(500);
}
const P = (page: import('@playwright/test').Page, x: number, y: number, z: number) => page.evaluate(([a, b, c]) => (window as any).__forma.project(a, b, c), [x, y, z]) as Promise<{ x: number; y: number }>;
const feature = (page: import('@playwright/test').Page, id: string) => page.evaluate((i) => (window as any).__forma.features().find((f: any) => f.id === i), id);

test('sketch status like SolidWorks: rectangle needs its position, then it is fully defined', async ({ page }) => {
  await open(page);
  await page.getByTestId('history').getByText('Skizze', { exact: true }).click();
  const status = page.getByTestId('constraint-status');
  await expect(status).toHaveText('Noch 1 Freiheitsgrad');
  await expect(status).toHaveAttribute('data-state', 'under');
  await expect(page.getByTestId('constraint-hint')).toBeVisible();
  // a rectangle shows its horizontal / vertical relations
  for (let i = 0; i < 4; i++) await expect(page.getByTestId(`rel-implicit-${i}`)).toBeVisible();

  // the missing position in y: sketch corner to the body corner, placed beside them → vertical distance
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.keyboard.press('b');
  const c = await P(page, 0.01, 0.01, 0.009);
  await page.mouse.move(c.x, c.y);
  await page.mouse.click(c.x, c.y);
  const o = await P(page, 0, 0.01, 0);
  await page.mouse.move(o.x, o.y, { steps: 3 });
  await expect(page.getByTestId('viewport-canvas')).toHaveAttribute('data-dim-hover', 'ref');
  await page.mouse.click(o.x, o.y);
  await page.mouse.move(c.x + 40, (c.y + o.y) / 2, { steps: 4 });
  await page.mouse.click(c.x + 40, (c.y + o.y) / 2);
  await page.getByTestId('dim-input').fill('12');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await feature(page, 's')).y).toBeCloseTo(0.012, 6);

  await page.keyboard.press('Escape');
  await page.getByTestId('history').getByText('Skizze', { exact: true }).click();
  await expect(status).toHaveText('Vollständig bestimmt');
  await expect(status).toHaveAttribute('data-state', 'full');
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'test-results/sketch-status-full.png' });
});

test('relation glyphs beside a line chain: click one, × deletes the relation', async ({ page }) => {
  await open(page);
  await page.getByTestId('history').getByText('Kontur', { exact: true }).click();
  await expect(page.getByTestId('constraint-status')).toHaveText('Noch 3 Freiheitsgrade');
  await expect(page.getByTestId('rel-horizontal-0')).toHaveText('—');
  await expect(page.getByTestId('rel-vertical-1')).toHaveText('|');
  // a pair relation sits on both lines with the same number
  await expect(page.getByTestId('rel-equal-4')).toHaveText('=1');
  await expect(page.getByTestId('rel-equal-4b')).toHaveText('=1');
  // glyphs sit inside the outline, beside the middle of their line
  const mid = await P(page, 0.075, 0.01, 0);
  const g = (await page.getByTestId('rel-horizontal-0').boundingBox())!;
  expect(Math.abs(g.x + g.width / 2 - mid.x)).toBeLessThan(30);
  expect(g.y + g.height / 2).toBeGreaterThan(mid.y);
  await page.screenshot({ path: 'test-results/sketch-glyphs.png' });

  await page.getByTestId('rel-equal-4b').click();
  await expect(page.getByTestId('rel-equal-4')).toHaveClass(/sel/);
  await page.getByTestId('rel-remove').click();
  await expect.poll(async () => (await feature(page, 'l')).constraints.length).toBe(4);
  await expect(page.getByTestId('rel-equal-4')).toHaveCount(0);
  await expect(page.getByTestId('constraint-status')).toHaveText('Noch 4 Freiheitsgrade');
});
