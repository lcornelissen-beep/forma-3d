/**
 * One-click fixes for broken history steps: a concrete repair where the right value can be worked out
 * (largest sensible wall thickness, smaller radius, plane through the body …), otherwise "hide the step for now".
 */
import { findFeature, type Feature, type FormaDocument } from './model';
import { rebuild, type RebuildErrorCode, type SolidShape } from './rebuild';
import { niceRound } from './draft';

export interface Fix {
  /** i18n key of the button text */
  key: 'fix.upto' | 'fix.flange' | 'fix.guide' | 'fix.twist' | 'fix.thickness' | 'fix.radius' | 'fix.edges' | 'fix.split' | 'fix.count' | 'fix.height' | 'fix.hole' | 'fix.suppress';
  /** length shown in the button (m) */
  length?: number;
  count?: number;
  /** changes to the step; missing = suppress it */
  patch?: Partial<Feature>;
}

/** Round down to a 1-2-5 value so the suggestion stays below the limit. */
function niceBelow(v: number): number {
  const r = niceRound(v);
  return r > v ? niceRound(r / 2.5) || r / 2 : r;
}

function allBodies(doc: FormaDocument): SolidShape[] {
  const out: SolidShape[] = [];
  const walk = (s: SolidShape) => {
    out.push(s);
    s.booleans.forEach((b) => walk(b.tool));
  };
  rebuild(doc).solids.forEach(walk);
  return out;
}

function boxOf(doc: FormaDocument, bodyId: string) {
  const s = allBodies(doc).find((b) => b.id === bodyId);
  if (!s || s.outline.length < 2) return null;
  const xs = s.outline.map((q) => q.x);
  const zs = s.outline.map((q) => q.y);
  return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), y0: Math.min(s.y0, s.y1), y1: Math.max(s.y0, s.y1) };
}

const round = (v: number) => Math.round(v * 1e5) / 1e5;

export function fixFor(doc: FormaDocument, featureId: string, code: RebuildErrorCode | string): Fix {
  const f = findFeature(doc, featureId);
  const suppress: Fix = { key: 'fix.suppress' };
  if (!f) return suppress;
  const box = 'target' in f && typeof f.target === 'string' ? boxOf(doc, f.target) : null;
  const minDim = box ? Math.min(...[box.x1 - box.x0, box.z1 - box.z0, box.y1 - box.y0].filter((d) => d > 1e-9)) : 0;

  if (f.type === 'shell' && code === 'shell-thickness' && box) {
    const limit = Math.min((box.x1 - box.x0) / 2, (box.z1 - box.z0) / 2, box.y1 - box.y0);
    const v = niceBelow(limit * 0.4);
    if (v > 0) return { key: 'fix.thickness', length: v, patch: { thickness: v } };
  }
  if (f.type === 'fillet' && code === 'fillet-radius') {
    const v = f.radius > 0 ? Math.min(niceBelow(f.radius / 2), round(f.radius * 0.6)) : niceBelow(minDim * 0.1) || 0.001;
    if (v > 0) return { key: 'fix.radius', length: v, patch: { radius: v, ...(f.radius2 ? { radius2: Math.min(niceBelow(f.radius2 / 2), round(f.radius2 * 0.6)) } : {}) } };
  }
  if (f.type === 'fillet' && code === 'edge-lost') return { key: 'fix.edges', patch: { points: [] } };
  if (f.type === 'split' && code === 'split-plane' && box) {
    const mid = f.axis === 'x' ? (box.x0 + box.x1) / 2 : f.axis === 'y' ? (box.y0 + box.y1) / 2 : (box.z0 + box.z1) / 2;
    return { key: 'fix.split', patch: { offset: round(mid), ...(f.gap !== undefined && !(f.gap >= 0) ? { gap: 0 } : {}) } };
  }
  if (f.type === 'pattern' && code === 'pattern-count') {
    const n = Math.min(200, Math.max(2, Math.round(Number.isFinite(f.count) ? f.count : 2)));
    return { key: 'fix.count', count: n, patch: { count: n } };
  }
  if (f.type === 'dome' && code === 'dome-height' && box) {
    const v = niceRound(Math.min(box.x1 - box.x0, box.z1 - box.z0) * 0.25);
    if (v > 0) return { key: 'fix.height', length: v, patch: { height: v } };
  }
  if (f.type === 'pushpull' && code === 'zero-distance') {
    const sk = findFeature(doc, f.target);
    const pts: { x: number; y: number }[] = (sk && 'points' in sk ? sk.points : undefined) ?? (sk?.type === 'rect' ? [{ x: 0, y: 0 }, { x: sk.w, y: sk.h }] : sk?.type === 'circle' ? [{ x: 0, y: 0 }, { x: sk.r * 2, y: 0 }] : []);
    const span = pts.length ? Math.max(Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y))) : 0;
    const v = niceRound(span * 0.5) || 0.01;
    return { key: 'fix.height', length: v, patch: { distance: v } };
  }
  if (f.type === 'pushpull' && code === 'sheet-flange' && f.sheet) {
    // flanges too short for their bend get a usable length; flanges on pieces that are gone are dropped
    const sh = f.sheet;
    const sk = findFeature(doc, f.target);
    const pieces = sk && 'points' in sk && Array.isArray(sk.points) ? sk.points.length - 1 : 0;
    const min = round(sh.radius + sh.thickness + Math.max(0.005, 3 * sh.thickness));
    const flanges = (sh.flanges ?? []).filter((x) => x.piece >= 0 && x.piece < pieces).map((x) => (x.length - sh.radius - sh.thickness > 1e-6 ? x : { ...x, length: min }));
    return { key: 'fix.flange', patch: { sheet: { ...sh, flanges } } };
  }
  if (f.type === 'loft' && code === 'loft-guide') return { key: 'fix.guide', patch: { guide: undefined } };
  if (f.type === 'pushpull' && code === 'upto-target') return { key: 'fix.upto', patch: { upTo: undefined } };
  if (f.type === 'sweep' && code === 'sweep-twist') return { key: 'fix.twist', patch: { twist: undefined, scale: undefined } };
  if (f.type === 'hole' && code === 'hole-size') {
    const d = f.diameter > 0 ? f.diameter : 0.005;
    const patch: Partial<Feature> = { diameter: d };
    if (f.depth !== undefined && !(f.depth > 0)) Object.assign(patch, { depth: undefined });
    if (f.kind !== 'simple' && f.kind !== 'thread' && !((f.headDiameter ?? 0) > d)) Object.assign(patch, { headDiameter: round(d * 1.8) });
    return { key: 'fix.hole', patch };
  }
  return suppress;
}
