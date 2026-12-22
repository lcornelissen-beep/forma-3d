import { expect, test } from '@playwright/test';

test('Roiguard: roof faces with eave and rafter length, copy them and open the generator', async ({ page, context }) => {
  test.setTimeout(120_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  // the generator itself is not part of FORMA: answer the link locally
  await context.route('https://example.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<title>Generator</title>' }));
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
  const box = (await page.getByTestId('viewport-canvas').boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const history = page.getByTestId('history');

  // only in the architecture area
  await expect(page.getByTestId('roiguard')).toHaveCount(0);
  await page.getByTestId('ws-arch').click();
  const section = page.getByTestId('roiguard');
  await expect(section).toContainText('Roiguard-Flächengenerator');
  await expect(section).toContainText('Noch kein Dach');
  await expect(page.getByTestId('roiguard-open')).toBeDisabled();

  // a 6 × 4 m room with a gable roof
  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(600);
  await page.keyboard.press('g');
  await page.mouse.move(cx - 150, cy - 100);
  await page.mouse.click(cx - 150, cy - 100);
  await page.mouse.move(cx - 100, cy - 50);
  await page.keyboard.type('6;4');
  await page.keyboard.press('Enter');
  await expect(history).toContainText('Raum 1');
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  await history.getByText('Raum 1').click();
  await page.getByTestId('wall-add-roof').click();
  await expect(history).toContainText('Dach 1');

  // outer size 6.48 × 4.48 + 0.5 overhang → eave 7.48 m, rafter (2.74 m run) / cos 35° ≈ 3.345 m
  const rows = page.getByTestId('roiguard-faces').locator('tbody tr');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('Dach 1 vorne');
  await expect(rows.first()).toContainText('7,48 m');
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: 'test-results/roiguard.png' });
  await page.getByTestId('roiguard-copy').click();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text.split('\n')[0]).toContain('Traufe (m)\tFirst (m)\tSparrenlänge (m)');
  expect(text).toContain('Dach 1 vorne\tRechteck\t7,480\t7,480\t');

  // the link is entered once and remembered; the button opens it in a new tab
  await page.getByTestId('roiguard-url').fill('https://example.com/roiguard');
  await page.getByTestId('roiguard-url').press('Enter');
  await expect(page.getByTestId('roiguard-open')).toBeEnabled();
  const [tab] = await Promise.all([context.waitForEvent('page'), page.getByTestId('roiguard-open').click()]);
  await expect.poll(() => tab.url()).toContain('example.com/roiguard');
  await tab.close();
  await page.reload();
  await page.getByTestId('ws-arch').click();
  await expect(page.getByTestId('roiguard-open')).toBeEnabled();
});
