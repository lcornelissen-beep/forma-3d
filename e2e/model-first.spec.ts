import { expect, test, type Page } from '@playwright/test';

/** The model is the surface: closed side panels, tools at the clicked face, two levels, surroundings, phone sheet. */

const plate = [
  { id: 'r', type: 'rect', name: 'Umriss', x: 0, y: 0, w: 0.1, h: 0.06 },
  { id: 'pp', type: 'pushpull', name: 'Platte', target: 'r', distance: 0.02 },
];

async function open(page: Page, features: unknown[] | null, keys: Record<string, string> = {}) {
  await page.goto('/');
  await page.evaluate(
    ({ features, keys }) => {
      localStorage.clear();
      localStorage.setItem('forma.lang', 'de');
      localStorage.setItem('forma.tutorialDone', '1');
      for (const [k, v] of Object.entries(keys)) localStorage.setItem(`forma.${k}`, v);
      if (features) localStorage.setItem('forma.autosave.v1', JSON.stringify({ format: 'forma', version: 1, name: 'Platte', units: 'm', features }));
    },
    { features, keys },
  );
  await page.reload();
  await page.waitForFunction(() => (window as any).__forma);
}
const at = (page: Page, x: number, y: number, z: number) => page.evaluate((p) => (window as any).__forma.project(...p) as { x: number; y: number }, [x, y, z]);
const feature = (page: Page, id: string) => page.evaluate((i) => (window as any).__forma.features().find((f: any) => f.id === i), id);

test('side panels stay closed until asked for, and can be pinned', async ({ page }) => {
  await open(page, plate, { level: 'pro' });
  await expect(page.getByTestId('history')).toHaveCount(0);
  await page.getByTestId('side-left').click();
  await expect(page.getByTestId('history')).toContainText('Platte');
  await page.getByTestId('pin-left').click();
  await expect(page.getByTestId('side-left')).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('history')).toContainText('Platte');
});

test('a clicked face shows its size and an arrow that pulls it', async ({ page }) => {
  await open(page, plate, { level: 'pro' });
  const q = await at(page, 0.05, 0.02, 0.03);
  await page.mouse.move(q.x, q.y);
  await page.mouse.click(q.x, q.y);
  await expect(page.getByTestId('action-bar')).toBeVisible();
  await expect(page.getByTestId('face-dim')).toHaveValue(/20/);
  const arrow = (await page.getByTestId('face-arrow').boundingBox())!;
  const x = arrow.x + arrow.width / 2;
  const y = arrow.y + arrow.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 60, { steps: 6 });
  await expect(page.getByTestId('measure-box')).toBeVisible();
  await page.mouse.up();
  await expect.poll(async () => (await feature(page, 'pp')).distance).toBeGreaterThan(0.022);
  // typing at the face sets the exact size
  await page.getByTestId('face-dim').fill('35');
  await page.getByTestId('face-dim').press('Enter');
  await expect.poll(async () => (await feature(page, 'pp')).distance).toBeCloseTo(0.035);
  await page.getByTestId('undo').click();
  await page.getByTestId('undo').click();
  expect((await feature(page, 'pp')).distance).toBeCloseTo(0.02);
});

test('sizes are typed at the mouse, Tab goes to the next one', async ({ page }) => {
  await open(page, null);
  await page.keyboard.press('r');
  const c = page.viewportSize()!;
  await page.mouse.click(c.width / 2 - 80, c.height / 2);
  await page.mouse.move(c.width / 2 + 60, c.height / 2 + 70);
  await page.keyboard.type('40');
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('measure-field-1')).toHaveClass(/on/);
  await page.keyboard.type('25');
  await page.keyboard.press('Enter');
  const r = await page.evaluate(() => (window as any).__forma.features()[0]);
  expect([Math.abs(r.w), Math.abs(r.h)]).toEqual([expect.closeTo(0.04), expect.closeTo(0.025)]);
});

test('Simple shows few tools, Pro all of them with the technical terms; the model stays', async ({ page }) => {
  await open(page, plate);
  const tools = () => page.locator('.toolbar .tool').count();
  await page.getByTestId('level-simple').click();
  const few = await tools();
  await page.getByTestId('level-pro').click();
  expect(await tools()).toBeGreaterThan(few);
  expect((await feature(page, 'pp')).distance).toBeCloseTo(0.02);
  await page.getByTestId('tool-all').click();
  await expect(page.getByTestId('palette-group').first()).toBeVisible();
  await expect(page.locator('.palette-list')).toContainText('Extrudieren');
  await expect(page.locator('.palette-list svg.pic').first()).toBeVisible();
});

test('surroundings: switched on by command, they fit the model and are remembered', async ({ page }) => {
  await open(page, plate, { level: 'pro' });
  const canvas = page.getByTestId('viewport-canvas');
  // without a graphics card they stay off
  await expect(canvas).not.toHaveAttribute('data-stage', /./);
  const run = async (q: string) => {
    await page.keyboard.press('Control+k');
    await page.getByTestId('palette-input').fill(q);
    await page.keyboard.press('Enter');
  };
  await run('Umgebung ein/aus');
  await expect(canvas).toHaveAttribute('data-stage', 'studio');
  await page.reload();
  await expect(canvas).toHaveAttribute('data-stage', 'studio');
  await run('Umgebung ein/aus');
  await expect(canvas).not.toHaveAttribute('data-stage', /./);
});

test('help shows how it goes in three pictures', async ({ page }) => {
  await open(page, plate);
  await page.keyboard.press('?');
  await page.getByTestId('help-search').fill('Pfeil ziehen');
  await expect(page.getByTestId('help-strip').locator('img')).toHaveCount(3);
  await expect.poll(() => page.getByTestId('help-strip').locator('img').evaluateAll((a) => a.every((i) => (i as HTMLImageElement).naturalWidth === 560))).toBe(true);
});

test('the CAD kernel starts in the background when nothing else is going on', async ({ page }) => {
  await open(page, null, { warm: '1' });
  await expect(page.locator('html')).toHaveAttribute('data-kernel', 'ready', { timeout: 40_000 });
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test('the property sheet has three heights and the model makes room', async ({ page }) => {
    await open(page, plate, { level: 'pro' });
    const q = await at(page, 0.05, 0.02, 0.03);
    await page.mouse.click(q.x, q.y);
    const sheet = page.getByTestId('sheet');
    await expect(page.getByTestId('properties')).toBeVisible();
    await expect(sheet).toHaveAttribute('data-stop', '1');
    const before = await at(page, 0.05, 0.02, 0.03);
    const pull = async (dy: number) => {
      // wait until the sheet has come to rest, the grip moves with it
      await page.getByTestId('sheet-grip').click({ trial: true });
      const g = (await page.getByTestId('sheet-grip').boundingBox())!;
      const [x, y] = [g.x + g.width / 2, g.y + g.height / 2];
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + dy, { steps: 5 });
      await page.waitForTimeout(120);
      await page.mouse.up();
    };
    await pull(-260);
    await expect(sheet).toHaveAttribute('data-stop', '2');
    await expect.poll(async () => (await at(page, 0.05, 0.02, 0.03)).y).toBeLessThan(before.y - 20);
    await pull(520);
    await expect(sheet).toHaveAttribute('data-stop', '0');
    await expect.poll(async () => (await sheet.boundingBox())!.height).toBeLessThan(140);
  });
});
