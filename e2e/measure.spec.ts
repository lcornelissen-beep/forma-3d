import { expect, test } from '@playwright/test';

const model = {
  format: 'forma',
  version: 1,
  name: 'Messen',
  units: 'm',
  features: [
    { id: 'r1', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 0.2, h: 0.1 },
    { id: 'p1', type: 'pushpull', name: 'Platte', target: 'r1', distance: 0.02, material: 'steel' },
    { id: 'r2', type: 'rect', name: 'Rechteck 2', x: 0.3, y: 0, w: 0.05, h: 0.05 },
    { id: 'p2', type: 'pushpull', name: 'Klotz', target: 'r2', distance: 0.05 },
  ],
};

test('measure: distance, angle, parallel faces, corner snap and mass properties', async ({ page }) => {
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
  const at = (x: number, y: number, z: number) => page.evaluate(([a, b, c]) => (window as any).__forma.project(a, b, c) as { x: number; y: number }, [x, y, z]);

  await page.keyboard.press('m');
  await expect(page.getByTestId('measure-panel')).toBeVisible();

  // top of the plate and top of the block: parallel faces 30 mm apart
  let p = await at(0.1, 0.02, 0.05);
  await page.mouse.click(p.x, p.y);
  await expect(page.getByTestId('measure-point')).toBeVisible();
  p = await at(0.325, 0.05, 0.025);
  await page.mouse.click(p.x, p.y);
  await expect(page.getByTestId('measure-normal')).toHaveText('30 mm');
  await expect(page.getByTestId('measure-angle')).toHaveText('0°');

  // the plate is steel: 200 × 100 × 20 mm = 400 cm³ = 3,14 kg (mass of the last picked body: the block has no material)
  await expect(page.getByTestId('mass-mass')).toContainText('ohne Material');

  // top face and the plate's front face: 90°, the plate's mass properties
  p = await at(0.1, 0.02, 0.05);
  await page.mouse.click(p.x, p.y);
  p = await at(0.1, 0.01, 0.1);
  await page.mouse.click(p.x, p.y);
  await expect(page.getByTestId('measure-angle')).toHaveText('90°');
  await expect(page.getByTestId('mass-volume')).toHaveText('400 cm³', { timeout: 60_000 });
  await expect(page.getByTestId('mass-mass')).toHaveText('3,14 kg');
  await expect(page.getByTestId('mass-center')).toHaveText('100 mm, 10 mm, 50 mm');

  // corner snap: a click 5 px off the corner lands exactly on it
  const corner = await at(0.2, 0.02, 0.1);
  await page.mouse.click(corner.x - 5, corner.y + 4);
  await expect(page.getByTestId('measure-point')).toHaveText(/200 mm, 20 mm, 100 mm/);

  // Esc ends the tool, the properties come back
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('measure-panel')).toHaveCount(0);
});
