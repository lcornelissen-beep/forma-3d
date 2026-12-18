/**
 * Tolerances on the 3D model (PMI / model-based definition, ISO 16792): fits (ISO 286) on round
 * faces, geometric tolerances (ISO 1101) and datums (ISO 5459) on faces, surface texture Ra.
 * Each note sits on a picked face of a body; its point and normal are kept in the body's own
 * coordinates, so the note moves with an assembly part. The drawing takes the notes over.
 */
import { fitDeviations, deviationText, HOLE_FITS, SHAFT_FITS, type Fit } from './fits';
import { GDT_SYMS, type FormaDocument, type GdtSym, type SheetDim } from './model';
import { applyToPoint, placementMatrix, type Placement, type V3 } from './placement';
import type { SolidShape } from './rebuild';

interface PmiBase {
  id: string;
  /** body id (feature id of the body, without instance suffix) */
  body: string;
  /** point on the face and its outward normal, in the body's own coordinates (m) */
  p: V3;
  n: V3;
}

/** Round face: nominal diameter (mm), axis direction and axis point (body coordinates). */
export interface PmiCylinder {
  d: number;
  axis: V3;
  c: V3;
  /** a bore (normals point to the axis) or a shaft */
  hole: boolean;
}

export type PmiNote =
  | (PmiBase & { kind: 'fit'; fit: Fit; cyl: PmiCylinder })
  | (PmiBase & { kind: 'gdt'; sym: GdtSym; value: number; datum?: string; cyl?: PmiCylinder })
  | (PmiBase & { kind: 'datum'; letter: string })
  | (PmiBase & { kind: 'surface'; ra: number });

export type PmiKind = PmiNote['kind'];
export const PMI_RA = [0.2, 0.4, 0.8, 1.6, 3.2, 6.3, 12.5, 25];
export const GDT_CHARS: Record<GdtSym, string> = { flatness: '⏥', straightness: '—', circularity: '○', cylindricity: '⌭', parallelism: '∥', perpendicularity: '⊥', position: '⌖', concentricity: '◎', runout: '↗' };
/** tolerances that need a datum (orientation, location, run-out) */
export const GDT_NEEDS_DATUM: GdtSym[] = ['parallelism', 'perpendicularity', 'position', 'concentricity', 'runout'];
/** tolerances that only make sense on round faces */
export const GDT_ROUND: GdtSym[] = ['circularity', 'cylindricity', 'concentricity', 'runout'];

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/**
 * Detects a cylindrical face from its triangles (x, y, z per corner): the axis is the direction all
 * normals are square to, the circle is fitted in the plane across it. Null for flat or free faces.
 */
export function cylinderOf(tris: number[]): { radius: number; axis: V3; center: V3; hole: boolean } | null {
  const normals: V3[] = [];
  const pts: V3[] = [];
  for (let i = 0; i + 8 < tris.length; i += 9) {
    const a: V3 = [tris[i], tris[i + 1], tris[i + 2]];
    const b: V3 = [tris[i + 3], tris[i + 4], tris[i + 5]];
    const c: V3 = [tris[i + 6], tris[i + 7], tris[i + 8]];
    const n = cross(sub(b, a), sub(c, a));
    if (len(n) < 1e-16) continue;
    normals.push(unit(n));
    pts.push(a, b, c);
  }
  if (normals.length < 4) return null;
  // axis: smallest eigenvector of Σ n·nᵀ (power iteration on (tr·I − M))
  const M = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (const n of normals) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) M[r * 3 + c] += n[r] * n[c];
  const tr = M[0] + M[4] + M[8];
  let v: V3 = [0.31, 0.57, 0.76];
  for (let k = 0; k < 60; k++) {
    const w: V3 = [0, 1, 2].map((r) => tr * v[r] - (M[r * 3] * v[0] + M[r * 3 + 1] * v[1] + M[r * 3 + 2] * v[2])) as V3;
    v = unit(w);
  }
  const axis = v;
  // all normals square to the axis, and they must turn (not one flat face)
  if (normals.some((n) => Math.abs(dot(n, axis)) > 0.05)) return null;
  const spread = len(normals.reduce<V3>((s, n) => [s[0] + n[0], s[1] + n[1], s[2] + n[2]], [0, 0, 0])) / normals.length;
  if (spread > 0.995) return null;
  // circle fit (Kåsa) in the plane across the axis
  const e1 = unit(Math.abs(axis[0]) < 0.9 ? cross(axis, [1, 0, 0]) : cross(axis, [0, 1, 0]));
  const e2 = cross(axis, e1);
  const q = pts.map((p) => [dot(p, e1), dot(p, e2)] as const);
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0, sz = 0;
  for (const [x, y] of q) {
    const z = x * x + y * y;
    sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; sxz += x * z; syz += y * z; sz += z;
  }
  const n = q.length;
  // solve [sxx sxy sx; sxy syy sy; sx sy n]·[A B C] = [sxz syz sz]; centre (A/2, B/2), r² = C + cx² + cy²
  const A = [[sxx, sxy, sx, sxz], [sxy, syy, sy, syz], [sx, sy, n, sz]];
  for (let i = 0; i < 3; i++) {
    let p = i;
    for (let r = i + 1; r < 3; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]];
    if (Math.abs(A[i][i]) < 1e-30) return null;
    for (let r = 0; r < 3; r++) {
      if (r === i) continue;
      const f = A[r][i] / A[i][i];
      for (let c = i; c < 4; c++) A[r][c] -= f * A[i][c];
    }
  }
  const [a, b, c] = [A[0][3] / A[0][0], A[1][3] / A[1][1], A[2][3] / A[2][2]];
  const cx = a / 2;
  const cy = b / 2;
  const r = Math.sqrt(c + cx * cx + cy * cy);
  if (!(r > 1e-6)) return null;
  const worst = Math.max(...q.map(([x, y]) => Math.abs(Math.hypot(x - cx, y - cy) - r)));
  if (worst > Math.max(2e-5, r * 0.02)) return null;
  const mean = pts.reduce<V3>((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length, s[2] + p[2] / pts.length], [0, 0, 0]);
  const along = dot(mean, axis);
  const center: V3 = [0, 1, 2].map((i) => e1[i] * cx + e2[i] * cy + axis[i] * along) as V3;
  // bore: the face normals point towards the axis
  let toAxis = 0;
  for (let i = 0; i < normals.length; i++) {
    const p = pts[i * 3];
    const radial = sub(p, center);
    const rad = sub(radial, [axis[0] * dot(radial, axis), axis[1] * dot(radial, axis), axis[2] * dot(radial, axis)]);
    toAxis += dot(normals[i], rad) < 0 ? 1 : -1;
  }
  return { radius: r, axis, center, hole: toAxis > 0 };
}

/** Rigid inverse of a column-major placement matrix. */
function invert(m: number[]): number[] {
  // R^T and −R^T·t
  // r = R row-major (R[i][j] = m[j·4 + i])
  const r = [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]];
  const t = [m[12], m[13], m[14]];
  const it = [0, 1, 2].map((i) => -(r[i] * t[0] + r[3 + i] * t[1] + r[6 + i] * t[2]));
  // column-major Rᵀ: column j holds row j of R
  return [r[0], r[1], r[2], 0, r[3], r[4], r[5], 0, r[6], r[7], r[8], 0, it[0], it[1], it[2], 1];
}

const turnVec = (m: number[], v: V3): V3 => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2], m[1] * v[0] + m[5] * v[1] + m[9] * v[2], m[2] * v[0] + m[6] * v[1] + m[10] * v[2]];

/** World point and direction → body coordinates (undoes the part placement). */
export function toBody(place: Placement | undefined, p: V3, n: V3): { p: V3; n: V3 } {
  if (!place) return { p, n };
  const inv = invert(placementMatrix(place));
  return { p: applyToPoint(inv, ...p), n: turnVec(inv, n) };
}

/** Body coordinates → world (applies the part placement). */
export function toWorld(place: Placement | undefined, p: V3, n: V3): { p: V3; n: V3 } {
  if (!place) return { p, n };
  const m = placementMatrix(place);
  return { p: applyToPoint(m, ...p), n: turnVec(m, n) };
}

const num = (v: number, lang: 'de' | 'en', d = 3) => {
  const s = String(Math.round(v * 10 ** d) / 10 ** d);
  return lang === 'de' ? s.replace('.', ',') : s;
};

/** Nominal diameter (mm) rounded to what a designer would write (0.01 mm). */
export function nominal(radiusM: number): number {
  return Math.round(radiusM * 2000 * 100) / 100;
}

/** Fits offered for a face: hole fits for bores, shaft fits for shafts. */
export function fitsFor(hole: boolean): Fit[] {
  return hole ? [...HOLE_FITS] : [...SHAFT_FITS];
}

/** Text of a note as it is shown in the model: "⌀20 H7 (+0,021/0)", "⏥ 0,05", "⊥ 0,02 | A", "A", "Ra 0,8". */
export function pmiText(n: PmiNote, lang: 'de' | 'en'): string {
  switch (n.kind) {
    case 'fit': {
      const dev = fitDeviations(n.fit, n.cyl.d);
      return `⌀${num(n.cyl.d, lang, 2)} ${n.fit}${dev ? ` (${deviationText(dev.upper, lang)}/${deviationText(dev.lower, lang)})` : ''}`;
    }
    case 'gdt':
      return `${GDT_CHARS[n.sym]} ${n.sym === 'position' || n.sym === 'concentricity' ? '⌀' : ''}${num(n.value, lang)}${n.datum ? ` | ${n.datum}` : ''}`;
    case 'datum':
      return n.letter;
    case 'surface':
      return `Ra ${num(n.ra, lang, 2)}`;
  }
}

/** Datum letters in use, in order. */
export function datumLetters(doc: FormaDocument): string[] {
  return (doc.pmi ?? []).filter((n): n is Extract<PmiNote, { kind: 'datum' }> => n.kind === 'datum').map((n) => n.letter);
}

/** Next free datum letter (A, B, C …; I, O, Q are skipped as in ISO 5459 practice). */
export function nextDatum(doc: FormaDocument): string {
  const used = new Set(datumLetters(doc));
  for (const l of 'ABCDEFGHJKLMNPRSTUVWXYZ') if (!used.has(l)) return l;
  return 'Z';
}

/** Notes whose body still exists, with their world point and normal (placed parts included). */
export function pmiInWorld(doc: FormaDocument, solids: SolidShape[]): { note: PmiNote; p: V3; n: V3 }[] {
  const byId = new Map(solids.filter((s) => !s.copyOf).map((s) => [s.id, s]));
  return (doc.pmi ?? []).flatMap((note) => {
    const s = byId.get(note.body);
    if (!s) return [];
    const w = toWorld(s.place, note.p, note.n);
    return [{ note, ...w }];
  });
}

/** Valid note from a file, or null. */
export function cleanPmi(x: unknown): PmiNote | null {
  const o = x as Record<string, unknown>;
  const v3 = (a: unknown): a is V3 => Array.isArray(a) && a.length === 3 && a.every((q) => Number.isFinite(q));
  if (!o || typeof o.id !== 'string' || typeof o.body !== 'string' || !v3(o.p) || !v3(o.n)) return null;
  const cyl = (c: unknown): c is PmiCylinder => {
    const k = c as Record<string, unknown>;
    return !!k && Number.isFinite(k.d) && (k.d as number) > 0 && v3(k.axis) && v3(k.c) && typeof k.hole === 'boolean';
  };
  switch (o.kind) {
    case 'fit':
      return typeof o.fit === 'string' && ([...HOLE_FITS, ...SHAFT_FITS] as string[]).includes(o.fit) && cyl(o.cyl) ? (o as unknown as PmiNote) : null;
    case 'gdt':
      return GDT_SYMS.includes(o.sym as GdtSym) && Number.isFinite(o.value) && (o.value as number) > 0 && (o.datum === undefined || typeof o.datum === 'string') && (o.cyl === undefined || cyl(o.cyl)) ? (o as unknown as PmiNote) : null;
    case 'datum':
      return typeof o.letter === 'string' && /^[A-Z]{1,2}$/.test(o.letter) ? (o as unknown as PmiNote) : null;
    case 'surface':
      return Number.isFinite(o.ra) && (o.ra as number) > 0 ? (o as unknown as PmiNote) : null;
  }
  return null;
}

/** Principal direction of a vector, if it lies along x, y or z. */
function principal(v: V3): 'x' | 'y' | 'z' | null {
  const a = v.map(Math.abs);
  const i = a.indexOf(Math.max(...a));
  return a[i] > 0.999 ? (['x', 'y', 'z'] as const)[i] : null;
}

/**
 * Fits of round faces for the drawing: an axis the drawing already knows (hole, round body) gets the
 * fit; other principal axes (bores of revolved or imported bodies) are added with their diameter.
 */
export function applyPmiFits<T extends { center: V3; dir: 'x' | 'y' | 'z'; r: number; from: number; to: number; note?: { d: number; fit?: Fit } }>(doc: FormaDocument, solids: SolidShape[], axes: T[], make: (a: { center: V3; dir: 'x' | 'y' | 'z'; r: number; from: number; to: number; d: number; fit: Fit }) => T): T[] {
  const ids = new Set(solids.filter((s) => !s.place).map((s) => s.id));
  const out = [...axes];
  for (const n of doc.pmi ?? []) {
    if (n.kind !== 'fit' || !ids.has(n.body)) continue;
    const dir = principal(n.cyl.axis);
    if (!dir) continue;
    const k = dir === 'x' ? 0 : dir === 'y' ? 1 : 2;
    const across = [0, 1, 2].filter((i) => i !== k);
    const r = n.cyl.d / 2000;
    const hit = out.findIndex((a) => a.dir === dir && Math.abs(a.r - r) < 2e-5 && across.every((i) => Math.abs(a.center[i] - n.cyl.c[i]) < 2e-4));
    if (hit >= 0) {
      const a = out[hit];
      out[hit] = { ...a, note: { ...(a.note ?? { d: n.cyl.d }), fit: n.fit } };
    } else {
      // extent along the axis from the face's point: a short stub around it is enough for the callout
      const s = solids.find((x) => x.id === n.body);
      const lo = s ? (k === 1 ? s.y0 : n.cyl.c[k] - r) : n.cyl.c[k] - r;
      const hi = s ? (k === 1 ? s.y1 : n.cyl.c[k] + r) : n.cyl.c[k] + r;
      out.push(make({ center: n.cyl.c, dir, r, from: lo, to: hi, d: n.cyl.d, fit: n.fit }));
    }
  }
  return out;
}

/** A note placed on a drawing view (view mm, like SheetNote), for tolerance frames, datums and surfaces. */
export type PmiSheetNote =
  | { kind: 'gdt'; view: SheetDim['view']; p: [number, number]; sym: GdtSym; value: number; datum?: string; out?: [number, number]; stack?: number }
  | { kind: 'datum'; view: SheetDim['view']; p: [number, number]; letter: string; out?: [number, number] }
  | { kind: 'surface'; view: SheetDim['view']; p: [number, number]; ra: number };

/**
 * Notes of unplaced bodies projected into the three views: a flat face goes on the view where it
 * shows as an edge, a round face on a view where its axis shows as a line.
 */
export function pmiSheetNotes(doc: FormaDocument, solids: SolidShape[]): PmiSheetNote[] {
  const ids = new Set(solids.filter((s) => !s.place).map((s) => s.id));
  const proj = {
    front: (p: V3): [number, number] => [p[0] * 1000, -p[1] * 1000],
    top: (p: V3): [number, number] => [p[0] * 1000, p[2] * 1000],
    left: (p: V3): [number, number] => [p[2] * 1000, -p[1] * 1000],
  };
  const out: PmiSheetNote[] = [];
  for (const n of doc.pmi ?? []) {
    if (n.kind === 'fit' || !ids.has(n.body)) continue;
    const cyl = n.kind === 'gdt' ? n.cyl : undefined;
    // the direction the view must look across: a flat face's normal, or a round face's axis
    const d = cyl ? principal(cyl.axis) : principal(n.n);
    const view: SheetDim['view'] = cyl ? (d === 'z' ? 'top' : 'front') : d === 'z' ? 'top' : d === 'x' || d === 'y' ? 'front' : 'front';
    // a round face: the frame points at its outline, on the side of the picked point
    const p = proj[view](n.p);
    // the face's outward direction on paper (view mm, y down); none when it points at the viewer
    const q = proj[view]([n.p[0] + n.n[0], n.p[1] + n.n[1], n.p[2] + n.n[2]]);
    const dx = (q[0] - p[0]) / 1000;
    const dy = (q[1] - p[1]) / 1000;
    const l = Math.hypot(dx, dy);
    const dirOut: [number, number] | undefined = l > 0.5 ? [Math.round((dx / l) * 1e6) / 1e6 || 0, Math.round((dy / l) * 1e6) / 1e6 || 0] : undefined;
    if (n.kind === 'gdt') {
      const stack = out.filter((o) => o.kind === 'gdt' && o.view === view && Math.hypot(o.p[0] - p[0], o.p[1] - p[1]) < 1e-3).length;
      out.push({ kind: 'gdt', view, p, sym: n.sym, value: n.value, ...(n.datum ? { datum: n.datum } : {}), ...(dirOut ? { out: dirOut } : {}), ...(stack ? { stack } : {}) });
    } else if (n.kind === 'datum') out.push({ kind: 'datum', view, p, letter: n.letter, ...(dirOut ? { out: dirOut } : {}) });
    else out.push({ kind: 'surface', view, p, ra: n.ra });
  }
  return out;
}

/**
 * Where a note sits on a picked face (world coordinates): flat faces at their centre with their
 * normal; round faces on the surface (topmost point of the face) with the radial direction; other
 * faces at the corner closest to their centre.
 */
export function faceAnchor(face: { tris?: number[]; center?: V3; normal?: V3 }): { p: V3; n: V3; cyl: { radius: number; axis: V3; center: V3; hole: boolean } | null } | null {
  const tris = face.tris ?? [];
  if (face.normal && face.center) return { p: face.center, n: face.normal, cyl: null };
  if (tris.length < 9) return null;
  const cyl = cylinderOf(tris);
  if (cyl) {
    let best: V3 = [tris[0], tris[1], tris[2]];
    for (let i = 0; i + 2 < tris.length; i += 3) if (tris[i + 1] > best[1] + 1e-9) best = [tris[i], tris[i + 1], tris[i + 2]];
    const rel = sub(best, cyl.center);
    const radial = unit(sub(rel, [cyl.axis[0] * dot(rel, cyl.axis), cyl.axis[1] * dot(rel, cyl.axis), cyl.axis[2] * dot(rel, cyl.axis)]));
    const n: V3 = cyl.hole ? [-radial[0], -radial[1], -radial[2]] : radial;
    return { p: best, n, cyl };
  }
  const c = face.center ?? [tris[0], tris[1], tris[2]];
  let k = 0;
  let dmin = Infinity;
  for (let i = 0; i + 8 < tris.length; i += 9) {
    const m: V3 = [(tris[i] + tris[i + 3] + tris[i + 6]) / 3, (tris[i + 1] + tris[i + 4] + tris[i + 7]) / 3, (tris[i + 2] + tris[i + 5] + tris[i + 8]) / 3];
    const d = len(sub(m, c));
    if (d < dmin) [dmin, k] = [d, i];
  }
  const a: V3 = [tris[k], tris[k + 1], tris[k + 2]];
  const n = unit(cross(sub([tris[k + 3], tris[k + 4], tris[k + 5]], a), sub([tris[k + 6], tris[k + 7], tris[k + 8]], a)));
  return { p: [(tris[k] + tris[k + 3] + tris[k + 6]) / 3, (tris[k + 1] + tris[k + 4] + tris[k + 7]) / 3, (tris[k + 2] + tris[k + 5] + tris[k + 8]) / 3], n, cyl: null };
}
