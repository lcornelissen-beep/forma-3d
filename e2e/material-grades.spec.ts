import { expect, test } from '@playwright/test';

const block = {
  format: 'forma',
  version: 1,
  name: 'Halter',
  units: 'm',
  features: [
    { id: 'r', type: 'rect', name: 'Quader', x: 0, y: 0, w: 0.08, h: 0.08 },
    { id: 'pp', type: 'pushpull', name: 'Halter 80x80', target: 'r', distance: 0.02 },
  ],
};

test('materials as named balls: grade with material number and values, then a surface finish that fits', async ({ page }) => {
  await page.goto('/');
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.unit.model', 'mm');
    localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
  }, block);
  await page.reload();
  await page.getByTestId('history').getByText('Halter 80x80').click();
  await page.getByTestId('material-open').click();
  // search by material number narrows the list
  await page.getByTestId('material-search').fill('1.1191');
  await expect(page.getByTestId('material-window').getByRole('radio', { name: /Vergütungsstahl/ })).toHaveCount(1);
  await expect(page.getByTestId('material-oak')).toHaveCount(0);
  await page.getByTestId('material-c45').click();
  await page.getByTestId('material-search').fill('');
  await expect(page.getByTestId('material-values')).toContainText('Re 340 MPa');
  // steel takes zinc plating, not anodising
  await expect(page.getByTestId('finish-zinc-blue')).toHaveCount(1);
  await expect(page.getByTestId('finish-anodized')).toHaveCount(0);
  await page.getByTestId('finish-zinc-blue').click();
  await expect(page.getByTestId('material-name')).toContainText('Vergütungsstahl C45E (1.1191)');
  await expect(page.getByTestId('material-name')).toContainText('galv. verzinkt, blau passiviert');
  // another grade keeps the finish only when it fits: aluminium drops the zinc plating
  await page.getByTestId('material-6082').click();
  await expect.poll(() => page.evaluate(() => (window as any).__forma.features().find((f: any) => f.id === 'pp').material)).toBe('6082');
  await page.getByTestId('finish-anodized-black').click();
  await expect.poll(() => page.evaluate(() => (window as any).__forma.features().find((f: any) => f.id === 'pp').material)).toBe('6082+anodized-black');
  await page.screenshot({ path: 'test-results/material-grades.png' });
  // Esc closes only the window, the body stays selected
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('material-window')).toHaveCount(0);
  await expect(page.getByTestId('properties')).toBeVisible();
});
