import { solveSketch } from './constraints';
import { effectiveConstraints } from './sketchStatus';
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
import { dist, ellipsePoints, offsetSketch, outlineOf, signedArea } from './sketch';

const elev = (e?: number) => (e ? { elevation: e } : {});
/** sketch plane of a new sketch: a side face or a height */
const plane = (d: { elevation?: number; face?: SketchFace }) => (d.face ? { face: d.face } : elev(d.elevation));
import type { SketchFace, SketchFeature } from './model';

/** Which face of a shape the push/pull tool grabbed. `sketch` = a flat profile, `side` = curved/free side wall. */
export type Face = 'sketch' | 'y+' | 'y-' | 'x+' | 'x-' | 'z+' | 'z-' | 'side';

export type Draft =
  /** `center`: start is the middle of the rectangle (SolidWorks centre rectangle) */
  | { kind: 'rect'; start: Vec2; end: Vec2; elevation?: number; face?: SketchFace; center?: boolean }
  | {
      kind: 'polyline';
      points: Vec2[];
      /** bulge per committed segment (0 = straight) */
      bulges: number[];
      cursor: Vec2 | null;
      /** bulge of the segment from the last point to the cursor (or of the closing segment) */
      cursorBulge: number;
      closed?: boolean;
      elevation?: number;
      face?: SketchFace;
      /** draw a wall along the polyline instead of a sketch */
      wall?: { thickness: number; height: number };
      /** smooth spline through the points */
      smooth?: boolean;
      /** construction line: reference only, never a profile */
      construction?: boolean;
    }
  | { kind: 'grip'; featureId: string; index: number; pos: Vec2; origin: Vec2 }
  /** dragging a SubD cage point of a push/pull body: offset at the start + drag (x, height, plan y) */
  | { kind: 'cage'; featureId: string; vertex: number; start: [number, number, number]; delta: [number, number, number] }
  /** dragging an assembly part (copy -1 = the part itself, else that copy) in a level plane: offset at the start + drag (x, height, plan y) */
  | { kind: 'partMove'; partId: string; copy: number; start: [number, number, number]; delta: [number, number, number] }
  /**
   * Circle tool. `shape` polygon: regular polygon with a corner at `edge`; slot: straight slot from
   * `center` to `edge` (arc centres) with the given width.
   */
  | { kind: 'circle'; center: Vec2; edge: Vec2; elevation?: number; face?: SketchFace; shape?: { kind: 'polygon'; sides: number } | { kind: 'slot'; width: number } | { kind: 'ellipse'; ry: number } }
  | { kind: 'offset'; targetId: string; anchor: Vec2; normal: Vec2; distance: number; elevation?: number }
  | { kind: 'pushpull'; targetId: string; face: Face; delta: number };

export interface DraftContext {
  newId: (prefix: string) => string;
  rectName: string;
  pushPullName: string;
  splineName?: string;
  polylineName: string;
  circleName: string;
  wallName?: string;
  polygonName?: string;
  slotName?: string;
  ellipseName?: string;
  constructionName?: string;
}

/** Corners of a regular polygon around `c` with one corner at `edge`. */
export function polygonPoints(c: Vec2, edge: Vec2, sides: number): Vec2[] {
  const r = dist(c, edge);
  const a0 = Math.atan2(edge.y - c.y, edge.x - c.x);
  const n = Math.max(3, Math.min(64, Math.round(sides)));
  return Array.from({ length: n }, (_, i) => ({ x: c.x + r * Math.cos(a0 + (2 * Math.PI * i) / n), y: c.y + r * Math.sin(a0 + (2 * Math.PI * i) / n) }));
}

/** The nearest 1-2-5 value (…, 0.01, 0.02, 0.05, 0.1, …), for proportional defaults that stay round. */
export function niceRound(v: number): number {
  if (!(v > 0)) return 0;
  const e = Math.pow(10, Math.floor(Math.log10(v)));
  const m = v / e;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * e;
}

/**
 * Straight slot around the centre line a–b: two straight sides and two half circles. The bulge sign is
 * chosen so the arcs bulge outwards (the larger enclosed area).
 */
export function slotChain(a: Vec2, b: Vec2, width: number): { points: Vec2[]; bulges: number[] } | null {
  const l = dist(a, b);
  // width 0 = automatic: in proportion to the length (a third), on a round value
  if (!(width > 0)) width = niceRound(l / 3);
  if (l < MIN_SIZE || width < MIN_SIZE) return null;
  const n = { x: (-(b.y - a.y) / l) * (width / 2), y: ((b.x - a.x) / l) * (width / 2) };
  const points = [
    { x: a.x + n.x, y: a.y + n.y },
    { x: b.x + n.x, y: b.y + n.y },
    { x: b.x - n.x, y: b.y - n.y },
    { x: a.x - n.x, y: a.y - n.y },
  ];
  const area = (sign: number) => Math.abs(signedArea(outlineOf({ id: '', type: 'polyline', name: '', points, closed: true, bulges: [0, sign, 0, sign] }).points));
  const sign = area(1) > area(-1) ? 1 : -1;
  return { points, bulges: [0, sign, 0, sign] };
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
      const r = draft.center ? normalizeRect({ x: 2 * draft.start.x - draft.end.x, y: 2 * draft.start.y - draft.end.y }, draft.end) : normalizeRect(draft.start, draft.end);
      if (r.w < MIN_SIZE || r.h < MIN_SIZE) return null;
      return { ...doc, features: [...doc.features, { id: ctx.newId('rect'), type: 'rect', name: ctx.rectName, ...r, ...plane(draft) }] };
    }
    case 'polyline': {
      const points = [...draft.points];
      const bulges = [...draft.bulges];
      if (draft.cursor && dist(draft.cursor, points[points.length - 1]) >= MIN_SIZE) {
        points.push(draft.cursor);
        bulges.push(draft.cursorBulge);
      }
      if (points.length < 2) return null;
      const closed = !!draft.closed && points.length >= 3;
      if (closed) bulges.push(draft.cursor ? 0 : draft.cursorBulge);
      const hasArc = bulges.some((b) => Math.abs(b) > 1e-9);
      if (draft.wall)
        return {
          ...doc,
          features: [
            ...doc.features,
            {
              id: ctx.newId('wall'),
              type: 'wall',
              name: ctx.wallName ?? 'Wand',
              points,
              closed,
              ...(hasArc ? { bulges } : {}),
              thickness: draft.wall.thickness,
              height: draft.wall.height,
              justify: 'center',
              ...elev(draft.elevation),
            },
          ],
        };
      return {
        ...doc,
        features: [
          ...doc.features,
          draft.smooth
            ? { id: ctx.newId('poly'), type: 'polyline', name: ctx.splineName ?? ctx.polylineName, points, closed, smooth: true, ...plane(draft) }
            : { id: ctx.newId('poly'), type: 'polyline', name: draft.construction ? (ctx.constructionName ?? ctx.polylineName) : ctx.polylineName, points, closed, ...(hasArc ? { bulges } : {}), ...(draft.construction ? { construction: true } : {}), ...plane(draft) },
        ],
      };
    }
    case 'circle': {
      const r = dist(draft.center, draft.edge);
      if (r < MIN_SIZE) return null;
      if (draft.shape?.kind === 'polygon') {
        const points = polygonPoints(draft.center, draft.edge, draft.shape.sides);
        return { ...doc, features: [...doc.features, { id: ctx.newId('poly'), type: 'polyline', name: ctx.polygonName ?? ctx.polylineName, points, closed: true, ...plane(draft) }] };
      }
      if (draft.shape?.kind === 'ellipse') {
        // first radius to the clicked point (its direction turns the ellipse); second: set, or half of it
        const ry = draft.shape.ry > 0 ? draft.shape.ry : r / 2;
        const e = { cx: draft.center.x, cy: draft.center.y, rx: r, ry, rot: Math.atan2(draft.edge.y - draft.center.y, draft.edge.x - draft.center.x) };
        return { ...doc, features: [...doc.features, { id: ctx.newId('poly'), type: 'polyline', name: ctx.ellipseName ?? ctx.polylineName, points: ellipsePoints(e), closed: true, ellipse: e, ...plane(draft) }] };
      }
      if (draft.shape?.kind === 'slot') {
        const c = slotChain(draft.center, draft.edge, draft.shape.width);
        if (!c) return null;
        return { ...doc, features: [...doc.features, { id: ctx.newId('poly'), type: 'polyline', name: ctx.slotName ?? ctx.polylineName, ...c, closed: true, ...plane(draft) }] };
      }
      return {
        ...doc,
        features: [...doc.features, { id: ctx.newId('circle'), type: 'circle', name: ctx.circleName, cx: draft.center.x, cy: draft.center.y, r, ...plane(draft) }],
      };
    }
    case 'pushpull':
      return applyPushPull(doc, draft, ctx);
    case 'offset': {
      const f = findFeature(doc, draft.targetId);
      if (!isSketch(f) || Math.abs(draft.distance) < MIN_SIZE) return null;
      const o = offsetSketch(f, draft.distance);
      if (!o) return null;
      if (draft.elevation !== undefined) o.elevation = draft.elevation || undefined;
      const name = o.type === 'rect' ? ctx.rectName : o.type === 'circle' ? ctx.circleName : ctx.polylineName;
      return { ...doc, features: [...doc.features, { ...o, id: ctx.newId(o.type), name } as SketchFeature] };
    }
    case 'partMove': {
      const part = (doc.parts ?? []).find((p) => p.id === draft.partId);
      if (!part) return null;
      const move = [0, 1, 2].map((c) => Math.round((draft.start[c] + draft.delta[c]) * 1e6) / 1e6) as [number, number, number];
      const parts = (doc.parts ?? []).map((p) => {
        if (p.id !== part.id) return p;
        if (draft.copy < 0) return { ...p, move };
        return { ...p, copies: (p.copies ?? []).map((c, i) => (i === draft.copy ? { ...c, move } : c)) };
      });
      return { ...doc, parts };
    }
    case 'cage': {
      const f = findFeature(doc, draft.featureId);
      if (f?.type !== 'pushpull' || !f.subd) return null;
      const off: [number, number, number] = [0, 1, 2].map((c) => Math.round((draft.start[c] + draft.delta[c]) * 1e6) / 1e6) as [number, number, number];
      const moves = { ...(f.subd.moves ?? {}) };
      if (off.every((v) => Math.abs(v) < 1e-9)) delete moves[draft.vertex];
      else moves[draft.vertex] = off;
      return updateFeature(doc, f.id, { subd: { ...f.subd, moves: Object.keys(moves).length ? moves : undefined } });
    }
    case 'grip': {
      const f = findFeature(doc, draft.featureId);
      if (!isSketch(f)) return null;
      const moved = moveGrip(f, draft.index, draft.pos);
      return moved ? updateFeature(doc, f.id, moved) : null;
    }
  }
}

/** Draggable handles of a sketch: rectangle corners, polyline points, circle center (0) and radius (1). */
export function gripsOf(f: SketchFeature): Vec2[] {
  switch (f.type) {
    case 'rect':
      return [
        { x: f.x, y: f.y },
        { x: f.x + f.w, y: f.y },
        { x: f.x + f.w, y: f.y + f.h },
        { x: f.x, y: f.y + f.h },
      ];
    case 'polyline':
      return f.points;
    case 'circle':
      return [
        { x: f.cx, y: f.cy },
        { x: f.cx + f.r, y: f.cy },
      ];
  }
}

function moveGrip(f: SketchFeature, index: number, p: Vec2): Partial<SketchFeature> | null {
  switch (f.type) {
    case 'rect': {
      const corners = gripsOf(f);
      const r = normalizeRect(corners[(index + 2) % 4], p);
      return r.w < MIN_SIZE || r.h < MIN_SIZE ? null : r;
    }
    case 'polyline': {
      const points = f.points.map((q, i) => (i === index ? p : q));
      const n = points.length;
      const prev = points[(index - 1 + n) % n];
      const next = points[(index + 1) % n];
      if ((index > 0 || f.closed) && dist(prev, p) < MIN_SIZE) return null;
      if ((index < n - 1 || f.closed) && dist(next, p) < MIN_SIZE) return null;
      const held = effectiveConstraints(f);
      if (held.length) {
        // the dragged point stays put, the rest follows the sketch relations and placed dimensions
        const r = solveSketch(points, f.closed, held, [index], f.bulges);
        return r.ok ? { points: r.points } : null;
      }
      return { points };
    }
    case 'circle':
      if (index === 0) return { cx: p.x, cy: p.y };
      return dist({ x: f.cx, y: f.cy }, p) < MIN_SIZE ? null : { r: dist({ x: f.cx, y: f.cy }, p) };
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
  const k = draft.center ? 0.5 : 1;
  return { ...draft, end: { x: draft.start.x + sx * w * k, y: draft.start.y + sy * h * k } };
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
