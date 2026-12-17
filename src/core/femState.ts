import type { FormaDocument } from './model';

/**
 * Last FEM result for the viewport: the body's display mesh (world) with displacement and von Mises per
 * vertex. Valid only for the document it was computed on (any later change hides it).
 */
export interface FemView {
  doc: FormaDocument;
  body: string;
  positions: Float32Array;
  indices: Uint32Array;
  vertDisp: Float32Array;
  vertVm: Float32Array;
  maxVm: number;
  maxDisp: number;
  /** size of the body (bounding-box diagonal) for the exaggeration */
  size: number;
  /** natural frequencies: the mode shapes per vertex (largest displacement 1); vertDisp is the shown one */
  kind?: 'static' | 'modes';
  shapes?: Float32Array[];
}

let view: FemView | null = null;

export function femView(doc: FormaDocument): FemView | null {
  return view && view.doc === doc ? view : null;
}

export function setFemView(v: FemView | null) {
  view = v;
}

/** Colour scale blue → cyan → green → yellow → red for t in 0…1 (sRGB 0…1). */
export function femColor(t: number): [number, number, number] {
  const x = Math.max(0, Math.min(1, t));
  const stops: [number, number, number][] = [
    [0.16, 0.32, 0.86],
    [0.05, 0.7, 0.85],
    [0.22, 0.72, 0.29],
    [0.96, 0.8, 0.1],
    [0.86, 0.14, 0.12],
  ];
  const f = x * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(f));
  const u = f - i;
  return [0, 1, 2].map((k) => stops[i][k] + (stops[i + 1][k] - stops[i][k]) * u) as [number, number, number];
}

/** Exaggeration so the largest displacement shows as 6 % of the body size (a mode shape: 10 %). */
export function deformScale(v: FemView): number {
  return v.maxDisp > 0 ? (v.size * (v.kind === 'modes' ? 0.1 : 0.06)) / v.maxDisp : 0;
}

/** Shows mode i of a natural-frequency result: its shape as displacement, its amplitude as colour. */
export function showMode(v: FemView, i: number) {
  const sh = v.shapes?.[i];
  if (!sh) return;
  const n = sh.length / 3;
  const amp = new Float32Array(n);
  let mx = 0;
  for (let k = 0; k < n; k++) mx = Math.max(mx, (amp[k] = Math.hypot(sh[k * 3], sh[k * 3 + 1], sh[k * 3 + 2])));
  v.vertDisp = sh;
  v.vertVm = amp;
  v.maxVm = Math.max(mx, 1e-9);
  v.maxDisp = Math.max(mx, 1e-9);
}
