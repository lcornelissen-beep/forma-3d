import { expect, test } from '@playwright/test';

test('PLC tab: GRAFCET steps and I/O lamps follow the running motion study', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
  });
  await page.reload();
  await page.waitForTimeout(1000);
  await page.getByTestId('open-palette').click();
  await page.getByTestId('palette-input').fill('maschine vorlage');
  await page.getByTestId('palette-input').press('Enter');
  await page.getByTestId('machine-tpl-slitter_rewinder').click();
  await page.getByTestId('machine-build').click();
  await expect(page.getByTestId('machine-notes')).toBeVisible();
  await page.getByTestId('machine-play').click();
  await expect(page.getByTestId('motion-panel')).toBeVisible();
  if ((await page.getByTestId('motion-play').textContent())?.includes('Anhalten')) await page.getByTestId('motion-play').click();
  await page.getByTestId('motion-reset').click();
  // the PLC command opens the same panel on its PLC tab
  await page.getByTestId('motion-tab-motion').click();
  await page.getByTestId('open-palette').click();
  await page.getByTestId('palette-input').fill('sps signale');
  await page.getByTestId('palette-input').press('Enter');
  await expect(page.getByTestId('plc-grafcet')).toBeVisible();
  await expect(page.getByTestId('plc-step-0')).toBeVisible();
  await expect(page.getByTestId('plc-inputs')).toContainText('%I0.0');
  await expect(page.getByTestId('plc-outputs')).toContainText('%Q0.0');
  const lamps = async () =>
    page.locator('[data-testid^="plc-sig-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-on')).join(''));
  const before = await lamps();
  // opening the PLC view starts the machine
  await expect(page.getByTestId('motion-play')).toHaveText('Anhalten');
  const seen = new Set<string>([before]);
  // a big machine renders slowly in the software renderer: watch up to 16 s, stop once the lamps changed twice
  for (let i = 0; i < 40 && seen.size < 3; i++) {
    await page.waitForTimeout(400);
    seen.add(await lamps());
  }
  // the signals change while the machine runs
  expect(seen.size).toBeGreaterThan(2);
  await expect(page.locator('.plc-graf li.active')).toHaveCount(1);
  await page.getByTestId('motion-panel').screenshot({ path: 'test-results/plc-panel.png' });
  await page.screenshot({ path: 'test-results/plc-full.png' });
  await page.getByTestId('plc-outputs').scrollIntoViewIfNeeded();
  await page.getByTestId('motion-panel').screenshot({ path: 'test-results/plc-io.png' });
  // signal table as CSV
  const dl = page.waitForEvent('download');
  await page.getByTestId('plc-csv').click();
  expect((await dl).suggestedFilename()).toMatch(/\.csv$/);
});

test('circuit diagram: sheets from the machine, cross references, SVG download', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
  });
  await page.reload();
  await page.waitForTimeout(1000);
  await page.getByTestId('open-palette').click();
  await page.getByTestId('palette-input').fill('maschine vorlage');
  await page.getByTestId('palette-input').press('Enter');
  await page.getByTestId('machine-tpl-slitter_rewinder').click();
  await page.getByTestId('machine-build').click();
  await page.getByTestId('machine-play').click();
  await page.getByTestId('motion-tab-plc').click();
  await page.getByTestId('plc-schematic').click();
  const dlg = page.getByTestId('schematic-dialog');
  await expect(dlg).toBeVisible();
  await expect(page.getByTestId('schematic-sheet-0')).toContainText('Einspeisung und Hauptstromkreise');
  const svgOf = async () => decodeURIComponent((await page.getByTestId('schematic-svg').getAttribute('src'))!.split(',')[1]);
  const main = await svgOf();
  for (const t of ['-QB0', '-FC1', '-QA1', '-MA1', '3~']) expect(main).toContain(t);
  await page.waitForTimeout(300);
  await dlg.screenshot({ path: 'test-results/schematic-main.png' });
  // the outputs sheet points back to the main contacts
  const tabs = page.locator('[data-testid^="schematic-sheet-"]');
  const count = await tabs.count();
  expect(count).toBeGreaterThanOrEqual(5);
  await page.getByRole('tab', { name: /SPS Ausgänge/ }).first().click();
  const out = await svgOf();
  expect(out).toContain('%Q0.0');
  expect(out).toMatch(/\/1\.\d/);
  await page.waitForTimeout(300);
  await dlg.screenshot({ path: 'test-results/schematic-outputs.png' });
  await page.getByRole('tab', { name: /Betriebsmittelliste/ }).click();
  expect(await svgOf()).toContain('Betriebsmittelliste');
  // terminal diagram and cable list with lengths from the 3D model
  // Der Klemmenplan kann mehrere Blätter haben (viele Antriebe): alle zusammen prüfen.
  const termTabs = page.getByRole('tab', { name: /Klemmenplan/ });
  let term = '';
  for (let i = (await termTabs.count()) - 1; i >= 0; i--) {
    await termTabs.nth(i).click();
    term += await svgOf();
  }
  for (const t of ['-XD1', '-QA1:2', '-MA1:U1', 'GNYE', 'BK']) expect(term).toContain(t);
  await page.waitForTimeout(300);
  await dlg.screenshot({ path: 'test-results/schematic-terminals.png' });
  await page.getByRole('tab', { name: /Kabelliste/ }).first().click();
  const cab = await svgOf();
  expect(cab).toContain('-WD1');
  expect(cab).toContain('4G1,5');
  expect(cab).toMatch(/\d+,\d m/);
  await page.waitForTimeout(300);
  await dlg.screenshot({ path: 'test-results/schematic-cables.png' });
  const csv = page.waitForEvent('download');
  await page.getByTestId('cable-csv').click();
  expect((await csv).suggestedFilename()).toMatch(/kabelliste\.csv$/);
  const dl = page.waitForEvent('download');
  await page.getByTestId('schematic-download').click();
  expect((await dl).suggestedFilename()).toMatch(/stromlaufplan-blatt\d+\.svg$/);
  await page.getByTestId('schematic-close').click();
  await expect(dlg).toBeHidden();
});

test('control cabinet: built beside the machine from the circuit diagram, with size and heat', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
  });
  await page.reload();
  await page.waitForTimeout(1000);
  await page.getByTestId('open-palette').click();
  await page.getByTestId('palette-input').fill('maschine vorlage');
  await page.getByTestId('palette-input').press('Enter');
  await page.getByTestId('machine-tpl-slitter_rewinder').click();
  await page.getByTestId('machine-build').click();
  await page.getByTestId('machine-play').click();
  await page.getByTestId('motion-play').click();
  await page.getByTestId('motion-tab-plc').click();
  const before = await page.evaluate(() => ((window as any).__forma.parts() as unknown[]).length);
  await page.getByTestId('plc-cabinet').click();
  const notes = page.getByTestId('plc-cabinet-notes');
  await expect(notes).toContainText('Schaltschrank');
  await expect(notes).toContainText('IEC/TR 60890');
  await expect(notes).toContainText('Platzreserve');
  const parts = await page.evaluate(() => (window as any).__forma.parts() as { name: string; fixed?: boolean }[]);
  expect(parts.length).toBeGreaterThan(before + 20);
  for (const bmk of ['-QB0', '-TB1', '-KF0', '-KF1', '-QA1', '-FC1', '-XD0']) expect(parts.some((p) => p.name.startsWith(bmk + ' '))).toBe(true);
  expect(parts.every((p) => p.fixed)).toBe(true);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/cabinet-plant.png' });
  // close-up into the open cabinet
  const box = await page.evaluate(() => {
    const ps = (window as any).__forma.parts() as { name: string; bodies: string[] }[];
    return ps.find((p) => p.name.startsWith('Schaltschrank '))?.name;
  });
  expect(box).toMatch(/Schaltschrank \d+ × \d+ × 400 mm/);
  const m = /(\d+) × (\d+)/.exec(box!)!;
  const w = Number(m[1]) / 1000;
  const h = Number(m[2]) / 1000;
  const cab = await page.evaluate(() => (window as any).__forma.features().filter((f: any) => f.type === 'rect' && /^Sockel/.test(f.name)).map((f: any) => [f.x, f.y]));
  const [x0, z0] = cab[cab.length - 1];
  await page.evaluate(([x, y, z, tx, ty, tz]) => (window as any).__forma.lookAt([x, y, z], [tx, ty, tz]), [x0 + w * 0.5 + 0.35, 0.1 + h * 0.55, z0 + 0.4 + 1.7, x0 + w / 2, 0.1 + h / 2, z0]);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/cabinet-inside.png' });
});
