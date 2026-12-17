import type { Feature, FormaDocument } from '../core/model';

/**
 * Versions: named snapshots of a model (like "Rev A" or "zum Kunden"), kept in the browser's IndexedDB
 * per model name. A version can be marked as released; released versions are protected from deletion
 * by accident. Comparing tells which steps were added, removed or changed.
 */
export interface Version {
  id: string;
  /** model name the version belongs to */
  model: string;
  name: string;
  note?: string;
  at: number;
  released?: boolean;
  /** serialized document */
  data: string;
  /** steps and bodies, for the list */
  steps: number;
}

export interface VersionDiff {
  added: string[];
  removed: string[];
  changed: string[];
  /** variables whose value changed: name old → new */
  variables: string[];
}

/** What changed from version a (older) to b (newer), by step names. */
export function diffDocs(a: FormaDocument, b: FormaDocument): VersionDiff {
  const byId = (d: FormaDocument) => new Map(d.features.map((f) => [f.id, f] as [string, Feature]));
  const A = byId(a), B = byId(b);
  const added = b.features.filter((f) => !A.has(f.id)).map((f) => f.name);
  const removed = a.features.filter((f) => !B.has(f.id)).map((f) => f.name);
  const changed = b.features.filter((f) => A.has(f.id) && JSON.stringify(A.get(f.id)) !== JSON.stringify(f)).map((f) => f.name);
  const va = new Map((a.variables ?? []).map((v) => [v.name, v.expr]));
  const variables = (b.variables ?? []).filter((v) => va.has(v.name) && va.get(v.name) !== v.expr).map((v) => `${v.name}: ${va.get(v.name)} → ${v.expr}`);
  for (const v of b.variables ?? []) if (!va.has(v.name)) variables.push(`${v.name}: – → ${v.expr}`);
  return { added, removed, changed, variables };
}

const DB = 'forma';
const STORE = 'versions';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' }).createIndex('model', 'model');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = run(t.objectStore(STORE));
    t.oncomplete = () => {
      db.close();
      resolve(req.result);
    };
    t.onerror = () => {
      db.close();
      reject(t.error);
    };
  });
}

/** Versions of a model, newest first. */
export async function listVersions(model: string): Promise<Version[]> {
  const all = await tx<Version[]>('readonly', (s) => s.index('model').getAll(model) as IDBRequest<Version[]>);
  return all.sort((a, b) => b.at - a.at);
}

/** Fired on window after the version list changed, so open lists reload. */
export const VERSIONS_CHANGED = 'forma-versions-changed';
const changed = () => {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(VERSIONS_CHANGED));
};

export async function saveVersion(v: Version): Promise<void> {
  await tx('readwrite', (s) => s.put(v));
  changed();
}

export async function deleteVersion(id: string): Promise<void> {
  await tx('readwrite', (s) => s.delete(id));
  changed();
}
