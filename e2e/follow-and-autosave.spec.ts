import { expect, test, type Page } from '@playwright/test';

const plate = (extra: object[] = [], more: object = {}) => ({
  format: 'forma', version: 1, name: 'Platte', units: 'm', ...more,
  features: [{ id: 'r', type: 'rect', name: 'Umriss', x: 0, y: 0, w: 0.1, h: 0.06 }, { id: 'p', type: 'pushpull', name: 'Platte', target: 'r', distance: 0.01 }, ...extra],
});
const hole = (id: string, x: number, z: number, diameter = 0.009) => ({ id, type: 'hole', name: id, target: 'p', point: { x, y: 0.01, z }, normal: { x: 0, y: 1, z: 0 }, kind: 'simple', diameter });

async function open(page: Page, doc: object | null) {
  await page.goto('/');
  await page.evaluate((d) => {
    localStorage.clear();
    for (const [k, v] of Object.entries({ 'forma.lang': 'de', 'forma.tutorialDone': '1', 'forma.unit.model': 'mm', 'forma.pin': '1', 'forma.level': 'pro' })) localStorage.setItem(k, v);
    if (d) localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
  }, doc);
  await page.reload();
}
type Feat = { id: string; w?: number; point?: { x: number; y: number; z: number }; points?: { x: number; y: number; z: number }[] };
const features = (page: Page) => page.evaluate(() => (window as unknown as { __forma: { features: () => Feat[] } }).__forma.features());
const width = async (page: Page) => (await features(page)).find((f) => f.id === 'r')?.w;
async function setWidth(page: Page, mm: number) {
  await page.getByTestId('history').getByText('Umriss').click();
  await page.getByTestId('prop-w').fill(String(mm));
  await page.getByTestId('prop-w').press('Enter');
  await expect.poll(() => width(page)).toBeCloseTo(mm / 1000, 9);
}

test('holes, a picked edge and a hand-set drawing dimension follow the width', async ({ page }) => {
  test.setTimeout(180_000);
  await open(page, plate(
    [hole('A', 0.01, 0.01), hole('B', 0.09, 0.05), hole('M', 0.05, 0.03, 0.02), { id: 'f', type: 'fillet', name: 'Kante', target: 'p', radius: 0.003, edges: 'picked', mode: 'round', points: [{ x: 0.1, y: 0.01, z: 0.03 }] }],
    { sheet: { dims: [{ view: 'top', a: [10, 10], b: [90, 50], dir: 'h', off: -8 }, { view: 'top', a: [10, 10], b: [77, 44], dir: 'h', off: -14 }] } },
  ));
  await setWidth(page, 140);
  const x = Object.fromEntries((await features(page)).filter((f) => f.point).map((f) => [f.id, Math.round(f.point!.x * 1e6) / 1e3]));
  expect(x).toEqual({ A: 10, B: 130, M: 70 });
  expect((await features(page)).find((f) => f.id === 'f')!.points![0]).toMatchObject({ x: 0.14, y: 0.01, z: 0.03 });
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await expect(page.locator('[data-testid^="fix-"]')).toHaveCount(0);
  await page.getByTestId('make-drawing').click();
  await expect(page.getByTestId('sheet-dim-0')).toContainText('120 mm', { timeout: 90_000 });
  // the second one lies on nothing: it is shown as lost
  await expect(page.getByTestId('drawing-lost')).toBeVisible();
});

test('two tabs keep their own model, also over a reload', async ({ context }) => {
  test.setTimeout(120_000);
  const a = await context.newPage();
  await open(a, plate());
  await setWidth(a, 120);
  const b = await context.newPage();
  await b.goto('/');
  await expect(b.locator('.toast')).toContainText('anderen Tab');
  await setWidth(b, 150);
  await setWidth(a, 130);
  await b.reload();
  await expect.poll(() => width(b)).toBeCloseTo(0.15, 9);
  await a.reload();
  await expect.poll(() => width(a)).toBeCloseTo(0.13, 9);
});

test('a model beyond the localStorage limit survives a reload, and a replaced one stays on the start card', async ({ context }) => {
  test.setTimeout(120_000);
  const page = await context.newPage();
  await open(page, plate());
  await setWidth(page, 120);
  const points = Array.from({ length: 75_000 }, (_, i) => ({ x: i / 75_001, y: 1 + (i % 7) / 1300 }));
  const big = plate([{ id: 'l', type: 'polyline', name: 'Kontur', points, closed: false, construction: true }], { name: 'Gross' });
  await page.keyboard.press('Control+k');
  await page.keyboard.type('öffnen');
  const chooser = page.waitForEvent('filechooser');
  await page.locator('.palette-list button').first().click();
  await (await chooser).setFiles({ name: 'Gross.forma', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(big)) });
  await expect.poll(async () => (await features(page)).length, { timeout: 30_000 }).toBe(3);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('forma.autosave.v1')?.length ?? 0)).toBe(0);
  await page.waitForTimeout(1500);
  await page.reload();
  await expect.poll(async () => (await features(page)).length, { timeout: 30_000 }).toBe(3);
  // the model that was open before the file is not lost either
  await page.getByTestId('new-part').click();
  await page.getByTestId('start-autosaved-0').filter({ hasText: 'Platte' }).click();
  await expect.poll(() => width(page)).toBeCloseTo(0.12, 9);
});
