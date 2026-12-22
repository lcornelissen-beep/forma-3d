import { sse } from './sse';
import path from 'node:path';
import { expect, test, type Route } from '@playwright/test';

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
const reply = (stop: string, content: unknown[]) => ({ id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason: stop, stop_sequence: null, content, usage: { input_tokens: 10, output_tokens: 10 } });

test('plan sheet with several views: the floor plan is framed, Claude reads images, texts and lines and builds', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.unit.arch', 'm');
  });
  await page.reload();
  await page.getByTestId('ws-arch').click();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('import-pdf').click()]);
  await chooser.setFiles(path.join(import.meta.dirname, 'fixtures', 'plan-sheet.pdf'));
  await expect(page.getByTestId('pdf-scale')).toHaveValue('100', { timeout: 30_000 });
  // both views are named, the frame sits on the floor plan: only its walls count, not the section's
  await expect(page.getByTestId('pdf-views')).toContainText('Erdgeschoss');
  await expect(page.getByTestId('pdf-views')).toContainText('Schnitt A-A');
  await expect(page.getByTestId('pdf-region')).toHaveCount(1);
  await expect(page.getByTestId('pdf-summary')).toContainText('3 Wände erkannt');
  await expect(page.getByTestId('pdf-summary')).toContainText('9,70 m × 7,70 m');

  // a section frame is drawn by dragging on the sheet
  await page.getByTestId('pdf-mode-section').click();
  const layer = (await page.getByTestId('pdf-frame-layer').boundingBox())!;
  const px = (x: number, y: number) => ({ x: layer.x + (x / 1191) * layer.width, y: layer.y + ((842 - y) / 842) * layer.height });
  const a = px(60, 640);
  const b = px(400, 280);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2);
  await page.mouse.move(b.x, b.y);
  await page.mouse.up();
  await expect(page.getByTestId('pdf-section')).toHaveCount(1);
  await page.screenshot({ path: 'test-results/plan-read-dialog.png' });

  const bodies: any[] = [];
  const answers = [
    reply('tool_use', [
      { type: 'text', text: 'Außenwände 30 cm, 10 × 8 m.' },
      { type: 'tool_use', id: 't1', name: 'add_features', input: { features: [{ id: 'aw', type: 'wall', name: 'Außenwand', points: [{ x: 0.15, y: 0.15 }, { x: 9.85, y: 0.15 }, { x: 9.85, y: 7.85 }, { x: 0.15, y: 7.85 }], closed: true, thickness: 0.3, height: 2.75, justify: 'center' }] } },
    ]),
    reply('end_turn', [{ type: 'text', text: 'Gebaut: Außenwände. Annahme: Wandhöhe 2,75 m aus dem Schnitt.' }]),
  ];
  await page.route('https://api.anthropic.com/**', async (route: Route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    bodies.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: sse(answers.shift()) });
  });
  // without a key the dialog asks for it, then reads right away
  await page.getByTestId('pdf-ai').click();
  await page.getByTestId('pdf-ai-key').fill('sk-ant-test');
  await page.getByTestId('pdf-ai-key-save').click();
  await expect(page.getByTestId('pdf-dialog')).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByTestId('ai-answer').last()).toContainText('Gebaut: Außenwände', { timeout: 30_000 });
  await expect(page.getByTestId('history')).toContainText('Außenwand');

  // what Claude got: the sheet, the floor plan tiles and the section as images, texts in plan metres, wall candidates
  const first = bodies[0];
  expect(first.output_config.effort).toBe('high');
  const user = first.messages[0].content as any[];
  expect(user.filter((c) => c.type === 'image').length).toBeGreaterThanOrEqual(3);
  const texts = user.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
  expect(texts).toContain('Floor plan frame, tile 1');
  expect(texts).toContain('Section frame 1');
  expect(texts).toMatch(/;Wohnen/);
  expect(texts).toMatch(/;1,385/);
  expect(texts).toMatch(/t=0\.30/);
  expect(texts).toContain('Dachaufbau');
  expect(texts).toContain('scale 1:100');
  // the images are cached for the tool steps
  expect(user.filter((c) => c.cache_control)).toHaveLength(1);
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/plan-read-built.png' });
});
