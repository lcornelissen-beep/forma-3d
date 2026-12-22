/** Heights of the property sheet on a phone, as a share of the screen: a glance, half, nearly all. */
export const SHEET_STOPS = [0.15, 0.36, 0.7] as const;

/** The stop a dragged sheet settles on: the nearest one, or the next in the direction of a quick flick. */
export function sheetStop(share: number, speed = 0): number {
  const nearest = SHEET_STOPS.reduce((best, s, i) => (Math.abs(s - share) < Math.abs(SHEET_STOPS[best] - share) ? i : best), 0);
  if (Math.abs(speed) < 0.4) return nearest;
  const next = speed > 0 ? SHEET_STOPS.findIndex((s) => s > share) : SHEET_STOPS.filter((s) => s < share).length - 1;
  return next < 0 ? nearest : next;
}
