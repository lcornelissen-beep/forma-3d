import type { FormaDocument } from './model';

export type ChangeKind = 'add' | 'remove' | 'edit' | 'other';

/** What a step from document a to b did, for the undo list ("+ Wand 1", "✎ Bohrung 1"). */
export function describeChange(a: FormaDocument, b: FormaDocument): { kind: ChangeKind; name: string } {
  const before = new Map(a.features.map((f) => [f.id, f]));
  const after = new Map(b.features.map((f) => [f.id, f]));
  const added = b.features.filter((f) => !before.has(f.id));
  if (added.length) return { kind: 'add', name: added.map((f) => f.name).join(', ') };
  const removed = a.features.filter((f) => !after.has(f.id));
  if (removed.length) return { kind: 'remove', name: removed.map((f) => f.name).join(', ') };
  const edited = b.features.filter((f) => before.get(f.id) !== f && JSON.stringify(before.get(f.id)) !== JSON.stringify(f));
  if (edited.length) return { kind: 'edit', name: edited.map((f) => f.name).join(', ') };
  const sa = new Set(a.suppressed ?? []);
  const sb = new Set(b.suppressed ?? []);
  const toggled = b.features.filter((f) => sa.has(f.id) !== sb.has(f.id));
  if (toggled.length) return { kind: 'edit', name: toggled.map((f) => f.name).join(', ') };
  if (a.rollback !== b.rollback) {
    const at = b.rollback === undefined ? b.features[b.features.length - 1] : b.features[b.rollback - 1];
    return { kind: 'other', name: `↧ ${at?.name ?? '–'}` };
  }
  const moved = b.features.find((f, i) => a.features[i]?.id !== f.id);
  if (moved) {
    // the step that changed its neighbours most is the one that was dragged
    const idx = (d: FormaDocument, id: string) => d.features.findIndex((f) => f.id === id);
    const best = b.features.reduce((m, f) => (Math.abs(idx(a, f.id) - idx(b, f.id)) > Math.abs(idx(a, m.id) - idx(b, m.id)) ? f : m), moved);
    return { kind: 'edit', name: best.name };
  }
  if (a.name !== b.name) return { kind: 'edit', name: b.name };
  return { kind: 'other', name: '' };
}
