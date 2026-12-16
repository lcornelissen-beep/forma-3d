import type { DrawingAxis } from '../io/drawing';
import type { FormaDocument } from './model';
import type { SolidShape } from './rebuild';

/**
 * Centerlines for technical drawings: vertical round bodies and round pockets from circle sketches,
 * and wizard holes along their axis. Moved or turned assembly parts are left out.
 */
const mm = (m: number) => Math.round(m * 1e6) / 1e3;

export function drawingAxes(doc: FormaDocument, solids: SolidShape[]): DrawingAxis[] {
  const out: DrawingAxis[] = [];
  const circle = (id: string) => {
    const f = doc.features.find((x) => x.id === id);
    return f?.type === 'circle' && !f.face ? f : null;
  };
  for (const s of solids) {
    if (s.place) continue;
    const c = s.profileType === 'circle' ? circle(s.profileId) : null;
    if (c) out.push({ center: [c.cx, (s.y0 + s.y1) / 2, c.cy], dir: 'y', r: c.r, from: s.y0, to: s.y1, note: { d: mm(2 * c.r), ...(c.fit ? { fit: c.fit } : {}) } });
    for (const cut of s.cuts) {
      const k = circle(cut.profileId);
      if (!k) continue;
      const from = Math.max(s.y0, cut.y0);
      const to = Math.min(s.y1, cut.y1);
      const through = cut.y0 <= s.y0 + 1e-9 && cut.y1 >= s.y1 - 1e-9;
      out.push({ center: [k.cx, (s.y0 + s.y1) / 2, k.cy], dir: 'y', r: k.r, from, to, note: { d: mm(2 * k.r), ...(k.fit ? { fit: k.fit } : {}), ...(through ? {} : { depth: mm(to - from) }) } });
    }
    for (const h of s.holes ?? []) {
      const n = h.normal;
      const dir = Math.abs(n.y) > 0.99 ? 'y' : Math.abs(n.x) > 0.99 ? 'x' : Math.abs(n.z) > 0.99 ? 'z' : null;
      if (!dir) continue;
      const p = h.point;
      const sign = dir === 'y' ? Math.sign(n.y) : dir === 'x' ? Math.sign(n.x) : Math.sign(n.z);
      const start = dir === 'y' ? p.y : dir === 'x' ? p.x : p.z;
      // through holes run to the far side of the body (its extent along the axis)
      const xs = s.outline.map((q) => q.x);
      const zs = s.outline.map((q) => q.y);
      const far = dir === 'y' ? (sign > 0 ? s.y0 : s.y1) : dir === 'x' ? (sign > 0 ? Math.min(...xs) : Math.max(...xs)) : sign > 0 ? Math.min(...zs) : Math.max(...zs);
      const end = h.depth ? start - sign * h.depth : far;
      const head = (h.kind === 'countersink' || h.kind === 'counterbore') && h.headDiameter ? { kind: h.kind, d: mm(h.headDiameter), ...(h.kind === 'counterbore' && h.headDepth ? { depth: mm(h.headDepth) } : {}), ...(h.kind === 'countersink' ? { angle: h.angle ?? 90 } : {}) } : undefined;
      const note = { d: mm(h.diameter), ...(h.fit ? { fit: h.fit } : {}), ...(h.depth ? { depth: mm(h.depth) } : {}), ...(h.kind === 'thread' && h.thread ? { thread: h.thread } : {}), ...(head ? { head } : {}) };
      out.push({ center: [p.x, p.y, p.z], dir, r: Math.max(h.diameter, h.headDiameter ?? 0) / 2, from: start, to: end, note });
    }
  }
  return out;
}
