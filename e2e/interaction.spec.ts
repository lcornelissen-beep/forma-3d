import { expect, test } from '@playwright/test';

const part = {
  format: 'forma',
  version: 1,
  name: 'Platte',
  units: 'm',
  features: [
    { id: 'r1', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 0.2, h: 0.1 },
    { id: 'p1', type: 'pushpull', name: 'Hochziehen 1', target: 'r1', distance: 0.02 },
  ],
};

test('actions next to the selection, arrow keys in fields, named undo list, questions in the palette', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.unit.model', 'mm');
    localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
  }, part);
  await page.reload();
  const history = page.getByTestId('history');

  // a body: the bar offers fillet, hole, shell … right above it
  await history.getByText('Hochziehen 1', { exact: true }).click();
  const bar = page.getByTestId('action-bar');
  await expect(bar).toBeVisible();
  await expect(page.getByTestId('action-fillet')).toBeVisible();
  await expect(page.getByTestId('action-tool.hole')).toBeVisible();
  const bb = (await bar.boundingBox())!;
  const center = await page.evaluate(() => (window as any).__forma.project(0.1, 0.01, 0.05));
  expect(bb.y + bb.height).toBeLessThan(center.y);

  // a sketch: pull up, revolve, offset
  await history.getByText('Rechteck 1', { exact: true }).click();
  await expect(page.getByTestId('action-tool.pushpull')).toBeVisible();
  await expect(page.getByTestId('action-fillet')).toHaveCount(0);

  // arrow keys change the width in 1 mm steps, Shift in 10 mm
  const w = page.getByTestId('prop-w');
  await w.click();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Shift+ArrowUp');
  await page.keyboard.press('Enter');
  await expect(w).toHaveValue('211 mm');

  // the undo list names the step; a click goes back to it
  await page.keyboard.press('Control+Alt+z');
  const list = page.getByTestId('undo-list');
  await expect(list).toBeVisible();
  await expect(list).toContainText('✎ Rechteck 1');
  await page.getByTestId('undo-row-0').click();
  await expect(list).toHaveCount(0);
  await expect(history).toContainText('200 mm');

  // the drawing tool hides the bar
  await page.keyboard.press('r');
  await expect(bar).toHaveCount(0);
  await page.keyboard.press('Escape');

  // a question finds the help article
  await page.keyboard.press('Control+k');
  await page.getByTestId('palette-input').fill('Wie mache ich eine Bohrung?');
  const hit = page.locator('[data-testid^="palette-help-"]').first();
  await expect(hit).toBeVisible();
  await hit.click();
  await expect(page.getByTestId('help-center')).toBeVisible();
  await expect(page.getByTestId('help-center')).toContainText(/Bohrung/);
});
