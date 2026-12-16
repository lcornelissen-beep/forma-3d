/**
 * ISO 286-2 limit deviations for the common fits of holes (H) and shafts (f, g, h, k, m, p),
 * nominal sizes up to 500 mm. Values in micrometres; returned in millimetres.
 */
export const HOLE_FITS = ['H7', 'H8', 'H11'] as const;
export const SHAFT_FITS = ['h6', 'h7', 'g6', 'f7', 'k6', 'm6', 'p6'] as const;
export type Fit = (typeof HOLE_FITS)[number] | (typeof SHAFT_FITS)[number];

/** upper ends of the size ranges (mm) */
const RANGES = [3, 6, 10, 18, 30, 50, 80, 120, 180, 250, 315, 400, 500];
const IT: Record<number, number[]> = {
  6: [6, 8, 9, 11, 13, 16, 19, 22, 25, 29, 32, 36, 40],
  7: [10, 12, 15, 18, 21, 25, 30, 35, 40, 46, 52, 57, 63],
  8: [14, 18, 22, 27, 33, 39, 46, 54, 63, 72, 81, 89, 97],
  11: [60, 75, 90, 110, 130, 160, 190, 220, 250, 290, 320, 360, 400],
};
/** fundamental deviations of shafts: upper (es) for f, g, h; lower (ei) for k, m, p */
const ES: Record<string, number[]> = {
  f: [-6, -10, -13, -16, -20, -25, -30, -36, -43, -50, -56, -62, -68],
  g: [-2, -4, -5, -6, -7, -9, -10, -12, -14, -15, -17, -18, -20],
  h: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
};
const EI: Record<string, number[]> = {
  k: [0, 1, 1, 1, 2, 2, 2, 3, 3, 4, 4, 4, 5],
  m: [2, 4, 6, 7, 8, 9, 11, 13, 15, 17, 20, 21, 23],
  p: [6, 12, 15, 18, 22, 26, 32, 37, 43, 50, 56, 62, 68],
};

export function isFit(v: unknown): v is Fit {
  return typeof v === 'string' && ((HOLE_FITS as readonly string[]).includes(v) || (SHAFT_FITS as readonly string[]).includes(v));
}

/** Upper and lower deviation (mm) of a fit at a nominal size (mm); null outside 0 < d ≤ 500. */
export function fitDeviations(fit: Fit, d: number): { upper: number; lower: number } | null {
  if (!(d > 0 && d <= 500)) return null;
  const i = RANGES.findIndex((r) => d <= r);
  const letter = fit[0];
  const grade = Number(fit.slice(1));
  const it = IT[grade]?.[i];
  if (it === undefined) return null;
  const um = (v: number) => Math.round(v) / 1000;
  if (letter === 'H') return { upper: um(it), lower: 0 };
  if (ES[letter]) return { upper: um(ES[letter][i]), lower: um(ES[letter][i] - it) };
  if (EI[letter]) return { upper: um(EI[letter][i] + it), lower: um(EI[letter][i]) };
  return null;
}

/** Deviation as printed in a drawing: "+0,015" / "0" / "-0,009". */
export function deviationText(v: number, lang: 'de' | 'en'): string {
  if (Math.abs(v) < 1e-9) return '0';
  const s = (v > 0 ? '+' : '−') + Math.abs(v).toFixed(3);
  return lang === 'de' ? s.replace('.', ',') : s;
}
