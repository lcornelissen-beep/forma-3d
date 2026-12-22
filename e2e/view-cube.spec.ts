import { expect, test } from '@playwright/test';

const model = {
  format: 'forma', version: 1, name: 'Würfel', units: 'm',
  features: [
    { id: 'r', type: 'rect', name: 'Quader', x: 0, y: 0, w: 0.06, h: 0.04 },
    { id: 'pp', type: 'pushpull', name: 'Quader', target: 'r', distance: 0.03 },
  ],
};

test('view cube: faces, edges and corners line up the view', async ({ page }) => {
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
  const dir = async () => {
    const c = await page.evaluate(() => (window as any).__forma.camera());
    const d = c.position.map((v: number, i: number) => v - c.target[i]);
    const l = Math.hypot(...d);
    return d.map((v: number) => Math.round((v / l) * 100) / 100);
  };
  const click = async (key: string) => {
    const p = await page.evaluate((k) => (window as any).__forma.gizmoPoint(k), key);
    expect(p, key).not.toBeNull();
    await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(800);
  };
  // iso start: top, front and right are visible
  await page.getByTestId('gizmo').scrollIntoViewIfNeeded();
  await click('0,0,1');
  expect(await dir()).toEqual([0, 0, 1]);
  // from the front only the front face shows: its right edge strip turns to front-right
  await click('1,0,1');
  const e = await dir();
  expect(e[0]).toBeCloseTo(0.71, 1);
  expect(e[2]).toBeCloseTo(0.71, 1);
  // a corner: three-quarter view from above, front, right
  await click('1,1,1');
  const c = await dir();
  for (const v of c) expect(v).toBeCloseTo(0.58, 1);
  await page.screenshot({ path: 'test-results/view-cube.png' });
  await page.screenshot({ path: 'test-results/view-cube-zoom.png', clip: { x: 0, y: 760, width: 200, height: 140 } });
  await click('0,1,0');
  const t = await dir();
  expect(t[1]).toBeCloseTo(1, 2);
});
