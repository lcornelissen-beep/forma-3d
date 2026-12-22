import { expect, test } from '@playwright/test';
import fs from 'node:fs';

test('roof on a room, a stair with step rule check, floor plan as SVG', async ({ page, context }) => {
  test.setTimeout(150_000);
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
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
  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(600);

  // Room 6 × 4 m with a door and a window
  await page.keyboard.press('w');
  await click(cx - 250, cy - 150);
  await page.mouse.move(cx - 150, cy - 150);
  await type('6');
  await page.mouse.move(cx + 245, cy);
  await type('4');
  await page.mouse.move(cx, cy + 180);
  await type('6');
  await click(cx - 250, cy - 150);
  await expect(history).toContainText('Wand 1');
  await page.keyboard.press('Escape');
  await page.keyboard.press('d');
  await click(cx - 200, cy - 150);
  await expect(history).toContainText('Tür 1');
  await page.keyboard.press('n');
  await click(cx + 245, cy);
  await expect(history).toContainText('Fenster 1');
  await page.keyboard.press('Escape');

  // Stair inside the room (T), turned south; the step rule is checked
  await page.keyboard.press('v');
  await page.keyboard.press('t');
  await expect(page.getByTestId('tool-stair')).toHaveAttribute('aria-pressed', 'true');
  await click(cx - 190, cy + 120);
  await expect(history).toContainText('Treppe 1');
  await expect(page.getByTestId('prop-steps')).toHaveValue('16');
  await expect(page.getByTestId('stair-rule')).toHaveClass(/ok/);
  await page.getByTestId('stair-dir-90').click();
  await expect(page.getByTestId('stair-dir-90')).toHaveClass(/on/);
  await page.getByTestId('stair-dir-0').click();
  await expect(page.getByTestId('stair-dir-0')).toHaveClass(/on/);
  const steps = page.getByTestId('prop-steps');
  await steps.fill('10');
  await steps.press('Enter');
  await expect(page.getByTestId('stair-rule')).toHaveClass(/warn/);
  await steps.fill('16');
  await steps.press('Enter');
  await expect(page.getByTestId('stair-rule')).toHaveClass(/ok/);

  // Gable roof on the room, switch to shed and back
  await history.getByText('Wand 1').click();
  await page.getByTestId('wall-add-roof').click();
  await expect(history).toContainText('Dach 1');
  await expect(page.getByTestId('roof-gable')).toHaveClass(/on/);
  await page.getByTestId('roof-shed').click();
  await expect(history.locator('li', { hasText: 'Dach 1' })).toContainText('15°');
  const pitch = page.getByTestId('prop-pitch');
  await pitch.fill('30');
  await pitch.press('Enter');
  await page.getByTestId('roof-gable').click();
  await expect(history.locator('li', { hasText: 'Dach 1' })).toContainText('30°');
  await page.getByTestId('material-open').click();
  await page.getByTestId('material-brick').click();
  await page.getByTestId('material-close').click();
  await page.waitForTimeout(300);
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await expect(history.locator('.has-error')).toHaveCount(0);

  // pushing a roof is not possible, the hint points to Properties
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.waitForTimeout(900);
  // empty canvas (the history panel on the left got taller with the room slabs)
  await page.mouse.click(box.x + box.width - 200, box.y + box.height - 200);
  await expect(page.getByTestId('properties')).toHaveCount(0);
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/96-roof-stair.png' });

  // Floor plan of the ground floor as SVG
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('storey-plan').click()]);
  expect(download.suggestedFilename()).toMatch(/\.svg$/);
  const file = await download.path();
  const svg = fs.readFileSync(file!, 'utf8');
  expect(svg).toContain('<svg');
  expect(svg).toContain('Grundriss Erdgeschoss');
  expect(svg).toContain('Wand 1');
  expect(svg).toContain('M 1:100');
  fs.writeFileSync('test-results/97-plan.svg', svg);
  const view = await context.newPage();
  await view.setViewportSize({ width: 1100, height: 900 });
  await view.setContent(`<body style="margin:0;background:#fff"><img style="width:100%" src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}"></body>`);
  await view.waitForTimeout(300);
  await view.screenshot({ path: 'test-results/97-plan.png' });
});
