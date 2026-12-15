import {
  MIN_SIZE,
  type FormaDocument,
  type RectFeature,
  type Vec2,
  findFeature,
  normalizeRect,
  pushPullFor,
  updateFeature,
} from './model';

/** Which face of a shape the push/pull tool grabbed. `sketch` = a flat rectangle. */
export type Face = 'sketch' | 'y+' | 'y-' | 'x+' | 'x-' | 'z+' | 'z-';

export type Draft =
  | { kind: 'rect'; start: Vec2; end: Vec2 }
  | { kind: 'pushpull'; rectId: string; face: Face; delta: number };

export interface DraftContext {
  newId: (prefix: string) => string;
  rectName: string;
  pushPullName: string;
}

/** Is this face the far (movable) cap of an extrusion with the given distance? */
export function isFarCap(face: Face, distance: number): boolean {
  return (face === 'y+' && distance > 0) || (face === 'y-' && distance < 0);
}

/**
 * Applies an in-progress drag to a document. Returns the resulting document (used for both
 * live preview and commit) or null if the result would be invalid.
 */
export function applyDraft(doc: FormaDocument, draft: Draft, ctx: DraftContext): FormaDocument | null {
  if (draft.kind === 'rect') {
    const r = normalizeRect(draft.start, draft.end);
    if (r.w < MIN_SIZE || r.h < MIN_SIZE) return null;
    const rect: RectFeature = { id: ctx.newId('rect'), type: 'rect', name: ctx.rectName, ...r };
    return { ...doc, features: [...doc.features, rect] };
  }

  const rect = findFeature(doc, draft.rectId);
  if (!rect || rect.type !== 'rect') return null;
  const pp = pushPullFor(doc, rect.id);
  const { delta, face } = draft;

  if (face === 'sketch' || !pp) {
    if (pp || Math.abs(delta) < MIN_SIZE) return null;
    return {
      ...doc,
      features: [
        ...doc.features,
        { id: ctx.newId('pp'), type: 'pushpull', name: ctx.pushPullName, target: rect.id, distance: delta },
      ],
    };
  }

  switch (face) {
    case 'y+':
    case 'y-': {
      if (!isFarCap(face, pp.distance)) return null;
      const d = pp.distance + Math.sign(pp.distance) * delta;
      if (Math.abs(d) < MIN_SIZE || Math.sign(d) !== Math.sign(pp.distance)) return null;
      return updateFeature(doc, pp.id, { distance: d });
    }
    case 'x+':
      return rect.w + delta < MIN_SIZE ? null : updateFeature(doc, rect.id, { w: rect.w + delta });
    case 'x-':
      return rect.w + delta < MIN_SIZE ? null : updateFeature(doc, rect.id, { x: rect.x - delta, w: rect.w + delta });
    case 'z+':
      return rect.h + delta < MIN_SIZE ? null : updateFeature(doc, rect.id, { h: rect.h + delta });
    case 'z-':
      return rect.h + delta < MIN_SIZE ? null : updateFeature(doc, rect.id, { y: rect.y - delta, h: rect.h + delta });
  }
}

/** Replaces the mouse-defined size of a rectangle draft with typed dimensions, keeping the drag direction. */
export function rectWithTypedSize(draft: Extract<Draft, { kind: 'rect' }>, dims: number[]): Extract<Draft, { kind: 'rect' }> {
  const w = Math.abs(dims[0]);
  const h = Math.abs(dims.length > 1 ? dims[1] : dims[0]);
  const sx = draft.end.x - draft.start.x < 0 ? -1 : 1;
  const sy = draft.end.y - draft.start.y < 0 ? -1 : 1;
  return { ...draft, end: { x: draft.start.x + sx * w, y: draft.start.y + sy * h } };
}
