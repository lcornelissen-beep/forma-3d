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

test('material like SolidWorks: grade with material number and values, then a surface finish that fits', async ({ page }) => {
  await page.goto('/');
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.unit.model', 'mm');
    localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
  }, block);
  await page.reload();
  await page.getByTestId('history').getByText('Halter 80x80').click();
  await page.getByTestId('material-grade').selectOption('c45');
  await expect(page.getByTestId('material-values')).toContainText('Re 340 MPa');
  // steel takes zinc plating, not anodising
  await expect(page.getByTestId('material-finish').locator('option[value="zinc-blue"]')).toHaveCount(1);
  await expect(page.getByTestId('material-finish').locator('option[value="anodized"]')).toHaveCount(0);
  await page.getByTestId('material-finish').selectOption('zinc-blue');
  await expect(page.getByTestId('material-name')).toContainText('Vergütungsstahl C45E (1.1191) · galv. verzinkt, blau passiviert');
  // another grade keeps the finish only when it fits: aluminium drops the zinc plating
  await page.getByTestId('material-grade').selectOption('6082');
  await expect.poll(() => page.evaluate(() => (window as any).__forma.features().find((f: any) => f.id === 'pp').material)).toBe('6082');
  await page.getByTestId('material-finish').selectOption('anodized-black');
  await expect.poll(() => page.evaluate(() => (window as any).__forma.features().find((f: any) => f.id === 'pp').material)).toBe('6082+anodized-black');
  await page.screenshot({ path: 'test-results/material-grades.png' });
});
