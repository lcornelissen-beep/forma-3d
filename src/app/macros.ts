/**
 * Makros: saved scripts (in this browser) and running them in a worker with a time limit.
 * The result is committed as one undo step.
 */
import * as store from '../core/store';
import { EXAMPLE_MACROS, type Macro, type MacroResult } from '../core/macro';
import { newId } from '../core/model';
import type { MacroRequest } from '../kernel/macroWorker';

const KEY = 'forma.macros.v1';
/** a script that runs longer than this is stopped (endless loop) */
export const MACRO_TIMEOUT = 5000;

export function loadMacros(): Macro[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as unknown;
    if (Array.isArray(raw)) return raw.filter((m): m is Macro => !!m && typeof m.id === 'string' && typeof m.name === 'string' && typeof m.code === 'string');
  } catch {
    /* fall through to the examples */
  }
  return EXAMPLE_MACROS[store.getState().lang].map((m) => ({ ...m }));
}

export function saveMacros(list: Macro[]) {
  localStorage.setItem(KEY, JSON.stringify(list));
}

export function newMacro(list: Macro[]): Macro {
  const n = list.length + 1;
  return { id: newId('macro'), name: store.t('macro.defaultName', { n }), code: store.t('macro.template') };
}

/** Runs the script on the current model in a worker; resolves with the result or a timeout error. */
export function runInWorker(code: string): Promise<MacroResult> {
  const s = store.getState();
  const doc = s.doc;
  return new Promise((resolve) => {
    const worker = new Worker(new URL('../kernel/macroWorker.ts', import.meta.url), { type: 'module' });
    const timer = setTimeout(() => {
      worker.terminate();
      resolve({ doc, logs: [], changes: 0, error: store.t('macro.timeout', { s: MACRO_TIMEOUT / 1000 }) });
    }, MACRO_TIMEOUT);
    worker.onmessage = (e: MessageEvent<MacroResult>) => {
      clearTimeout(timer);
      worker.terminate();
      resolve(e.data);
    };
    worker.onerror = (e) => {
      clearTimeout(timer);
      worker.terminate();
      resolve({ doc, logs: [], changes: 0, error: e.message || 'Worker error' });
    };
    const req: MacroRequest = { doc, code, lang: s.lang };
    worker.postMessage(req);
  });
}

/**
 * Runs a macro and, when it changed something without an error, commits the new model (one undo step).
 * A script that fails half-way changes nothing.
 */
export async function runMacroNow(m: Macro): Promise<MacroResult> {
  const before = store.getState().doc;
  const res = await runInWorker(m.code);
  if (!res.error && res.changes > 0) {
    if (store.getState().doc !== before) {
      return { ...res, error: store.t('macro.changedMeanwhile') };
    }
    const ids = new Set(before.features.map((f) => f.id));
    const added = res.doc.features.filter((f) => !ids.has(f.id)).map((f) => f.id);
    store.commit(res.doc, { selection: added.slice(-1) });
    store.toast(store.t('macro.done', { name: m.name, n: res.changes }));
  }
  return res;
}

export function openMacros() {
  store.setState({ check: { ...store.getState().check, open: false }, calc: { ...store.getState().calc, open: false }, macroOpen: true, camOpen: false, printOpen: false, femOpen: false, assistantOpen: false });
}
