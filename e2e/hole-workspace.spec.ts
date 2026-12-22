import { expect, test, type Page } from '@playwright/test';

const project = (page: Page, x: number, y: number, z: number) =>
  page.evaluate(([a, b, c]) => (window as any).__forma.project(a, b, c) as { x: number; y: number }, [x, y, z]);

test('hole wizard on a sketched circle and on a side face; architecture has its own workspace', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.more', '1');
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
  const quick = page.getByTestId('quick-panel');

  // modelling workspace: no walls, doors, storeys
  await expect(page.getByTestId('ws-model')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('tool-wall')).toHaveCount(0);
  await expect(page.getByTestId('storeys')).toHaveCount(0);
  await expect(page.getByTestId('tool-hole')).toBeVisible();

  // a plate 0,4 × 0,3 m, 0,1 m thick (rectangle → height pop-up)
  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(600);
  await page.keyboard.press('r');
  await page.mouse.move(cx - 150, cy - 100);
  await page.mouse.click(cx - 150, cy - 100);
  await page.mouse.move(cx - 100, cy - 50);
  await page.keyboard.type('0,4;0,3');
  await page.keyboard.press('Enter');
  await page.keyboard.type('0,1');
  await page.keyboard.press('Enter');
  await expect(history).toContainText('Hochziehen 1');
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  await history.getByText('Rechteck 1').click();
  const num = async (id: string) => Number((await page.getByTestId(id).inputValue()).replace(' m', '').replace(',', '.'));
  const x0 = await num('prop-x');
  const z0 = await num('prop-y');
  await page.keyboard.press('Escape');
  await page.keyboard.press('f');
  await page.waitForTimeout(700);

  // circle on the top face marks where the hole goes; Esc keeps it as a sketch
  await page.keyboard.press('c');
  const c0 = await project(page, x0 + 0.1, 0.1, z0 + 0.1);
  const c1 = await project(page, x0 + 0.12, 0.1, z0 + 0.1);
  await page.mouse.move(c0.x, c0.y);
  await page.mouse.click(c0.x, c0.y);
  await page.mouse.move(c1.x, c1.y);
  await page.keyboard.type('0,02');
  await page.keyboard.press('Enter');
  await expect(history).toContainText('Kreis 1');
  await page.keyboard.press('Escape');

  // hole tool: click the circle → counterbore for M8 at its center
  await page.keyboard.press('h');
  await expect(page.getByTestId('tool-hole')).toHaveAttribute('aria-pressed', 'true');
  const hc = await project(page, x0 + 0.1, 0.1, z0 + 0.1);
  await page.mouse.move(hc.x, hc.y);
  await page.mouse.click(hc.x, hc.y);
  await expect(history).toContainText('Bohrung 1');
  await expect(quick).toContainText('Bohrung');
  await page.getByTestId('hole-kind-counterbore').click();
  await page.getByTestId('hole-size-M8').click();
  await expect(history).toContainText('M8');
  await expect(page.getByTestId('hole-kind-counterbore')).toHaveClass(/on/);
  await page.getByTestId('quick-done').click();
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await expect(history.locator('.has-error')).toHaveCount(0);

  // OK ends the hole tool (as in SolidWorks); the next hole starts with H again
  await expect(page.getByTestId('tool-select')).toHaveAttribute('aria-pressed', 'true');
  // second hole into the front face: tapped M6, 2 cm deep
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.waitForTimeout(800);
  await page.keyboard.press('h');
  const f = await project(page, x0 + 0.3, 0.05, z0 + 0.3);
  await page.mouse.move(f.x, f.y);
  await page.mouse.click(f.x, f.y);
  await expect(history).toContainText('Bohrung 2');
  await page.getByTestId('hole-kind-thread').click();
  await page.getByTestId('hole-size-M6').click();
  await page.getByTestId('hole-blind').click();
  await page.getByTestId('prop-hole-depth').fill('2cm');
  await page.getByTestId('prop-hole-depth').press('Enter');
  await expect(history).toContainText('M6 × 0,02 m');
  // the screw is shown in the hole while the window is open, and the thread as a cosmetic thread
  await expect(page.getByTestId('viewport-canvas')).toHaveAttribute('data-hole-decor', '1/1');
  // a second click while the window is open moves this hole instead of adding another one
  const holePoint = async () => (await page.evaluate(() => (window as any).__forma.features() as any[])).find((x) => x.name === 'Bohrung 2').point.x;
  const before = await holePoint();
  const f2 = await project(page, x0 + 0.2, 0.05, z0 + 0.3);
  await page.mouse.move(f2.x, f2.y);
  await page.mouse.click(f2.x, f2.y);
  await expect.poll(holePoint).not.toBeCloseTo(before, 3);
  await expect(history).not.toContainText('Bohrung 3');
  await page.screenshot({ path: 'test-results/hole-ghost.png' });
  await page.getByTestId('quick-done').click();
  await expect(page.getByTestId('viewport-canvas')).toHaveAttribute('data-hole-decor', '1/0');
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await expect(history.locator('.has-error')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.keyboard.press('f');
  await page.waitForTimeout(900);
  await page.screenshot({ path: 'test-results/holes.png' });

  // architecture workspace: wall tools and storeys, no hole tool
  await page.getByTestId('ws-arch').click();
  await expect(page.getByTestId('tool-wall')).toBeVisible();
  await expect(page.getByTestId('tool-stair')).toBeVisible();
  await expect(page.getByTestId('storeys')).toBeVisible();
  await expect(page.getByTestId('tool-hole')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/workspace-arch.png' });
  // the H shortcut switches back
  await page.keyboard.press('h');
  await expect(page.getByTestId('ws-model')).toHaveAttribute('aria-pressed', 'true');
});
