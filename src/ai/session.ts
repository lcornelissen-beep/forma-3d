/**
 * The assistant conversation, kept outside the panel so other parts of the app (the plan import) can
 * start a turn. The panel subscribes to it. Lives until "new chat" or reload.
 */
import { useSyncExternalStore } from 'react';
import type { BetaContentBlockParam, BetaMessageParam } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { runCommand } from '../app/commands';
import { aiStrengthCheck } from '../app/aiStrength';
import { commit, getState, setState } from '../core/store';
import { cap, capNow, markDenied } from '../app/claudeHost';
import { createClient, errorDetail, errorKind, KEY_STORAGE, runTurn, type AssistantHost, type ChatEntry } from './assistant';
import { runSampleTurn, sampleErrorKind, type SampleFn, type SampleMessage } from './sampleTurn';

export const SPEAK_STORAGE = 'forma.ai.speak';

let chat: ChatEntry[] = [];
let history: BetaMessageParam[] = [];
/** the same conversation as text, for the Claude-account path */
let turns: SampleMessage[] = [];
let busy = false;
/** the answer being written (account path streams it) */
let live = '';
/** when the running question was sent (ms), 0 when idle */
let since = 0;
let controller: AbortController | null = null;
let snap = { entries: chat, busy, live, since };
const listeners = new Set<() => void>();
const changed = () => {
  snap = { entries: chat, busy, live, since };
  listeners.forEach((l) => l());
};

/** Stops the running question. What Claude already changed stays (undo with Ctrl+Z). */
export function stopAsking() {
  controller?.abort();
}

export function readKey(): string {
  try {
    return localStorage.getItem(KEY_STORAGE) ?? '';
  } catch {
    return '';
  }
}

export function speakOn(): boolean {
  try {
    return localStorage.getItem(SPEAK_STORAGE) === '1';
  } catch {
    return false;
  }
}

type Tts = { speak(text: string, o?: { language?: string }): Promise<void>; stop(): void };

/** Reads an answer aloud in the app language (inside claude.ai with a Claude voice). */
function speak(text: string, lang: string) {
  const tts = capNow<Tts>('tts');
  if (tts) {
    tts.speak(text.slice(0, 2000), { language: lang === 'de' ? 'de' : 'en' }).catch(() => {});
    return;
  }
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang === 'de' ? 'de-DE' : 'en-US';
  window.speechSynthesis.speak(u);
}

function push(e: ChatEntry) {
  // a newer plan replaces the older one in place (one checklist that keeps updating)
  const old = e.role === 'plan' ? chat.map((x) => x.role).lastIndexOf('plan') : -1;
  chat = old >= 0 && !chat.slice(old + 1).some((x) => x.role === 'user') ? chat.map((x, i) => (i === old ? e : x)) : [...chat, e];
  changed();
  if (e.role === 'assistant' && speakOn()) speak(e.text, getState().lang);
}

export function useSession() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snap,
  );
}

/** Stops reading aloud. */
export function stopSpeaking() {
  capNow<Tts>('tts')?.stop();
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
}

/** The user clicked an answer of a question from Claude: it goes back as the next message. */
export async function answerChoice(entry: number, option: number): Promise<boolean> {
  const e = chat[entry];
  if (!e || e.role !== 'choice' || e.answered !== undefined || busy) return false;
  chat = chat.map((x, i) => (i === entry && x.role === 'choice' ? { ...x, answered: option } : x));
  changed();
  return ask(`${e.question} → ${e.options[option]}`, { shown: e.options[option] });
}

/** Shows an error in the chat (kind as in the panel's error texts). */
export function reportError(kind: string, detail?: string) {
  push({ role: 'error', text: kind, ...(detail ? { detail } : {}) });
}

export function newChat() {
  chat = [];
  history = [];
  turns = [];
  changed();
}

export interface AskOptions {
  /** images and texts that go with the question (a plan to read) */
  attachments?: BetaContentBlockParam[];
  /** what the chat shows for the question (defaults to the question) */
  shown?: string;
  effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
}

function host(): AssistantHost {
  return {
    snapshot: () => {
      const s = getState();
      return { doc: s.doc, selection: s.selection, workspace: s.workspace, displayUnit: s.displayUnit, lang: s.lang, kernelErrors: s.kernelErrors };
    },
    commit: (doc, select) => commit(doc, select ? { selection: select } : {}),
    runCommand,
    showLabels: (on) => setState({ labels: on }),
    strengthCheck: aiStrengthCheck,
    // the model grows while Claude builds: keep all of it in view
    afterTool: (name) => {
      if (name === 'add_features' || name === 'build_machine' || name === 'add_components') runCommand('zoomFit');
    },
    emit: push,
    live: (text) => {
      if (text === live) return;
      live = text;
      changed();
    },
  };
}

/** True when a question can be sent: an own key, or inside claude.ai on the user's Claude account. */
export function canAsk(): boolean {
  return !!readKey() || !!capNow('sample');
}

/** Sends a question; Claude may change the model with its tools. False if busy or no way to reach Claude. */
export async function ask(text: string, opts: AskOptions = {}): Promise<boolean> {
  const key = readKey();
  const q = text.trim();
  if (!q || busy) return false;
  // an own key wins (it is what the user set up); otherwise the Claude account inside claude.ai
  const sample = key ? null : await cap<SampleFn>('sample');
  if (!key && !sample) return false;
  push({ role: 'user', text: opts.shown ?? q });
  const ctl = new AbortController();
  controller = ctl;
  busy = true;
  since = Date.now();
  live = '';
  changed();
  try {
    if (sample) {
      try {
        // the account path has only a few rounds per answer: the balanced model answers in time, the plan comes lighter
        await runSampleTurn(sample, turns, q, host(), { attachments: opts.attachments, signal: ctl.signal });
      } catch (e) {
        const kind = sampleErrorKind(e);
        if (kind === 'denied') markDenied();
        const part = (e as { text?: string } | null)?.text?.trim();
        if (part && live) push({ role: 'assistant', text: live });
        push({ role: 'error', text: kind === 'cancelled' ? 'stopped' : kind, ...(kind === 'cancelled' ? {} : { detail: errorDetail(e) }) });
      }
      return true;
    }
    const { client, sdk } = await createClient(key);
    try {
      await runTurn(client, history, q, host(), { attachments: opts.attachments, effort: opts.effort, signal: ctl.signal });
    } catch (e) {
      push(ctl.signal.aborted ? { role: 'error', text: 'stopped' } : { role: 'error', text: errorKind(e, sdk), detail: errorDetail(e) });
      // a failed turn leaves no half answer behind: start the next one cleanly
      while (history.length && history[history.length - 1].role === 'user') history.pop();
    }
  } finally {
    busy = false;
    live = '';
    since = 0;
    controller = null;
    changed();
  }
  return true;
}
