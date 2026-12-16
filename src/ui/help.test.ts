import { describe, expect, it } from 'vitest';
import { translate, type MessageKey } from '../i18n';
import { HELP_TOPICS, TUTORIALS, fold, questionWords, searchHelp, tutorialById } from './help';
import { createInitialState } from '../core/store';
import { emptyDocument } from '../core/model';

const de = (k: MessageKey) => translate('de', k);

describe('help center', () => {
  it('every topic and tutorial has German and English text', () => {
    for (const tp of HELP_TOPICS)
      for (const lang of ['de', 'en'] as const) {
        expect(translate(lang, tp.title)).not.toBe(tp.title);
        expect(translate(lang, tp.text).length).toBeGreaterThan(40);
      }
    for (const tu of TUTORIALS) {
      expect(tu.done.length).toBe(tu.steps.length - 1);
      for (const k of [tu.title, tu.intro, ...tu.steps]) for (const lang of ['de', 'en'] as const) expect(translate(lang, k)).not.toBe(k);
    }
  });

  it('search ignores case and umlauts and ranks title hits first', () => {
    expect(fold('Größe Fläche')).toBe('grosse flache');
    const dach = searchHelp('Dach', de);
    expect(dach.length).toBeGreaterThan(0);
    expect(dach.every((tp) => fold(de(tp.title) + de(tp.text)).includes('dach'))).toBe(true);
    expect(searchHelp('flache', de).map((x) => x.id)).toContain('faces');
    expect(searchHelp('zeichnung pdf', de)[0].id).toBe('drawing');
    expect(searchHelp('xyzzy', de)).toEqual([]);
    expect(searchHelp('  ', de)).toHaveLength(HELP_TOPICS.length);
  });

  it('tutorial steps check the model', () => {
    const house = tutorialById('house');
    const s = createInitialState();
    expect(house.done[0]({ ...s, tool: 'line', wallMode: true })).toBe(true);
    expect(house.done[0]({ ...s, tool: 'line', wallMode: false })).toBe(false);
    const doc = emptyDocument();
    doc.features = [{ id: 'w', type: 'wall', name: 'W', points: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }], closed: true, thickness: 0.24, height: 2.5, justify: 'center' } as never];
    expect(house.done[1]({ ...s, doc })).toBe(true);
    expect(tutorialById('nope').id).toBe('basics');
    const organic = tutorialById('organic');
    expect(organic.done[2]({ ...s, zebra: true })).toBe(true);
  });
});

describe('questions in the command palette', () => {
  it('keeps only the words that matter', () => {
    expect(questionWords('Wie mache ich eine Bohrung?')).toBe('bohrung');
    expect(questionWords('how do I make a roof')).toBe('roof');
    expect(questionWords('wie')).toBe('wie');
  });
});
