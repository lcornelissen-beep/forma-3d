import { expect, test } from '@playwright/test';

const model = {
  format: 'forma',
  version: 1,
  name: 'Drehen',
  units: 'mm',
  features: [
    { id: 'r', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 0.08, h: 0.05 },
    { id: 'pp', type: 'pushpull', name: 'Hochziehen 1', target: 'r', distance: 0.03 },
  ],
};

test('the middle mouse turns the view about the point under the mouse, the right mouse moves it, also when a pop-up is in the way', async ({ page }) => {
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
  const cam = () => page.evaluate(() => (window as any).__forma.camera() as { position: number[]; target: number[] });

  // a corner of the block stays under the mouse while the view turns about it
  const corner: [number, number, number] = [0.08, 0.03, 0.05];
  const q = await P(...corner);
  const before = await cam();
  await page.mouse.move(q.x - 2, q.y + 2);
  await page.mouse.down({ button: 'middle' });
  for (let i = 1; i <= 10; i++) await page.mouse.move(q.x - 2 + i * 12, q.y + 2 + i * 4);
  await page.mouse.up({ button: 'middle' });
  await page.waitForTimeout(600);
  const after = await cam();
  expect(Math.hypot(...after.position.map((v, i) => v - before.position[i]))).toBeGreaterThan(0.01);
  const q2 = await P(...corner);
  expect(Math.hypot(q2.x - q.x, q2.y - q.y)).toBeLessThan(25);
  // no context menu after a drag
  await expect(page.getByTestId('context-menu')).toHaveCount(0);

  // the right mouse moves the view: camera and target shift together, the direction stays the same
  const r0 = await cam();
  await page.mouse.move(600, 350);
  await page.mouse.down({ button: 'right' });
  for (let i = 1; i <= 10; i++) await page.mouse.move(600 + i * 15, 350);
  await page.mouse.up({ button: 'right' });
  await page.waitForTimeout(400);
  const r1 = await cam();
  const shift = r1.target.map((v, i) => v - r0.target[i]);
  expect(Math.hypot(...shift)).toBeGreaterThan(0.002);
  const dir = (c: { position: number[]; target: number[] }) => { const d = c.position.map((v, i) => v - c.target[i]); const l = Math.hypot(...d); return d.map((v) => v / l); };
  expect(Math.hypot(...dir(r1).map((v, i) => v - dir(r0)[i]))).toBeLessThan(0.01);
  await expect(page.getByTestId('context-menu')).toHaveCount(0);

  // Shift + right mouse turns (touchpads without a middle button)
  await page.keyboard.down('Shift');
  await page.mouse.move(600, 350);
  await page.mouse.down({ button: 'right' });
  for (let i = 1; i <= 10; i++) await page.mouse.move(600 + i * 15, 350);
  await page.mouse.up({ button: 'right' });
  await page.keyboard.up('Shift');
  await page.waitForTimeout(400);
  const r2 = await cam();
  expect(Math.hypot(...dir(r2).map((v, i) => v - dir(r1)[i]))).toBeGreaterThan(0.05);

  // view from below is possible (as in SolidWorks)
  await page.mouse.move(700, 300);
  await page.mouse.down({ button: 'middle' });
  for (let i = 1; i <= 12; i++) await page.mouse.move(700, 300 - i * 30);
  await page.mouse.up({ button: 'middle' });
  await page.waitForTimeout(600);
  const low = await cam();
  expect(low.position[1]).toBeLessThan(low.target[1]);

  // select the block: the action bar appears; a middle drag that starts on it still turns the view
  await page.evaluate(() => (window as any).__forma.lookAt([0.16, 0.12, 0.17], [0.04, 0.015, 0.025]));
  await page.waitForTimeout(300);
  const c = await P(0.04, 0.03, 0.025);
  await page.mouse.click(c.x, c.y);
  const bar = page.getByTestId('action-bar');
  await expect(bar).toBeVisible();
  const box = (await bar.boundingBox())!;
  const c0 = await cam();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down({ button: 'middle' });
  for (let i = 1; i <= 8; i++) await page.mouse.move(box.x + box.width / 2 + i * 15, box.y + box.height / 2);
  await page.mouse.up({ button: 'middle' });
  await page.waitForTimeout(400);
  const c1 = await cam();
  expect(Math.hypot(...c1.position.map((v, i) => v - c0.position[i]))).toBeGreaterThan(0.005);
  // moving the mouse away fades the bar out
  await page.mouse.move(40, 500);
  await expect(bar).toHaveAttribute('data-fade', 'out');
});
