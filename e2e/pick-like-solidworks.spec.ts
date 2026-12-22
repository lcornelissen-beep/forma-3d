import { expect, test, type Page } from '@playwright/test';

/** An 80 × 80 × 20 mm block with a Ø10 hole at (20, 60): the size Leonard sketches on. */
const model = {
  format: 'forma',
  version: 1,
  name: 'Block',
  units: 'm',
  features: [
    { id: 'r', type: 'rect', name: 'Quader', x: 0, y: 0, w: 0.08, h: 0.08 },
    { id: 'pp', type: 'pushpull', name: 'Block 80x80', target: 'r', distance: 0.02 },
    { id: 'h1', type: 'hole', name: 'Bohrung', target: 'pp', point: { x: 0.02, y: 0.02, z: 0.06 }, normal: { x: 0, y: 1, z: 0 }, kind: 'simple', diameter: 0.01 },
  ],
};

async function open(page: Page) {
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
  await expect(page.getByTestId('viewport-canvas')).toHaveAttribute('data-kernel-bodies', '1', { timeout: 60_000 });
  await page.waitForTimeout(800);
}

const P = (page: Page, x: number, y: number, z: number) => page.evaluate(([a, b, c]) => (window as any).__forma.project(a, b, c) as { x: number; y: number }, [x, y, z]);
const canvas = (page: Page) => page.getByTestId('viewport-canvas');

test('corners and edges are picked straight away, without a filter (SolidWorks)', async ({ page }) => {
  await open(page);
  // the selection filter stays on "Körper"
  await expect(page.getByTestId('pick-body')).toHaveAttribute('aria-pressed', 'true');
  // near the front top edge: the edge lights up, a click picks it with its length
  let q = await P(page, 0.05, 0.02, 0.08);
  await page.mouse.move(q.x, q.y + 1);
  await expect(canvas(page)).toHaveAttribute('data-hover-sub', 'edge');
  await page.mouse.click(q.x, q.y + 1);
  await expect(page.getByTestId('sub-length')).toHaveText('80 mm');
  // the hole rim: Shift adds it, the distance is measured from its centre
  q = await P(page, 0.02, 0.02, 0.065);
  await page.mouse.move(q.x, q.y);
  await expect(canvas(page)).toHaveAttribute('data-hover-sub', 'edge');
  await page.keyboard.down('Shift');
  await page.mouse.click(q.x, q.y);
  await page.keyboard.up('Shift');
  await expect(page.getByTestId('subsel-panel')).toContainText('Kante · Kante');
  // a corner: a few pixels off it still takes the corner
  await page.keyboard.press('Escape');
  q = await P(page, 0.08, 0.02, 0.08);
  await page.mouse.move(q.x + 4, q.y - 3);
  await expect(canvas(page)).toHaveAttribute('data-hover-sub', 'vertex');
  await page.mouse.click(q.x + 4, q.y - 3);
  await expect(page.getByTestId('sub-x')).toHaveText('80 mm');
  await expect(page.getByTestId('sub-y')).toHaveText('80 mm');
  await expect(page.getByTestId('sub-z')).toHaveText('20 mm');
  // the middle of the top face is still the body
  await page.keyboard.press('Escape');
  q = await P(page, 0.05, 0.02, 0.03);
  await page.mouse.click(q.x, q.y);
  await expect(page.getByTestId('subsel-panel')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__forma.selection())).toEqual(['pp']);
});

test('measure snaps to the hole centre and a corner and shows the value at the line', async ({ page }) => {
  await open(page);
  await page.keyboard.press('m');
  let q = await P(page, 0.02, 0.02, 0.06);
  await page.mouse.move(q.x + 4, q.y + 3);
  await expect(canvas(page)).toHaveAttribute('data-measure-snap', 'center');
  await page.mouse.click(q.x + 4, q.y + 3);
  q = await P(page, 0.08, 0.02, 0.08);
  await page.mouse.move(q.x - 3, q.y + 3);
  await expect(canvas(page)).toHaveAttribute('data-measure-snap', 'corner');
  await page.mouse.click(q.x - 3, q.y + 3);
  // √(60² + 20²) = 63,25 mm
  await expect(page.getByTestId('measure-distance')).toHaveText('63,25 mm');
  await expect(canvas(page)).toHaveAttribute('data-measure-label', '63,25 mm');
  await expect(page.getByTestId('measure-snaps')).toHaveText('Zentrum → Endpunkt');
  // the middle of an edge
  q = await P(page, 0.04, 0.02, 0.08);
  await page.mouse.move(q.x + 3, q.y + 2);
  await expect(canvas(page)).toHaveAttribute('data-measure-snap', 'mid');
  await page.screenshot({ path: 'test-results/pick-like-solidworks-measure.png' });
});

test('sketching on a side face snaps to the corners and edge middles of the body', async ({ page }) => {
  await open(page);
  let q = await P(page, 0.04, 0.01, 0.08);
  await page.mouse.click(q.x, q.y);
  await page.getByTestId('action-sketch').click();
  await expect(page.getByTestId('sketch-on')).toHaveText('Fläche von Block 80x80');
  await page.waitForTimeout(900);
  await page.keyboard.press('l');
  q = await P(page, 0.08, 0.02, 0.08);
  await page.mouse.move(q.x + 5, q.y + 4);
  await expect(page.locator('.snap-chip')).toHaveText('Endpunkt');
  await page.mouse.click(q.x + 5, q.y + 4);
  q = await P(page, 0.04, 0, 0.08);
  await page.mouse.move(q.x + 4, q.y - 3);
  await expect(page.locator('.snap-chip')).toHaveText('Mittelpunkt');
  await page.mouse.click(q.x + 4, q.y - 3);
  await page.keyboard.press('Escape');
  const line = await page.evaluate(() => ((window as any).__forma.features() as any[]).find((f) => f.type === 'polyline'));
  // face coordinates: x along the face, y the height; corner (80 mm, 20 mm) and bottom middle (40 mm, 0)
  const pts = line.points.map((p: { x: number; y: number }) => [Math.round(Math.abs(p.x) * 1e4) / 10, Math.round(p.y * 1e4) / 10]);
  expect(pts).toEqual([
    [80, 20],
    [40, 0],
  ]);
});

test('a hole is placed by typing its distances from the edges (Hole Wizard positions)', async ({ page }) => {
  await open(page);
  // select the hole in the timeline: its position from the left and from the back
  await page.getByText('Bohrung', { exact: true }).first().click();
  await expect(page.getByTestId('hole-position')).toBeVisible();
  const x = page.getByTestId('hole-pos-x');
  const z = page.getByTestId('hole-pos-z');
  await expect(x).toHaveValue('20 mm');
  await expect(z).toHaveValue('60 mm');
  await x.fill('25');
  await x.press('Enter');
  await z.fill('40');
  await z.press('Enter');
  const hole = await page.evaluate(() => ((window as any).__forma.features() as any[]).find((f) => f.type === 'hole'));
  expect(hole.point.x).toBeCloseTo(0.025, 6);
  expect(hole.point.z).toBeCloseTo(0.04, 6);
  expect(hole.point.y).toBeCloseTo(0.02, 6);
});
