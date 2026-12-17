import { beforeEach, describe, expect, it } from 'vitest';

// node has no localStorage: a small one for the saved shortcuts
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};

const { comboFromEvent, commandForCombo, isCustom, keyOf, loadKeys, normalizeCombo, resetKeys, setKey } = await import('./keys');

const ev = (key: string, mods: { ctrl?: boolean; alt?: boolean; shift?: boolean; code?: string } = {}) => ({ key, ctrlKey: !!mods.ctrl, metaKey: false, altKey: !!mods.alt, shiftKey: !!mods.shift, code: mods.code });

describe('changeable shortcuts', () => {
  beforeEach(() => {
    mem.clear();
    loadKeys();
  });

  it('spells key presses the same way as the defaults', () => {
    expect(comboFromEvent(ev('r'))).toBe('R');
    expect(comboFromEvent(ev('Z', { ctrl: true, shift: true }))).toBe('Ctrl+Shift+Z');
    expect(comboFromEvent(ev('?', { shift: true }))).toBe('?');
    expect(comboFromEvent(ev('Delete'))).toBe('Entf');
    expect(comboFromEvent(ev('Ω', { ctrl: true, alt: true, code: 'KeyZ' }))).toBe('Ctrl+Alt+Z');
    expect(comboFromEvent(ev('Shift', { shift: true }))).toBeNull();
    expect(normalizeCombo('shift+ctrl+e')).toBe('Ctrl+Shift+E');
    expect(normalizeCombo('Strg+.')).toBe('Ctrl+.');
    expect(commandForCombo('R')).toBe('tool.rect');
    expect(commandForCombo('Ctrl+Shift+Z')).toBe('redo');
    expect(commandForCombo('?')).toBe('help');
  });

  it('gives a command a new key, takes it from the one that had it, and remembers it', () => {
    expect(setKey('fillet', 'e')).toBeUndefined();
    expect(keyOf('fillet')).toBe('E');
    expect(commandForCombo('E')).toBe('fillet');
    // R moves from the rectangle to the fillet
    expect(setKey('fillet', 'R')).toBe('tool.rect');
    expect(keyOf('tool.rect')).toBeUndefined();
    expect(commandForCombo('R')).toBe('fillet');
    expect(isCustom('tool.rect')).toBe(true);
    // saved: a fresh start reads it back
    loadKeys();
    expect(keyOf('fillet')).toBe('R');
    // back to the default key: nothing custom left for the rectangle
    setKey('tool.rect', 'R');
    expect(isCustom('tool.rect')).toBe(false);
    expect(keyOf('fillet')).toBeUndefined();
    resetKeys();
    expect(keyOf('tool.rect')).toBe('R');
    expect(keyOf('fillet')).toBeUndefined();
    expect(mem.size).toBe(0);
  });
});
