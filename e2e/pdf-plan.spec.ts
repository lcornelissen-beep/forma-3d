import path from 'node:path';
import { expect, test } from '@playwright/test';

test("architect's PDF floor plan → detected walls → 3D house", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.unit.model', 'm');
    localStorage.setItem('forma.unit.arch', 'm');
  });
  await page.reload();
  await page.getByTestId('ws-arch').click();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('import-pdf').click()]);
  await chooser.setFiles(path.join(import.meta.dirname, 'fixtures', 'grundriss.pdf'));
  const dialog = page.getByTestId('pdf-dialog');
  await expect(dialog).toBeVisible();
  // the scale printed on the plan ("M 1:100") is taken over
  await expect(page.getByTestId('pdf-scale')).toHaveValue('100', { timeout: 30_000 });
  // the outer walls (30 cm) as one closed outline and the inner wall in two pieces around the door gap
  await expect(page.getByTestId('pdf-summary')).toContainText('3 Wände erkannt');
  await expect(page.getByTestId('pdf-summary')).toContainText('9,70 m × 7,70 m');
  await page.screenshot({ path: 'test-results/pdf-plan-dialog.png' });
  // wrong scale → different size
  await page.getByTestId('pdf-scale').selectOption('50');
  await expect(page.getByTestId('pdf-summary')).not.toContainText('9,70 m');
  await page.getByTestId('pdf-scale').selectOption('100');
  await page.getByTestId('pdf-build').click();
  await expect(dialog).toHaveCount(0);
  const history = page.getByTestId('history');
  await expect(history).toContainText('Wand 3');
  // the closed outline is a room: floor slab and ceiling come along
  await expect(history).toContainText('Bodenplatte 1');
  await expect(history).toContainText('Decke 1');
  const walls = await page.evaluate(() => (window as any).__forma.features().filter((f: { type: string }) => f.type === 'wall') as { thickness: number; closed: boolean }[]);
  expect(walls.map((w) => [w.thickness, w.closed]).sort()).toEqual([[0.115, false], [0.115, false], [0.3, true]]);
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await page.waitForTimeout(900);
  await page.screenshot({ path: 'test-results/pdf-plan-house.png' });
  // one undo step removes the whole import
  await page.keyboard.press('Control+z');
  await expect(history).not.toContainText('Wand 1');
});
