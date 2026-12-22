import { expect, test } from '@playwright/test';

const model = {
  format: 'forma',
  version: 1,
  name: 'Offline',
  units: 'm',
  features: [
    { id: 'r1', type: 'rect', name: 'Rechteck 1', x: 0, y: 0, w: 0.1, h: 0.05 },
    { id: 'p1', type: 'pushpull', name: 'Block', target: 'r1', distance: 0.02 },
  ],
};

test('offline app: installable, cached and working without network', async ({ page, context }) => {
  test.setTimeout(150_000);
  await page.goto('/');
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.sw', '1');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.unit.model', 'mm');
    localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
  }, model);
  await page.reload();

  // manifest with icons
  const manifest = await page.evaluate(async () => {
    const href = document.querySelector('link[rel=manifest]')!.getAttribute('href')!;
    return (await fetch(href)).json();
  });
  expect(manifest).toMatchObject({ short_name: 'FORMA', display: 'standalone' });
  expect(manifest.icons.map((i: { sizes: string }) => i.sizes)).toContain('512x512');

  // the service worker caches the whole app and takes over the page
  await expect(page.getByText('auch ohne Internet nutzbar')).toBeVisible({ timeout: 90_000 });
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  // without network: the page, the CAD kernel (wasm) and the model still work
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('history')).toContainText('Block');
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __forma: { modelSize(): number[] | null } }).__forma.modelSize()?.map((v) => Math.round(v * 1000))), { timeout: 60_000 })
    .toEqual([100, 20, 50]);
  await page.getByTestId('open-palette').click();
  await page.getByTestId('palette-input').fill('als app');
  await expect(page.getByText('Als App installieren').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await page.screenshot({ path: 'test-results/108-offline.png' });
  await context.setOffline(false);
});
