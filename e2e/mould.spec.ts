import { expect, test } from '@playwright/test';

// a housing 80 × 60 × 40 mm with 2 mm walls, open at the top
const model = {
  format: 'forma',
  version: 1,
  name: 'Gehäuse',
  units: 'm',
  features: [
    { id: 'r1', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 0.08, h: 0.06 },
    { id: 'p1', type: 'pushpull', name: 'Gehäuse', target: 'r1', distance: 0.04 },
    { id: 's1', type: 'shell', name: 'Aushöhlen 1', target: 'p1', thickness: 0.002 },
  ],
};

test('draft and curvature analysis, then a mould with core and cavity', async ({ page }) => {
  test.setTimeout(150_000);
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
  const size = () => page.evaluate(() => (window as any).__forma.modelSize() as number[]);
  const canvas = page.locator('canvas').first();
  const history = page.getByTestId('history');
  const palette = async (q: string) => {
    await page.getByTestId('open-palette').click();
    await page.getByTestId('palette-input').fill(q);
    await page.keyboard.press('Enter');
  };
  await expect.poll(async () => (await size())[1], { timeout: 60_000 }).toBeCloseTo(0.04, 4);
  await page.getByRole('button', { name: 'Iso', exact: true }).click();
  await page.getByTestId('zoom-fit').click();

  // draft analysis: the walls have no draft (yellow), floor and rim release upwards (green)
  await palette('formschräge');
  await expect(canvas).toHaveAttribute('data-analysis', 'draft');
  await expect(page.getByTestId('analysis-bar')).toContainText('Hinterschnitt');
  await page.getByTestId('analysis-angle').fill('2');
  await page.getByTestId('analysis-pull').selectOption('up');
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'test-results/101-draft.png' });
  // curvature instead (zebra and analyses exclude each other)
  await palette('krümmung als farben');
  await expect(canvas).toHaveAttribute('data-analysis', 'curvature');
  await expect(page.getByTestId('analysis-bar')).toContainText('enger Radius');
  await page.getByTestId('analysis-close').click();
  await expect(page.getByTestId('analysis-bar')).toBeHidden();
  await expect(canvas).toHaveAttribute('data-analysis', '');

  // mould: parted at the open rim, 10 mm wall, opened by 50 mm
  await history.getByText('Gehäuse', { exact: true }).click();
  await page.getByTestId('make-mold').click();
  await expect(history).toContainText('Form 1');
  await expect(history.locator('.has-error')).toHaveCount(0);
  await expect(page.getByTestId('prop-mold-parting')).toHaveValue('40 mm');
  await expect(page.getByTestId('prop-mold-margin')).toHaveValue('10 mm');
  await expect(page.getByTestId('prop-mold-shrink')).toHaveValue('0.005');
  // core from −10 mm, cavity lifted by 2 × 50 mm up to 150 mm
  await expect.poll(async () => (await size())[1], { timeout: 60_000 }).toBeCloseTo(0.16, 3);
  expect((await size())[0]).toBeCloseTo(0.1, 3);
  await page.getByTestId('zoom-fit').click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/102-mould.png' });

  // closed block: 100 × 80 × 60 mm
  await page.getByTestId('prop-mold-gap').fill('0');
  await page.getByTestId('prop-mold-gap').press('Enter');
  await expect.poll(async () => (await size())[1], { timeout: 60_000 }).toBeCloseTo(0.06, 3);
  // a parting plane above the part is reported
  await page.getByTestId('prop-mold-parting').fill('90');
  await page.getByTestId('prop-mold-parting').press('Enter');
  await expect(history.locator('.has-error')).toHaveCount(1, { timeout: 60_000 });
});
