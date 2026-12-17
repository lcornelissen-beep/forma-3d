import { sse } from './sse';
import { expect, test, type Route } from '@playwright/test';

// Claude's answers are played back: this checks what FORMA does with them, not the AI itself
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
const reply = (stop: string, content: unknown[]) => ({ id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason: stop, stop_sequence: null, content, usage: { input_tokens: 10, output_tokens: 10 } });
const tool = (id: string, name: string, input: unknown) => ({ type: 'tool_use', id, name, input });

test('AI constructor: builds step by step, names the parts in the view, checks the strength', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.unit.model', 'mm');
    localStorage.setItem('forma.anthropicKey', 'sk-ant-test');
  });
  await page.reload();

  const answers = [
    reply('tool_use', [
      { type: 'text', text: 'Zuerst die Grundplatte 200 × 100 × 10 mm aus Stahl.' },
      tool('t1', 'add_features', { features: [{ id: 'r1', type: 'rect', name: 'Grundplatte', x: 0, y: 0, w: 0.2, h: 0.1 }, { id: 'p1', type: 'pushpull', name: 'Grundplatte', target: 'r1', distance: 0.01 }] }),
    ]),
    reply('tool_use', [
      { type: 'text', text: 'Dann der Steg, 10 mm dick und 100 mm hoch.' },
      tool('t2', 'add_features', { features: [{ id: 'r2', type: 'rect', name: 'Steg', x: 0, y: 0.045, w: 0.2, h: 0.01, elevation: 0.01 }, { id: 'p2', type: 'pushpull', name: 'Steg', target: 'r2', distance: 0.1 }] }),
    ]),
    reply('tool_use', [
      { type: 'text', text: 'Jetzt benenne ich die Bauteile.' },
      tool('t3', 'define_parts', { parts: [{ name: 'Grundplatte', bodies: ['p1'], material: 'steel' }, { name: 'Steg', bodies: ['p2'], material: 'steel' }] }),
    ]),
    reply('tool_use', [
      { type: 'text', text: 'Festigkeit: 50 kg ≈ 490 N oben auf dem Steg.' },
      tool('t4', 'strength_check', { body: 'p2', fixed: ['bottom'], load_side: 'top', force_n: 490, direction: 'down' }),
    ]),
    reply('end_turn', [{ type: 'text', text: 'Fertig: Wandhalter aus zwei Teilen, die Sicherheit ist hoch. Bitte von einem Ingenieur prüfen lassen.' }]),
  ];
  const bodies: any[] = [];
  await page.route('https://api.anthropic.com/**', async (route: Route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    bodies.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: sse(answers.shift()) });
  });

  await page.keyboard.press('Control+j');
  // voice: read aloud can be switched on and is remembered
  await page.getByTestId('ai-speak').click();
  await expect(page.getByTestId('ai-speak')).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => localStorage.getItem('forma.ai.speak'))).toBe('1');
  await page.getByTestId('ai-speak').click();
  // Chrome has speech recognition: the microphone button is there
  await expect(page.getByTestId('ai-mic')).toBeVisible();

  await page.getByTestId('ai-input').fill('Konstruiere einen Wandhalter aus Stahl für 50 kg und prüfe die Festigkeit');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('ai-answer').last()).toContainText('Fertig: Wandhalter', { timeout: 120_000 });

  // every step went in as its own undo step, the parts carry names in the view
  const parts = await page.evaluate(() => (window as any).__forma.parts().map((p: any) => p.name));
  expect(parts).toEqual(['Grundplatte', 'Steg']);
  await expect(page.locator('canvas[data-labels="2"]')).toHaveCount(1);
  await expect(page.getByTestId('part-label')).toHaveText(['Grundplatte', 'Steg']);
  await expect(page.getByTestId('part-label').first()).toBeVisible();
  await expect(page.getByTestId('ai-action').filter({ hasText: 'Festigkeit' })).toContainText('MPa');

  // the check's numbers went back to Claude
  expect(bodies).toHaveLength(5);
  const result = JSON.stringify(bodies[4].messages[bodies[4].messages.length - 1]);
  expect(result).toMatch(/max [\d.]+ MPa von Mises/);
  expect(result).toContain('safety');
  // the expert knowledge travels as a cached system block
  expect(bodies[0].system[1].cache_control).toEqual({ type: 'ephemeral' });
  expect(bodies[0].tools.map((t: any) => t.name)).toEqual(expect.arrayContaining(['define_parts', 'strength_check']));
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/ai-constructor.png' });
});
