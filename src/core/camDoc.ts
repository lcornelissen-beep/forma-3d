import { camPaths, type CamOp, type CamResult } from './cam';
import { elevationOf, isSketch, type FormaDocument } from './model';
import { outlineOf } from './sketch';

export interface CamEntry {
  op: CamOp;
  res: CamResult;
  /** world height of the sketch = top of the stock */
  elevation: number;
  missing?: boolean;
}

const cache = new WeakMap<FormaDocument, CamEntry[]>();

/** Toolpaths of every milling operation of the document (cached per document). */
export function camResults(doc: FormaDocument): CamEntry[] {
  const hit = cache.get(doc);
  if (hit) return hit;
  const out: CamEntry[] = (doc.cam ?? []).map((op) => {
    const f = doc.features.find((x) => x.id === op.target);
    if (!f || !isSketch(f) || f.face) return { op, res: { paths: [], cutLength: 0, plungeLength: 0, minutes: 0, error: 'empty' }, elevation: 0, missing: true };
    const { points, closed } = outlineOf(f);
    return { op, res: camPaths(op, points, closed), elevation: elevationOf(f) };
  });
  cache.set(doc, out);
  return out;
}
