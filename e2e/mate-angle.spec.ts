import { expect, test } from '@playwright/test';

const model = {
  format: 'forma',
  version: 1,
  name: 'Paneel im Winkel',
  units: 'm',
  features: [
    { id: 'gr', type: 'rect', name: 'Sockel', x: 0, y: 0, w: 1, h: 1 },
    { id: 'g', type: 'pushpull', name: 'Sockel', target: 'gr', distance: 0.1 },
    { id: 'pr', type: 'rect', name: 'Paneel', x: 1.4, y: 0.2, w: 0.8, h: 0.6 },
    { id: 'p', type: 'pushpull', name: 'Paneel', target: 'pr', distance: 0.04 },
  ],
  parts: [
    { id: 'P1', name: 'Sockel', bodies: ['g'] },
    { id: 'P2', name: 'Paneel', bodies: ['p'], move: [0, 0.1, 0] },
  ],
  mates: [{ id: 'm1', kind: 'stack', part: 'P2', a: { body: 'p', feature: 'p', end: 'y0' }, b: { body: 'g', feature: 'g', end: 'y1' } }],
};

test('an angle mate tilts a part to the set angle and keeps it there', async ({ page }) => {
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
  const panel = () => page.evaluate(() => ((window as any).__forma.parts() as any[]).find((x) => x.id === 'P2'));
  // the stack mate holds the panel at the top of the base
  await expect.poll(async () => (await panel()).move?.[1] ?? 0).toBeCloseTo(0.1, 6);

  await page.getByTestId('part-select-1').click();
  await expect(page.getByTestId('mate-list')).toContainText('liegt auf');
  await page.getByTestId('mate-kind-0').click();
  await expect(page.getByTestId('mate-list')).toContainText('steht im Winkel zu');
  const field = page.getByTestId('mate-angle-0');
  await expect(field).toHaveValue('0°');
  await field.fill('30');
  await field.press('Enter');
  const tilt = async () => {
    const p = await panel();
    return p.turn ? Math.max(...p.turn.map((v: number) => Math.abs(v))) : 0;
  };
  await expect.poll(tilt).toBeCloseTo(30, 3);
  await expect(field).toHaveValue('30°');
  await page.screenshot({ path: 'test-results/mate-angle-30.png' });

  await field.fill('75');
  await field.press('Enter');
  await expect.poll(tilt).toBeCloseTo(75, 3);
  await page.screenshot({ path: 'test-results/mate-angle-75.png' });

  // back to lying flat: the panel turns back
  await page.getByTestId('mate-kind-0').click();
  await expect(page.getByTestId('mate-list')).toContainText('liegt an');
  await expect.poll(async () => Math.round((await tilt()) % 180)).toBe(0);
  // undo returns to the angle
  await page.keyboard.press('Control+z');
  await expect(page.getByTestId('mate-list')).toContainText('steht im Winkel zu');
});
