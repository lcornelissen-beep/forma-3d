import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { translate, type MessageKey } from '../i18n';
import { commands } from '../app/commands';
import { hasPicture } from './pictures';
import { HELP_STRIPS, HELP_TOPICS } from './help';

const has = (lang: 'de' | 'en', key: string) => translate(lang, key as MessageKey) !== key;

describe('catalogue of functions', () => {
  it('shows a picture for every command', () => {
    expect(commands.filter((c) => !hasPicture(c.id) && !c.id.startsWith('example.')).map((c) => c.id)).toEqual([]);
  });
  it('explains every command in one sentence, German and English', () => {
    const silent = commands.filter((c) => (['de', 'en'] as const).some((l) => ![`cat.${c.id}`, `tip.${c.id}`, `cat.${c.id.split('.')[0]}`].some((k) => has(l, k))));
    expect(silent.map((c) => c.id)).toEqual([]);
  });
});

describe('picture strips of the help', () => {
  it('have three pictures and three lines in both languages, and a topic that shows them', () => {
    for (const s of HELP_STRIPS) {
      expect(HELP_TOPICS.some((t) => t.strip === s)).toBe(true);
      for (const n of [1, 2, 3]) {
        expect(existsSync(new URL(`../assets/help/${s}-${n}.webp`, import.meta.url))).toBe(true);
        expect(has('de', `help.strip.${s}.${n}`) && has('en', `help.strip.${s}.${n}`)).toBe(true);
      }
    }
  });
});
