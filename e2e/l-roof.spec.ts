import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';

test('L-shaped house: main roof and wing meet in valleys; Roiguard lists trapezoid faces', async ({ page }) => {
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
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTitle(/Datei öffnen/).first().click()]);
  await chooser.setFiles(fileURLToPath(new URL('./fixtures/winkelhaus.forma', import.meta.url)));
  const history = page.getByTestId('history');
  await expect(history).toContainText('Dach 1');
  await expect(history.locator('.has-error')).toHaveCount(0);
  await page.getByTestId('ws-arch').click();
  const faces = page.getByTestId('roiguard-faces');
  await expect(faces).toContainText('Dach 1 Anbau 1 links');
  await expect(faces).toContainText('Dach 1 vorne');
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/l-roof.png' });
});
