/**
 * The assistant on the user's own Claude account: inside claude.ai the page asks Claude through the
 * `sample` capability instead of the API (no key). Same tools, same knowledge, same chat entries.
 * Differences: there is no system prompt (the instructions are a leading user turn), the history is
 * plain text, images go along with the last turn, and only a handful of tool rounds are allowed.
 */
import type { BetaContentBlockParam } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { KNOWLEDGE } from './knowledge';
import { runTool, stateText, SYSTEM, TOOLS, type AssistantHost, type ErrorKind } from './assistant';

export interface SampleTool {
  name: string;
  description: string;
  inputSchema?: { type: 'object'; [k: string]: unknown };
  execute(input: Record<string, unknown>, ctx: { signal: AbortSignal }): unknown;
}
export interface SampleMessage {
  role: 'user' | 'assistant';
  content: string;
}
export interface SampleOptions {
  onText?: (u: { text: string; delta: string }) => void;
  signal?: AbortSignal;
  tools?: SampleTool[];
  images?: Blob[];
  modelTier?: 'quick' | 'default' | 'complex';
  cache?: boolean;
}
export interface SampleLimits {
  maxPromptBytes: number;
  images?: { maxCount: number; maxInputBytes: number; mediaTypes: string[] };
  tools?: { maxCount: number };
}
export type SampleFn = ((input: string | SampleMessage[], opts?: SampleOptions) => Promise<{ text: string; truncated: boolean }>) & {
  limits(): Promise<SampleLimits>;
};

const ON_ACCOUNT = `
Running on the user's Claude account inside claude.ai:
- You have only a few tool rounds per answer (about five). Several tool calls in one round are fine and run in order. So build in large steps: put a whole group of parts into one add_features call, and call define_parts and run_command zoomFit together in the last round.
- Write one short sentence before each round so the user can follow.`;

/** The standing instructions: FORMA's system prompt, the expert knowledge and the notes for this path. */
export function instructions(): string {
  return `${SYSTEM}\n${ON_ACCOUNT}\n\n<expert_knowledge>\n${KNOWLEDGE}\n</expert_knowledge>`;
}

/**
 * Splits API-style attachments into text (with image markers) and image blobs: at most `maxImages`, within
 * `maxBytes` in all (the account path's limit) and only of the allowed media types. Images left out are named.
 */
export function splitAttachments(att: BetaContentBlockParam[], maxImages: number, maxBytes = Infinity, mediaTypes?: string[]): { text: string; images: Blob[] } {
  const parts: string[] = [];
  const images: Blob[] = [];
  let dropped = 0;
  let used = 0;
  for (const b of att) {
    if (b.type === 'text') parts.push(b.text);
    else if (b.type === 'image' && b.source.type === 'base64') {
      const size = Math.floor((b.source.data.length * 3) / 4);
      const typeOk = !mediaTypes?.length || mediaTypes.includes(b.source.media_type);
      if (images.length >= maxImages || used + size > maxBytes || !typeOk) {
        dropped++;
        parts.push('(this image could not be sent: too many or too large images for one request)');
        continue;
      }
      const bin = atob(b.source.data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      images.push(new Blob([bytes], { type: b.source.media_type }));
      used += bytes.length;
      parts.push(`[attached image ${images.length}]`);
    }
  }
  if (dropped) parts.push(`(${dropped} more image${dropped > 1 ? 's' : ''} left out; work from the texts for those parts.)`);
  return { text: parts.join('\n'), images };
}

/** Cuts a text to at most `max` UTF-8 bytes (whole characters). */
export function clampBytes(t: string, max: number): string {
  const enc = new TextEncoder();
  if (enc.encode(t).length <= max) return t;
  let out = '';
  let n = 0;
  for (const ch of t) {
    n += enc.encode(ch).length;
    if (n > max - 3) break;
    out += ch;
  }
  return `${out}…`;
}

/** Maps a sample() rejection to the kinds the chat explains. */
export function sampleErrorKind(e: unknown): ErrorKind | 'cancelled' {
  const code = (e as { code?: string } | null)?.code;
  switch (code) {
    case 'cancelled':
      return 'cancelled';
    case 'not_granted':
    case 'sampling_disabled':
    case 'not_declared':
    case 'capability_disabled':
    case 'capability_removed':
      return 'denied';
    case 'rate_limited':
      return 'rate';
    case 'session_expired':
      return 'session';
    case 'refused':
      return 'refusal';
    case 'tools_unavailable':
      return 'tools';
    case 'prompt_too_large':
      return 'large';
    case 'image_rejected':
    case 'images_unavailable':
      return 'image';
    case 'upstream_error':
      return 'network';
    default:
      return 'other';
  }
}

/**
 * Runs one user turn through `sample`. `turns` is the text chat so far (kept by the caller and
 * appended to on success). Throws the sample error on failure.
 */
export async function runSampleTurn(
  sample: SampleFn,
  turns: SampleMessage[],
  userText: string,
  host: AssistantHost,
  opts: { attachments?: BetaContentBlockParam[]; complex?: boolean; signal?: AbortSignal } = {},
): Promise<void> {
  const limits = await sample.limits().catch(() => null);
  const { text: attText, images } = splitAttachments(opts.attachments ?? [], limits?.images?.maxCount ?? 0, limits?.images?.maxInputBytes || Infinity, limits?.images?.mediaTypes);
  const content = [stateText(host.snapshot()), attText, images.length ? `${images.length} image${images.length > 1 ? 's are' : ' is'} attached, numbered as marked above.` : '', userText]
    .filter(Boolean)
    .join('\n\n');
  // text that arrives before a tool round is shown above that round's actions, like on the API path
  let streamed = '';
  let shown = 0;
  const flush = (upTo: string) => {
    const part = upTo.slice(shown).trim();
    shown = upTo.length;
    host.live?.('');
    if (part) host.emit({ role: 'assistant', text: part });
  };
  // the platform takes at most `maxCount` tools, descriptions up to 1 KB and schemas up to 4 KB each
  const tools: SampleTool[] = TOOLS.slice(0, limits?.tools?.maxCount ?? TOOLS.length).map((t) => ({
    name: t.name,
    description: clampBytes(t.description ?? t.name, 1000),
    inputSchema: t.input_schema as SampleTool['inputSchema'],
    execute: async (input) => {
      flush(streamed);
      const out = await runTool(host, t.name, input);
      if (out.isError) throw new Error(out.result);
      return out.result;
    },
  }));
  const input: SampleMessage[] = [{ role: 'user', content: instructions() }, ...turns, { role: 'user', content }];
  const res = await sample(input, {
    tools,
    ...(images.length ? { images } : {}),
    modelTier: opts.complex ? 'complex' : 'default',
    signal: opts.signal,
    onText: ({ text }) => {
      streamed = text;
      host.live?.(text.slice(shown).trim());
    },
  });
  flush(res.text);
  // the next turn sees the question and the answer as text (the model state comes fresh each time)
  turns.push({ role: 'user', content: userText }, { role: 'assistant', content: res.text.trim() || '(done)' });
  // keep the chat short: the instructions turn is large already
  while (turns.length > 16) turns.splice(0, 2);
}
