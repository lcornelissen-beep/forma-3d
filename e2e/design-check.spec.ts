import { expect, test, type Page } from '@playwright/test';

/** Steel base plate with a wrong tap drill, a hole at the edge and a sharp pocket; a thin POM lid that dips into it. */
const model = (lid: { elevation: number; t: number }) => ({
  format: 'forma',
  version: 1,
  name: 'Gehäuse',
  units: 'm',
  features: [
    { id: 'r1', type: 'rect', name: 'Skizze 1', x: 0, y: 0, w: 0.06, h: 0.04 },
    { id: 'base', type: 'pushpull', name: 'Grundplatte', target: 'r1', distance: 0.01, material: 'steel' },
    { id: 'h1', type: 'hole', name: 'Gewinde M8', target: 'base', point: { x: 0.012, y: 0.01, z: 0.02 }, normal: { x: 0, y: 1, z: 0 }, kind: 'thread', diameter: 0.006, thread: 'M8', depth: 0.008 },
    { id: 'h2', type: 'hole', name: 'Randbohrung', target: 'base', point: { x: 0.004, y: 0.01, z: 0.036 }, normal: { x: 0, y: 1, z: 0 }, kind: 'simple', diameter: 0.0066 },
    { id: 'r2', type: 'rect', name: 'Taschenskizze', x: 0.03, y: 0.01, w: 0.022, h: 0.02, elevation: 0.01 },
    { id: 'pocket', type: 'pushpull', name: 'Tasche', target: 'r2', distance: -0.004 },
    { id: 'r3', type: 'rect', name: 'Deckelskizze', x: 0.0, y: 0.0, w: 0.06, h: 0.04, elevation: lid.elevation },
    { id: 'lid', type: 'pushpull', name: 'Deckel', target: 'r3', distance: lid.t, material: 'pom' },
  ],
  parts: [
    { id: 'P1', name: 'Grundplatte', bodies: ['base'], fixed: true },
    { id: 'P2', name: 'Deckel', bodies: ['lid'] },
  ],
});

async function open(page: Page, doc: object) {
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.unit.model', 'mm');
    localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
  }, doc);
  await page.reload();
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 120_000 });
}

async function command(page: Page, text: string) {
  await page.getByTestId('open-palette').click();
  await page.getByTestId('palette-input').fill(text);
  await page.keyboard.press('Enter');
}

test('design check before release: findings by level, show one in the model, release only without errors', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  // the lid is 0.6 mm thin and starts 1 mm inside the plate
  await open(page, model({ elevation: 0.009, t: 0.0006 }));
  await command(page, 'Konstruktion prüfen');
  const panel = page.getByTestId('check-panel');
  await expect(panel).toBeVisible();
  await expect(page.getByTestId('check-running')).toHaveCount(0, { timeout: 120_000 });
  const rows = page.getByTestId('check-row');
  const codes = await rows.evaluateAll((els) => els.map((e) => `${e.getAttribute('data-level')}:${e.getAttribute('data-code')}`));
  expect(codes).toEqual(expect.arrayContaining(['error:collision', 'warn:thin-wall', 'warn:tap-drill', 'warn:thread-engagement', 'warn:hole-edge', 'info:sharp-pocket', 'info:part-free']));
  // errors first
  expect(codes[0]).toBe('error:collision');
  await expect(page.getByTestId('check-summary')).toContainText('1 Fehler');
  await expect(panel.locator('[data-code="tap-drill"]')).toContainText('Üblich ist 6,8 mm');
  await expect(page.getByTestId('check-release')).toBeDisabled();

  // show the thin wall: the lid is selected and a marker sits on the spot
  // (the plate is thin next to the edge hole too)
  await expect(panel.locator('[data-code="thin-wall"]')).toHaveCount(2);
  await panel.locator('[data-code="thin-wall"]', { hasText: 'Deckel' }).getByTestId('check-show').click();
  await expect(page.locator('canvas').first()).toHaveAttribute('data-check-marker', '');
  expect(await page.evaluate(() => (window as any).__forma.selection())).toEqual(['lid']);
  await page.waitForTimeout(900);
  await page.screenshot({ path: 'test-results/132-design-check.png' });

  // lid on top and 2 mm thick: no errors any more, release saves a version
  await open(page, model({ elevation: 0.01, t: 0.002 }));
  await command(page, 'Konstruktion prüfen');
  await expect(page.getByTestId('check-running')).toHaveCount(0, { timeout: 120_000 });
  await expect(page.getByTestId('check-summary')).toContainText('0 Fehler');
  await expect(page.getByTestId('check-panel').locator('[data-code="thin-wall"]', { hasText: 'Deckel' })).toHaveCount(0);
  await expect(page.getByTestId('check-release')).toBeEnabled();
  await page.getByTestId('check-release').click();
  await expect(page.getByText(/Freigegeben und als Version „Freigabe/)).toBeVisible();
});
