import { expect, test, type Page } from '@playwright/test';

// a steel bar 200 × 20 × 20 mm
const model = {
  format: 'forma',
  version: 1,
  name: 'Balken',
  units: 'm',
  features: [
    { id: 'r', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 0.2, h: 0.02 },
    { id: 'p', type: 'pushpull', name: 'Balken', target: 'r', distance: 0.02, material: 'steel' },
  ],
};

const at = (page: Page, x: number, y: number, z: number) =>
  page.evaluate(([a, b, c]) => (window as unknown as { __forma: { project: (x: number, y: number, z: number) => { x: number; y: number } } }).__forma.project(a, b, c), [x, y, z]);

test('strength check: hold one end, load the top, the deflection matches the textbook', async ({ page }) => {
  test.setTimeout(180_000);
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
  await page.getByRole('button', { name: 'Iso', exact: true }).click();
  await page.waitForTimeout(600);

  await page.getByTestId('history').getByText('Balken', { exact: true }).click();
  await page.getByTestId('make-study').click();
  await expect(page.getByTestId('fem-panel')).toBeVisible();
  await expect(page.getByTestId('fem-body')).toHaveText('Balken');
  await expect(page.getByTestId('fem-material')).toHaveValue('steel');

  // the end face at x = 200 mm is clamped: seen from the right it fills the middle of the view
  await page.getByRole('button', { name: 'Rechts', exact: true }).click();
  await page.waitForTimeout(800);
  let p = await at(page, 0.2, 0.01, 0.01);
  await page.mouse.click(p.x, p.y);
  await page.getByTestId('fem-add-fixture').click();
  await expect(page.getByTestId('fem-fixtures')).toContainText('4,00 cm²');
  await page.getByRole('button', { name: 'Iso', exact: true }).click();
  await page.waitForTimeout(800);
  // 1000 N spread over the top face, downwards
  p = await at(page, 0.05, 0.02, 0.01);
  await page.mouse.click(p.x, p.y);
  await page.getByTestId('fem-force').fill('1000');
  await page.getByTestId('fem-dir').selectOption('down');
  await page.getByTestId('fem-add-load').click();
  await expect(page.getByTestId('fem-loads')).toContainText('1000 N nach unten');

  await page.getByTestId('fem-run').click();
  await expect(page.getByTestId('fem-results')).toBeVisible({ timeout: 120_000 });
  // uniformly loaded cantilever: w·L⁴ / 8EI = F·L³ / 8EI = 0,357 mm
  const disp = Number((await page.getByTestId('fem-max-disp').textContent())!.replace(' mm', '').replace(',', '.'));
  expect(Math.abs(disp / 0.357 - 1)).toBeLessThan(0.08);
  // bending stress at the clamp M·c/I = 75 MPa (the clamp itself adds a little)
  const stress = Number((await page.getByTestId('fem-max-stress').textContent())!.replace(' MPa', '').replace(',', '.'));
  expect(stress).toBeGreaterThan(70);
  expect(stress).toBeLessThan(110);
  await expect(page.getByTestId('fem-verdict')).toContainText('Hält sicher');
  await page.getByTestId('fem-safety').scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/93-fem.png' });

  // natural frequencies of the clamped bar: f1 = 1,875² / 2π · √(EI / ρAL⁴) = 418 Hz (both bending directions)
  await page.getByTestId('fem-modes').click();
  await expect(page.getByTestId('fem-mode-results')).toBeVisible({ timeout: 120_000 });
  await expect(page.getByTestId('fem-results')).toBeHidden();
  const hz = async (i: number) => Number((await page.getByTestId(`fem-freq-${i}`).textContent())!.replace(' Hz', '').replace(',', '.'));
  const f1 = await hz(0);
  expect(Math.abs(f1 / 418 - 1)).toBeLessThan(0.06);
  expect((await hz(1)) / f1).toBeLessThan(1.03);
  expect(await hz(2)).toBeGreaterThan(f1 * 1.5);
  await expect(page.getByTestId('fem-mass')).toContainText('0,628 kg');
  await page.getByTestId('fem-mode-2').check();
  await expect(page.getByTestId('fem-mode-2')).toBeChecked();
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/94-fem-modes.png' });

  // the study is saved with the model; undo removes the load
  const study = await page.evaluate(() => JSON.parse(localStorage.getItem('forma.autosave.v1') ?? '{}').study);
  expect(study.fixtures).toHaveLength(1);
  expect(study.loads[0]).toMatchObject({ force: 1000, dir: 'down' });
});
