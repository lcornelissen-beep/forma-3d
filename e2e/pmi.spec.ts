import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const model = {
  format: 'forma',
  version: 1,
  name: 'Lagerbock',
  units: 'm',
  features: [
    { id: 'r1', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 0.06, h: 0.04 },
    { id: 'p1', type: 'pushpull', name: 'Block', target: 'r1', distance: 0.02 },
    { id: 'c1', type: 'circle', name: 'Kreis 1', cx: 0.1, cy: 0.02, r: 0.01 },
    { id: 'p2', type: 'pushpull', name: 'Welle', target: 'c1', distance: 0.03 },
  ],
};

test('tolerances on the 3D model: datum, flatness, perpendicularity, fit on a shaft, surface; they show in the model and in the drawing', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.more', '1');
    localStorage.setItem('forma.unit.model', 'mm');
    localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
  }, model);
  await page.reload();
  await page.waitForTimeout(1500);
  const P = (x: number, y: number, z: number) => page.evaluate(([x, y, z]) => (window as any).__forma.project(x, y, z) as { x: number; y: number }, [x, y, z]);
  const canvas = page.locator('canvas').first();
  const pick = async (x: number, y: number, z: number) => {
    const q = await P(x, y, z);
    await page.mouse.click(q.x, q.y);
  };

  // bottom face would be hidden: take the front face of the block as datum A
  await page.getByTestId('pick-face').click();
  await pick(0.03, 0.01, 0.04);
  const section = page.getByTestId('pmi-section');
  await expect(section).toBeVisible();
  await page.getByTestId('pmi-kind-datum').click();
  await expect(section).toContainText('Bezug A');
  await page.getByTestId('pmi-add').click();
  await expect(canvas).toHaveAttribute('data-pmi', '1');

  // top face: flatness 0,05 and perpendicularity to A
  await pick(0.03, 0.02, 0.02);
  await page.getByTestId('pmi-kind-gdt').click();
  await page.getByTestId('pmi-sym').selectOption('flatness');
  await page.getByTestId('pmi-value').fill('0,05');
  await page.getByTestId('pmi-add').click();
  await page.getByTestId('pmi-sym').selectOption('perpendicularity');
  await expect(page.getByTestId('pmi-add')).toBeDisabled();
  await page.getByTestId('pmi-datum').selectOption('A');
  await page.getByTestId('pmi-value').fill('0,02');
  await page.getByTestId('pmi-add').click();
  await expect(page.getByTestId('pmi-list')).toContainText('⊥ 0,02 | A');

  // the round face of the shaft: FORMA sees a shaft ⌀ 20 and offers shaft fits
  await pick(0.11, 0.015, 0.02);
  await expect(page.getByTestId('pmi-cyl')).toHaveText('Welle ⌀ 20 mm');
  await page.getByTestId('pmi-fit').selectOption('g6');
  await expect(page.getByTestId('pmi-fit-note')).toContainText('−0,007');
  await page.getByTestId('pmi-add').click();
  await page.getByTestId('pmi-kind-surface').click();
  await page.getByTestId('pmi-ra').selectOption('0.8');
  await page.getByTestId('pmi-add').click();
  await expect(canvas).toHaveAttribute('data-pmi', '5');
  const labels = page.getByTestId('pmi-label');
  await expect(labels).toHaveCount(5);
  await expect(page.locator('.pmi-label.fit')).toHaveText('⌀20 g6 (−0,007/−0,020)');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.getByTestId('zoom-fit').click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'test-results/127-pmi-model.png' });

  // one undo step per note
  await page.keyboard.press('Control+z');
  await expect(labels).toHaveCount(4);
  await page.keyboard.press('Control+y');
  await expect(labels).toHaveCount(5);

  // the drawing takes them over: fit at the shaft, frames and datum on the views, surface symbol
  await page.getByTestId('make-drawing').click();
  await expect(page.getByTestId('drawing-dialog')).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/128-pmi-drawing.png' });
  const download = page.waitForEvent('download');
  await page.getByTestId('drawing-download').click();
  const svg = readFileSync(await (await download).path(), 'utf8');
  expect(svg.match(/data-pmi="1" class="gdt"/g)).toHaveLength(2);
  expect(svg).toContain('data-gdt="perpendicularity"');
  expect(svg).toMatch(/data-pmi="1" class="datum" data-datum="A"/);
  expect(svg).toContain('data-ra="Ra 0,8"');
  expect(svg).toMatch(/data-note="Ø20 g6[^"]*"/);
});
