import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

const model = {
  format: 'forma',
  version: 1,
  name: 'Halter',
  units: 'm',
  features: [
    { id: 'r1', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 0.12, h: 0.08 },
    { id: 'p1', type: 'pushpull', name: 'Grundplatte', target: 'r1', distance: 0.01 },
    { id: 'c1', type: 'circle', name: 'Kreis 1', cx: 0.06, cy: 0.04, r: 0.008, elevation: 0.01 },
    { id: 'p2', type: 'pushpull', name: 'Bolzen', target: 'c1', distance: 0.05 },
  ],
  parts: [
    { id: 'P1', name: 'Grundplatte', bodies: ['p1'] },
    { id: 'P2', name: 'Bolzen', bodies: ['p2'] },
  ],
};

type Snap = { view: string; x: number; y: number; vx: number; vy: number };

test('drawing with two parts: assembly sheet plus one sheet per part, marks stay on their sheet', async ({ page }) => {
  test.setTimeout(150_000);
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
  await expect(page.getByTestId('sheet-page-0')).toContainText('Blatt 1: Halter');
  await expect(page.getByTestId('sheet-page-1')).toContainText('Blatt 2: Grundplatte');
  await expect(page.getByTestId('sheet-page-2')).toContainText('Blatt 3: Bolzen');

  // sheet 3 shows only the pin: Ø16, 50 high
  await page.getByTestId('sheet-page-2').click();
  await expect(page.getByTestId('sheet-page-2')).toHaveAttribute('aria-selected', 'true');
  const download = page.waitForEvent('download');
  await page.getByTestId('drawing-download').click();
  const d = await download;
  expect(d.suggestedFilename()).toContain('blatt3');
  const svg = readFileSync(await d.path(), 'utf8');
  expect(svg).toContain('data-testid="sheet-title">Bolzen<');
  expect(svg).toContain('Blatt 3/3');
  expect(svg).toMatch(/>50</);
  expect(svg).not.toMatch(/>120</);

  // a dimension set on sheet 2 is not on sheet 1
  await page.getByTestId('sheet-page-1').click();
  await expect(page.getByTestId('sheet-page-1')).toHaveAttribute('aria-selected', 'true');
  const snaps = await page.evaluate(() => (window as any).__forma.drawingSnaps() as Snap[]);
  const top = snaps.filter((s) => s.view === 'top');
  const minX = Math.min(...top.map((s) => s.vx));
  const maxX = Math.max(...top.map((s) => s.vx));
  const minY = Math.min(...top.map((s) => s.vy));
  const a = top.find((s) => Math.abs(s.vx - minX) < 1e-6 && Math.abs(s.vy - minY) < 1e-6)!;
  const b = top.find((s) => Math.abs(s.vx - maxX) < 1e-6 && Math.abs(s.vy - minY) < 1e-6)!;
  const canvas = page.getByTestId('sheet-canvas');
  const box = (await canvas.locator('img').boundingBox())!;
  const click = async (s: Snap) => page.mouse.click(box.x + (s.x / 420) * box.width, box.y + (s.y / 297) * box.height);
  await page.getByTestId('drawing-dim').click();
  await click(a);
  await click(b);
  await expect(page.getByTestId('sheet-dim-0')).toContainText('120 mm');
  const dims = await page.evaluate(() => JSON.parse(localStorage.getItem('forma.autosave.v1') ?? '{}').sheet.dims);
  expect(dims[0]).toMatchObject({ sheet: 1 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/112-drawing-sheets.png' });
  await page.getByTestId('sheet-page-0').click();
  await expect(page.getByTestId('sheet-dim-0')).toHaveCount(0);
});
