/**
 * Automatic save. Every tab has its own entry in IndexedDB (room for large models), named by an id in
 * sessionStorage, so two tabs never overwrite each other; opening another model starts a new entry and the
 * old one stays available on the start card. Models that fit are also written to localStorage at once, which
 * survives closing the tab in the same moment.
 */
import { AUTOSAVE_KEY } from '../core/persistence';

export interface AutosaveEntry {
  id: string;
  name: string;
  at: number;
  /** number of features, 0 = empty part */
  steps: number;
}
interface Stored extends AutosaveEntry {
  data: string;
}

/** entry that was saved last; without a model in localStorage it was too large for there */
const OWNER_KEY = 'forma.autosave.owner';
const TAB_KEY = 'forma.autosave.id';
const DB = 'forma-autosave';
const STORE = 'models';
const KEEP = 12;

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

function get(storage: () => Storage, key: string): string | null {
  try {
    return storage().getItem(key);
  } catch {
    return null;
  }
}
function set(storage: () => Storage, key: string, value: string): boolean {
  try {
    storage().setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
function works(storage: () => Storage): boolean {
  try {
    storage().getItem('');
    return true;
  } catch {
    return false;
  }
}
const local = () => localStorage;
const session = () => sessionStorage;

async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = run(t.objectStore(STORE));
    t.oncomplete = () => {
      db.close();
      resolve(req.result);
    };
    t.onabort = t.onerror = () => {
      db.close();
      reject(t.error);
    };
  });
}

/** entry this tab writes to; null until the first save or restore */
let own: string | null = null;
let release: (() => void) | null = null;
const lockName = (id: string) => `forma-autosave-${id}`;
const locks = () => (typeof navigator === 'undefined' ? undefined : navigator.locks);

/** Marks an entry as open in this tab for as long as the tab lives. False: another tab has it. */
function hold(id: string): Promise<boolean> {
  const l = locks();
  if (!l) return Promise.resolve(true);
  return new Promise((resolve) => {
    l.request(lockName(id), { ifAvailable: true }, (lock) => {
      if (!lock) return resolve(false);
      // the lock lasts until this promise ends: on another model, or with the tab
      const done = new Promise<void>((end) => (release = end));
      resolve(true);
      return done;
    }).catch(() => resolve(true));
  });
}

async function openIds(): Promise<Set<string>> {
  const held = await locks()?.query().catch(() => null);
  return new Set((held?.held ?? []).map((l) => (l.name ?? '').replace(lockName(''), '')));
}

function use(id: string) {
  release?.();
  release = null;
  own = id;
  set(session, TAB_KEY, id);
}

/** The next save goes to a new entry. */
export function newAutosave() {
  use(newId());
  void hold(own!);
}

let waiting: Stored | null = null;
let running: Promise<boolean> | null = null;

/** Writes the newest waiting state; states that came in while one was written are skipped. */
async function write(): Promise<boolean> {
  let ok = true;
  while (waiting) {
    const next = waiting;
    waiting = null;
    try {
      await tx('readwrite', (s) => s.put(next));
      ok = true;
    } catch {
      ok = false;
    }
  }
  running = null;
  return ok;
}

/** Saves the model of this tab. False only when it fits nowhere. */
export async function keepAutosave(data: string, name: string, steps: number): Promise<boolean> {
  if (!own) newAutosave();
  const small = set(local, AUTOSAVE_KEY, data);
  if (!small) {
    // too large: the older state in there must not come back instead of this one
    try {
      localStorage.removeItem(AUTOSAVE_KEY);
    } catch {
      /* no storage at all */
    }
  }
  set(local, OWNER_KEY, own!);
  // another entry is still waiting (the model was just replaced): write that one first
  if (waiting && waiting.id !== own) {
    const other = waiting;
    waiting = null;
    void tx('readwrite', (s) => s.put(other)).catch(() => undefined);
  }
  waiting = { id: own!, name, at: Date.now(), steps, data };
  running ??= write();
  return (await running) || small;
}

/** The model that can be shown at once: this tab's own, or the last one in a new tab. Null: ask `claimAutosave`. */
export function quickAutosave(): string | null {
  const data = get(local, AUTOSAVE_KEY);
  const owner = get(local, OWNER_KEY);
  const mine = own ?? get(session, TAB_KEY);
  // another tab saved last: this tab's own model is in IndexedDB
  return mine && owner && owner !== mine ? null : data;
}

/**
 * Settles which entry this tab writes to, and returns the model to show when `shown` was null.
 * `elsewhere`: the model is open in another tab as well.
 */
export async function claimAutosave(shown: string | null): Promise<{ data: string | null; elsewhere: boolean }> {
  const mine = own ?? get(session, TAB_KEY);
  const owner = get(local, OWNER_KEY);
  const last = get(local, AUTOSAVE_KEY);
  // neither a model nor a note of one: nothing was saved yet, or the storage was cleared on purpose
  if (shown === null && last === null && owner === null && works(local)) {
    if (!own) newAutosave();
    return { data: null, elsewhere: false };
  }
  if (mine) {
    // a duplicated tab starts with the same id as the first one; after a reload the old page may need a moment
    let free = own === mine || (await hold(mine));
    for (let i = 0; !free && i < 5; i++) {
      await new Promise((r) => setTimeout(r, 100));
      free = await hold(mine);
    }
    if (own && own !== mine) return { data: null, elsewhere: false };
    const data = shown ?? (await readAutosave(mine)) ?? last;
    if (free) {
      own = mine;
      return { data, elsewhere: false };
    }
    newAutosave();
    return { data, elsewhere: true };
  }
  const open = await openIds();
  // a model of a closed tab goes on in its own entry; one that is open elsewhere gets a second entry here
  const settle = async (id: string | null, data: string) => {
    if (!id || own) return { data, elsewhere: false };
    if (open.has(id) || !(await hold(id))) return { data, elsewhere: true };
    if (own) return { data, elsewhere: false };
    own = id;
    set(session, TAB_KEY, id);
    return { data, elsewhere: false };
  };
  const quick = shown ?? last;
  if (quick !== null) return settle(owner, quick);
  const newest = (await entries()).find((e) => e.steps > 0);
  return newest ? settle(newest.id, newest.data) : { data: null, elsewhere: false };
}

async function entries(): Promise<Stored[]> {
  const all = await tx<Stored[]>('readonly', (s) => s.getAll() as IDBRequest<Stored[]>).catch(() => []);
  return all.sort((a, b) => b.at - a.at);
}

/** Saves of tabs that are closed, newest first. Drops the oldest beyond a dozen. */
export async function closedAutosaves(): Promise<AutosaveEntry[]> {
  const [all, open] = await Promise.all([entries(), openIds()]);
  const closed = all.filter((e) => e.id !== own && !open.has(e.id));
  const kept = closed.filter((e) => e.steps > 0).slice(0, KEEP);
  for (const e of closed) if (!kept.includes(e)) void dropAutosave(e.id);
  return kept.map(({ id, name, at, steps }) => ({ id, name, at, steps }));
}

export async function readAutosave(id: string): Promise<string | null> {
  return (await tx<Stored | undefined>('readonly', (s) => s.get(id) as IDBRequest<Stored | undefined>).catch(() => undefined))?.data ?? null;
}

export async function dropAutosave(id: string): Promise<void> {
  await tx('readwrite', (s) => s.delete(id)).catch(() => undefined);
}
