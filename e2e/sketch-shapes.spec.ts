import { expect, test } from '@playwright/test';

type F = { type: string; name: string; closed?: boolean; points?: { x: number; y: number }[]; bulges?: number[]; construction?: boolean; x?: number; y?: number; w?: number; h?: number };

test('sketch shapes: polygon, slot, centre rectangle and construction line', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.unit.model', 'mm');
  });
  await page.reload();
  await page.waitForTimeout(1000);
  const features = () => page.evaluate(() => (window as any).__forma.features() as F[]);
  const at = (x: number, z: number) => page.evaluate(([a, c]) => (window as any).__forma.project(a, 0, c) as { x: number; y: number }, [x, z]);

  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(600);

  // Octagon, circumradius typed
  await page.keyboard.press('c');
  await expect(page.getByTestId('plane-bar')).toBeVisible();
  await page.getByTestId('shape-polygon').click();
  await page.getByTestId('shape-sides').fill('8');
  await page.getByTestId('shape-sides').press('Enter');
  let p = await at(0, 0);
  await page.mouse.move(p.x, p.y);
  await page.mouse.click(p.x, p.y);
  await page.mouse.move(p.x + 40, p.y);
  await page.keyboard.type('20');
  await page.keyboard.press('Enter');
  let fs = await features();
  const poly = fs[fs.length - 1];
  expect(poly.type).toBe('polyline');
  expect(poly.closed).toBe(true);
  expect(poly.points).toHaveLength(8);
  expect(Math.hypot(poly.points![0].x, poly.points![0].y)).toBeCloseTo(0.02, 3);
  await expect(page.getByTestId('history')).toContainText('Vieleck 1');
  await page.keyboard.press('Escape');

  // Slot 10 mm wide, 40 mm between the centres
  await page.keyboard.press('c');
  await page.getByTestId('shape-slot').click();
  await page.getByTestId('shape-slot-width').fill('10');
  await page.getByTestId('shape-slot-width').press('Enter');
  await expect(page.getByTestId('shape-slot-width')).toHaveValue(/10/);
  p = await at(0.06, 0);
  await page.mouse.move(p.x, p.y);
  await page.mouse.click(p.x, p.y);
  await page.mouse.move(p.x + 60, p.y);
  await page.screenshot({ path: 'test-results/sketch-shapes-slot.png' });
  await page.keyboard.type('40');
  await page.keyboard.press('Enter');
  fs = await features();
  const slot = fs[fs.length - 1];
  expect(slot.type).toBe('polyline');
  expect(slot.closed).toBe(true);
  expect(slot.points).toHaveLength(4);
  expect(slot.bulges!.filter((b) => Math.abs(Math.abs(b) - 1) < 1e-6)).toHaveLength(2);
  const ys = slot.points!.map((q) => q.y);
  expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(0.01, 4);
  await expect(page.getByTestId('history')).toContainText('Langloch 1');
  await page.keyboard.press('Escape');

  // Centre rectangle 80 × 50 mm
  await page.keyboard.press('r');
  await page.getByTestId('shape-rect-center').click();
  await expect(page.getByTestId('shape-rect-center')).toHaveAttribute('aria-pressed', 'true');
  p = await at(0, 0.06);
  await page.mouse.move(p.x, p.y);
  await page.mouse.click(p.x, p.y);
  await page.mouse.move(p.x + 50, p.y + 30);
  await page.keyboard.type('80;50');
  await page.keyboard.press('Enter');
  fs = await features();
  const rect = fs[fs.length - 1];
  expect(rect.type).toBe('rect');
  expect(rect.w).toBeCloseTo(0.08, 6);
  expect(rect.h).toBeCloseTo(0.05, 6);
  expect(rect.x! + rect.w! / 2).toBeCloseTo(0, 3);
  await page.keyboard.press('Escape');

  // Construction line: dashed, no quick pull
  await page.keyboard.press('l');
  await page.getByTestId('shape-construction').click();
  await expect(page.getByTestId('shape-construction')).toHaveAttribute('aria-pressed', 'true');
  const a = await at(-0.08, -0.05);
  const b = await at(0.04, -0.05);
  await page.mouse.move(a.x, a.y);
  await page.mouse.click(a.x, a.y);
  await page.mouse.move(b.x, b.y);
  await page.mouse.click(b.x, b.y);
  await page.keyboard.press('Enter');
  fs = await features();
  const line = fs[fs.length - 1];
  expect(line.type).toBe('polyline');
  expect(line.construction).toBe(true);
  await expect(page.getByTestId('history')).toContainText('Hilfslinie 1');
  await expect(page.getByTestId('quick-panel')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.screenshot({ path: 'test-results/sketch-shapes.png' });

  // the shapes are normal sketches: the slot can be pulled into a body
  fs = await features();
  expect(fs.filter((f) => f.type === 'pushpull')).toHaveLength(0);
});
