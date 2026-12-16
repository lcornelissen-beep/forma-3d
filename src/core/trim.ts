import { findFeature, isSketch, elevationOf, sameFace, type FormaDocument, type PolylineFeature, type Vec2 } from './model';
import { outlineOf } from './sketch';

/**
 * Trim (like AutoCAD TRIM / SolidWorks "Power Trim"): clicking a straight segment of a line chain removes
 * the piece between the nearest crossings with other sketch lines (or the whole segment if nothing crosses it).
 */

function segIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2): number | null {
  const r = { x: b.x - a.x, y: b.y - a.y };
  const s = { x: d.x - c.x, y: d.y - c.y };
  const den = r.x * s.y - r.y * s.x;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c.x - a.x) * s.y - (c.y - a.y) * s.x) / den;
  const u = ((c.x - a.x) * r.y - (c.y - a.y) * r.x) / den;
  return t > 1e-9 && t < 1 - 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 ? t : null;
}

const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** Segment of the chain nearest to p (index and parameter), straight segments only. */
export function nearestSegment(f: PolylineFeature, p: Vec2): { seg: number; t: number; d: number } | null {
  const n = f.points.length;
  const segs = f.closed ? n : n - 1;
  let best: { seg: number; t: number; d: number } | null = null;
  for (let i = 0; i < segs; i++) {
    if (Math.abs(f.bulges?.[i] ?? 0) > 1e-9) continue;
    const a = f.points[i];
    const b = f.points[(i + 1) % n];
    const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
    if (l2 < 1e-18) continue;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2));
    const q = lerp(a, b, t);
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (!best || d < best.d) best = { seg: i, t, d };
  }
  return best;
}

/** Trims the polyline `id` at the clicked point. Returns the new document, or null when nothing can be trimmed. */
export function trimAt(doc: FormaDocument, id: string, p: Vec2, newId: () => string, secondName: string): FormaDocument | null {
  const f = findFeature(doc, id);
  if (f?.type !== 'polyline' || f.smooth) return null;
  // profiles of bodies are not trimmed (the body would lose its closed outline)
  if (doc.features.some((x) => 'target' in x && x.target === id)) return null;
  const hit = nearestSegment(f, p);
  if (!hit) return null;
  const n = f.points.length;
  const a = f.points[hit.seg];
  const b = f.points[(hit.seg + 1) % n];
  const e = elevationOf(f);
  // crossings with every other line on the same height (other sketches and the chain's own other segments)
  const ts: number[] = [];
  for (const g of doc.features) {
    if (!isSketch(g) || !sameFace(g.face, f.face) || (!f.face && Math.abs(elevationOf(g) - e) > 1e-6)) continue;
    const o = outlineOf(g);
    const m = o.points.length;
    const segs = o.closed ? m : m - 1;
    for (let j = 0; j < segs; j++) {
      if (g.id === f.id && j === hit.seg) continue;
      const t = segIntersect(a, b, o.points[j], o.points[(j + 1) % m]);
      if (t !== null) ts.push(t);
    }
  }
  const ta = Math.max(0, ...ts.filter((t) => t < hit.t));
  const tb = Math.min(1, ...ts.filter((t) => t > hit.t));
  const pa = lerp(a, b, ta);
  const pb = lerp(a, b, tb);
  const base = { type: 'polyline' as const, closed: false, ...(f.elevation ? { elevation: f.elevation } : {}), ...(f.face ? { face: f.face } : {}), ...(f.layer ? { layer: f.layer } : {}) };
  const bul = (from: number, to: number) => (f.bulges ? f.bulges.slice(from, to) : undefined);
  let parts: { points: Vec2[]; bulges?: number[] }[];
  if (f.closed) {
    // one open chain from the end of the removed piece around to its start
    const pts: Vec2[] = [];
    const bulges: number[] = [];
    if (tb < 1) {
      pts.push(pb);
      bulges.push(0);
    }
    for (let k = 1; k <= n; k++) {
      const i = (hit.seg + k) % n;
      pts.push(f.points[i]);
      bulges.push(k < n ? (f.bulges?.[i] ?? 0) : 0);
    }
    if (ta > 0) pts.push(pa);
    parts = [{ points: pts, bulges: f.bulges ? bulges.slice(0, pts.length - 1) : undefined }];
  } else {
    const first = [...f.points.slice(0, hit.seg + 1), ...(ta > 0 ? [pa] : [])];
    const second = [...(tb < 1 ? [pb] : []), ...f.points.slice(hit.seg + 1)];
    parts = [
      { points: first, bulges: bul(0, hit.seg) },
      { points: second, bulges: bul(hit.seg + 1, n - 1) },
    ];
  }
  parts = parts
    .map((q) => ({ points: q.points.filter((pt, i, arr) => i === 0 || Math.hypot(pt.x - arr[i - 1].x, pt.y - arr[i - 1].y) > 1e-9), bulges: q.bulges }))
    .filter((q) => q.points.length >= 2);
  const clean = (q: { points: Vec2[]; bulges?: number[] }) => (q.bulges && q.bulges.some((x) => Math.abs(x) > 1e-12) ? { bulges: q.bulges.slice(0, q.points.length - 1) } : {});
  const others = doc.features.filter((x) => x.id !== f.id);
  const idx = doc.features.findIndex((x) => x.id === f.id);
  const created: PolylineFeature[] = parts.map((q, i) => ({ ...base, id: i === 0 ? f.id : newId(), name: i === 0 ? f.name : secondName, points: q.points, ...clean(q) }));
  others.splice(idx, 0, ...created);
  return { ...doc, features: others };
}
