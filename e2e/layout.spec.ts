import { expect, test, type Page } from '@playwright/test';

const house = {
  format: 'forma',
  version: 1,
  name: 'Haus',
  units: 'm',
  features: [
    { id: 'w1', type: 'wall', name: 'Raum 1', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 8 }, { x: 0, y: 8 }], closed: true, thickness: 0.3, height: 2.75, justify: 'right' },
    { id: 'rf1', type: 'roof', name: 'Dach 1', target: 'w1', kind: 'gable', pitch: 35, overhang: 0.5, thickness: 0.3, ridge: 'x' },
  ],
};

async function open(page: Page, doc: object | null) {
  await page.goto('/');
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    if (d) localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
  }, doc);
  await page.reload();
}

test('laptop layout: nothing covers the top bar, start card, panels hide, sections fold', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page, null);

  // every top bar button is on screen and clickable (help used to be covered by the view buttons)
  const help = page.getByTestId('open-help');
  const hb = (await help.boundingBox())!;
  expect(hb.x + hb.width).toBeLessThanOrEqual(1280);
  await help.click();
  await expect(page.getByTestId('help-center')).toBeVisible();
  await page.keyboard.press('Escape');

  // empty model: start card in the timeline; "Haus" switches area and picks the room tool
  const start = page.getByTestId('start-card');
  await expect(start).toBeVisible();
  await page.getByTestId('start-house').click();
  await expect(page.getByTestId('ws-arch')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('tool-room')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');

  // sections fold and remember it; "+" opens a folded section
  const layersToggle = page.getByTestId('layers-toggle');
  await expect(layersToggle).toHaveAttribute('aria-expanded', 'false');
  await page.getByTestId('layer-add').click();
  await expect(layersToggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('layer-name-1')).toBeVisible();
  await layersToggle.click();
  await expect(page.getByTestId('layer-name-1')).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('layers-toggle')).toHaveAttribute('aria-expanded', 'false');

  // hide all panels (button and Ctrl+.)
  await page.getByTestId('toggle-panels').click();
  await expect(page.getByTestId('history')).toHaveCount(0);
  await page.keyboard.press('Control+.');
  await expect(page.getByTestId('history')).toBeVisible();
});

test('a loaded house is fitted into the view; the axis triad turns the camera', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page, house);
  await page.waitForTimeout(900);
  const canvas = (await page.getByTestId('viewport-canvas').boundingBox())!;
  const corners = await page.evaluate(() =>
    [
      [0, 0, 0],
      [10, 0, 0],
      [10, 0, 8],
      [0, 0, 8],
      [5, 5, 4],
    ].map(([x, y, z]) => (window as any).__forma.project(x, y, z) as { x: number; y: number }),
  );
  for (const c of corners) {
    expect(c.x).toBeGreaterThan(0);
    expect(c.x).toBeLessThan(canvas.width);
    expect(c.y).toBeGreaterThan(0);
    expect(c.y).toBeLessThan(canvas.height);
  }

  // click the top face of the view cube: plan view from above
  // (the first seconds after loading the view still fits itself to the model: click again if so)
  const down = async () => {
    const cam = await page.evaluate(() => (window as any).__forma.camera());
    const d = cam.position.map((v: number, i: number) => v - cam.target[i]);
    return d[1] / Math.hypot(...d);
  };
  for (let i = 0; i < 6 && (await down()) < 0.999; i++) {
    const top = await page.evaluate(() => (window as any).__forma.gizmoPoint('0,1,0'));
    await page.mouse.click(top.x, top.y);
    await page.waitForTimeout(900);
  }
  // the camera now looks straight down
  expect(await down()).toBeGreaterThan(0.999);
  // from above, the 10 m side runs left-right and the 8 m side up-down
  const a = await page.evaluate(() => (window as any).__forma.project(0, 0, 0));
  const b = await page.evaluate(() => (window as any).__forma.project(10, 0, 0));
  expect(Math.abs(b.y - a.y)).toBeLessThan(4);
});

test('ready to use quickly: the interface paints before the 3D shaders compile', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.tutorialDone', '1');
  });
  await page.reload();
  await expect(page.getByTestId('tool-rect')).toBeVisible();
  const fcp = await page.evaluate(() => performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0);
  console.log(`load: first contentful paint ${Math.round(fcp)} ms`);
  // typically ~0.2 s; software WebGL on test machines can delay it, so the limit is generous
  expect(fcp).toBeGreaterThan(0);
  expect(fcp).toBeLessThan(process.env.CI ? 15_000 : 3_000);
});
