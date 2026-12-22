import { expect, test } from '@playwright/test';

type F = { id: string; type: string; name: string; closed?: boolean; points?: { x: number; y: number }[]; elevation?: number; cx?: number; cy?: number; r?: number; ellipse?: { rx: number; ry: number; rot: number } };

const model = {
  format: 'forma',
  version: 1,
  name: 'Skizzen',
  units: 'm',
  features: [
    { id: 'r1', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 0.08, h: 0.04 },
    { id: 'p1', type: 'pushpull', name: 'Platte', target: 'r1', distance: 0.01 },
    { id: 'c1', type: 'circle', name: 'Kreis 1', cx: 0.12, cy: 0.02, r: 0.008 },
    { id: 'l1', type: 'polyline', name: 'Hilfslinie 1', points: [{ x: 0.16, y: -0.01 }, { x: 0.16, y: 0.05 }], closed: false, construction: true },
  ],
};

test('ellipse, mirror sketch about a line, outline of a face into a sketch', async ({ page }) => {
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
  const features = () => page.evaluate(() => (window as any).__forma.features() as F[]);
  const P = (x: number, y: number, z: number) => page.evaluate(([x, y, z]) => (window as any).__forma.project(x, y, z) as { x: number; y: number }, [x, y, z]);
  const history = page.getByTestId('history');

  // ellipse: 30 mm first radius typed, second radius automatic (half)
  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(600);
  await page.keyboard.press('c');
  await page.getByTestId('shape-ellipse').click();
  const c = await P(0.04, 0, 0.1);
  await page.mouse.move(c.x, c.y);
  await page.mouse.click(c.x, c.y);
  await page.mouse.move(c.x + 60, c.y);
  await page.keyboard.type('30');
  await page.keyboard.press('Enter');
  let fs = await features();
  const el = fs[fs.length - 1];
  expect(el.name).toBe('Ellipse 1');
  expect(el.ellipse!.rx).toBeCloseTo(0.03, 6);
  expect(el.ellipse!.ry).toBeCloseTo(0.015, 6);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  // mirror the circle about the construction line
  await history.getByText('Kreis 1', { exact: true }).click();
  await history.getByText('Hilfslinie 1', { exact: true }).click({ modifiers: ['Shift'] });
  await page.getByTestId('open-palette').click();
  await page.getByTestId('palette-input').fill('skizze spiegeln');
  await page.keyboard.press('Enter');
  await expect(history).toContainText('Kreis gespiegelt');
  fs = await features();
  const m = fs.find((f) => f.name === 'Kreis gespiegelt')!;
  expect(m.cx).toBeCloseTo(0.2, 9);
  expect(m.r).toBeCloseTo(0.008, 9);

  // outline of the plate's top face into a sketch
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.waitForTimeout(800);
  await page.getByTestId('pick-face').click();
  const q = await P(0.04, 0.01, 0.02);
  await page.mouse.click(q.x, q.y);
  await expect(page.getByTestId('sub-area')).toBeVisible();
  await page.getByTestId('sub-convert').click();
  fs = await features();
  const o = fs[fs.length - 1];
  expect(o.type).toBe('polyline');
  expect(o.closed).toBe(true);
  expect(o.points).toHaveLength(4);
  expect(o.elevation).toBeCloseTo(0.01, 9);
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/110-sketch-ops.png' });
});
