import { expect, test } from '@playwright/test';

test('help center: search topics, try a command, start the "first house" tutorial', async ({ page }) => {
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
  await page.getByTestId('open-help').click();
  const help = page.getByTestId('help-center');
  await expect(help).toBeVisible();
  await expect(page.getByTestId('help-article')).toContainText('Maße eingeben');

  // umlaut-tolerant search
  await page.getByTestId('help-search').fill('flache');
  await expect(page.getByTestId('help-topic-faces')).toBeVisible();
  await page.getByTestId('help-search').fill('zeichnung pdf');
  await expect(page.getByTestId('help-article')).toContainText('Technische Zeichnungen');
  await page.getByTestId('help-search').fill('xyzzy');
  await expect(page.getByTestId('help-empty')).toBeVisible();
  await page.getByTestId('help-search').fill('sonne');
  await page.getByTestId('help-topic-render').click();
  await expect(page.getByTestId('help-article')).toContainText('Material');
  await page.getByTestId('help-search').fill('');
  await page.getByTestId('help-topic-subd').click();
  await page.screenshot({ path: 'test-results/99-help.png' });

  // "try it" runs the command and closes the help
  await page.getByTestId('help-try').click();
  await expect(help).toHaveCount(0);
  await expect(page.getByTestId('zebra-toggle')).toHaveAttribute('aria-pressed', 'true');

  // tutorials tab: start "Erstes Haus"; pressing W completes step 1
  await page.getByTestId('open-help').click();
  await page.getByTestId('help-tab-tutorials').click();
  await expect(page.getByTestId('tutorial-card-part')).toContainText('Bauteil mit Bohrung');
  await page.screenshot({ path: 'test-results/99-tutorials.png' });
  await page.getByTestId('tutorial-start-house').click();
  await expect(help).toHaveCount(0);
  const tut = page.getByTestId('tutorial');
  await expect(tut).toContainText('Erstes Haus');
  await expect(tut).toContainText('Schritt 1 von 6');
  await page.keyboard.press('w');
  await expect(tut).toContainText('Schritt 2 von 6');

  // keys tab still lists shortcuts and navigation presets
  await page.keyboard.press('Escape');
  await page.getByTestId('open-help').click();
  await page.getByTestId('help-tab-keys').click();
  await expect(help).toContainText('SolidWorks');
  await expect(help).toContainText('Ctrl+K');
});
