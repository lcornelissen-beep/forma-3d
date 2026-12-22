import { expect, test } from '@playwright/test';
import { addKit, buildMachine } from '../src/core/machineKit';
import { emptyDocument, type FormaDocument } from '../src/core/model';
import type { WebLine } from '../src/core/webTension';
import type { FlowLine } from '../src/core/flowSim';

const web: WebLine = {
  name: 'Beschichtung PET',
  material: 'pet', thickness: 50, width: 1300, speed: 250,
  elements: [
    { id: 'u', kind: 'unwind', name: 'Abwicklung', diameter: 1000, maxDiameter: 1000, tension: 300, span: 1.2, part: 'Abwicklung' },
    { id: 'i1', kind: 'idler', name: 'Umlenkwalze 1', diameter: 100, wrap: 90, span: 0.8, part: 'Umlenkwalze 1' },
    { id: 'd', kind: 'dancer', name: 'Tänzerwalze', diameter: 100, wrap: 180, tension: 290, span: 0.8, part: 'Tänzerwalze' },
    { id: 'n1', kind: 'nip', name: 'Einzugswerk', diameter: 200, wrap: 120, draw: 0, span: 6 },
    { id: 'p', kind: 'process', name: 'Trockner 90 °C', temperature: 90, span: 6 },
    { id: 'n2', kind: 'nip', name: 'Kühlwalze', diameter: 400, wrap: 180, draw: 0.05, span: 1.5 },
    { id: 'i2', kind: 'idler', name: 'Breitstreckwalze', diameter: 120, wrap: 30, span: 1, part: 'Breitstreckwalze' },
    { id: 'w', kind: 'winder', name: 'Aufwicklung', diameter: 152, maxDiameter: 800, tension: 280, taper: 30, part: 'Aufwickelwelle oben' },
  ],
};

const flow: FlowLine = {
  product: 'Klebebandrolle 50 mm', unit: 'Rolle', hours: 8, demand: 9000,
  stations: [
    { id: 'in', kind: 'source', name: 'Wareneingang', cycle: 0, part: '1 Wareneingang' },
    { id: 'coat', kind: 'process', name: 'Beschichten (Jumbo = 400 Rollen)', cycle: 1.6, mtbf: 240, mttr: 15, scrap: 2, buffer: 400, part: '2 Beschichtungsanlage', transport: 20 },
    { id: 'buf', kind: 'transport', name: 'Jumbo-Puffer', cycle: 0.5, buffer: 800, part: '3 Jumbo-Puffer' },
    { id: 'slit', kind: 'process', name: 'Schneiden', cycle: 60, batch: 20, setup: 5, lot: 400, mtbf: 120, mttr: 8, scrap: 1, buffer: 60, part: 'Grundrahmen' },
    { id: 'pack', kind: 'pack', name: 'Verpacken', cycle: 2.4, buffer: 120, part: '5 Verpackung' },
    { id: 'out', kind: 'sink', name: 'Versand', cycle: 0, part: '6 Palettieren' },
  ],
};

function plant(): FormaDocument {
  const doc = addKit(emptyDocument('Klebebandwerk'), buildMachine('tape_line', {}, 'de'));
  return { ...doc, web, flow };
}

async function load(page: import('@playwright/test').Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
  }, plant());
  await page.reload();
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 180_000 });
}

async function command(page: import('@playwright/test').Page, text: string) {
  await page.getByTestId('open-palette').click();
  await page.getByTestId('palette-input').fill(text);
  await page.keyboard.press('Enter');
}

test('web tension: spans, rollers and winder from the palette, draw changes the tension', async ({ page }) => {
  test.setTimeout(240_000);
  await load(page);
  await command(page, 'bahnzug');
  const panel = page.getByTestId('web-panel');
  await expect(panel).toBeVisible();
  await expect(page.getByTestId('web-spans')).toBeVisible();
  await expect(page.getByTestId('web-rollers').locator('tbody tr')).toHaveCount(8);
  await expect(page.getByTestId('web-winder')).toContainText('N');
  await expect(page.getByTestId('web-summary')).toContainText('Bremsen');
  await page.getByTestId('zoom-fit').click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/121-web-tension-top.png' });
  const before = await page.getByTestId('web-spans').textContent();
  await page.getByTestId('web-draw-n2').fill('0.1');
  await page.getByTestId('web-draw-n2').blur();
  await expect(page.getByTestId('web-spans')).not.toHaveText(before ?? '');
  await page.screenshot({ path: 'test-results/121-web-tension.png' });
});

test('material flow: takt, bottleneck and pieces moving on the plant', async ({ page }) => {
  test.setTimeout(240_000);
  await load(page);
  await command(page, 'materialfluss');
  const panel = page.getByTestId('flow-panel');
  await expect(panel).toBeVisible();
  await expect(page.getByTestId('flow-summary')).toContainText('/h');
  await expect(page.getByTestId('flow-stations').locator('.bottleneck')).toHaveCount(1);
  await page.getByTestId('flow-play').click();
  await expect.poll(async () => Number(await page.locator('canvas[data-flow-pieces]').getAttribute('data-flow-pieces')), { timeout: 20_000 }).toBeGreaterThan(0);
  // a second slitter removes the bottleneck there
  const slowest = await page.getByTestId('flow-stations').locator('.bottleneck').textContent();
  await page.getByTestId('flow-machines-slit').fill('2');
  await page.getByTestId('flow-machines-slit').blur();
  await expect.poll(async () => page.getByTestId('flow-stations').locator('.bottleneck').textContent()).not.toBe(slowest);
  await page.getByTestId('zoom-fit').click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/122-material-flow.png' });
});
