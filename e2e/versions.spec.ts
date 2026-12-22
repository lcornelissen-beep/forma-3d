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

test('versions: save, compare, release, restore and undo', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    indexedDB.deleteDatabase('forma');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.more', '1');
    localStorage.setItem('forma.unit.model', 'mm');
    localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
  }, model);
  await page.reload();
  await page.waitForTimeout(1000);
  const history = page.getByTestId('history');
  const versions = page.getByTestId('versions');
  if ((await page.getByTestId('versions-toggle').getAttribute('aria-expanded')) !== 'true') await page.getByTestId('versions-toggle').click();

  await page.getByTestId('version-name').fill('Rev A');
  await page.getByTestId('version-save').click();
  await expect(page.getByTestId('version-0')).toContainText('Rev A');

  // change the model: a hollow and a longer block
  await history.getByText('Block', { exact: true }).click();
  await page.getByTestId('make-shell').click();
  await expect(history.getByText('Wandstärke 1', { exact: true })).toHaveCount(1);
  await page.getByTestId('version-compare-0').click();
  await expect(page.getByTestId('version-diff-0')).toContainText('neu: Wandstärke 1');

  // released versions are protected
  await page.getByTestId('version-release-0').click();
  await expect(page.getByTestId('version-released-0')).toHaveText('freigegeben');
  await expect(page.getByTestId('version-delete-0')).toHaveCount(0);

  await page.getByTestId('version-save').click();
  await expect(page.getByTestId('version-0')).toContainText('Version 2');
  await expect(versions.locator('li')).toHaveCount(2);

  // back to Rev A (one undo step)
  await page.getByTestId('version-restore-1').click();
  await expect(history.getByText('Wandstärke 1', { exact: true })).toHaveCount(0);
  await page.screenshot({ path: 'test-results/106-versions.png' });
  await page.getByTestId('undo').click();
  await expect(history.getByText('Wandstärke 1', { exact: true })).toHaveCount(1);
  // the newer one can be deleted
  await page.getByTestId('version-delete-0').click();
  await expect(versions.locator('li')).toHaveCount(1);
});
