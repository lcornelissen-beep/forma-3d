import { describe, expect, it } from 'vitest';
import type { BetaContentBlockParam } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { emptyDocument, type FormaDocument } from '../core/model';
import { errorDetail, TOOLS, type AssistantHost, type ChatEntry } from './assistant';
import { clampBytes, instructions, runSampleTurn, sampleErrorKind, splitAttachments, type SampleFn, type SampleMessage, type SampleOptions } from './sampleTurn';
import { forClaude } from '../app/files';

function setup() {
  let doc: FormaDocument = emptyDocument('Test');
  const chat: ChatEntry[] = [];
  const commands: string[] = [];
  const host: AssistantHost = {
    snapshot: () => ({ doc, selection: [], workspace: 'model', displayUnit: 'mm', lang: 'de', kernelErrors: {} }),
    commit: (d) => {
      doc = d;
    },
    runCommand: (id) => commands.push(id),
    emit: (e) => chat.push(e),
  };
  return { host, chat, commands, doc: () => doc };
}

/** A fake sample(): runs the given tool calls in one round, streaming text before them, then answers. */
function fakeSample(calls: { name: string; input: Record<string, unknown> }[], before: string, after: string) {
  const seen: { input: string | SampleMessage[]; opts?: SampleOptions; results: unknown[] } = { input: '', results: [] };
  const fn = (async (input: string | SampleMessage[], opts?: SampleOptions) => {
    seen.input = input;
    seen.opts = opts;
    opts?.onText?.({ text: before, delta: before });
    for (const c of calls) {
      const tool = opts!.tools!.find((t) => t.name === c.name)!;
      try {
        seen.results.push(await tool.execute(c.input, { signal: new AbortController().signal }));
      } catch (e) {
        seen.results.push(`Error: ${(e as Error).message}`);
      }
    }
    const text = `${before}\n\n${after}`;
    opts?.onText?.({ text, delta: `\n\n${after}` });
    return { text, truncated: false };
  }) as SampleFn;
  fn.limits = async () => ({ maxPromptBytes: 262144, images: { maxCount: 2, maxInputBytes: 1e7, mediaTypes: ['image/jpeg'] }, tools: { maxCount: 16 } });
  return { fn, seen };
}

const rect = { id: 'r1', type: 'rect', name: 'Platte', x: 0, y: 0, w: 0.2, h: 0.1, elevation: 0 };

describe('assistant on the Claude account (sample)', () => {
  it('sends the instructions as a leading user turn, applies tools and shows the text in order', async () => {
    const { host, chat, doc } = setup();
    const { fn, seen } = fakeSample([{ name: 'add_features', input: { features: [rect] } }], 'Ich zeichne die Platte.', 'Fertig: eine Platte 200 × 100 mm.');
    const turns: SampleMessage[] = [];
    await runSampleTurn(fn, turns, 'Zeichne eine Platte', host);
    const input = seen.input as SampleMessage[];
    expect(input[0].role).toBe('user');
    expect(input[0].content).toContain('You are the assistant inside FORMA');
    expect(input[0].content).toContain('<expert_knowledge>');
    expect(input.at(-1)!.content).toContain('<forma_state>');
    expect(input.at(-1)!.content).toMatch(/Zeichne eine Platte$/);
    expect(seen.opts!.cache).toBeUndefined();
    expect(seen.opts!.modelTier).toBe('default');
    expect(seen.opts!.tools!.map((t) => t.name)).toContain('strength_check');
    expect(doc().features.map((f) => f.id)).toEqual(['r1']);
    expect(chat.map((e) => e.role)).toEqual(['assistant', 'action', 'assistant']);
    expect(chat[0]).toMatchObject({ text: 'Ich zeichne die Platte.' });
    expect(chat[2]).toMatchObject({ text: 'Fertig: eine Platte 200 × 100 mm.' });
    expect(turns).toEqual([
      { role: 'user', content: 'Zeichne eine Platte' },
      { role: 'assistant', content: 'Ich zeichne die Platte.\n\nFertig: eine Platte 200 × 100 mm.' },
    ]);
  });

  it('reports a bad tool call back to Claude as an error and keeps the model', async () => {
    const { host, chat, doc } = setup();
    const { fn, seen } = fakeSample([{ name: 'delete_features', input: { ids: ['nope'] } }], 'Lösche.', 'Gibt es nicht.');
    await runSampleTurn(fn, [], 'Lösche x', host);
    expect(seen.results[0]).toMatch(/^Error: Unknown ids: nope/);
    expect(doc().features).toEqual([]);
    expect(chat.find((e) => e.role === 'action')).toMatchObject({ ok: false });
  });

  it('turns plan images into blobs, marks them in the text and keeps to the image limit', async () => {
    const jpeg = btoa('fake');
    const att: BetaContentBlockParam[] = [
      { type: 'text', text: 'Overview:' },
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: jpeg } },
      { type: 'text', text: 'Tile 1:' },
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: jpeg } },
      { type: 'text', text: 'Tile 2:' },
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: jpeg } },
    ];
    const { text, images } = splitAttachments(att, 2);
    expect(images).toHaveLength(2);
    expect(images[0].type).toBe('image/jpeg');
    expect(images[0].size).toBe(4);
    expect(text).toContain('Overview:\n[attached image 1]');
    expect(text).toContain('[attached image 2]');
    expect(text).toContain('1 more image left out');

    const { host } = setup();
    const { fn, seen } = fakeSample([], 'Lese den Plan.', 'Fertig.');
    await runSampleTurn(fn, [], 'Lies den Plan', host, { attachments: att, complex: true });
    expect(seen.opts!.images).toHaveLength(2);
    expect(seen.opts!.modelTier).toBe('complex');
    expect((seen.input as SampleMessage[]).at(-1)!.content).toContain('2 images are attached');
  });

  it('maps sample errors to what the chat explains', () => {
    expect(sampleErrorKind({ code: 'not_granted' })).toBe('denied');
    expect(sampleErrorKind({ code: 'rate_limited' })).toBe('rate');
    expect(sampleErrorKind({ code: 'cancelled' })).toBe('cancelled');
    expect(sampleErrorKind({ code: 'session_expired' })).toBe('session');
    expect(sampleErrorKind({ code: 'something_new' })).toBe('other');
    expect(sampleErrorKind(new Error('x'))).toBe('other');
  });

  it('keeps every tool within what claude.ai accepts (description 1 KB, schema 4 KB)', async () => {
    // a single tool over the limit makes claude.ai reject every question
    const enc = new TextEncoder();
    for (const t of TOOLS) {
      expect(enc.encode(t.description ?? '').length, t.name).toBeLessThanOrEqual(1024);
      expect(enc.encode(JSON.stringify(t.input_schema)).length, t.name).toBeLessThanOrEqual(4096);
      expect(t.name).toMatch(/^[A-Za-z0-9_-]{1,128}$/);
    }
    const { host } = setup();
    const { fn, seen } = fakeSample([], 'Hallo.', 'Fertig.');
    fn.limits = async () => ({ maxPromptBytes: 262144, tools: { maxCount: 4 } });
    await runSampleTurn(fn, [], 'Hallo', host);
    expect(seen.opts!.tools).toHaveLength(4);
    expect(clampBytes('ä'.repeat(600), 1000).length).toBeLessThan(600);
    expect(enc.encode(clampBytes('ä'.repeat(600), 1000)).length).toBeLessThanOrEqual(1000);
  });

  it('shows the technical reason of a failure', () => {
    expect(errorDetail({ code: 'invalid_request', message: 'tools[7].description is over 1 KB' })).toBe('invalid_request: tools[7].description is over 1 KB');
    expect(errorDetail(new TypeError('x is not a function'))).toBe('TypeError: x is not a function');
    expect(sampleErrorKind({ code: 'image_rejected' })).toBe('image');
  });

  it('fits in one request with room for a model and a plan', () => {
    expect(new TextEncoder().encode(instructions()).length).toBeLessThan(80_000);
  });
});

describe('saving inside claude.ai', () => {
  it('keeps allowed types, renames FORMA files and zips the rest', async () => {
    expect(await forClaude('a', 'teil.step')).toEqual({ filename: 'teil.step', data: 'a' });
    expect((await forClaude('{}', 'haus.forma')).filename).toBe('haus.forma.json');
    const z = await forClaude('0 SECTION', 'plan.dxf');
    expect(z.filename).toBe('plan.zip');
    const bytes = new Uint8Array(z.data as ArrayBuffer);
    expect([bytes[0], bytes[1], bytes[2], bytes[3]]).toEqual([0x50, 0x4b, 0x03, 0x04]);
  });

  it('sends only images that fit the account limits and names the rest', () => {
    const img = (kb: number) => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data: 'A'.repeat(Math.round((kb * 1024 * 4) / 3)) } });
    const out = splitAttachments([{ type: 'text', text: 'Blatt' }, img(300), img(300), img(300)], 5, 700 * 1024, ['image/jpeg', 'image/png']);
    expect(out.images).toHaveLength(2);
    expect(out.text).toContain('left out');
    const png = splitAttachments([img(10)], 5, Infinity, ['image/png']);
    expect(png.images).toHaveLength(0);
  });
});
