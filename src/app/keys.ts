import { useSyncExternalStore } from 'react';
import { commands } from './commands';

/**
 * Keyboard shortcuts the user can change. Defaults come from `commands` (field `shortcut`); changes are
 * kept in the browser (`forma.keys`: command id → key, '' = none) and written back into `commands`, so
 * the palette, help, toolbar and tooltips all show the same keys.
 */
const STORE = 'forma.keys';
const defaults = new Map(commands.map((c) => [c.id, c.shortcut]));
let version = 0;
const listeners = new Set<() => void>();

const MODS = ['Ctrl', 'Alt', 'Shift'] as const;

/** Canonical spelling: modifiers in the order Ctrl, Alt, Shift, then the key (letters upper case). */
export function normalizeCombo(s: string): string {
  const parts = s.split('+').map((p) => p.trim());
  // "Ctrl++" and "+" itself
  const key = s.endsWith('++') || s === '+' ? '+' : parts[parts.length - 1];
  const alias: Record<string, string> = { ctrl: 'Ctrl', strg: 'Ctrl', cmd: 'Ctrl', meta: 'Ctrl', control: 'Ctrl', alt: 'Alt', option: 'Alt', shift: 'Shift', umschalt: 'Shift' };
  const mods = new Set(parts.slice(0, s.endsWith('++') ? -2 : -1).map((m) => alias[m.toLowerCase()] ?? m));
  const k = key === 'Delete' || key === 'Del' ? 'Entf' : key.length === 1 ? key.toUpperCase() : key;
  return [...MODS.filter((m) => mods.has(m)), k].join('+');
}

/** Key combination of a key press, or null for a modifier alone. */
export function comboFromEvent(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'> & { code?: string }): string | null {
  if (['Control', 'Meta', 'Alt', 'Shift', 'AltGraph', 'CapsLock', 'Dead', 'Unidentified'].includes(e.key)) return null;
  let key = e.key === ' ' ? 'Space' : e.key === 'Delete' ? 'Entf' : e.key;
  // Option on a Mac turns letters into symbols: take the key's place instead
  const code = e.code;
  if (e.altKey && code && /^Key[A-Z]$/.test(code) && !/^[a-z]$/i.test(key)) key = code.slice(3);
  if (key.length === 1) key = key.toUpperCase();
  // Shift is part of symbols like "?" already; only count it for letters, digits and named keys
  const shift = e.shiftKey && (key.length > 1 || /[A-Z0-9]/.test(key));
  const mods = [e.ctrlKey || e.metaKey ? 'Ctrl' : '', e.altKey ? 'Alt' : '', shift ? 'Shift' : ''].filter(Boolean);
  return [...mods, key].join('+');
}

function overrides(): Record<string, string> {
  try {
    const o = JSON.parse(localStorage.getItem(STORE) ?? '{}');
    return o && typeof o === 'object' ? o : {};
  } catch {
    return {};
  }
}

function apply() {
  const o = overrides();
  for (const c of commands) {
    const v = c.id in o ? o[c.id] : defaults.get(c.id);
    c.shortcut = v ? v : undefined;
  }
  version++;
  listeners.forEach((l) => l());
}

/** Reads the saved shortcuts (call once at start). */
export function loadKeys() {
  apply();
}

/** The current key of a command. */
export function keyOf(id: string): string | undefined {
  return commands.find((c) => c.id === id)?.shortcut;
}

/** The command a key press runs. */
export function commandForCombo(combo: string): string | undefined {
  const n = normalizeCombo(combo);
  return commands.find((c) => c.shortcut && normalizeCombo(c.shortcut) === n)?.id;
}

/**
 * Gives a command a new key (null: none). A command that had this key before loses it; its id is
 * returned so the user can be told.
 */
export function setKey(id: string, combo: string | null): string | undefined {
  const o = overrides();
  const n = combo ? normalizeCombo(combo) : '';
  const before = n ? commandForCombo(n) : undefined;
  if (before && before !== id) o[before] = '';
  o[id] = n;
  // back to the default: nothing to remember
  for (const k of Object.keys(o)) {
    const def = defaults.get(k);
    if (o[k] === (def ? normalizeCombo(def) : '')) delete o[k];
  }
  localStorage.setItem(STORE, JSON.stringify(o));
  apply();
  return before && before !== id ? before : undefined;
}

/** All shortcuts back to the defaults. */
export function resetKeys() {
  localStorage.removeItem(STORE);
  apply();
}

export function isCustom(id: string): boolean {
  return id in overrides();
}

/** Re-renders when a shortcut changes. */
export function useKeys(): number {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version,
  );
}
