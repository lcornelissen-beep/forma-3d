import { expect, test } from '@playwright/test';

const model = {
  format: 'forma',
  version: 1,
  name: 'Halter',
  units: 'm',
  features: [
    { id: 'r1', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 0.08, h: 0.04 },
    { id: 'p1', type: 'pushpull', name: 'Block', target: 'r1', distance: 0.02 },
  ],
};

test('new part: one click gives an empty part, the old one waits under Recent and comes back', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    indexedDB.deleteDatabase('forma');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
  }, model);
  await page.reload();
  const history = page.getByTestId('history');
  await expect(history.getByText('Block', { exact: true })).toHaveCount(1);

  // no confirm dialog: the old part is kept, so the button just works
  page.on('dialog', (d) => { throw new Error(`unexpected dialog: ${d.message()}`); });
  await page.getByTestId('new-part').click();
  await expect(page.getByTestId('start-card')).toBeVisible();
  await expect(history.getByText('Block', { exact: true })).toHaveCount(0);
  await expect(page.getByText(/Neues Teil\. „Halter“/)).toBeVisible();
  await expect(page.getByTestId('start-recent-0')).toContainText('Halter');
  await page.screenshot({ path: 'test-results/new-part.png' });

  // undo brings it back, and so does the Recent list
  await page.getByTestId('undo').click();
  await expect(history.getByText('Block', { exact: true })).toHaveCount(1);
  await page.getByTestId('new-part').click();
  await expect(history.getByText('Block', { exact: true })).toHaveCount(0);
  await page.getByTestId('start-recent-0').click();
  await expect(history.getByText('Block', { exact: true })).toHaveCount(1);
});

test('new part: a big machine (too big for the quick list) still comes back from Recent', async ({ page }) => {
  test.setTimeout(90_000);
  const big = { ...model, name: 'Anlage', features: [...model.features, { id: 'r2', type: 'rect', name: `Notiz ${'x'.repeat(420_000)}`, x: 0.2, y: 0, w: 0.01, h: 0.01 }] };
  await page.goto('/');
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    indexedDB.deleteDatabase('forma');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
  }, big);
  await page.reload();
  const history = page.getByTestId('history');
  await expect(history.getByText('Block', { exact: true })).toHaveCount(1);
  await page.getByTestId('new-part').click();
  await expect(page.getByTestId('start-recent-0')).toContainText('Anlage');
  await page.getByTestId('start-recent-0').click();
  await expect(history.getByText('Block', { exact: true })).toHaveCount(1);
});
