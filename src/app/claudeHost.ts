/**
 * FORMA inside claude.ai (published as a private page of the user): the page can ask Claude on the
 * user's own Claude account (no API key), take dictation, read answers aloud and save files.
 * Everywhere else (GitHub Pages, local) `window.claude` does not exist and all of this stays off.
 */
import { useSyncExternalStore } from 'react';

type Runtime = { use(name: string): Promise<unknown> };

const runtime = (): Runtime | null => {
  if (typeof window === 'undefined') return null;
  const c = (window as unknown as { claude?: Runtime }).claude;
  return c && typeof c.use === 'function' ? c : null;
};

/** True when the page runs inside a Claude viewer. */
export const inClaude = () => runtime() !== null;

const pending = new Map<string, Promise<unknown>>();
/** Resolved namespaces, for calls that must run synchronously in a click (dictation). */
const ready = new Map<string, unknown>();

/** A capability's namespace, or null where this view cannot use it. */
export function cap<T>(name: string): Promise<T | null> {
  const r = runtime();
  if (!r) return Promise.resolve(null);
  let p = pending.get(name);
  if (!p) {
    p = r
      .use(name)
      .then((v) => {
        if (v) ready.set(name, v);
        return v ?? null;
      })
      .catch(() => null);
    pending.set(name, p);
  }
  return p as Promise<T | null>;
}

/** The namespace if it has already resolved (null otherwise). */
export function capNow<T>(name: string): T | null {
  return (ready.get(name) as T | undefined) ?? null;
}

// what the UI needs to know: can the AI run on the Claude account, is dictation / read-aloud there
interface HostState {
  sample: boolean;
  dictation: boolean;
  tts: boolean;
  downloads: boolean;
  /** the user declined Claude for this page (no more asking) */
  denied: boolean;
}
let state: HostState = { sample: false, dictation: false, tts: false, downloads: false, denied: false };
const listeners = new Set<() => void>();
function set(patch: Partial<HostState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function hostState(): HostState {
  return state;
}

export function useClaudeHost(): HostState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

export function markDenied() {
  set({ denied: true, sample: false });
}

/** Looks up what this view offers. Called once at start; resolves late (never during the first script run). */
export function initClaudeHost() {
  if (!inClaude()) return;
  for (const name of ['sample', 'dictation', 'tts', 'downloads'] as const) void cap(name).then((v) => v && set({ [name]: true }));
}
