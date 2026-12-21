import { beforeEach, describe, expect, it } from 'vitest';
import { recentList, rememberRecent, RECENT_MAX_BYTES } from './recent';

describe('recent models', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    };
  });

  it('keeps the newest first, one entry per name, at most five', () => {
    for (let i = 0; i < 7; i++) rememberRecent(`m${i}.forma`, '{}', i);
    rememberRecent('m3.forma', '{"x":1}', 10);
    const list = recentList();
    expect(list.map((e) => e.name)).toEqual(['m3.forma', 'm6.forma', 'm5.forma', 'm4.forma', 'm2.forma']);
    expect(list[0].data).toBe('{"x":1}');
  });

  it('skips models that are too big and survives broken storage', () => {
    rememberRecent('big.forma', 'x'.repeat(RECENT_MAX_BYTES + 1));
    expect(recentList()).toEqual([]);
    // a big model kept as a version is listed by reference only
    rememberRecent('big.forma', 'x'.repeat(RECENT_MAX_BYTES + 1), 1, { model: 'big', id: 'ver_1' });
    expect(recentList()).toEqual([{ name: 'big.forma', at: 1, data: '', version: { model: 'big', id: 'ver_1' } }]);
    localStorage.setItem('forma.recent', 'not json');
    expect(recentList()).toEqual([]);
  });
});
