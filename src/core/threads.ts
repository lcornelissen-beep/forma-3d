/**
 * External threads on round faces (shafts, bolts, studs): size from the diameter, start end and
 * length from the face, and the data for drawings (ISO 6410 callout "M8").
 */
import type { ExtThread, FormaDocument } from './model';
import { toWorld } from './pmi';
import type { V3 } from './placement';
import type { SolidShape } from './rebuild';

/** Coarse metric threads (ISO 261): size → pitch in mm. */
export const METRIC_COARSE: Record<string, number> = { M3: 0.5, M4: 0.7, M5: 0.8, M6: 1, M8: 1.25, M10: 1.5, M12: 1.75, M16: 2, M20: 2.5, M24: 3, M30: 3.5 };
export const THREAD_SIZES = Object.keys(METRIC_COARSE);

export const nominalOf = (size: string) => Number(size.slice(1));

/** Thread size that fits a shaft diameter (mm): the nominal within 3 % (a shaft is turned to the major diameter). */
export function threadSizeFor(dMm: number): string | null {
  let best: string | null = null;
  let err = Infinity;
  for (const s of THREAD_SIZES) {
    const e = Math.abs(nominalOf(s) - dMm);
    if (e < err) [best, err] = [s, e];
  }
  return best && err <= Math.max(0.15, nominalOf(best) * 0.03) ? best : null;
}

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Where a thread on a round face starts: the two ends of the face along its axis; the start is the
 * end farther from `away` (the middle of the body: on a bolt that is the tip, not the head).
 */
export function threadEnds(tris: number[], cyl: { axis: V3; center: V3 }, away: V3): { start: V3; dir: V3; length: number } {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i + 2 < tris.length; i += 3) {
    const t = dot([tris[i] - cyl.center[0], tris[i + 1] - cyl.center[1], tris[i + 2] - cyl.center[2]], cyl.axis);
    lo = Math.min(lo, t);
    hi = Math.max(hi, t);
  }
  const at = (t: number): V3 => [cyl.center[0] + cyl.axis[0] * t, cyl.center[1] + cyl.axis[1] * t, cyl.center[2] + cyl.axis[2] * t];
  const a = at(lo);
  const b = at(hi);
  const dist = (p: V3) => Math.hypot(p[0] - away[0], p[1] - away[1], p[2] - away[2]);
  const fromLo = dist(a) >= dist(b);
  const dir: V3 = fromLo ? cyl.axis : [-cyl.axis[0], -cyl.axis[1], -cyl.axis[2]];
  return { start: fromLo ? a : b, dir, length: hi - lo };
}

/** Threads whose body is still there, in world coordinates (placed parts included). */
export function threadsInWorld(doc: FormaDocument, solids: SolidShape[]): { t: ExtThread; start: V3; dir: V3 }[] {
  const out: { t: ExtThread; start: V3; dir: V3 }[] = [];
  for (const t of doc.threads ?? []) {
    for (const s of solids.filter((x) => (x.copyOf ?? x.id) === t.body)) {
      const w = toWorld(s.place, t.start, t.dir);
      out.push({ t, start: w.p, dir: w.n });
    }
  }
  return out;
}

/** Valid thread from a file, or null. */
export function cleanThread(x: unknown): ExtThread | null {
  const o = x as Record<string, unknown>;
  const v3 = (a: unknown): a is V3 => Array.isArray(a) && a.length === 3 && a.every((q) => Number.isFinite(q));
  if (!o || typeof o.id !== 'string' || typeof o.body !== 'string' || typeof o.size !== 'string' || !(o.size in METRIC_COARSE)) return null;
  if (!v3(o.start) || !v3(o.dir) || !Number.isFinite(o.length) || !((o.length as number) > 0)) return null;
  if (o.modelled !== undefined && typeof o.modelled !== 'boolean') return null;
  return o as unknown as ExtThread;
}

/** Drawing axes get the thread size of external threads on unplaced bodies (callout "M8"). */
export function applyThreadNotes<T extends { center: V3; dir: 'x' | 'y' | 'z'; r: number; from: number; to: number; note?: { d: number; thread?: string } }>(doc: FormaDocument, solids: SolidShape[], axes: T[], make: (a: { center: V3; dir: 'x' | 'y' | 'z'; r: number; from: number; to: number; d: number; thread: string }) => T): T[] {
  const ids = new Set(solids.filter((s) => !s.place).map((s) => s.id));
  const out = [...axes];
  for (const t of doc.threads ?? []) {
    if (!ids.has(t.body)) continue;
    const a = t.dir.map(Math.abs);
    const k = a.indexOf(Math.max(...a));
    if (a[k] < 0.999) continue;
    const dir = (['x', 'y', 'z'] as const)[k];
    const r = nominalOf(t.size) / 2000;
    const across = [0, 1, 2].filter((i) => i !== k);
    const hit = out.findIndex((x) => x.dir === dir && Math.abs(x.r - r) < r * 0.03 + 1e-5 && across.every((i) => Math.abs(x.center[i] - t.start[i]) < 2e-4));
    if (hit >= 0) out[hit] = { ...out[hit], note: { ...(out[hit].note ?? { d: nominalOf(t.size) }), thread: t.size } };
    else {
      const end = t.start[k] + t.dir[k] * t.length;
      out.push(make({ center: t.start, dir, r, from: Math.min(t.start[k], end), to: Math.max(t.start[k], end), d: nominalOf(t.size), thread: t.size }));
    }
  }
  return out;
}
