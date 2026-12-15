import type { FormaDocument, RectFeature } from './model';

export interface SketchShape {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
}

export interface SolidShape {
  /** id of the push/pull feature */
  id: string;
  rectId: string;
  x: number;
  z: number;
  w: number;
  d: number;
  y0: number;
  y1: number;
}

export interface RebuildError {
  featureId: string;
  code: 'missing-target' | 'duplicate-target' | 'zero-distance' | 'degenerate-rect';
}

export interface RebuildResult {
  sketches: SketchShape[];
  solids: SolidShape[];
  errors: RebuildError[];
}

/** Turns the feature history into displayable shapes. Never throws. */
export function rebuild(doc: FormaDocument): RebuildResult {
  const rects = new Map<string, RectFeature>();
  const consumed = new Set<string>();
  const res: RebuildResult = { sketches: [], solids: [], errors: [] };

  for (const f of doc.features) {
    if (f.type === 'rect') {
      if (!(f.w > 0 && f.h > 0)) {
        res.errors.push({ featureId: f.id, code: 'degenerate-rect' });
        continue;
      }
      rects.set(f.id, f);
    } else {
      const r = rects.get(f.target);
      if (!r) {
        res.errors.push({ featureId: f.id, code: 'missing-target' });
        continue;
      }
      if (consumed.has(r.id)) {
        res.errors.push({ featureId: f.id, code: 'duplicate-target' });
        continue;
      }
      if (Math.abs(f.distance) < 1e-6) {
        res.errors.push({ featureId: f.id, code: 'zero-distance' });
        continue;
      }
      consumed.add(r.id);
      res.solids.push({
        id: f.id,
        rectId: r.id,
        x: r.x,
        z: r.y,
        w: r.w,
        d: r.h,
        y0: Math.min(0, f.distance),
        y1: Math.max(0, f.distance),
      });
    }
  }
  for (const r of rects.values()) {
    if (!consumed.has(r.id)) res.sketches.push({ id: r.id, x: r.x, z: r.y, w: r.w, d: r.h });
  }
  return res;
}
