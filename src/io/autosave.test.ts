import { beforeEach, describe, expect, it, vi } from 'vitest';

/** just enough IndexedDB for the autosave: one store with put, get, getAll and delete */
function fakeIndexedDB(rows: Map<string, unknown>) {
  const req = (result: unknown) => ({ result }) as IDBRequest;
  const store = {
    put: (v: { id: string }) => req(rows.set(v.id, structuredClone(v)) && v.id),
    get: (id: string) => req(rows.get(id)),
    getAll: () => req([...rows.values()]),
    delete: (id: string) => req(rows.delete(id) && undefined),
  };
  const db = {
    close: () => undefined,
    transaction: () => {
      const t: { objectStore: () => typeof store; oncomplete?: () => void } = { objectStore: () => store };
      queueMicrotask(() => queueMicrotask(() => t.oncomplete?.()));
      return t;
    },
  };
  return { open: () => {
    const r: { result: typeof db; onsuccess?: () => void } = { result: db };
    queueMicrotask(() => r.onsuccess?.());
    return r;
  } };
}
const storage = (limit = Infinity) => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { if (v.length > limit) throw new Error('QuotaExceededError'); m.set(k, v); }, removeItem: (k: string) => void m.delete(k) };
};
const held = new Set<string>();
const locks = {
  request: async (name: string, _o: unknown, run: (l: object | null) => Promise<void> | void) => {
    if (held.has(name)) return run(null);
    held.add(name);
    await run({});
    held.delete(name);
  },
  query: async () => ({ held: [...held].map((name) => ({ name })) }),
};
/** a browser tab: its own module state and sessionStorage */
async function tab(session = storage()) {
  vi.resetModules();
  const m = await import('./autosave');
  const on = <T,>(run: () => T): T => {
    vi.stubGlobal('sessionStorage', session);
    return run();
  };
  return { session, save: (d: string) => on(() => m.keepAutosave(d, d, 1)), start: () => on(async () => {
    const quick = m.quickAutosave();
    const c = await m.claimAutosave(quick);
    return { data: quick ?? c.data, elsewhere: c.elsewhere };
  }), next: () => on(() => m.newAutosave()), closed: () => on(() => m.closedAutosaves()) };
}

beforeEach(() => {
  held.clear();
  vi.stubGlobal('indexedDB', fakeIndexedDB(new Map()));
  vi.stubGlobal('localStorage', storage(20));
  vi.stubGlobal('navigator', { locks });
});

describe('autosave', () => {
  it('two tabs keep their own model over a reload', async () => {
    const a = await tab();
    await a.save('A');
    const b = await tab();
    expect(await b.start()).toEqual({ data: 'A', elsewhere: true });
    await b.save('B');
    held.clear(); // both pages are reloaded
    expect((await (await tab(a.session)).start()).data).toBe('A');
    expect((await (await tab(b.session)).start()).data).toBe('B');
  });
  it('a model too large for localStorage comes back, not the older small one', async () => {
    const a = await tab();
    await a.save('small');
    const big = 'x'.repeat(50);
    expect(await a.save(big)).toBe(true);
    held.clear();
    expect((await (await tab(a.session)).start()).data).toBe(big);
    held.clear();
    expect(await (await tab()).start()).toEqual({ data: big, elsewhere: false });
  });
  it('the model before a newly opened one stays available', async () => {
    const a = await tab();
    await a.save('first');
    a.next();
    await a.save('second');
    await vi.waitFor(async () => expect((await a.closed()).map((e) => e.name)).toEqual(['first']));
  });
  it('cleared storage starts empty', async () => {
    const a = await tab();
    await a.save('A');
    vi.stubGlobal('localStorage', storage(20));
    held.clear();
    expect((await (await tab(a.session)).start()).data).toBeNull();
  });
  it('fails only when it fits nowhere', async () => {
    vi.stubGlobal('indexedDB', undefined);
    const a = await tab();
    expect(await a.save('ok')).toBe(true);
    expect(await a.save('x'.repeat(50))).toBe(false);
  });
});
