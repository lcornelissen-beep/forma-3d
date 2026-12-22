import { expect, test } from '@playwright/test';

test('IFC import: an exported house comes back as editable walls, openings, slabs and roof', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.unit.model', 'm');
    localStorage.setItem('forma.unit.arch', 'm');
  });
  await page.reload();
  const box = (await page.getByTestId('viewport-canvas').boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const history = page.getByTestId('history');

  // a room with slabs, a window and a gable roof
  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(600);
  await page.keyboard.press('g');
  await page.mouse.move(cx - 150, cy - 100);
  await page.mouse.click(cx - 150, cy - 100);
  await page.mouse.move(cx - 100, cy - 50);
  await page.keyboard.type('8;6');
  await page.keyboard.press('Enter');
  await expect(history).toContainText('Decke 1');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  const wall = await page.evaluate(() => (window as any).__forma.features()[0] as { points: { x: number; y: number }[]; thickness: number });
  const a = wall.points[0];
  const b = wall.points[1];
  const out = (a.y + b.y) / 2 + (a.y <= wall.points[2].y ? -1 : 1) * wall.thickness / 2;
  const win = await page.evaluate(([x, z]) => (window as any).__forma.project(x, 1.5, z) as { x: number; y: number }, [(a.x + b.x) / 2, out]);
  await page.keyboard.press('n');
  await page.mouse.move(win.x, win.y);
  await page.mouse.click(win.x, win.y);
  await expect(history).toContainText('Fenster 1');
  await page.keyboard.press('Escape');

  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), page.getByTestId('export-ifc').click()]);
  const file = (await download.path())!;

  // fresh drawing, then import the file again
  await page.evaluate(() => {
    for (const k of Object.keys(localStorage)) if (!['forma.pin', 'forma.level', 'forma.lang', 'forma.tutorialDone', 'forma.unit.model', 'forma.unit.arch'].includes(k)) localStorage.removeItem(k);
  });
  await page.reload();
  await expect(page.getByTestId('history')).not.toContainText('Raum 1');
  await page.keyboard.press('g');
  await page.keyboard.press('Escape');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('import-ifc').click()]);
  await chooser.setFiles(file);
  await expect(page.locator('.toast').last()).toContainText('IFC importiert', { timeout: 60_000 });
  await expect(history).toContainText('Wand 1');
  await expect(history).toContainText('Fenster 1');
  const feats = await page.evaluate(() => (window as any).__forma.features() as { type: string; closed?: boolean; thickness?: number }[]);
  const walls = feats.filter((f) => f.type === 'wall');
  expect(walls).toHaveLength(1);
  expect(walls[0].closed).toBe(true);
  expect(walls[0].thickness).toBeCloseTo(wall.thickness, 2);
  expect(feats.filter((f) => f.type === 'opening')).toHaveLength(1);
  expect(feats.filter((f) => f.type === 'pushpull').length).toBeGreaterThanOrEqual(2);
  await expect(history.locator('.has-error')).toHaveCount(0);
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/ifc-import.png' });
});
