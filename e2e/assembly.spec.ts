import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

test('assembly: parts, quantities, exploded view, bill of materials, parts list on the drawing', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.more', '1');
    localStorage.setItem('forma.unit.model', 'm');
    localStorage.setItem('forma.unit.arch', 'm');
  });
  await page.reload();
  const box = (await page.getByTestId('viewport-canvas').boundingBox())!;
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

  // Ground floor 6 × 4 m, 3 m high
  await page.keyboard.press('r');
  await click(cx - 300, cy - 200);
  await page.mouse.move(cx - 250, cy - 150);
  await type('6;4');
  await page.keyboard.press('p');
  await click(cx - 250, cy - 150);
  await type('3');
  await expect(history).toContainText('Hochziehen 1');

  // Second rectangle drawn on the top face → elevation 3 m
  await page.keyboard.press('r');
  await click(cx - 220, cy - 120);
  await page.mouse.move(cx - 150, cy - 50);
  await type('2;2');
  await expect(history).toContainText('Rechteck 2');
  // the tool goes back to Select by itself; the new shape stays picked
  await expect(page.getByTestId('prop-elevation')).toHaveValue('3,00 m');

  await page.keyboard.press('p');
  await click(cx - 160, cy - 60);
  await type('2');
  await expect(history).toContainText('Hochziehen 2');
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  const size = () => page.evaluate(() => (window as any).__forma.modelSize() as number[]);

  // part 1: the lower block in oak
  await history.getByText('Hochziehen 1').click();
  await page.getByTestId('material-open').click();
  await page.getByTestId('material-oak').click();
  await page.getByTestId('material-close').click();
  await page.getByTestId('part-add').click();
  await expect(page.getByTestId('part-name-0')).toHaveValue('Bauteil 1');
  await page.getByTestId('part-name-0').fill('Sockel');
  await page.getByTestId('part-name-0').press('Enter');
  // part 2: the upper block in steel, four of them
  await history.getByText('Hochziehen 2').click();
  await page.getByTestId('material-open').click();
  await page.getByTestId('material-steel').click();
  await page.getByTestId('material-close').click();
  await page.getByTestId('part-add').click();
  await expect(page.getByTestId('part-name-1')).toHaveValue('Bauteil 2');
  await page.getByTestId('part-qty-1').fill('4');
  await page.getByTestId('part-qty-1').press('Enter');
  await expect(page.getByTestId('part-qty-1')).toHaveValue('4');

  // exploded view pulls the parts apart (the model gets taller)
  const before = await size();
  await page.getByTestId('explode').fill('1');
  await expect.poll(async () => (await size())[1]).toBeGreaterThan(before[1] + 1);
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.waitForTimeout(700);
  await page.keyboard.press('Escape');
  await page.screenshot({ path: 'test-results/99-explode.png' });
  await page.getByTestId('explode').fill('0');
  await expect.poll(async () => (await size())[1]).toBeLessThan(before[1] + 0.01);

  // placement: lift part 2 by 1 m and turn it 90° about Z → the model gets 1 m taller; reset puts it back
  await page.getByTestId('part-select-1').click();
  await expect(page.getByTestId('part-place')).toContainText('Lage von Bauteil 2');
  await page.getByTestId('part-move-z').fill('1');
  await page.getByTestId('part-move-z').press('Enter');
  await expect.poll(async () => (await size())[1]).toBeGreaterThan(before[1] + 0.99);
  await page.getByTestId('part-turn-z-plus').click();
  await expect(page.getByTestId('part-turn-z')).toHaveValue('90');
  await page.getByTestId('part-place-reset').click();
  await expect.poll(async () => (await size())[1]).toBeLessThan(before[1] + 0.01);

  // face to face: lift the block, then lay its top face onto the base's top face → it flips over and sits on the base again
  await page.getByTestId('part-move-z').fill('1');
  await page.getByTestId('part-move-z').press('Enter');
  await expect.poll(async () => (await size())[1]).toBeGreaterThan(before[1] + 0.99);
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.waitForTimeout(700);
  const [base, block] = await page.evaluate(() => (window as any).__forma.features().filter((f: any) => f.type === 'rect'));
  await page.getByTestId('part-mate').click();
  const top = await page.evaluate(([x, z]) => (window as any).__forma.project(x, 6, z), [block.x + block.w / 2, block.y + block.h / 2]);
  await page.mouse.click(top.x, top.y);
  const bc = { x: block.x + block.w / 2, y: block.y + block.h / 2 };
  const corners = [[base.x + 0.3, base.y + 0.3], [base.x + base.w - 0.3, base.y + 0.3], [base.x + 0.3, base.y + base.h - 0.3], [base.x + base.w - 0.3, base.y + base.h - 0.3]];
  const far = corners.sort((a, b) => Math.hypot(b[0] - bc.x, b[1] - bc.y) - Math.hypot(a[0] - bc.x, a[1] - bc.y))[0];
  const onBase = await page.evaluate(([x, z]) => (window as any).__forma.project(x, 3, z), far);
  await page.mouse.click(onBase.x, onBase.y);
  await expect(page.getByText('liegt jetzt auf der Fläche')).toBeVisible();
  const placed = await page.evaluate(() => (window as any).__forma.parts()[1]);
  expect(Math.abs(placed.turn[0])).toBe(180);
  await expect.poll(async () => (await size())[1]).toBeLessThan(before[1] + 0.01);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await size())[1]).toBeGreaterThan(before[1] + 0.99);
  await page.getByTestId('part-select-1').click();
  await page.getByTestId('part-place-reset').click();
  await expect.poll(async () => (await size())[1]).toBeLessThan(before[1] + 0.01);

  // bill of materials: 6 × 4 × 3 m oak = 72 m³ → 50 400 kg; 2 × 2 × 2 m steel = 8 m³ → 62 800 kg each
  await page.getByTestId('show-bom').click();
  const bom = page.getByTestId('bom-dialog');
  await expect(bom).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('bom-row-1')).toContainText('Sockel');
  await expect(page.getByTestId('bom-row-1')).toContainText('Eiche');
  await expect(page.getByTestId('bom-row-1')).toContainText('50.400,00 kg');
  await expect(page.getByTestId('bom-row-2')).toContainText('Bauteil 2');
  await expect(page.getByTestId('bom-row-2')).toContainText('62.800,00 kg');
  await expect(page.getByTestId('bom-total')).toContainText('301.600,00 kg');
  await page.screenshot({ path: 'test-results/99-bom.png' });
  const download = page.waitForEvent('download');
  await page.getByTestId('bom-csv').click();
  const csv = readFileSync(await (await download).path(), 'utf8');
  expect(csv).toContain('2;4;Bauteil 2;Stahl;8,0000;62800,00;251200,00');
  await page.getByTestId('bom-close').click();

  // the technical drawing carries the parts list above the title block
  await page.getByTestId('make-drawing').click();
  await expect(page.getByTestId('drawing-dialog')).toBeVisible({ timeout: 60_000 });
  const d2 = page.waitForEvent('download');
  await page.getByTestId('drawing-download').click();
  const svg = readFileSync(await (await d2).path(), 'utf8');
  expect(svg).toContain('class="bom"');
  expect(svg).toContain('Werkstoff');
  expect(svg).toContain('Sockel');
  // item balloons in the isometric view, one per parts-list row
  expect(svg.match(/class="balloon"/g)?.length).toBe(svg.match(/data-item="/g)?.length);
  expect(svg).toContain('data-item="1"');
  expect(svg).toContain('data-item="2"');
  await page.screenshot({ path: 'test-results/83-drawing-balloons.png' });
});
