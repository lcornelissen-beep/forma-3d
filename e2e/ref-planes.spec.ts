import { expect, test } from '@playwright/test';

type Face = { origin: { x: number; y: number }; u: { x: number; y: number }; tilt?: number; base?: number };
type F = { id: string; type: string; face?: Face; r?: number };

const s2 = Math.SQRT1_2;
const model = {
  format: 'forma',
  version: 1,
  name: 'Schräge',
  units: 'm',
  features: [
    // a 100 mm plate standing on a 45° reference plane: its outer face is sloped
    { id: 'r1', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 0.1, h: 0.1, face: { origin: { x: 0, y: 0 }, u: { x: 1, y: 0 }, tilt: Math.PI / 4, base: 0 } },
    { id: 'p1', type: 'pushpull', name: 'Schräge Platte', target: 'r1', distance: 0.05 },
  ],
};

test('reference planes: offset and angled main plane, sketch on a sloped face', async ({ page }) => {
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
  const features = () => page.evaluate(() => (window as any).__forma.features() as F[]);
  const at = (x: number, y: number, z: number) => page.evaluate(([a, b, c]) => (window as any).__forma.project(a, b, c) as { x: number; y: number }, [x, y, z]);

  // the sloped body is there: 100 mm wide, up to (100 + 50)·sin 45° high
  const size = await page.evaluate(() => (window as any).__forma.modelSize() as number[]);
  expect(size[0]).toBeCloseTo(0.1, 4);
  expect(size[1]).toBeCloseTo(0.15 * s2, 4);

  // circle on the sloped outer face (automatic plane)
  await page.keyboard.press('c');
  const c = await at(0.05, 0.05 * s2 + 0.05 * s2, 0);
  await page.mouse.move(c.x, c.y);
  await page.waitForTimeout(200);
  await page.mouse.click(c.x, c.y);
  await page.mouse.move(c.x + 30, c.y);
  await page.keyboard.type('10');
  await page.keyboard.press('Enter');
  let fs = await features();
  const circle = fs[fs.length - 1];
  expect(circle.type).toBe('circle');
  expect(circle.face?.tilt).toBeCloseTo(Math.PI / 4, 4);
  expect(circle.r).toBeCloseTo(0.01, 6);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  // front plane, 20 mm in front of the origin, leaning back 30°
  await page.keyboard.press('r');
  await page.getByTestId('plane-front').click();
  await page.getByTestId('plane-offset').fill('20');
  await page.getByTestId('plane-offset').press('Enter');
  await page.getByTestId('plane-angle').fill('30');
  await page.getByTestId('plane-angle').press('Enter');
  await expect(page.getByTestId('plane-angle')).toHaveValue('30°');
  await page.screenshot({ path: 'test-results/ref-plane.png' });
  const box = (await page.getByTestId('viewport-canvas').boundingBox())!;
  const p0 = { x: box.x + box.width / 2 + 200, y: box.y + box.height / 2 + 60 };
  await page.mouse.move(p0.x, p0.y);
  await page.mouse.click(p0.x, p0.y);
  await page.mouse.move(p0.x + 40, p0.y - 30);
  await page.keyboard.type('40;30');
  await page.keyboard.press('Enter');
  fs = await features();
  const rect = fs[fs.length - 1];
  expect(rect.type).toBe('rect');
  expect(rect.face?.tilt).toBeCloseTo(Math.PI / 6, 9);
  // plane offset 20 mm along its normal (0, sin30, cos30)
  const o = { y: rect.face!.base ?? 0, z: rect.face!.origin.y };
  expect(o.y * 0.5 + o.z * Math.cos(Math.PI / 6)).toBeCloseTo(0.02, 9);
  await page.keyboard.press('Escape');
});
