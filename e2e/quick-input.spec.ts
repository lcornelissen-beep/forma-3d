import { expect, test, type Page } from '@playwright/test';

const project = (page: Page, x: number, y: number, z: number) =>
  page.evaluate(([a, b, c]) => (window as any).__forma.project(a, b, c) as { x: number; y: number }, [x, y, z]);

test('pop-ups ask for height, wall thickness and fillet size; corners pick all their edges', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.more', '1');
    localStorage.setItem('forma.unit.model', 'm');
    localStorage.setItem('forma.unit.arch', 'm');
  });
  await page.reload();
  const box = (await page.getByTestId('viewport-canvas').boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const history = page.getByTestId('history');
  const quick = page.getByTestId('quick-panel');
  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(600);

  // rectangle → the pop-up asks how high, typing goes right into it
  await page.keyboard.press('r');
  await page.mouse.move(cx - 150, cy - 100);
  await page.mouse.click(cx - 150, cy - 100);
  await page.mouse.move(cx - 100, cy - 50);
  await page.keyboard.type('4;3');
  await page.keyboard.press('Enter');
  await expect(quick).toBeVisible();
  await expect(quick).toContainText('Wie hoch?');
  await page.screenshot({ path: 'test-results/quick-extrude.png' });
  await page.keyboard.type('2');
  await expect(page.getByTestId('quick-input')).toHaveValue('2');
  await page.keyboard.press('Enter');
  await expect(history).toContainText('Hochziehen 1');
  await expect(history).toContainText('2,00 m');
  await expect(quick).toHaveCount(0);

  // a circle drawn on top, then cut 50 cm into the body with a preset and "downwards"
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  await history.getByText('Rechteck 1').click();
  const num = async (id: string) => Number((await page.getByTestId(id).inputValue()).replace(' m', '').replace(',', '.'));
  const x0 = await num('prop-x');
  const z0 = await num('prop-y');
  await page.keyboard.press('Escape');

  // hollow it: wall thickness straight from the pop-up
  await history.getByText('Hochziehen 1').click();
  await page.getByTestId('make-shell').click();
  await expect(quick).toContainText('Wandstärke');
  await page.getByTestId('quick-input').fill('5cm');
  await page.getByTestId('quick-input').press('Enter');
  await expect(quick).toHaveCount(0);
  await expect(page.getByTestId('prop-thickness')).toHaveValue('0,05 m');
  await page.keyboard.press('Escape');

  // fillet: picking is on right away; one corner picks its three edges
  await history.getByText('Hochziehen 1').click();
  await page.getByTestId('make-fillet').click();
  await expect(quick).toContainText('Radius');
  await expect(page.getByTestId('pick-edges')).toHaveClass(/on/);
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.waitForTimeout(800);
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  const corner = await project(page, x0 + 4, 2, z0 + 3);
  await page.mouse.move(corner.x, corner.y);
  await page.mouse.click(corner.x, corner.y);
  await expect(page.getByTestId('edge-count')).toContainText('3 Kanten');
  await expect(page.getByTestId('quick-pick-note')).toContainText('3 gewählt');
  await page.keyboard.type('0,02');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('prop-radius')).toHaveValue('0,02 m');
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/quick-fillet.png' });
  await page.getByTestId('quick-done').click();
  await expect(quick).toHaveCount(0);
  await expect(page.getByTestId('pick-edges')).not.toHaveClass(/on/);
});
