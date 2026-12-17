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
import { createClient, errorKind, KEY_STORAGE, runTurn, type AssistantHost, type ChatEntry } from './assistant';
import { runSampleTurn, sampleErrorKind, type SampleFn, type SampleMessage } from './sampleTurn';

export const SPEAK_STORAGE = 'forma.ai.speak';

let chat: ChatEntry[] = [];
let history: BetaMessageParam[] = [];
/** the same conversation as text, for the Claude-account path */
let turns: SampleMessage[] = [];
let busy = false;
let snap = { entries: chat, busy };
const listeners = new Set<() => void>();
const changed = () => {
  snap = { entries: chat, busy };
  listeners.forEach((l) => l());
};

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
  chat = [...chat, e];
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
      if (name === 'add_features') runCommand('zoomFit');
    },
    emit: push,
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
  busy = true;
  changed();
  try {
    if (sample) {
      try {
        await runSampleTurn(sample, turns, q, host(), { attachments: opts.attachments, complex: opts.effort === 'high' || opts.effort === 'xhigh' || opts.effort === 'max' });
      } catch (e) {
        const kind = sampleErrorKind(e);
        if (kind === 'denied') markDenied();
        if (kind !== 'cancelled') push({ role: 'error', text: kind });
      }
      return true;
    }
    const { client, sdk } = await createClient(key);
    try {
      await runTurn(client, history, q, host(), { attachments: opts.attachments, effort: opts.effort });
    } catch (e) {
      push({ role: 'error', text: errorKind(e, sdk) });
      // a failed turn leaves no half answer behind: start the next one cleanly
      while (history.length && history[history.length - 1].role === 'user') history.pop();
    }
  } finally {
    busy = false;
    changed();
  }
  return true;
}
