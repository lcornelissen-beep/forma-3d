import { expect, test } from '@playwright/test';

test('PLC tab: GRAFCET steps and I/O lamps follow the running motion study', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
  });
  await page.reload();
  await page.waitForTimeout(1000);
  await page.getByTestId('open-palette').click();
  await page.getByTestId('palette-input').fill('maschine vorlage');
  await page.getByTestId('palette-input').press('Enter');
  await page.getByTestId('machine-tpl-slitter_rewinder').click();
  await page.getByTestId('machine-build').click();
  await expect(page.getByTestId('machine-notes')).toBeVisible();
  await page.getByTestId('machine-play').click();
  await expect(page.getByTestId('motion-panel')).toBeVisible();
  if ((await page.getByTestId('motion-play').textContent())?.includes('Anhalten')) await page.getByTestId('motion-play').click();
  await page.getByTestId('motion-reset').click();
  // the PLC command opens the same panel on its PLC tab
  await page.getByTestId('motion-tab-motion').click();
  await page.getByTestId('open-palette').click();
  await page.getByTestId('palette-input').fill('sps signale');
  await page.getByTestId('palette-input').press('Enter');
  await expect(page.getByTestId('plc-grafcet')).toBeVisible();
  await expect(page.getByTestId('plc-step-0')).toBeVisible();
  await expect(page.getByTestId('plc-inputs')).toContainText('%I0.0');
  await expect(page.getByTestId('plc-outputs')).toContainText('%Q0.0');
  const lamps = async () =>
    page.locator('[data-testid^="plc-sig-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-on')).join(''));
  const before = await lamps();
  // opening the PLC view starts the machine
  await expect(page.getByTestId('motion-play')).toHaveText('Anhalten');
  const seen = new Set<string>([before]);
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(400);
    seen.add(await lamps());
  }
  // the signals change while the machine runs
  expect(seen.size).toBeGreaterThan(2);
  await expect(page.locator('.plc-graf li.active')).toHaveCount(1);
  await page.getByTestId('motion-panel').screenshot({ path: 'test-results/plc-panel.png' });
  await page.screenshot({ path: 'test-results/plc-full.png' });
  await page.getByTestId('plc-outputs').scrollIntoViewIfNeeded();
  await page.getByTestId('motion-panel').screenshot({ path: 'test-results/plc-io.png' });
  // signal table as CSV
  const dl = page.waitForEvent('download');
  await page.getByTestId('plc-csv').click();
  expect((await dl).suggestedFilename()).toMatch(/\.csv$/);
});
