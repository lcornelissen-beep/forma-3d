import { expect, test } from '@playwright/test';

test('room tool: drag an area, walls go around it, concrete floor slab and ceiling come along', async ({ page }) => {
  test.setTimeout(120_000);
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

  // the room tool lives in the architecture area (key G switches over)
  await expect(page.getByTestId('tool-room')).toHaveCount(0);
  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(600);
  await page.keyboard.press('g');
  await expect(page.getByTestId('ws-arch')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('tool-room')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('tool-rect')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.hintbar')).toContainText('Raumfläche');
  await page.mouse.move(cx - 150, cy - 100);
  await page.mouse.click(cx - 150, cy - 100);
  await page.mouse.move(cx - 100, cy - 50);
  await page.keyboard.type('5;4');
  await page.keyboard.press('Enter');
  await expect(history).toContainText('Raum 1');
  await expect(history).toContainText('Bodenplatte 1');
  await expect(history).toContainText('Decke 1');
  await expect(page.getByTestId('quick-panel')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  // a door still goes into the wall even though the ceiling covers it in the plan view
  const wall = await page.evaluate(() => (window as any).__forma.features()[0] as { points: { x: number; y: number }[]; thickness: number });
  expect(wall.points).toHaveLength(4);
  // middle of the first wall: the walls lie outside the drawn area, so its axis is half a thickness further out
  const a = wall.points[0];
  const b = wall.points[1];
  const out = (a.y + b.y) / 2 + (a.y <= wall.points[2].y ? -1 : 1) * wall.thickness / 2;
  const door = await page.evaluate(([x, z]) => (window as any).__forma.project(x, 2.55, z) as { x: number; y: number }, [(a.x + b.x) / 2, out]);
  await page.keyboard.press('d');
  await page.mouse.move(door.x, door.y);
  await page.mouse.click(door.x, door.y);
  await expect(history).toContainText('Tür 1');
  await page.keyboard.press('Escape');

  // switched off: a closed wall loop stays just walls
  await page.getByTestId('room-auto').uncheck();
  await page.getByTestId('tool-wall').click();
  for (const [x, y] of [[cx + 150, cy + 50], [cx + 250, cy + 50], [cx + 250, cy + 150], [cx + 150, cy + 50]]) {
    await page.mouse.move(x, y);
    await page.mouse.click(x, y);
  }
  await expect(history).toContainText('Wand 2');
  await expect(history).not.toContainText('Decke 2');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.waitForTimeout(900);
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await page.screenshot({ path: 'test-results/room-tool.png' });
});
