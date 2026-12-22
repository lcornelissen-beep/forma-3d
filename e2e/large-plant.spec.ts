import { expect, test } from '@playwright/test';
import { addKit, buildMachine } from '../src/core/machineKit';
import { emptyDocument } from '../src/core/model';

// a whole tape line plus a slitter: ~600 bodies in ~90 parts
const plant = () => addKit(addKit(emptyDocument('Anlage'), buildMachine('tape_line', {}, 'de')), buildMachine('slitter_rewinder', {}, 'de'));

type Forma = { renderInfo(): { calls: number }; buildMs(): number; project(x: number, y: number, z: number): { x: number; y: number } };

test('large plant: static bodies merged, names only on mouse-over, hovering does not rebuild the scene', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
  }, plant());
  await page.reload();
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 180_000 });
  const f = () => (window as unknown as { __forma: Forma }).__forma;
  await expect.poll(async () => Number(await page.locator('canvas[data-merged]').getAttribute('data-merged')), { timeout: 20_000 }).toBeGreaterThan(300);
  expect((await page.evaluate(() => (window as unknown as { __forma: Forma }).__forma.renderInfo())).calls).toBeLessThan(1000);
  // no permanent labels
  await expect(page.getByTestId('part-label')).toHaveCount(0);
  await expect(page.getByTestId('hover-tip')).toBeHidden();
  // sweep the mouse until it is over a part: its name shows next to the cursor
  const before = await page.evaluate(() => (window as unknown as { __forma: Forma }).__forma.buildMs());
  let named = '';
  for (let y = 300; y < 650 && !named; y += 25)
    for (let x = 300; x < 1150 && !named; x += 40) {
      await page.mouse.move(x, y);
      if (await page.getByTestId('hover-tip').isVisible()) named = (await page.getByTestId('hover-tip').textContent()) ?? '';
    }
  expect(named.length).toBeGreaterThan(2);
  await page.screenshot({ path: 'test-results/120-large-plant-hover.png' });
  // hovering only moved the highlight: the scene was not rebuilt (same build time value)
  expect(await page.evaluate(() => (window as unknown as { __forma: Forma }).__forma.buildMs())).toBe(before);
  void f;
});
