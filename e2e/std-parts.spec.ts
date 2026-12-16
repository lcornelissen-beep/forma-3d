import { expect, test } from '@playwright/test';

test('insert standard parts: hex bolt M8 × 30 and a nut, listed in the bill of materials', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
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
  await expect(history).toContainText('Schraube M8×30 Kopf');
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await expect(history.locator('.has-error')).toHaveCount(0);
  // 30 mm shank + 5.3 mm head
  await expect.poll(async () => (await page.evaluate(() => (window as any).__forma.modelSize() as number[]))[1], { timeout: 60_000 }).toBeCloseTo(0.0353, 4);

  await page.getByTestId('open-palette').click();
  await page.getByTestId('palette-input').fill('normteile');
  await page.keyboard.press('Enter');
  await page.getByTestId('std-nut').click();
  await page.getByTestId('std-insert').click();
  await expect(history).toContainText('Mutter M8');
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await expect(history.locator('.has-error')).toHaveCount(0);
  await page.getByRole('button', { name: 'Iso', exact: true }).click();
  await page.getByTitle('Alles zeigen (F)').click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/77-std-parts.png' });

  await page.getByTestId('show-bom').click();
  await expect(page.getByTestId('bom-dialog')).toContainText('Sechskantschraube ISO 4017 – M8 × 30');
  await expect(page.getByTestId('bom-dialog')).toContainText('Sechskantmutter ISO 4032 – M8');
});
