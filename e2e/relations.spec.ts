import { expect, test } from '@playwright/test';

type P = { x: number; y: number };
type F = { id: string; type: string; points?: P[]; bulges?: number[]; r?: number; cx?: number; cy?: number; constraints?: unknown[] };

const model = {
  format: 'forma',
  version: 1,
  name: 'Beziehungen',
  units: 'm',
  features: [
    { id: 'l1', type: 'polyline', name: 'Kontur', points: [{ x: 0, y: 0 }, { x: 0.1, y: 0.004 }, { x: 0.12, y: 0.05 }, { x: 0.01, y: 0.06 }], closed: true },
    { id: 'a1', type: 'polyline', name: 'Haken', points: [{ x: 0.2, y: 0 }, { x: 0.24, y: 0 }, { x: 0.27, y: 0.03 }], bulges: [1, 0], closed: false },
    { id: 'c1', type: 'circle', name: 'Kreis A', cx: -0.1, cy: 0.02, r: 0.02 },
    { id: 'c2', type: 'circle', name: 'Kreis B', cx: -0.06, cy: 0.05, r: 0.008 },
  ],
};

test('relations: angle, midpoint, symmetric, tangent, radius, diameter, concentric', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.more', '1');
    localStorage.setItem('forma.unit.model', 'mm');
    localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
  }, model);
  await page.reload();
  await page.waitForTimeout(1200);
  const feature = (id: string) => page.evaluate((i) => ((window as any).__forma.features() as F[]).find((f) => f.id === i)!, id);
  const angle = (p: P[], a: number, b: number) => {
    const n = p.length;
    const d = (s: number) => ({ x: p[(s + 1) % n].x - p[s].x, y: p[(s + 1) % n].y - p[s].y });
    const u = d(a);
    const v = d(b);
    return (Math.atan2(u.x * v.y - u.y * v.x, u.x * v.x + u.y * v.y) * 180) / Math.PI;
  };

  // outline: segment 0 horizontal, then 90° between segment 0 and 1 typed into the angle
  await page.getByTestId('feature-0').click();
  await expect(page.getByTestId('constraint-status')).toBeVisible();
  await page.getByTestId('constraint-seg').selectOption('0');
  await page.getByTestId('c-horizontal').click();
  await page.getByTestId('constraint-other').selectOption('1');
  await page.getByTestId('c-angle').click();
  const angleField = page.getByTestId('c-value-1');
  await expect(angleField).toBeVisible();
  await angleField.fill('90');
  await angleField.press('Enter');
  let f = await feature('l1');
  expect(Math.abs(angle(f.points!, 0, 1))).toBeCloseTo(90, 4);
  expect(f.points![1].y - f.points![0].y).toBeCloseTo(0, 6);

  // a point can only sit in the middle of a segment it does not belong to
  await page.getByTestId('constraint-seg').selectOption('1');
  await page.getByTestId('constraint-point').selectOption('1');
  await expect(page.getByTestId('c-midpoint')).toBeDisabled();
  await page.getByTestId('constraint-point').selectOption('3');
  await page.getByTestId('constraint-seg').selectOption('0');
  await expect(page.getByTestId('c-midpoint')).toBeEnabled();
  await page.getByTestId('c-online').click();
  f = await feature('l1');
  expect(f.points![3].y - f.points![0].y).toBeCloseTo(0, 6);
  await page.screenshot({ path: 'test-results/relations-panel.png' });
  // undo the degenerate shape again
  await page.keyboard.press('Control+z');

  // hook: line tangent to the half circle, arc radius 15 mm
  await page.getByTestId('feature-1').click();
  await page.getByTestId('constraint-seg').selectOption('0');
  await page.getByTestId('constraint-other').selectOption('1');
  await page.getByTestId('c-tangent').click();
  f = await feature('a1');
  const p = f.points!;
  const c = { x: p[1].x - p[0].x, y: p[1].y - p[0].y };
  const tan = { x: -c.y, y: c.x }; // a half circle ends at 90° to its chord
  const d = { x: p[2].x - p[1].x, y: p[2].y - p[1].y };
  expect((tan.x * d.y - tan.y * d.x) / (Math.hypot(c.x, c.y) * Math.hypot(d.x, d.y))).toBeCloseTo(0, 5);
  await page.getByTestId('c-radius').click();
  const radiusField = page.getByTestId('c-value-1');
  await radiusField.fill('15');
  await radiusField.press('Enter');
  f = await feature('a1');
  expect(Math.hypot(f.points![1].x - f.points![0].x, f.points![1].y - f.points![0].y) / 2).toBeCloseTo(0.015, 6);

  // circles: diameter field and concentric
  await page.getByTestId('feature-3').click();
  await page.getByTestId('prop-d').fill('30');
  await page.getByTestId('prop-d').press('Enter');
  await page.getByTestId('prop-concentric').selectOption({ label: 'Kreis A' });
  f = await feature('c2');
  expect(f.r).toBeCloseTo(0.015, 6);
  expect(f.cx).toBeCloseTo(-0.1, 9);
  expect(f.cy).toBeCloseTo(0.02, 9);
});
