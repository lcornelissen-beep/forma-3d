import path from 'node:path';
import { expect, test } from '@playwright/test';

// Inside claude.ai the page gets `window.claude`: here a stand-in plays Claude's part. This checks what
// FORMA does with it (no key needed, tools change the model, files go through the platform's download).
test('AI on the Claude account: no key, builds with tools, saves through claude.ai', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const w = window as any;
    w.__sampleCalls = [];
    w.__saved = [];
    w.__spoken = [];
    const sample = async (input: any, opts: any) => {
      // like claude.ai: a tool description over 1 KB or a schema over 4 KB rejects the whole call
      const enc = new TextEncoder();
      const bad = opts.tools.find((t: any) => enc.encode(t.description).length > 1024 || enc.encode(JSON.stringify(t.inputSchema ?? {})).length > 4096);
      if (bad) throw { code: 'invalid_request', message: `tool ${bad.name} is over the size limit` };
      w.__sampleCalls.push({ turns: input.length, first: input[0].content.slice(0, 60), last: input[input.length - 1].content, tools: opts.tools.map((t: any) => t.name), cache: 'cache' in opts, tier: opts.modelTier });
      opts.onText({ text: 'Ich zeichne die Platte.', delta: 'Ich zeichne die Platte.' });
      const add = opts.tools.find((t: any) => t.name === 'add_features');
      await add.execute({ features: [{ id: 'r1', type: 'rect', name: 'Platte', x: 0, y: 0, w: 0.2, h: 0.1 }, { id: 'p1', type: 'pushpull', name: 'Platte', target: 'r1', distance: 0.01 }] }, { signal: new AbortController().signal });
      const text = 'Ich zeichne die Platte.\n\nFertig: Platte 200 × 100 × 10 mm.';
      opts.onText({ text, delta: '\n\nFertig: Platte 200 × 100 × 10 mm.' });
      return { text, truncated: false };
    };
    sample.limits = async () => ({ maxPromptBytes: 262144, images: { maxCount: 8, maxInputBytes: 2e7, mediaTypes: ['image/jpeg', 'image/png'] }, tools: { maxCount: 16 } });
    const caps: Record<string, unknown> = {
      sample,
      downloads: { save: async (o: any) => { w.__saved.push({ filename: o.filename, kind: typeof o.data === 'string' ? 'string' : o.data instanceof Blob ? 'blob' : 'buffer' }); } },
      tts: { speak: async (t: string) => { w.__spoken.push(t); }, stop() {} },
    };
    w.claude = { use: async (name: string) => caps[name] ?? null };
  });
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
  await expect(page.locator('canvas').first()).toBeVisible();

  // no key form: the chat is ready and says it runs on the Claude account
  await page.keyboard.press('Control+j');
  await expect(page.getByTestId('ai-input')).toBeVisible();
  await expect(page.getByTestId('ai-key')).toHaveCount(0);
  await expect(page.getByTestId('ai-key-edit')).toHaveCount(0);
  await expect(page.getByTestId('assistant')).toContainText('Läuft über dein Claude-Konto');

  // read aloud uses the Claude voice
  await page.getByTestId('ai-speak').click();
  await page.getByTestId('ai-input').fill('Zeichne eine Stahlplatte 200 × 100 × 10 mm');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('ai-answer').last()).toContainText('Fertig: Platte', { timeout: 30_000 });
  await expect(page.getByTestId('ai-answer').first()).toContainText('Ich zeichne die Platte.');
  await expect(page.getByTestId('ai-action')).toContainText('Platte');
  const ids = await page.evaluate(() => (window as any).__forma.features().map((f: any) => f.id));
  expect(ids).toEqual(['r1', 'p1']);
  const call = await page.evaluate(() => (window as any).__sampleCalls[0]);
  expect(call.first).toContain('You are the assistant inside FORMA');
  expect(call.last).toContain('<forma_state>');
  expect(call.tools).toContain('add_features');
  expect(call.cache).toBe(false);
  expect(call.tier).toBe('default');
  expect(await page.evaluate(() => (window as any).__spoken.length)).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/claude-account.png' });

  // a second question carries the first one as text history
  await page.getByTestId('ai-input').fill('Danke');
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => (window as any).__sampleCalls.length)).toBe(2);
  expect(await page.evaluate(() => (window as any).__sampleCalls[1].turns)).toBe(4);

  // saving goes through claude.ai: the FORMA file as .forma.json
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Control+s');
  await expect.poll(() => page.evaluate(() => (window as any).__saved.map((s: any) => s.filename))).toEqual([expect.stringMatching(/\.forma\.json$/)]);
});

test('plan reading on the Claude account: lighter request, the answer shows while it is written, Stop ends it', async ({ page }) => {
  test.setTimeout(150_000);
  await page.addInitScript(() => {
    const w = window as any;
    w.__calls = [];
    const sample = (input: any, opts: any) =>
      new Promise((_resolve, reject) => {
        w.__calls.push({ images: opts.images?.length ?? 0, last: input[input.length - 1].content, tier: opts.modelTier });
        setTimeout(() => opts.onText({ text: 'Ich lese zuerst die Außenwände.', delta: 'Ich lese zuerst die Außenwände.' }), 300);
        opts.signal.addEventListener('abort', () => reject({ code: 'cancelled', message: 'stopped', text: 'Ich lese zuerst die Außenwände.' }));
      });
    (sample as any).limits = async () => ({ maxPromptBytes: 262144, images: { maxCount: 8, maxInputBytes: 2e7, mediaTypes: ['image/jpeg'] }, tools: { maxCount: 16 } });
    w.claude = { use: async (name: string) => (name === 'sample' ? sample : null) };
  });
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
  // no key asked: reading starts right away on the account
  await page.getByTestId('pdf-ai').click();
  await expect(page.getByTestId('pdf-ai-key')).toHaveCount(0);
  await expect(page.getByTestId('ai-live')).toContainText('Ich lese zuerst die Außenwände.', { timeout: 30_000 });
  await expect(page.getByTestId('ai-busy')).toContainText('Schreibt');
  const call = await page.evaluate(() => (window as any).__calls[0]);
  expect(call.tier).toBe('default');
  expect(call.images).toBeGreaterThanOrEqual(2);
  expect(call.images).toBeLessThanOrEqual(5);
  expect(call.last).toContain('at most three rounds');
  await page.screenshot({ path: 'test-results/claude-account-plan.png' });
  // Stop ends it, the partial answer stays, the chat is ready again
  await page.getByTestId('ai-stop').click();
  await expect(page.getByTestId('ai-error')).toContainText('Angehalten');
  await expect(page.getByTestId('ai-answer').last()).toContainText('Ich lese zuerst die Außenwände.');
  await expect(page.getByTestId('ai-busy')).toHaveCount(0);
  await expect(page.getByTestId('ai-send')).toBeVisible();
});
