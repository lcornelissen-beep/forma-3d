import { expect, test } from '@playwright/test';

test('two storeys with rooms, floor slab and ceiling', async ({ page }) => {
  test.setTimeout(120_000);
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
  const canvas = page.getByTestId('viewport-canvas');
  const box = (await canvas.boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const history = page.getByTestId('history');
  const click = async (x: number, y: number) => {
    await page.mouse.move(x, y);
    await page.mouse.click(x, y);
  };
  const type = async (v: string) => {
    await page.keyboard.type(v);
    await page.keyboard.press('Enter');
  };
  const room = async () => {
    await page.keyboard.press('w');
    await click(cx - 250, cy - 150);
    await page.mouse.move(cx - 150, cy - 150);
    await type('6');
    await page.mouse.move(cx + 245, cy);
    await type('4');
    await page.mouse.move(cx, cy + 180);
    await type('6');
    await click(cx - 250, cy - 150);
    await page.keyboard.press('Escape');
  };
  const idle = async () => {
    await page.waitForTimeout(300);
    await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
    await expect(history.locator('.has-error')).toHaveCount(0);
  };
  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(600);

  // Ground floor room with floor slab and ceiling
  await room();
  await expect(history).toContainText('Wand 1');
  await page.keyboard.press('v');
  await history.getByText('Wand 1').click();
  await page.getByTestId('wall-add-floor').click();
  await expect(history).toContainText('Bodenplatte 1');
  await history.getByText('Wand 1').click();
  await page.getByTestId('wall-add-ceiling').click();
  await expect(history).toContainText('Decke 1');
  await idle();

  // Upper floor: new storey, same room again, lands at 3 m
  await page.getByTestId('storey-add').click();
  await expect(page.getByTestId('storey-name-1')).toHaveValue('1. Obergeschoss');
  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(600);
  // a straight wall along the back (horizontal mouse move keeps the direction exact at any height)
  await page.keyboard.press('w');
  await click(cx - 250, cy - 150);
  await page.mouse.move(cx - 100, cy - 150);
  await type('6');
  await page.keyboard.press('Escape');
  await expect(history).toContainText('Wand 2');
  await page.keyboard.press('v');
  await history.getByText('Wand 2').click();
  await expect(page.getByTestId('prop-elevation')).toHaveValue('2,75 m');
  await idle();
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.getByTestId('zoom-fit').click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/90-storeys.png' });

  // Raise the ground floor to 3,20 m: the upper room moves up
  const h = page.getByTestId('storey-height-0');
  await h.fill('3,2');
  await h.press('Enter');
  await history.getByText('Wand 2').click();
  await expect(page.getByTestId('prop-elevation')).toHaveValue('3,20 m');

  // Only the active storey
  await page.getByTestId('storey-only').check();
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/91-only-upper.png' });
});
