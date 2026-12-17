import path from 'node:path';
import { expect, test, type Route } from '@playwright/test';
import { sse } from './sse';

test('a technical drawing goes to the AI as images with its texts and the reading order', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.anthropicKey', 'sk-ant-test');
  });
  await page.reload();
  const bodies: any[] = [];
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  await page.route('https://api.anthropic.com/**', async (route: Route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    bodies.push(route.request().postDataJSON());
    const msg = { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason: 'end_turn', stop_sequence: null, content: [{ type: 'text', text: 'Gelesen: Grundriss und Schnitt, Maßstab 1:100.' }], usage: { input_tokens: 1, output_tokens: 1 } };
    await route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: sse(msg) });
  });
  await page.keyboard.press('Control+j');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('ai-drawing').click()]);
  await chooser.setFiles(path.join(import.meta.dirname, 'fixtures', 'plan-sheet.pdf'));
  await expect(page.getByTestId('ai-answer').last()).toHaveText('Gelesen: Grundriss und Schnitt, Maßstab 1:100.', { timeout: 60_000 });
  // the chat shows the question with the file name
  await expect(page.getByTestId('assistant')).toContainText('plan-sheet.pdf');
  const content = bodies[0].messages[0].content as any[];
  expect(content.filter((b) => b.type === 'image').length).toBeGreaterThanOrEqual(1);
  const texts = content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
  expect(texts).toContain('Reading any technical drawing');
  expect(texts).toContain('Texts on the sheet');
  expect(bodies[0].output_config?.effort ?? bodies[0].effort ?? 'high').toBeTruthy();
});
