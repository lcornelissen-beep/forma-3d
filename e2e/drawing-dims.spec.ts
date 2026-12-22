import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

const model = {
  format: 'forma',
  version: 1,
  name: 'Platte',
  units: 'm',
  features: [
    { id: 'r', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 0.1, h: 0.06 },
    { id: 'p', type: 'pushpull', name: 'Platte', target: 'r', distance: 0.01 },
    { id: 'c', type: 'circle', name: 'Kreis 1', cx: 0.03, cy: 0.02, r: 0.005, elevation: 0.01 },
    { id: 'q', type: 'pushpull', name: 'Loch 1', target: 'c', distance: -0.01 },
  ],
};

type Snap = { view: string; x: number; y: number; vx: number; vy: number };

test('drawing: dimensions set by hand snap to corners and hole centres, flip, delete, export', async ({ page }) => {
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
  await page.waitForTimeout(1200);
  await page.getByTestId('make-drawing').click();
  await expect(page.getByTestId('drawing-dialog')).toBeVisible({ timeout: 60_000 });

  const snaps = await page.evaluate(() => (window as any).__forma.drawingSnaps() as Snap[]);
  const top = snaps.filter((s) => s.view === 'top');
  expect(top.length).toBeGreaterThan(4);
  const minX = Math.min(...top.map((s) => s.vx));
  const minY = Math.min(...top.map((s) => s.vy));
  const corner = top.find((s) => Math.abs(s.vx - minX) < 1e-6 && Math.abs(s.vy - minY) < 1e-6)!;
  // the hole centre: 30 mm from the left edge
  const centre = top.find((s) => Math.abs(s.vx - minX - 30) < 0.01)!;
  expect(corner).toBeTruthy();
  expect(centre).toBeTruthy();

  const canvas = page.getByTestId('sheet-canvas');
  const box = (await canvas.locator('img').boundingBox())!;
  const click = async (s: Snap) => page.mouse.click(box.x + (s.x / 420) * box.width, box.y + (s.y / 297) * box.height);

  await page.getByTestId('drawing-dim').click();
  await expect(canvas).toContainText('Ersten Punkt');
  await click(corner);
  await expect(page.getByTestId('sheet-dim-first')).toBeVisible();
  await click(centre);
  await expect(page.getByTestId('sheet-dim-0')).toContainText('30 mm');
  await expect(page.getByTestId('sheet-dim-0')).toContainText('Draufsicht');
  await expect(page.getByTestId('sheet-dim-0')).toContainText('↔');
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/111-drawing-dims.png' });
  await page.getByTestId('sheet-dim-flip-0').click();
  const dims = await page.evaluate(() => JSON.parse(localStorage.getItem('forma.autosave.v1') ?? '{}').sheet.dims);
  expect(dims).toHaveLength(1);
  expect(dims[0]).toMatchObject({ view: 'top', dir: 'h', off: 8 });

  const download = page.waitForEvent('download');
  await page.getByTestId('drawing-download').click();
  const svg = readFileSync(await (await download).path(), 'utf8');
  expect(svg).toContain('class="dimension manual"');
  expect(svg).toMatch(/class="dim">30</);

  // datum A on the plate's top-left corner, then a perpendicularity frame to A at the hole centre
  await page.getByTestId('drawing-dim').click(); // dimension mode off
  await page.getByTestId('gdt-datum-place').click();
  await expect(canvas).toContainText('Punkt anklicken');
  await click(corner);
  await expect(page.getByTestId('gdt-0')).toContainText('Bezug A');
  await page.getByTestId('gdt-sym').selectOption('perpendicularity');
  await page.getByTestId('gdt-value').fill('0,02');
  await page.getByTestId('gdt-datum').selectOption('A');
  await page.getByTestId('gdt-place').click();
  await click(centre);
  await expect(page.getByTestId('gdt-1')).toContainText('Rechtwinkligkeit 0,02 | A');
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/111b-drawing-gdt.png' });
  const download2 = page.waitForEvent('download');
  await page.getByTestId('drawing-download').click();
  const svg2 = readFileSync(await (await download2).path(), 'utf8');
  expect(svg2).toContain('data-gdt="perpendicularity"');
  expect(svg2).toContain('data-datum="A"');
  const dxf = page.waitForEvent('download');
  await page.getByTestId('drawing-dxf').click();
  expect(readFileSync(await (await dxf).path(), 'latin1')).toContain('0,02');

  // delete removes the dimension
  await page.getByTestId('sheet-dim-del-0').click();
  await expect(page.getByTestId('sheet-dim-0')).toHaveCount(0);
});
