import { expect, test, type Page } from '@playwright/test';

async function command(page: Page, text: string) {
  await page.getByTestId('open-palette').click();
  await page.getByTestId('palette-input').fill(text);
  await page.keyboard.press('Enter');
}

test('engineering calculators: tolerance stack, bolt, bearing from the selected standard part, shaft', async ({ page }) => {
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

  // stack: housing 50 +0.1/0 minus part 49.8 0/−0.1 → 0.2 … 0.4 mm
  await command(page, 'Maßkette');
  await expect(page.getByTestId('calc-panel')).toBeVisible();
  await expect(page.getByTestId('calc-stack-worst')).toContainText('0,200 … 0,400 mm');
  await expect(page.getByTestId('calc-stack-verdict')).toContainText('immer Spiel');
  // a thicker part interferes in the worst case
  await page.getByTestId('calc-nom-1').fill('50.05');
  await expect(page.getByTestId('calc-stack-verdict')).toContainText('Übermaß');
  await page.getByTestId('calc-add-link').click();
  await expect(page.getByTestId('calc-nom-2')).toBeVisible();
  await page.screenshot({ path: 'test-results/135-calc-stack.png' });

  // bolt: M10 8.8, 1 kN transverse
  await page.getByTestId('calc-tab-bolt').click();
  await page.getByTestId('calc-bolt-size').selectOption('M10');
  await expect(page.getByTestId('calc-bolt-fm')).toContainText(/2[6-9],\d kN/);
  await expect(page.getByTestId('calc-bolt-verdict')).toContainText('Hält');
  await page.getByTestId('calc-bolt-fq').fill('20000');
  await expect(page.getByTestId('calc-bolt-verdict')).toContainText('Reicht nicht');
  await page.getByTestId('calc-panel').getByRole('button', { name: 'Rechner schließen' }).click();
  await expect(page.getByTestId('calc-panel')).toHaveCount(0);

  // bearing: insert a 6204 and open its life calculation from the part card
  await command(page, 'normteil-bibliothek');
  await page.getByTestId('std-search').fill('6204');
  await page.getByTestId('std-insert').click();
  await expect(page.getByTestId('std-props')).toBeVisible();
  await page.getByTestId('std-prop-calc').click();
  await expect(page.getByTestId('calc-bearing')).toHaveValue('6204');
  // 1 kN radial, 1500 rpm: (13.5)³ · 10⁶ / (60 · 1500) ≈ 27 338 h
  await expect(page.getByTestId('calc-bearing-l10h')).toContainText('27.338 h');
  await expect(page.getByTestId('calc-bearing-verdict')).toContainText('Erreicht');
  await page.getByTestId('calc-bearing-fr').fill('3000');
  await expect(page.getByTestId('calc-bearing-verdict')).toContainText('Unter 20.000 h');
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/133-calc-bearing.png' });

  // shaft: Ø12 is too weak for 50 Nm + 30 Nm, the panel says how thick
  await page.getByTestId('calc-tab-shaft').click();
  await page.getByTestId('calc-shaft-d').fill('12');
  await expect(page.getByTestId('calc-shaft-verdict')).toContainText('Zu schwach');
  await page.getByTestId('calc-shaft-d').fill('20');
  await expect(page.getByTestId('calc-shaft-verdict')).toContainText('Hält');
  await page.screenshot({ path: 'test-results/134-calc-shaft.png' });
});
