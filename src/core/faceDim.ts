import { findFeature, isSketch, type Feature, type FormaDocument } from './model';
import type { Face } from './draft';

/** The one size that belongs to the clicked face of a pulled-up body, and how to change it. */
export interface FaceDim {
  key: 'distance' | 'w' | 'h' | 'd';
  value: number;
  /** feature to change and what to write into it; the clicked side moves, the opposite one stays */
  set: (v: number) => { id: string; patch: Partial<Feature> };
}

/** Without a face (body picked in the timeline) it is the height. Null for bodies without a simple size. */
export function faceDim(doc: FormaDocument, bodyId: string, face?: Face): FaceDim | null {
  const pp = findFeature(doc, bodyId);
  if (pp?.type !== 'pushpull' || pp.frame || pp.sheet) return null;
  const sk = findFeature(doc, pp.target);
  if (!isSketch(sk)) return null;
  if (sk.type === 'rect' && !sk.face && (face === 'x+' || face === 'x-')) return { key: 'w', value: sk.w, set: (w) => ({ id: sk.id, patch: { w, ...(face === 'x-' ? { x: sk.x + sk.w - w } : {}) } }) };
  if (sk.type === 'rect' && !sk.face && (face === 'z+' || face === 'z-')) return { key: 'h', value: sk.h, set: (h) => ({ id: sk.id, patch: { h, ...(face === 'z-' ? { y: sk.y + sk.h - h } : {}) } }) };
  if (sk.type === 'circle' && face === 'side') return { key: 'd', value: 2 * sk.r, set: (d) => ({ id: sk.id, patch: { r: d / 2 } }) };
  const sign = pp.distance < 0 ? -1 : 1;
  return { key: 'distance', value: Math.abs(pp.distance), set: (v) => ({ id: pp.id, patch: { distance: sign * v } }) };
}
