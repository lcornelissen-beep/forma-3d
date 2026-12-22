import { expect, test } from '@playwright/test';

// 200 copies of one filleted part: drawn as one instanced mesh, still pickable one by one
const N = 200;
const copies = Array.from({ length: N }, (_, i) => ({ move: [((i % 20) + 1) * 0.06, 0, Math.floor(i / 20) * 0.04], turn: [0, 0, 0] }));
const model = {
  format: 'forma',
  version: 1,
  name: 'Große Baugruppe',
  units: 'm',
  features: [
    { id: 'r', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 0.04, h: 0.02 },
    { id: 'b', type: 'pushpull', name: 'Lasche', target: 'r', distance: 0.01 },
    { id: 'f', type: 'fillet', name: 'Verrundung 1', target: 'b', radius: 0.002, edges: 'all', mode: 'round' },
  ],
  parts: [{ id: 'P', name: 'Lasche', bodies: ['b'], copies }],
};

type Forma = {
  renderInfo(): { calls: number; geometries: number };
  selection(): string[];
  project(x: number, y: number, z: number): { x: number; y: number };
  modelSize(): number[] | null;
};

test('large assembly: copies drawn instanced, few draw calls, a copy can still be picked', async ({ page }) => {
  // a picked copy means over 200 draw calls: with software graphics on two cores every picture takes seconds
  test.setTimeout(300_000);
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
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 90_000 });
  await page.waitForTimeout(1000);
  const info = () => page.evaluate(() => (window as unknown as { __forma: Forma }).__forma.renderInfo());
  // 201 bodies: without instancing this is three draw calls per body
  await expect.poll(async () => (await info()).calls, { timeout: 20_000 }).toBeLessThan(20);
  expect((await info()).geometries).toBeLessThan(20);
  expect(await page.evaluate(() => (window as unknown as { __forma: Forma }).__forma.modelSize()?.map((v) => Math.round(v * 1000)))).toEqual([1240, 10, 380]);
  await page.screenshot({ path: 'test-results/109-large-assembly.png' });

  // click one copy in the middle: the part body is selected and drawn highlighted (no longer instanced)
  const pt = await page.evaluate(() => (window as unknown as { __forma: Forma }).__forma.project(0.36 + 0.02, 0.01, 0.08 + 0.01));
  await page.mouse.click(pt.x, pt.y);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __forma: Forma }).__forma.selection())).toContain('b');
  await expect.poll(async () => (await info()).calls).toBeGreaterThan(200);
  await page.screenshot({ path: 'test-results/109b-large-assembly-picked.png' });
  // nothing selected or under the mouse: instanced again
  await page.keyboard.press('Escape');
  await page.mouse.move(700, 150);
  await expect.poll(async () => (await info()).calls).toBeLessThan(20);
});
