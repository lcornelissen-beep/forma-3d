import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

// a U channel 100 × 40 mm, 50 mm wide, 2 mm sheet, with a Ø8 hole in the web
const model = {
  format: 'forma',
  version: 1,
  name: 'Kanal',
  units: 'm',
  features: [
    { id: 'l', type: 'polyline', name: 'Linie 1', points: [{ x: 0, y: 0.04 }, { x: 0, y: 0 }, { x: 0.1, y: 0 }, { x: 0.1, y: 0.04 }], closed: false },
    { id: 's', type: 'pushpull', name: 'Blech 1', target: 'l', distance: 0.05, sheet: { thickness: 0.002, radius: 0.002 } },
    { id: 'h', type: 'hole', name: 'Bohrung 1', target: 's', point: { x: 0.05, y: 0.025, z: 0 }, normal: { x: 0, y: 0, z: 1 }, kind: 'simple', diameter: 0.008 },
  ],
};

test('sheet metal: a flange on a picked top edge, the flat pattern carries it and the hole', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.unit.model', 'mm');
    localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
  }, model);
  await page.reload();
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  const P = (x: number, y: number, z: number) => page.evaluate(([x, y, z]) => (window as any).__forma.project(x, y, z) as { x: number; y: number }, [x, y, z]);

  // without a picked edge the command says what to pick and switches to edges
  await page.getByTestId('history').getByText('Blech 1', { exact: true }).click();
  await page.keyboard.press('Control+k');
  await page.keyboard.type('Lasche an Kante');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('pick-edge')).toHaveAttribute('aria-pressed', 'true');

  // the top edge of the web (on the line, 50 mm up)
  const q = await P(0.05, 0.05, 0);
  await page.mouse.click(q.x, q.y);
  await expect(page.getByTestId('sub-length')).toBeVisible();
  await page.getByTestId('sub-flange').click();
  await expect(page.getByTestId('sheet-flange-0')).toContainText('Stück 2 · oben');
  await page.getByTestId('sheet-flange-length-0').fill('25');
  await page.getByTestId('sheet-flange-length-0').press('Enter');
  const sheet = await page.evaluate(() => JSON.parse(localStorage.getItem('forma.autosave.v1') ?? '{}').features.find((f: { id: string }) => f.id === 's').sheet);
  expect(sheet.flanges).toEqual([{ piece: 1, edge: 'top', length: 0.025 }]);
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await page.getByRole('button', { name: 'Iso', exact: true }).click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/113-sheet-flange.png' });

  const download = page.waitForEvent('download');
  await page.getByTestId('sheet-dxf').click();
  const dxf = readFileSync(await (await download).path(), 'latin1');
  expect(dxf).toContain('\nCIRCLE\n');
  expect(dxf.match(/(AUF|AB) 90/g)).toHaveLength(3);
  expect(dxf).not.toContain('nicht abgewickelt');
});
