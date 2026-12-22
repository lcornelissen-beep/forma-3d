import { expect, test } from '@playwright/test';

const empty = { format: 'forma', version: 1, name: 'Makro-Test', units: 'm', features: [] };

test('macros: run an example as one undo step, errors change nothing, endless loops stop', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.unit.model', 'mm');
    localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
  }, empty);
  await page.reload();
  await page.waitForTimeout(800);

  await page.getByTestId('open-palette').click();
  await page.getByTestId('palette-input').fill('makro');
  await page.keyboard.press('Enter');
  const panel = page.getByTestId('macro-panel');
  await expect(panel).toBeVisible();

  // the first example (Lochplatte) builds a plate with five holes
  await expect(page.getByTestId('macro-select')).toHaveValue('ex-plate');
  await page.getByTestId('macro-run').click();
  await expect(page.getByTestId('macro-ok')).toContainText('Änderungen');
  await expect(page.getByTestId('macro-output')).toContainText('fertig:');
  const history = page.getByTestId('history');
  await expect(history.getByText('Platte', { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __forma: { modelSize(): number[] | null } }).__forma.modelSize()?.map((v) => Math.round(v * 1000))), { timeout: 30_000 }).toEqual([200, 10, 80]);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 30_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/107-macros.png' });
  await page.getByTestId('macro-api-toggle').click();
  await expect(page.getByTestId('macro-api')).toContainText('forma.box');
  await page.screenshot({ path: 'test-results/107b-macros-api.png' });

  // one undo removes everything the macro made
  await page.getByTestId('undo').click();
  await expect(history.getByText('Platte', { exact: true })).toHaveCount(0);
  await page.keyboard.press('Control+y');
  await expect(history.getByText('Platte', { exact: true })).toBeVisible();

  // a new macro with an error: line number, model unchanged
  await page.getByTestId('macro-new').click();
  await page.getByTestId('macro-name').fill('Kaputt');
  const code = page.getByTestId('macro-code');
  await code.fill("forma.box(10, 10, 10);\nforma.fillet('gibtsnicht', 2);");
  await page.getByTestId('macro-run').click();
  await expect(page.getByTestId('macro-error')).toContainText('nicht gefunden');
  await expect(page.getByTestId('macro-error')).toContainText('unverändert');
  await expect(history.getByText('Rechteck 2', { exact: true })).toHaveCount(0);

  await code.fill('let a = 1;\n\nnope(a);');
  await code.press('Control+Enter');
  await expect(page.getByTestId('macro-error')).toContainText('Zeile 3');

  // endless loop: stopped after the time limit
  await code.fill('while (true) {}');
  await page.getByTestId('macro-run').click();
  await expect(page.getByTestId('macro-error')).toContainText('gestoppt', { timeout: 15_000 });

  // macros are kept in the browser
  await page.reload();
  await page.waitForTimeout(800);
  await page.getByTestId('open-palette').click();
  await page.getByTestId('palette-input').fill('makro');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('macro-select').locator('option')).toHaveCount(4);
  await expect(page.getByTestId('macro-select')).toContainText('Kaputt');
});
