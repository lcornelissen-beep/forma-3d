import { expect, test } from '@playwright/test';

const model = {
  format: 'forma',
  version: 1,
  name: 'Kürzel',
  units: 'm',
  features: [
    { id: 'pr', type: 'rect', name: 'Platte', x: 0, y: 0, w: 0.1, h: 0.06 },
    { id: 'plate', type: 'pushpull', name: 'Platte', target: 'pr', distance: 0.01 },
  ],
};

async function open(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.unit.model', 'mm');
    localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
  }, model);
  await page.reload();
  await page.waitForTimeout(1000);
}

test('own tooltips: name, key and one sentence after a short wait, at once on the next button', async ({ page }) => {
  await open(page);
  const tip = page.getByTestId('tooltip');
  await page.getByTestId('tool-rect').hover();
  await expect(tip).toHaveCount(0);
  await expect(tip).toBeVisible({ timeout: 2000 });
  await expect(tip).toContainText('Rechteck');
  await expect(tip.locator('kbd')).toHaveText('R');
  await expect(tip).toContainText('Breite und Tiefe');
  // no browser tooltip on top: the title is away while ours shows, and back afterwards
  await expect(page.getByTestId('tool-rect')).not.toHaveAttribute('title');
  await page.screenshot({ path: 'test-results/tooltip-rect.png' });
  // moving on: the next one shows without waiting
  await page.getByTestId('tool-circle').hover();
  await expect(tip).toContainText('Kreis', { timeout: 150 });
  await page.mouse.move(700, 400);
  await expect(tip).toHaveCount(0);
  await expect(page.getByTestId('tool-rect')).toHaveAttribute('title', 'Rechteck');
  // buttons up top show their key too
  await page.getByTestId('undo').hover({ force: true });
  await page.getByTestId('zoom-fit').hover();
  await expect(tip.locator('kbd')).toHaveText('F', { timeout: 2000 });
});

test('shortcuts can be changed in the help, stay after a reload and can be reset', async ({ page }) => {
  await open(page);
  await page.keyboard.press('?');
  await page.getByTestId('help-tab-keys').click();
  await page.getByTestId('keys-search').fill('verrund');
  await page.getByTestId('key-fillet').click();
  await expect(page.getByTestId('key-fillet')).toContainText('Taste drücken');
  await page.keyboard.press('r');
  await expect(page.getByTestId('key-fillet')).toContainText('R');
  await expect(page.locator('.toast')).toContainText('Rechteck hat dafür kein Kürzel mehr');
  await page.getByTestId('keys-search').fill('');
  await expect(page.getByTestId('key-tool.rect')).toContainText('–');
  await page.screenshot({ path: 'test-results/keys-dialog.png' });
  await page.getByTestId('help-close').click();
  // the toolbar shows no R any more, and R starts the fillet (needs an edge: it asks for one)
  await expect(page.getByTestId('tool-rect').locator('kbd')).toHaveCount(0);
  await page.reload();
  await page.waitForTimeout(800);
  await expect(page.getByTestId('tool-rect').locator('kbd')).toHaveCount(0);
  await page.keyboard.press('c');
  await expect(page.getByTestId('tool-circle')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  // reset
  await page.keyboard.press('?');
  await page.getByTestId('help-tab-keys').click();
  await page.getByTestId('keys-reset').click();
  await expect(page.getByTestId('key-tool.rect')).toContainText('R');
  await page.getByTestId('help-close').click();
  await page.keyboard.press('r');
  await expect(page.getByTestId('tool-rect')).toHaveAttribute('aria-pressed', 'true');
});

test('did you know: the third mouse start of a tool shows its key once', async ({ page }) => {
  await open(page);
  for (let i = 0; i < 3; i++) {
    await page.getByTestId('tool-circle').click();
    await page.keyboard.press('Escape');
  }
  await expect(page.locator('.toast')).toContainText('Wusstest du? Kreis geht auch mit der Taste C.');
});
