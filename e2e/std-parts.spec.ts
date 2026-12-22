import { expect, test } from '@playwright/test';

test('insert standard parts: hex bolt M8 × 30 and a nut, listed in the bill of materials', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.unit.model', 'mm');
  });
  await page.reload();
  await page.getByTestId('open-palette').click();
  await page.getByTestId('palette-input').fill('schraube');
  await page.keyboard.press('Enter');
  const dlg = page.getByTestId('std-dialog');
  await expect(dlg).toBeVisible();
  await page.getByTestId('std-size').selectOption('M8');
  await page.getByTestId('std-length').selectOption('30');
  await expect(page.getByTestId('std-dims')).toContainText('Schlüsselweite 13 mm');
  await page.getByTestId('std-insert').click();
  await expect(dlg).toHaveCount(0);
  const history = page.getByTestId('history');
  // one row per standard part; the arrow shows its single steps
  await expect(history.locator('.std-group')).toHaveCount(1);
  await expect(history.locator('.std-group')).toContainText('ISO 4017 – M8 × 30');
  await expect(history).not.toContainText('ISO 4017 M8 Kopf');
  await history.locator('.std-toggle').click();
  await expect(history).toContainText('ISO 4017 M8 Kopf');
  await history.locator('.std-toggle').click();
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await expect(history.locator('.has-error')).toHaveCount(0);
  // 30 mm shank + 5.3 mm head
  await expect.poll(async () => (await page.evaluate(() => (window as any).__forma.modelSize() as number[]))[1], { timeout: 60_000 }).toBeCloseTo(0.0353, 4);
  // the placed part keeps its own card: change the length afterwards (one undo step)
  await expect(page.getByTestId('std-props')).toBeVisible();
  await page.getByTestId('std-prop-l').selectOption('40');
  await expect(history.locator('.std-group')).toContainText('M8 × 40');
  await expect(page.getByTestId('std-prop-dims')).toContainText('Schlüsselweite 13 mm');
  await expect.poll(async () => (await page.evaluate(() => (window as any).__forma.modelSize() as number[]))[1], { timeout: 60_000 }).toBeCloseTo(0.0453, 4);
  await page.screenshot({ path: 'test-results/126-std-props.png' });
  await page.keyboard.press('Control+z');
  await expect(history.locator('.std-group')).toContainText('M8 × 30');

  await page.getByTestId('open-palette').click();
  await page.getByTestId('palette-input').fill('normteile');
  await page.keyboard.press('Enter');
  await page.getByTestId('std-cat-nuts').click();
  await page.getByTestId('std-item-iso4032').click();
  await page.getByTestId('std-insert').click();
  await expect(history.locator('.std-group')).toHaveCount(2);
  await expect(history).toContainText('ISO 4032 – M8');
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await expect(history.locator('.has-error')).toHaveCount(0);
  await page.getByRole('button', { name: 'Iso', exact: true }).click();
  await page.getByTestId('zoom-fit').click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/77-std-parts.png' });

  await page.getByTestId('show-bom').click();
  await expect(page.getByTestId('bom-dialog')).toContainText('Sechskantschraube, Gewinde bis Kopf ISO 4017 – M8 × 30');
  await expect(page.getByTestId('bom-dialog')).toContainText('Sechskantmutter ISO 4032 – M8');
});

test('standard parts library: search a bearing, a gear and a flange, insert them and see them built by the CAD kernel', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.unit.model', 'mm');
  });
  await page.reload();
  const open = async () => {
    await page.getByTestId('open-palette').click();
    await page.getByTestId('palette-input').fill('normteil-bibliothek');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('std-dialog')).toBeVisible();
  };
  await open();
  // every category has parts
  await page.getByTestId('std-cat-bearings').click();
  await expect(page.locator('.tb-item')).not.toHaveCount(0);
  await page.getByTestId('std-search').fill('6205');
  await expect(page.getByTestId('std-name')).toContainText('Rillenkugellager Reihe 62');
  await expect(page.getByTestId('std-size')).toHaveValue('6205');
  await expect(page.getByTestId('std-dims')).toContainText('Außen-⌀ 52 mm');
  await page.screenshot({ path: 'test-results/123-toolbox.png' });
  await page.getByTestId('std-insert').click();
  await open();
  await page.getByTestId('std-search').fill('Zahnrad');
  await page.getByTestId('std-param-z').selectOption('40');
  await expect(page.getByTestId('std-dims')).toContainText('Teilkreis-⌀ 80 mm');
  await page.getByTestId('std-insert').click();
  await open();
  await page.getByTestId('std-search').fill('flansch DN80');
  await expect(page.getByTestId('std-dims')).toContainText('8 × M16');
  await page.getByTestId('std-qty').fill('2');
  await page.getByTestId('std-insert').click();
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 120_000 });
  await expect(page.getByTestId('history').locator('.has-error')).toHaveCount(0);
  await page.getByRole('button', { name: 'Iso', exact: true }).click();
  await page.getByTestId('zoom-fit').click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/124-toolbox-parts.png' });
  const hist = page.getByTestId('history');
  await expect(hist.locator('.std-group')).toHaveCount(3);
  await expect(hist.locator('li[data-fi]')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/125-toolbox-timeline.png' });
  await page.getByTestId('show-bom').click();
  const bom = page.getByTestId('bom-dialog');
  await expect(bom).toContainText('Rillenkugellager Reihe 62 ISO 15 / DIN 625 – 6205');
  await expect(bom).toContainText('Stirnrad');
  await expect(bom.locator('tr', { hasText: 'Glatter Flansch' })).toContainText('2');
  await page.keyboard.press('Escape');
  // deleting the row removes the whole part (all its steps) in one undo step
  await hist.locator('.std-group', { hasText: 'Stirnrad' }).hover();
  await hist.locator('.std-group', { hasText: 'Stirnrad' }).locator('[data-testid^="stdgroup-delete-"]').click();
  await expect(hist.locator('.std-group')).toHaveCount(2);
  await expect(hist).not.toContainText('Stirnrad');
  await page.keyboard.press('Control+z');
  await expect(hist.locator('.std-group')).toHaveCount(3);
});
