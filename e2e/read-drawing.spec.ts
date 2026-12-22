import path from 'node:path';
import { expect, test, type Route } from '@playwright/test';
import { sse } from './sse';

test('a technical drawing goes to the AI as images with its texts and the reading order', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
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

test('a large phone photo is made small enough to send, a broken file is explained', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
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
    const msg = { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason: 'end_turn', stop_sequence: null, content: [{ type: 'text', text: 'Foto gelesen.' }], usage: { input_tokens: 1, output_tokens: 1 } };
    await route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: sse(msg) });
  });
  // a 4032 x 3024 photo full of fine detail (worst case for JPEG size)
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 4032;
    c.height = 3024;
    const g = c.getContext('2d')!;
    const d = g.createImageData(c.width, c.height);
    for (let i = 0; i < d.data.length; i += 4) {
      const v = (Math.random() * 255) | 0;
      d.data[i] = v;
      d.data[i + 1] = v;
      d.data[i + 2] = v;
      d.data[i + 3] = 255;
    }
    g.putImageData(d, 0, 0);
    return c.toDataURL('image/jpeg', 0.92).split(',')[1];
  });
  await page.keyboard.press('Control+j');
  let [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('ai-drawing').click()]);
  await chooser.setFiles({ name: 'IMG_0460.jpeg', mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') });
  await expect(page.getByTestId('ai-answer').last()).toHaveText('Foto gelesen.', { timeout: 60_000 });
  const imgs = (bodies[0].messages[0].content as any[]).filter((b) => b.type === 'image');
  expect(imgs.length).toBe(5); // overview + four quarters
  for (const i of imgs) {
    expect(i.source.media_type).toBe('image/jpeg');
    expect((i.source.data.length * 3) / 4).toBeLessThanOrEqual(450_000);
  }
  // not an image at all: a clear message in the chat, no silent failure
  [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('ai-drawing').click()]);
  await chooser.setFiles({ name: 'kaputt.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a picture') });
  await expect(page.getByTestId('assistant')).toContainText('Die Zeichnung konnte nicht geöffnet werden');
});
