import { expect, test } from '@playwright/test';

const model = {
  format: 'forma',
  version: 1,
  name: 'Kollektor auf dem Dach',
  units: 'm',
  features: [
    { id: 'w', type: 'wall', name: 'Wand', points: [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 6 }, { x: 0, y: 6 }], closed: true, thickness: 0.2, height: 2.5, justify: 'center' },
    { id: 'r', type: 'roof', name: 'Dach', target: 'w', kind: 'gable', pitch: 30, overhang: 0.3, thickness: 0.2, ridge: 'x' },
    { id: 'br', type: 'rect', name: 'Kollektor', x: 10, y: 7, w: 2, h: 1.2 },
    { id: 'box', type: 'pushpull', name: 'Kollektor', target: 'br', distance: 0.1 },
  ],
  parts: [
    { id: 'P1', name: 'Haus', bodies: ['w', 'r'] },
    { id: 'P2', name: 'Kollektor', bodies: ['box'] },
  ],
};

test('a flush mate lays a panel on the roof slope and tilts it with the roof', async ({ page }) => {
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
  const P = (x: number, y: number, z: number) => page.evaluate(([x, y, z]) => (window as any).__forma.project(x, y, z) as { x: number; y: number }, [x, y, z]);
  const parts = () => page.evaluate(() => (window as any).__forma.parts() as any[]);
  await page.screenshot({ path: 'test-results/mate-slope-0.png' });

  await page.getByTestId('part-select-1').click();
  await page.getByTestId('part-mate').click();
  // the panel's top, then a spot on the roof slope that faces the viewer
  let q = await P(11, 0.1, 7.6);
  await page.mouse.click(q.x, q.y);
  q = await P(4, 3.3, 4.8);
  await page.mouse.click(q.x, q.y);
  await expect(page.getByTestId('mate-list')).toContainText('liegt an Dach (Seite');
  const tilt = async () => {
    const p = (await parts()).find((x) => x.id === 'P2');
    return p.turn ? Math.max(...p.turn.map((v: number) => Math.abs(v))) : 0;
  };
  // upside down onto a 30° slope: 180° − 30° about X
  await expect.poll(tilt).toBeCloseTo(150, 3);
  await page.screenshot({ path: 'test-results/mate-slope-1.png' });

  // the roof gets steeper: the panel follows
  await page.getByTestId('history').getByText('Dach').first().click();
  const pitch = page.getByTestId('prop-pitch');
  await pitch.fill('45');
  await pitch.press('Enter');
  await expect.poll(tilt).toBeCloseTo(135, 3);
  await page.keyboard.press('Escape');
  await page.screenshot({ path: 'test-results/mate-slope-2.png' });
});
