import { expect, test } from '@playwright/test';

// a failure on a slow runner cannot be watched: print where the view and the wall stood
test.afterEach(async ({ page }, info) => {
  if (info.status === info.expectedStatus) return;
  const state = await page.evaluate(() => {
    const f = (window as any).__forma;
    return { origin: f.project(0, 0, 0), x: f.project(1, 0, 0), y: f.project(0, 1, 0), z: f.project(0, 0, 1), camera: f.camera(), state: f.state(), features: f.features() };
  });
  console.log(`${info.title}: ${JSON.stringify(state)}`);
});

test('draw a room with walls, place a door and a window', async ({ page }) => {
  test.setTimeout(120_000);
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
  const canvas = page.getByTestId('viewport-canvas');
  const box = (await canvas.boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const history = page.getByTestId('history');
  const click = async (x: number, y: number) => {
    await page.mouse.move(x, y);
    await page.mouse.click(x, y);
  };
  const type = async (v: string) => {
    await page.keyboard.type(v);
    await page.keyboard.press('Enter');
  };
  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(600);

  // Room 6 × 4 m with typed lengths, closed by clicking the start point
  await page.keyboard.press('w');
  await expect(page.getByTestId('tool-wall')).toHaveAttribute('aria-pressed', 'true');
  await click(cx - 250, cy - 150);
  await page.mouse.move(cx - 150, cy - 150);
  await type('6');
  await page.mouse.move(cx + 245, cy);
  await type('4');
  await page.mouse.move(cx, cy + 180);
  await type('6');
  await click(cx - 250, cy - 150);
  await expect(history).toContainText('Wand 1');
  await expect(canvas).toHaveAttribute('data-kernel-bodies', '1', { timeout: 60_000 });
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  await history.getByText('Wand 1').click();
  await expect(page.getByTestId('prop-thickness')).toHaveValue('0,24 m');
  await expect(page.locator('.readonly dd').first()).toHaveText('20,00 m');

  // Door in the first wall, window in the second
  await page.getByTestId('wall-add-door').click();
  await click(cx - 200, cy - 150);
  await expect(history).toContainText('Tür 1');
  await expect(page.getByTestId('prop-sill')).toHaveValue('0,00 m');
  await page.keyboard.press('n');
  await click(cx + 245, cy);
  await expect(history).toContainText('Fenster 1');
  await expect(page.getByTestId('prop-sill')).toHaveValue('0,90 m');
  await page.waitForTimeout(300);
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await expect(history.locator('.has-error')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.getByTestId('zoom-fit').click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/80-room.png' });
});

test('slow computer: clicks right after a view change land in the new view, not in the last drawn one', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.more', '1');
    // about one picture per second
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (f) => window.setTimeout(() => raf(f), 900);
  });
  await page.goto('/');
  await page.waitForTimeout(2500);
  const box = (await page.getByTestId('viewport-canvas').boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(400);
  await page.keyboard.press('w');
  await expect(page.getByTestId('tool-wall')).toHaveAttribute('aria-pressed', 'true');
  // the wall tool moves on to house scale and keeps the top view that was just asked for
  await page.waitForTimeout(400);
  for (const [x, y] of [[-250, -150], [150, -150], [150, 150]]) {
    await page.mouse.move(cx + x, cy + y);
    await page.mouse.click(cx + x, cy + y);
  }
  await page.keyboard.press('Enter');
  type Wall = { type: string; points: { x: number; y: number }[] };
  const wall = () => page.evaluate(() => ((window as any).__forma.features() as Wall[]).find((f) => f.type === 'wall')?.points ?? []);
  await expect.poll(async () => (await wall()).length).toBe(3);
  const [a, b, c] = await wall();
  expect(b.y).toBeCloseTo(a.y, 3);
  expect(c.x).toBeCloseTo(b.x, 3);
});

test('slow computer: a view change caught halfway does not change the scale of the view', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.unit.model', 'm');
    localStorage.setItem('forma.unit.arch', 'm');
    // pictures are drawn only while the test lets them
    const raf = window.requestAnimationFrame.bind(window);
    const w = window as any;
    w.__held = [];
    window.requestAnimationFrame = (f) => (w.__hold ? w.__held.push(f) : raf(f));
    w.__release = () => { w.__hold = false; for (const f of w.__held.splice(0)) raf(f); };
  });
  await page.goto('/');
  await page.waitForTimeout(1500);
  const distance = () => page.evaluate(() => {
    const c = (window as any).__forma.camera();
    return Math.hypot(...c.position.map((v: number, i: number) => v - c.target[i]));
  });
  // one picture in the middle of the turn, then none until the wall tool is chosen
  await page.evaluate(async () => {
    const w = window as any;
    w.__hold = true;
    const top = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Oben')!;
    const t0 = performance.now();
    top.click();
    while (performance.now() - t0 < 70);
    for (const f of w.__held.splice(0)) f(performance.now());
  });
  await page.keyboard.press('w');
  await expect(page.getByTestId('tool-wall')).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => (window as any).__release());
  await page.waitForTimeout(800);
  const slow = await distance();
  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(800);
  expect(slow).toBeCloseTo(await distance(), 2);
});
