/** Recently saved or opened models, kept in the browser so the start card can reopen them. */
export interface RecentEntry {
  name: string;
  at: number;
  /** the model itself; empty when it was too big and lives as a version (IndexedDB) instead */
  data: string;
  version?: { model: string; id: string };
}

const KEY = 'forma.recent';
const MAX = 5;
/** larger models are not kept (localStorage is small) */
export const RECENT_MAX_BYTES = 400_000;

export function recentList(): RecentEntry[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((e) => e && typeof e.name === 'string' && typeof e.data === 'string') : [];
  } catch {
    return [];
  }
}

/** Big models are only listed when they were also kept as a version (`version`), which the list then points to. */
export function rememberRecent(name: string, data: string, now = Date.now(), version?: { model: string; id: string }) {
  const big = data.length > RECENT_MAX_BYTES;
  if (big && !version) return;
  const entry: RecentEntry = big ? { name, at: now, data: '', version } : { name, at: now, data };
  const list = [entry, ...recentList().filter((e) => e.name !== name)].slice(0, MAX);
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* full or private mode: just do not remember */
  }
}
