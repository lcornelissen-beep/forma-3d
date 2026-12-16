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
  if (a.name !== b.name) return { kind: 'edit', name: b.name };
  return { kind: 'other', name: '' };
}
