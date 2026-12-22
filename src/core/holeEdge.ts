/**
 * Distance of a hole from the edge of the face it sits on: how much material is left, how much there
 * should be (half the nominal diameter, as in the design check) and where the hole would have to go.
 */
import type { HoleFeature, Vec2 } from './model';
import type { SolidShape } from './rebuild';
import { nominalOf, METRIC_COARSE } from './threads';

export interface HoleEdge {
  /** material left between hole (or its head) and the nearest edge, m; negative = breaks out */
  wall: number;
  /** least material that should be left, m */
  min: number;
  /** nearest place that keeps the least distance; null when the face is too small for this hole */
  fix: HoleFeature['point'] | null;
}

/** Nearest point on a closed polygon and its distance. */
export function nearestOnPolygon(p: Vec2, poly: Vec2[]): { q: Vec2; d: number } {
  let best = { q: poly[0], d: Infinity };
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy || 1e-18;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
    const q = { x: a.x + t * dx, y: a.y + t * dy };
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (d < best.d) best = { q, d };
  }
  return best;
}

function inside(p: Vec2, poly: Vec2[]): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}

/** Moves p step by step away from edges that are too close; null when there is no such place. */
function keepAway(p: Vec2, poly: Vec2[], need: number): Vec2 | null {
  let cur = { ...p };
  for (let i = 0; i < 80; i++) {
    const { q, d } = nearestOnPolygon(cur, poly);
    const isIn = inside(cur, poly);
    if (isIn && d >= need - 1e-7) return cur;
    let ux = isIn ? cur.x - q.x : q.x - cur.x;
    let uy = isIn ? cur.y - q.y : q.y - cur.y;
    const l = Math.hypot(ux, uy);
    if (l < 1e-9) {
      // exactly on the edge: go towards the middle
      ux = poly.reduce((a, v) => a + v.x, 0) / poly.length - cur.x;
      uy = poly.reduce((a, v) => a + v.y, 0) / poly.length - cur.y;
    }
    const n = Math.hypot(ux, uy) || 1;
    cur = { x: q.x + (ux / n) * (need + 1e-7), y: q.y + (uy / n) * (need + 1e-7) };
  }
  return null;
}

const isBox = (o: Vec2[]) => o.length === 4 && o.every((a, i) => Math.abs(a.x - o[(i + 1) % 4].x) < 1e-9 || Math.abs(a.y - o[(i + 1) % 4].y) < 1e-9);

/** Null when the face is not one of the simple cases (top or bottom of a body, side of a box). */
export function holeEdge(hole: HoleFeature, body: SolidShape | undefined): HoleEdge | null {
  if (!body || body.place || body.outline.length < 3) return null;
  const { point: p, normal: n } = hole;
  const xs = body.outline.map((q) => q.x);
  const zs = body.outline.map((q) => q.y);
  const side = (min: number, max: number): Vec2[] => [{ x: min, y: body.y0 }, { x: max, y: body.y0 }, { x: max, y: body.y1 }, { x: min, y: body.y1 }];
  let poly: Vec2[];
  let c: Vec2;
  let back: (v: Vec2) => HoleFeature['point'];
  if (Math.abs(n.y) > 0.99) {
    poly = body.outline;
    c = { x: p.x, y: p.z };
    back = (v) => ({ x: v.x, y: p.y, z: v.y });
  } else if (isBox(body.outline) && Math.abs(n.x) > 0.99) {
    poly = side(Math.min(...zs), Math.max(...zs));
    c = { x: p.z, y: p.y };
    back = (v) => ({ x: p.x, y: v.y, z: v.x });
  } else if (isBox(body.outline) && Math.abs(n.z) > 0.99) {
    poly = side(Math.min(...xs), Math.max(...xs));
    c = { x: p.x, y: p.y };
    back = (v) => ({ x: v.x, y: v.y, z: p.z });
  } else return null;
  const nominal = hole.thread && METRIC_COARSE[hole.thread] ? nominalOf(hole.thread) / 1000 : hole.diameter;
  const r = (hole.headDiameter ?? (hole.kind === 'thread' ? nominal : hole.diameter)) / 2;
  const min = nominal / 2;
  const d = nearestOnPolygon(c, poly).d * (inside(c, poly) ? 1 : -1);
  const wall = d - r;
  if (wall >= min - 1e-6) return { wall, min, fix: null };
  // a tenth of a millimetre is fine enough for the suggested place
  const need = Math.ceil((r + min) * 1e4 - 1e-6) / 1e4;
  const to = keepAway(c, poly, need);
  return { wall, min, fix: to ? back({ x: Math.round(to.x * 1e6) / 1e6, y: Math.round(to.y * 1e6) / 1e6 }) : null };
}
