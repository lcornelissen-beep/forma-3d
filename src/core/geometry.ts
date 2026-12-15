export type V3 = [number, number, number];

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/**
 * Parameter t of the point on the line `anchor + t*axis` closest to the ray `origin + s*dir`.
 * Used for dragging along an axis (push/pull). Returns null when the ray is parallel to the axis.
 */
export function closestParamOnAxis(anchor: V3, axis: V3, origin: V3, dir: V3): number | null {
  const w0 = sub(anchor, origin);
  const a = dot(axis, axis);
  const b = dot(axis, dir);
  const c = dot(dir, dir);
  const d = dot(axis, w0);
  const e = dot(dir, w0);
  const denom = a * c - b * b;
  if (Math.abs(denom) < 1e-9) return null;
  return (b * e - c * d) / denom;
}

export function snapTo(value: number, step: number): number {
  if (step <= 0) return value;
  return Math.round(value / step) * step;
}
