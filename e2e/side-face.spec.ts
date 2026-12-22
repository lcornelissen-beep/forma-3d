import { expect, test, type Page } from '@playwright/test';

const forma = (page: Page) => ({
  project: (x: number, y: number, z: number) =>
    page.evaluate(([a, b, c]) => (window as any).__forma.project(a, b, c) as { x: number; y: number }, [x, y, z]),
  size: () => page.evaluate(() => (window as any).__forma.modelSize() as number[]),
  tris: () => page.evaluate(() => (window as any).__forma.triangles() as number),
});

test('draw on side faces: pocket into a box and pull a boss out of it', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.more', '1');
    localStorage.setItem('forma.unit.model', 'm');
    localStorage.setItem('forma.unit.arch', 'm');
  });
  await page.reload();
  const box = (await page.getByTestId('viewport-canvas').boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const history = page.getByTestId('history');
  const f = forma(page);

  // box 4 × 3 m, 2 m high
  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(600);
  await page.keyboard.press('r');
  await page.mouse.move(cx - 150, cy - 100);
  await page.mouse.click(cx - 150, cy - 100);
  await page.mouse.move(cx - 100, cy - 50);
  await page.keyboard.type('4;3');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await page.keyboard.press('p');
  await page.mouse.move(cx - 110, cy - 60);
  await page.waitForTimeout(200);
  await page.mouse.click(cx - 100, cy - 50);
  await page.keyboard.type('2');
  await page.keyboard.press('Enter');
  await expect(history).toContainText('Hochziehen 1');
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  await history.getByText('Rechteck 1').click();
  const num = async (id: string) => Number((await page.getByTestId(id).inputValue()).replace(' m', '').replace(',', '.'));
  const x0 = await num('prop-x');
  const z0 = await num('prop-y');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.waitForTimeout(900);
  const size0 = await f.size();

  // rectangle on the front face (plan y = z0 + 3)
  await page.keyboard.press('r');
  const a = await f.project(x0 + 1, 0.5, z0 + 3);
  const b = await f.project(x0 + 2, 1.5, z0 + 3);
  await page.mouse.move(a.x, a.y);
  await page.mouse.click(a.x, a.y);
  await page.mouse.move(b.x, b.y);
  await page.mouse.click(b.x, b.y);
  await expect(history).toContainText('Rechteck 2');
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  await history.getByText('Rechteck 2').click();
  await expect(page.getByTestId('prop-on-face')).toBeVisible();
  await expect(page.getByTestId('dim-rect-w')).toHaveText('1,00 m');
  await expect(page.getByTestId('dim-rect-h')).toHaveText('1,00 m');
  await page.keyboard.press('Escape');

  // push it 50 cm into the box → pocket (the box keeps its size, the kernel cuts it)
  await page.keyboard.press('p');
  const mid = await f.project(x0 + 1.5, 1, z0 + 3);
  await page.mouse.move(mid.x, mid.y);
  await page.waitForTimeout(200);
  await page.mouse.click(mid.x, mid.y);
  await page.keyboard.type('-0,5');
  await page.keyboard.press('Enter');
  await expect(history).toContainText('Hochziehen 2');
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  const size1 = await f.size();
  expect(size1[0]).toBeCloseTo(size0[0], 2);
  expect(size1[2]).toBeCloseTo(size0[2], 2);
  expect(await f.tris()).toBeGreaterThan(12);
  await page.keyboard.press('Escape');

  // circle on the right face (x = x0 + 4), pulled out 1 m → the model gets 1 m wider
  await page.keyboard.press('c');
  const c0 = await f.project(x0 + 4, 1, z0 + 1.5);
  const c1 = await f.project(x0 + 4, 1, z0 + 2);
  await page.mouse.move(c0.x, c0.y);
  await page.mouse.click(c0.x, c0.y);
  await page.mouse.move(c1.x, c1.y);
  await page.mouse.click(c1.x, c1.y);
  await expect(history).toContainText('Kreis 1');
  await page.keyboard.press('Escape');
  await page.keyboard.press('p');
  const cm = await f.project(x0 + 4, 1.1, z0 + 1.4);
  await page.mouse.move(cm.x, cm.y);
  await page.waitForTimeout(200);
  await page.mouse.click(cm.x, cm.y);
  await page.keyboard.type('1');
  await page.keyboard.press('Enter');
  await expect(history).toContainText('Hochziehen 3');
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await expect.poll(async () => (await f.size())[0]).toBeCloseTo(size0[0] + 1, 2);
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/side-face.png' });

  // undo removes the boss again
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await f.size())[0]).toBeCloseTo(size0[0], 2);
});
