import { expect, test, type Page } from '@playwright/test';

async function open(page: Page, features: unknown[]) {
  await page.goto('/');
  await page.evaluate((f) => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.unit.model', 'mm');
    localStorage.setItem('forma.autosave.v1', JSON.stringify({ format: 'forma', version: 1, name: 'Skizzen', units: 'm', features: f }));
  }, features);
  await page.reload();
  await page.waitForTimeout(1200);
}
const P = (page: Page, x: number, y: number, z: number) => page.evaluate(([x, y, z]) => (window as any).__forma.project(x, y, z) as { x: number; y: number }, [x, y, z]);
const features = (page: Page) => page.evaluate(() => (window as any).__forma.features() as any[]);
const canvas = (page: Page) => page.getByTestId('viewport-canvas');

test('an empty model shows the main planes; a click on one offers a sketch on it', async ({ page }) => {
  await open(page, []);
  await expect(canvas(page)).toHaveAttribute('data-ref-planes', '');
  let q = await P(page, 0.03, 0.06, 0);
  await page.mouse.move(q.x, q.y);
  await expect(canvas(page)).toHaveAttribute('data-ref-hover', 'front');
  await page.screenshot({ path: 'test-results/sketch-planes-0.png' });
  // a click only offers the plane (no accidental sketch); the first choice starts the sketch on it
  await page.mouse.click(q.x, q.y);
  const offer = page.getByTestId('context-menu').getByRole('menuitem').first();
  await expect(offer).toHaveText('Skizze auf Ebene Vorne');
  await offer.click();
  await expect(page.getByTestId('sketch-on')).toHaveText('Vorne');
  await expect(page.getByTestId('tool-rect')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(900);
  // a rectangle on the front plane
  q = await P(page, 0.01, 0.01, 0);
  await page.mouse.click(q.x, q.y);
  q = await P(page, 0.04, 0.03, 0);
  await page.mouse.click(q.x, q.y);
  const f = (await features(page)).find((x) => x.type === 'rect');
  expect(f.face.u).toEqual({ x: 1, y: 0 });
  await page.screenshot({ path: 'test-results/sketch-planes-1.png' });
  // Esc ends the sketch: back to Select, planes choice back to "automatic"
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('tool-select')).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => (window as any).__forma.state().workPlane)).toBe('auto');
});

test('click a face of a body, then "Create sketch": the sketch goes on that face', async ({ page }) => {
  await open(page, [
    { id: 'r', type: 'rect', name: 'Quader', x: 0, y: 0, w: 0.04, h: 0.03 },
    { id: 'pp', type: 'pushpull', name: 'Quader', target: 'r', distance: 0.02 },
  ]);
  // planes hide once there is a body
  await expect(canvas(page)).not.toHaveAttribute('data-ref-planes', '');
  let q = await P(page, 0.04, 0.01, 0.015);
  await page.mouse.click(q.x, q.y);
  await expect(page.getByTestId('action-sketch')).toBeVisible();
  await page.screenshot({ path: 'test-results/sketch-face-0.png' });
  await page.getByTestId('action-sketch').click();
  await expect(page.getByTestId('sketch-on')).toHaveText('Fläche von Quader');
  await page.waitForTimeout(900);
  q = await P(page, 0.04, 0.005, 0.005);
  await page.mouse.click(q.x, q.y);
  q = await P(page, 0.04, 0.015, 0.02);
  await page.mouse.click(q.x, q.y);
  const sk = (await features(page)).filter((x) => x.type === 'rect');
  expect(sk).toHaveLength(2);
  const f = sk[1];
  // a vertical face at x = 40 mm, looking along +x
  expect(f.face.origin.x).toBeCloseTo(0.04, 6);
  expect(f.face.u.x).toBeCloseTo(0, 6);
  await page.screenshot({ path: 'test-results/sketch-face-1.png' });
  // a second sketch goes on the same face without clicking it again
  await page.getByTestId('tool-circle').click();
  await expect(page.getByTestId('sketch-on')).toHaveText('Fläche von Quader');
  await page.getByTestId('sketch-end').click();
  await expect(page.getByTestId('plane-bar')).toHaveCount(0);
});
