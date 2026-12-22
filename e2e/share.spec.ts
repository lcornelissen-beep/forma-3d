import { expect, test } from '@playwright/test';

const doc = {
  format: 'forma',
  version: 1,
  name: 'Gartenhaus',
  units: 'm',
  features: [
    { id: 'r1', type: 'rect', name: 'Grundfläche', x: 0, y: 0, w: 3, h: 2 },
    { id: 'p1', type: 'pushpull', name: 'Körper', target: 'r1', distance: 2.2 },
  ],
};

test('share link: the model travels in the address, the receiver gets a copy and can undo back', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseURL });
  await page.goto('/');
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
  }, doc);
  await page.reload();
  await expect(page.getByTestId('history')).toContainText('Grundfläche');
  await page.getByTestId('share-link').click();
  await expect(page.getByText('Link kopiert')).toBeVisible();
  const url = await page.evaluate(() => navigator.clipboard.readText());
  expect(url).toMatch(/#m=[A-Za-z0-9_-]+$/);

  // someone else with their own model opens the link
  const other = await context.newPage();
  await other.goto('/');
  await other.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem(
      'forma.autosave.v1',
      JSON.stringify({ format: 'forma', version: 1, name: 'Eigenes', units: 'm', features: [{ id: 'c1', type: 'circle', name: 'Mein Kreis', cx: 0, cy: 0, r: 1 }] }),
    );
  });
  await other.reload();
  await expect(other.getByTestId('history')).toContainText('Mein Kreis');
  // same page, new address fragment: the shared model replaces the open one
  await other.goto(url);
  await expect(other.getByTestId('history')).toContainText('Körper');
  await expect(other.getByText('Geteiltes Modell „Gartenhaus“ geöffnet')).toBeVisible();
  expect(new URL(other.url()).hash).toBe('');
  await other.getByTestId('undo').click();
  await expect(other.getByTestId('history')).toContainText('Mein Kreis');

  // a damaged link is explained
  await other.goto('/#m=abc!!');
  await expect(other.getByText('Der Link ist unvollständig oder beschädigt.')).toBeVisible();
});
