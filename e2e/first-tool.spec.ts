import { expect, test } from '@playwright/test';

test('rectangle → push/pull → typed size → edit in timeline', async ({ page }) => {
  test.setTimeout(90_000); // ~22 s alone, slower with 4 parallel workers
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.setItem('forma.lang', 'de');
    // these tests type sizes in meters (the app starts in mm / cm, see units.spec.ts)
    localStorage.setItem('forma.unit.model', 'm');
    localStorage.setItem('forma.unit.arch', 'm');
  });
  await page.reload();
  await expect(page.getByTestId('tutorial')).toBeVisible();
  await page.screenshot({ path: 'test-results/01-start.png' });

  const canvas = page.getByTestId('viewport-canvas');
  const box = (await canvas.boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;

  // Rectangle: click first corner, type size, Enter
  await page.keyboard.press('r');
  await page.mouse.move(cx - 60, cy + 40);
  await page.mouse.click(cx - 60, cy + 40);
  await page.mouse.move(cx + 40, cy + 80);
  await expect(page.getByTestId('measure-box')).toBeVisible();
  await page.keyboard.type('4;3');
  await page.screenshot({ path: 'test-results/02-typing.png' });
  await page.keyboard.press('Enter');
  // a new user starts with closed side panels: open the timeline from its tab and keep it
  await page.getByTestId('side-left').click();
  await page.getByTestId('pin-left').click();
  await expect(page.getByTestId('history')).toContainText('Rechteck 1');
  await expect(page.getByTestId('history')).toContainText('4,00 m × 3,00 m');

  // Hochziehen: click the rectangle, type height
  await page.keyboard.press('Escape');
  await page.keyboard.press('p');
  await page.mouse.move(cx - 60, cy + 60);
  await page.mouse.click(cx - 60, cy + 60);
  await expect(page.getByTestId('measure-box')).toBeVisible();
  await page.mouse.move(cx - 60, cy - 40);
  await page.screenshot({ path: 'test-results/03-pulling.png' });
  await page.keyboard.type('2,5');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('history')).toContainText('Hochziehen 1');
  await expect(page.getByTestId('history')).toContainText('2,50 m');

  // Edit the height in the timeline / properties
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.getByTestId('history').getByText('Hochziehen 1').click();
  const field = page.getByTestId('prop-distance');
  await field.click();
  await field.fill('3m + 50cm');
  await field.press('Enter');
  await expect(page.getByTestId('history')).toContainText('3,50 m');
  await expect(page.getByTestId('tutorial')).toContainText('Geschafft');
  await page.screenshot({ path: 'test-results/04-edited.png' });

  // Undo goes back to 2,50 m
  await page.getByTestId('undo').click();
  await expect(page.getByTestId('history')).toContainText('2,50 m');

  // Command palette finds push/pull by SolidWorks name
  await page.keyboard.press('Control+k');
  await page.getByTestId('palette-input').fill('Austragung');
  await page.screenshot({ path: 'test-results/05-palette.png' });
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('tool-pushpull')).toHaveAttribute('aria-pressed', 'true');

  // Light theme screenshot
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+k');
  await page.getByTestId('palette-input').fill('hell');
  await page.keyboard.press('Enter');
  await page.getByTestId('tutorial').getByRole('button').click();
  await page.screenshot({ path: 'test-results/06-light.png' });
});
