import { expect, test } from '@playwright/test';

test('machine from a template: tape line with the slitter in detail, fixed parts, motion study plays', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
  });
  await page.reload();
  await page.waitForTimeout(1000);
  await page.getByTestId('open-palette').click();
  await page.getByTestId('palette-input').fill('maschine vorlage');
  await page.getByTestId('palette-input').press('Enter');
  const dialog = page.getByTestId('machine-dialog');
  await expect(dialog).toBeVisible();
  // choices only, nothing to type
  await page.getByTestId('machine-tpl-slitter_rewinder').click();
  await page.getByTestId('machine-tape').getByRole('radio', { name: '50 mm' }).click();
  await page.getByTestId('machine-build').click();
  await expect(page.getByTestId('machine-notes')).toContainText('DIN EN ISO 13857');
  await expect(page.getByTestId('machine-notes')).toContainText('Rollen pro Stunde');
  await page.screenshot({ path: 'test-results/machine-notes.png' });
  const parts = await page.evaluate(() => (window as any).__forma.parts() as { name: string; fixed?: boolean; joint?: unknown }[]);
  expect(parts.length).toBeGreaterThan(30);
  expect(parts.every((p) => p.fixed)).toBe(true);
  expect(parts.filter((p) => p.joint).length).toBeGreaterThan(10);
  await page.getByTestId('machine-play').click();
  const panel = page.getByTestId('motion-panel');
  await expect(panel).toBeVisible();
  await expect(page.getByTestId('motion-steps')).toContainText('Schneiden und Wickeln');
  await expect(page.getByTestId('motion-time')).toContainText('Taktzeit');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: 'test-results/machine-motion.png' });
  // the clock runs
  const t1 = await page.getByTestId('motion-time').textContent();
  // a machine without a graphics card can need over a second for one frame of this model
  await expect(page.getByTestId('motion-time')).not.toHaveText(t1!, { timeout: 15_000 });
});
