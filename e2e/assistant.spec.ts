import { sse } from './sse';
import { expect, test, type Route } from '@playwright/test';

const doc = {
  format: 'forma',
  version: 1,
  name: 'Haus',
  units: 'm',
  features: [
    { id: 'w1', type: 'wall', name: 'Wand 1', points: [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 4 }, { x: 0, y: 4 }], closed: true, thickness: 0.3, height: 2.75, justify: 'left' },
    { id: 'o1', type: 'opening', name: 'Fenster 1', target: 'w1', kind: 'window', segment: 0, offset: 3, width: 1, height: 1.2, sill: 0.9 },
  ],
};

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };

function reply(stop: string, content: unknown[]) {
  return { id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason: stop, stop_sequence: null, content, usage: { input_tokens: 10, output_tokens: 10 } };
}

test('AI assistant: key stays local, a request changes the window, undo takes it back', async ({ page }) => {
  await page.goto('/');
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.workspace', 'arch');
    localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
  }, doc);
  await page.reload();
  await expect(page.getByTestId('history')).toContainText('Fenster 1');

  const bodies: any[] = [];
  const headers: Record<string, string>[] = [];
  const answers = [
    reply('tool_use', [
      { type: 'text', text: 'Ich mache Fenster 1 um 20 cm breiter.' },
      { type: 'tool_use', id: 'toolu_1', name: 'update_feature', input: { id: 'o1', changes: { width: 1.2 } } },
    ]),
    reply('end_turn', [{ type: 'text', text: 'Fertig: Fenster 1 ist jetzt 120 cm breit.' }]),
  ];
  await page.route('https://api.anthropic.com/**', async (route: Route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    bodies.push(route.request().postDataJSON());
    headers.push(await route.request().allHeaders());
    await route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: sse(answers.shift()) });
  });

  // open with Ctrl+J; first what it can do, then the key
  await page.keyboard.press('Control+j');
  const panel = page.getByTestId('assistant');
  await expect(panel).toBeVisible();
  await expect(page.getByTestId('ai-example')).toHaveCount(4);
  await page.getByTestId('ai-connect').click();
  await expect(page.getByTestId('ai-key-save')).toBeDisabled();
  await page.getByTestId('ai-key').fill('sk-ant-test-123');
  await page.getByTestId('ai-key-save').click();
  expect(await page.evaluate(() => localStorage.getItem('forma.anthropicKey'))).toBe('sk-ant-test-123');

  await page.getByTestId('ai-input').fill('Mach das Fenster 20 cm breiter');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('ai-answer').last()).toHaveText('Fertig: Fenster 1 ist jetzt 120 cm breit.');
  await expect(page.getByTestId('ai-action')).toContainText('Geändert: Fenster 1');
  const width = () => page.evaluate(() => (window as any).__forma.features().find((f: any) => f.id === 'o1').width as number);
  expect(await width()).toBeCloseTo(1.2);

  // what went over the wire
  expect(bodies).toHaveLength(2);
  expect(bodies[0].model).toBe('claude-opus-5-5');
  expect(bodies[0].fallbacks).toBe('default');
  expect(bodies[0].tools.map((t: any) => t.name)).toContain('update_feature');
  expect(JSON.stringify(bodies[0].messages[0])).toContain('Fenster 1');
  expect(JSON.stringify(bodies[0].messages[0])).toContain('display unit: cm');
  expect(bodies[1].messages[2].content[0]).toMatchObject({ type: 'tool_result', tool_use_id: 'toolu_1' });
  expect(headers[0].authorization).toBe('Bearer sk-ant-test-123');
  expect(headers[0]['anthropic-dangerous-direct-browser-access']).toBe('true');

  await page.screenshot({ path: 'test-results/assistant.png' });

  // one undo step per change
  await page.getByTestId('undo').click();
  expect(await width()).toBeCloseTo(1);
});

test('AI assistant: a rejected key is explained', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.anthropicKey', 'sk-ant-wrong');
  });
  await page.reload();
  await page.route('https://api.anthropic.com/**', (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: cors })
      : route.fulfill({ status: 401, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }) }),
  );
  await page.getByTestId('open-assistant').click();
  await page.getByTestId('ai-input').fill('Hallo');
  await page.getByTestId('ai-send').click();
  await expect(page.getByTestId('ai-error')).toContainText('API-Schlüssel wurde abgelehnt');
  // change the key
  await page.getByTestId('ai-key-edit').click();
  await page.getByTestId('ai-key-remove').click();
  expect(await page.evaluate(() => localStorage.getItem('forma.anthropicKey'))).toBeNull();
  await expect(page.getByTestId('ai-key')).toBeVisible();
});

test('AI assistant: an example asks for the key once and then runs', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
  });
  await page.reload();
  const asked: any[] = [];
  await page.route('https://api.anthropic.com/**', async (route: Route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    asked.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: sse(reply('end_turn', [{ type: 'text', text: 'Die Platte ist fertig.' }])) });
  });
  await page.getByTestId('open-assistant').click();
  await page.getByTestId('ai-example').first().click();
  await expect(page.getByTestId('ai-pending')).toContainText('Platte 200 × 100 × 10 mm');
  expect(asked).toHaveLength(0);
  await page.getByTestId('ai-key').fill('sk-ant-test-123');
  await page.getByTestId('ai-key-save').click();
  await expect(page.getByTestId('ai-answer').last()).toHaveText('Die Platte ist fertig.');
  expect(JSON.stringify(asked[0].messages)).toContain('Platte 200');
});
