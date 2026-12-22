import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const model = {
  format: 'forma',
  version: 1,
  name: 'Gewindebolzen',
  units: 'm',
  features: [
    { id: 'c1', type: 'circle', name: 'Kreis 1', cx: 0, cy: 0, r: 0.004 },
    { id: 'p1', type: 'pushpull', name: 'Bolzen', target: 'c1', distance: 0.03 },
    { id: 'c2', type: 'circle', name: 'Kreis 2', cx: 0, cy: 0, r: 0.008, elevation: 0.03 },
    { id: 'p2', type: 'pushpull', name: 'Bund', target: 'c2', distance: 0.006 },
    { id: 'b1', type: 'boolean', name: 'Vereinen', op: 'union', target: 'p1', tool: 'p2' },
  ],
};

test('external thread on a shaft: size from the diameter, cosmetic then real; library bolts bring theirs; drawing writes M8', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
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
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  const P = (x: number, y: number, z: number) => page.evaluate(([x, y, z]) => (window as any).__forma.project(x, y, z) as { x: number; y: number }, [x, y, z]);
  const canvas = page.locator('canvas').first();

  await page.getByTestId('pick-face').click();
  const q = await P(0, 0.012, 0.004);
  await page.mouse.click(q.x, q.y);
  const sec = page.getByTestId('thread-section');
  await expect(sec).toBeVisible();
  await expect(page.getByTestId('thread-size')).toHaveValue('M8');
  // starts at the free end (bottom), length typed in mm
  await page.getByTestId('thread-length').fill('20');
  await page.getByTestId('thread-length').press('Enter');
  await page.getByTestId('thread-add').click();
  await expect(canvas).toHaveAttribute('data-ext-threads', '1');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('forma.autosave.v1') ?? '{}').threads);
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({ body: 'p1', size: 'M8', length: 0.02 });
  expect(saved[0].start[1]).toBeCloseTo(0, 6);
  expect(saved[0].dir[1]).toBeCloseTo(1, 6);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.getByTestId('zoom-fit').click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/129-thread-cosmetic.png' });

  // real geometry: the kernel cuts the helix, the cosmetic band goes away
  await page.getByTestId('pick-face').click();
  await page.mouse.click(q.x, q.y);
  await page.locator('[data-testid^="thread-real-"]').check();
  await expect(canvas).toHaveAttribute('data-ext-threads', '0');
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 120_000 });
  await expect(page.getByTestId('history').locator('.has-error')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  // close up: the groove reaches the root diameter (many more triangles than the plain shaft)
  expect(await page.evaluate(() => (window as any).__forma.triangles())).toBeGreaterThan(10_000);
  await page.evaluate(() => (window as any).__forma.lookAt([0.03, 0.022, 0.03], [0, 0.014, 0]));
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/130-thread-real.png' });

  // drawing: the round body is called out as M8
  await page.getByTestId('make-drawing').click();
  await expect(page.getByTestId('drawing-dialog')).toBeVisible({ timeout: 90_000 });
  const download = page.waitForEvent('download');
  await page.getByTestId('drawing-download').click();
  const svg = readFileSync(await (await download).path(), 'utf8');
  expect(svg).toContain('data-note="M8"');
  await page.getByTestId('drawing-close').click();
});

test('a hex bolt from the library comes with its cosmetic thread', async ({ page }) => {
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
  await page.getByTestId('open-palette').click();
  await page.getByTestId('palette-input').fill('normteile');
  await page.keyboard.press('Enter');
  await page.getByTestId('std-search').fill('DIN912 M10');
  await page.getByTestId('std-insert').click();
  await expect(page.locator('canvas').first()).toHaveAttribute('data-ext-threads', '1');
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await page.getByRole('button', { name: 'Iso', exact: true }).click();
  await page.getByTestId('zoom-fit').click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'test-results/131-bolt-thread.png' });
});
