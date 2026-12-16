/**
 * Placement of assembly parts: move by (x, y, z) and turn by (x, y, z) degrees around the part's
 * own centre. World coordinates as in the viewport (y up, z = plan y). Rotation order like
 * three.js Euler 'XYZ': first about z, then y, then x.
 */
export type V3 = [number, number, number];

export interface Placement {
  move: V3;
  turn: V3;
  /** centre of the part before it was moved (pivot of the rotation) */
  center: V3;
}

export function isPlaced(move?: V3, turn?: V3): boolean {
  return [...(move ?? []), ...(turn ?? [])].some((v) => Math.abs(v) > 1e-12);
}

/** Column-major 4×4 matrix (like THREE.Matrix4.elements) for T(center + move) · R · T(−center). */
export function placementMatrix(p: Placement): number[] {
  const [ax, ay, az] = p.turn.map((d) => (d * Math.PI) / 180);
  const [a, b] = [Math.cos(ax), Math.sin(ax)];
  const [c, d] = [Math.cos(ay), Math.sin(ay)];
  const [e, f] = [Math.cos(az), Math.sin(az)];
  // three.js Euler XYZ → rotation matrix (row-major)
  const r = [
    [c * e, -c * f, d],
    [a * f + b * e * d, a * e - b * f * d, -b * c],
    [b * f - a * e * d, b * e + a * f * d, a * c],
  ];
  const t = [0, 1, 2].map((i) => p.center[i] + p.move[i] - (r[i][0] * p.center[0] + r[i][1] * p.center[1] + r[i][2] * p.center[2]));
  return [r[0][0], r[1][0], r[2][0], 0, r[0][1], r[1][1], r[2][1], 0, r[0][2], r[1][2], r[2][2], 0, t[0], t[1], t[2], 1];
}

export function applyToPoint(m: number[], x: number, y: number, z: number): V3 {
  return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
}

/** Moves a triangle mesh (positions and normals as flat xyz arrays) in place. */
export function placeMesh(m: number[], positions: Float32Array, normals?: Float32Array, edges?: Float32Array) {
  for (const arr of [positions, edges]) {
    if (!arr) continue;
    for (let i = 0; i < arr.length; i += 3) {
      const q = applyToPoint(m, arr[i], arr[i + 1], arr[i + 2]);
      arr[i] = q[0];
      arr[i + 1] = q[1];
      arr[i + 2] = q[2];
    }
  }
  if (normals)
    for (let i = 0; i < normals.length; i += 3) {
      const x = normals[i];
      const y = normals[i + 1];
      const z = normals[i + 2];
      normals[i] = m[0] * x + m[4] * y + m[8] * z;
      normals[i + 1] = m[1] * x + m[5] * y + m[9] * z;
      normals[i + 2] = m[2] * x + m[6] * y + m[10] * z;
    }
}
