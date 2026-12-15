import type { LengthUnit } from './units';

export interface Vec2 {
  x: number;
  y: number;
}

/** Axis-aligned rectangle on the ground plane. Plan x → world X, plan y → world Z. */
export interface RectFeature {
  id: string;
  type: 'rect';
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Extrudes a rectangle along world Y. Negative distance extrudes downwards. */
export interface PushPullFeature {
  id: string;
  type: 'pushpull';
  name: string;
  target: string;
  distance: number;
}

export type Feature = RectFeature | PushPullFeature;

export interface FormaDocument {
  format: 'forma';
  version: 1;
  name: string;
  units: LengthUnit;
  features: Feature[];
}

export const MIN_SIZE = 0.001;

export function emptyDocument(name = 'Unbenannt'): FormaDocument {
  return { format: 'forma', version: 1, name, units: 'm', features: [] };
}

let counter = 0;
export function newId(prefix: string): string {
  counter++;
  const rnd = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${rnd}`;
}

export function findFeature(doc: FormaDocument, id: string): Feature | undefined {
  return doc.features.find((f) => f.id === id);
}

export function pushPullFor(doc: FormaDocument, rectId: string): PushPullFeature | undefined {
  return doc.features.find(
    (f): f is PushPullFeature => f.type === 'pushpull' && f.target === rectId,
  );
}

export function nextName(doc: FormaDocument, type: Feature['type'], label: string): string {
  const n = doc.features.filter((f) => f.type === type).length + 1;
  return `${label} ${n}`;
}

export function updateFeature(doc: FormaDocument, id: string, patch: Partial<Feature>): FormaDocument {
  return {
    ...doc,
    features: doc.features.map((f) => (f.id === id ? ({ ...f, ...patch } as Feature) : f)),
  };
}

/** Removes features and everything that depends on them. Returns the new doc and removed ids. */
export function removeFeatures(doc: FormaDocument, ids: string[]): { doc: FormaDocument; removed: string[] } {
  const removed = new Set(ids);
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of doc.features) {
      if (f.type === 'pushpull' && removed.has(f.target) && !removed.has(f.id)) {
        removed.add(f.id);
        changed = true;
      }
    }
  }
  return {
    doc: { ...doc, features: doc.features.filter((f) => !removed.has(f.id)) },
    removed: [...removed],
  };
}

export function normalizeRect(a: Vec2, b: Vec2) {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(b.x - a.x),
    h: Math.abs(b.y - a.y),
  };
}
