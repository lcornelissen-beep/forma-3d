import {
  MIN_SIZE,
  type FormaDocument,
  type Vec2,
  findFeature,
  isSketch,
  normalizeRect,
  pushPullFor,
  updateFeature,
} from './model';
import { dist } from './sketch';

/** Which face of a shape the push/pull tool grabbed. `sketch` = a flat profile, `side` = curved/free side wall. */
export type Face = 'sketch' | 'y+' | 'y-' | 'x+' | 'x-' | 'z+' | 'z-' | 'side';

export type Draft =
  | { kind: 'rect'; start: Vec2; end: Vec2 }
  | { kind: 'polyline'; points: Vec2[]; cursor: Vec2 | null; closed?: boolean }
  | { kind: 'circle'; center: Vec2; edge: Vec2 }
  | { kind: 'pushpull'; targetId: string; face: Face; delta: number };

export interface DraftContext {
  newId: (prefix: string) => string;
  rectName: string;
  pushPullName: string;
  polylineName: string;
  circleName: string;
}

/** Is this face the far (movable) cap of an extrusion with the given distance? */
export function isFarCap(face: Face, distance: number): boolean {
  return (face === 'y+' && distance > 0) || (face === 'y-' && distance < 0);
}

/**
 * Applies an in-progress interaction to a document. Returns the resulting document (used for both
 * live preview and commit) or null if the result would be invalid.
 */
export function applyDraft(doc: FormaDocument, draft: Draft, ctx: DraftContext): FormaDocument | null {
  switch (draft.kind) {
    case 'rect': {
      const r = normalizeRect(draft.start, draft.end);
      if (r.w < MIN_SIZE || r.h < MIN_SIZE) return null;
      return { ...doc, features: [...doc.features, { id: ctx.newId('rect'), type: 'rect', name: ctx.rectName, ...r }] };
    }
    case 'polyline': {
      const points = draft.cursor ? [...draft.points, draft.cursor] : [...draft.points];
      const clean = points.filter((p, i) => i === 0 || dist(p, points[i - 1]) >= MIN_SIZE);
      const closed = !!draft.closed && clean.length >= 3;
      if (clean.length < 2) return null;
      return {
        ...doc,
        features: [...doc.features, { id: ctx.newId('poly'), type: 'polyline', name: ctx.polylineName, points: clean, closed }],
      };
    }
    case 'circle': {
      const r = dist(draft.center, draft.edge);
      if (r < MIN_SIZE) return null;
      return {
        ...doc,
        features: [...doc.features, { id: ctx.newId('circle'), type: 'circle', name: ctx.circleName, cx: draft.center.x, cy: draft.center.y, r }],
      };
    }
    case 'pushpull':
      return applyPushPull(doc, draft, ctx);
  }
}

function applyPushPull(doc: FormaDocument, draft: Extract<Draft, { kind: 'pushpull' }>, ctx: DraftContext): FormaDocument | null {
  const target = findFeature(doc, draft.targetId);
  if (!isSketch(target)) return null;
  if (target.type === 'polyline' && !target.closed) return null;
  const pp = pushPullFor(doc, target.id);
  const { delta, face } = draft;

  if (face === 'sketch' || !pp) {
    if (pp || Math.abs(delta) < MIN_SIZE) return null;
    return {
      ...doc,
      features: [...doc.features, { id: ctx.newId('pp'), type: 'pushpull', name: ctx.pushPullName, target: target.id, distance: delta }],
    };
  }

  if (face === 'y+' || face === 'y-') {
    if (!isFarCap(face, pp.distance)) return null;
    const d = pp.distance + Math.sign(pp.distance) * delta;
    if (Math.abs(d) < MIN_SIZE || Math.sign(d) !== Math.sign(pp.distance)) return null;
    return updateFeature(doc, pp.id, { distance: d });
  }

  if (face === 'side') {
    // Curved/free side walls: circles grow their radius, polylines are not supported yet.
    if (target.type !== 'circle' || target.r + delta < MIN_SIZE) return null;
    return updateFeature(doc, target.id, { r: target.r + delta });
  }

  if (target.type !== 'rect') return null;
  const r = target;
  switch (face) {
    case 'x+':
      return r.w + delta < MIN_SIZE ? null : updateFeature(doc, r.id, { w: r.w + delta });
    case 'x-':
      return r.w + delta < MIN_SIZE ? null : updateFeature(doc, r.id, { x: r.x - delta, w: r.w + delta });
    case 'z+':
      return r.h + delta < MIN_SIZE ? null : updateFeature(doc, r.id, { h: r.h + delta });
    case 'z-':
      return r.h + delta < MIN_SIZE ? null : updateFeature(doc, r.id, { y: r.y - delta, h: r.h + delta });
  }
  return null;
}

/** Replaces the mouse-defined size of a rectangle draft with typed dimensions, keeping the drag direction. */
export function rectWithTypedSize(draft: Extract<Draft, { kind: 'rect' }>, dims: number[]): Extract<Draft, { kind: 'rect' }> {
  const w = Math.abs(dims[0]);
  const h = Math.abs(dims.length > 1 ? dims[1] : dims[0]);
  const sx = draft.end.x - draft.start.x < 0 ? -1 : 1;
  const sy = draft.end.y - draft.start.y < 0 ? -1 : 1;
  return { ...draft, end: { x: draft.start.x + sx * w, y: draft.start.y + sy * h } };
}

/** Point at `length` from `from`, in the direction of `toward` (or +X if toward is on top of from). */
export function pointAtDistance(from: Vec2, toward: Vec2 | null, length: number): Vec2 {
  let dx = toward ? toward.x - from.x : 1;
  let dy = toward ? toward.y - from.y : 0;
  const l = Math.hypot(dx, dy);
  if (l < 1e-9) {
    dx = 1;
    dy = 0;
  } else {
    dx /= l;
    dy /= l;
  }
  return { x: from.x + dx * length, y: from.y + dy * length };
}
