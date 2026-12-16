/** Recently saved or opened models, kept in the browser so the start card can reopen them. */
export interface RecentEntry {
  name: string;
  at: number;
  data: string;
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

export function rememberRecent(name: string, data: string, now = Date.now()) {
  if (data.length > RECENT_MAX_BYTES) return;
  const list = [{ name, at: now, data }, ...recentList().filter((e) => e.name !== name)].slice(0, MAX);
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* full or private mode: just do not remember */
  }
}
