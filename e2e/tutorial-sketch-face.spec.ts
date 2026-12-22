import { expect, test } from '@playwright/test';

test('tutorial "first part with a sketch on a face" walks through planes, push/pull, sketch on a face and a side hole', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.unit.model', 'mm');
  });
  await page.reload();
  await page.waitForTimeout(1200);
  const P = (x: number, y: number, z: number) => page.evaluate(([x, y, z]) => (window as any).__forma.project(x, y, z) as { x: number; y: number }, [x, y, z]);
  const click = async (q: { x: number; y: number }) => {
    await page.mouse.move(q.x, q.y);
    await page.mouse.click(q.x, q.y);
  };
  const type = async (v: string) => {
    await page.keyboard.type(v);
    await page.keyboard.press('Enter');
  };

  await page.getByTestId('open-help').click();
  await page.getByTestId('help-tab-tutorials').click();
  await expect(page.getByTestId('tutorial-card-sketchFace')).toContainText('Erstes Bauteil mit Skizze auf Fläche');
  await page.getByTestId('tutorial-start-sketchFace').click();
  const tut = page.getByTestId('tutorial');
  await expect(tut).toContainText('Schritt 1 von 6');

  // 1: the top plane in the view, then a rectangle on it
  const canvas = page.getByTestId('viewport-canvas');
  let found = false;
  for (const [x, z] of [[0.035, 0.035], [0.03, 0.042], [0.042, 0.03], [0.02, 0.04]]) {
    const q = await P(x, 0, z);
    await page.mouse.move(q.x, q.y);
    if ((await canvas.getAttribute('data-ref-hover')) === 'top') {
      await page.mouse.click(q.x, q.y);
      found = true;
      break;
    }
  }
  expect(found).toBe(true);
  // the click only offers the plane; the first choice in the ring sketches on it
  await page.getByTestId('context-menu').getByRole('menuitem').first().click();
  await expect(page.getByTestId('sketch-on')).toHaveText('Oben');
  await page.screenshot({ path: 'test-results/tut-sf-1.png' });
  await page.waitForTimeout(900);
  await click(await P(0, 0, 0));
  await page.mouse.move((await P(0.02, 0, 0.02)).x, (await P(0.02, 0, 0.02)).y);
  await type('60;40');
  await expect(tut).toContainText('Schritt 2 von 6');

  // 2: push/pull 40 mm
  await page.keyboard.press('Escape');
  await page.keyboard.press('p');
  await click(await P(0.03, 0, 0.02));
  await type('40');
  await expect(tut).toContainText('Schritt 3 von 6');

  // 3: a side face, then "Create sketch"
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  await page.getByRole('button', { name: 'Iso', exact: true }).click();
  await page.waitForTimeout(900);
  await click(await P(0.06, 0.02, 0.02));
  await expect(page.getByTestId('action-sketch')).toBeVisible();
  await page.screenshot({ path: 'test-results/tut-sf-3.png' });
  await page.getByTestId('action-sketch').click();
  await expect(page.getByTestId('sketch-on')).toHaveText('Fläche von Hochziehen 1');
  await expect(tut).toContainText('Schritt 4 von 6');

  // 4: a circle on the face
  await page.waitForTimeout(900);
  await page.keyboard.press('c');
  await click(await P(0.06, 0.02, 0.02));
  await page.mouse.move((await P(0.06, 0.02, 0.028)).x, (await P(0.06, 0.02, 0.028)).y);
  await type('8');
  await expect(tut).toContainText('Schritt 5 von 6');
  await page.screenshot({ path: 'test-results/tut-sf-4.png' });

  // 5: push/pull into the block: a hole through the side
  await page.keyboard.press('Escape');
  await page.keyboard.press('p');
  await click(await P(0.06, 0.02, 0.02));
  await type('-20');
  await expect(tut).toContainText('Schritt 6 von 6');
  await expect(tut).toContainText('Geschafft');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Iso', exact: true }).click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/tut-sf-6.png' });
});
