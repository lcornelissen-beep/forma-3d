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

type M3 = number[][];
const mul = (a: M3, b: M3): M3 => a.map((row) => [0, 1, 2].map((j) => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j]));
const apply3 = (m: M3, v: V3): V3 => [0, 1, 2].map((i) => m[i][0] * v[0] + m[i][1] * v[1] + m[i][2] * v[2]) as V3;
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v: V3): V3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** Rotation matrix (row-major) of three.js Euler 'XYZ' in degrees. */
export function eulerMatrix(turn: V3): M3 {
  const [ax, ay, az] = turn.map((d) => (d * Math.PI) / 180);
  const [a, b, c, d, e, f] = [Math.cos(ax), Math.sin(ax), Math.cos(ay), Math.sin(ay), Math.cos(az), Math.sin(az)];
  return [
    [c * e, -c * f, d],
    [a * f + b * e * d, a * e - b * f * d, -b * c],
    [b * f - a * e * d, b * e + a * f * d, a * c],
  ];
}

/** Euler 'XYZ' angles in degrees of a rotation matrix (as three.js setFromRotationMatrix). */
export function matrixEuler(m: M3): V3 {
  const y = Math.asin(Math.max(-1, Math.min(1, m[0][2])));
  const [x, z] = Math.abs(m[0][2]) < 0.9999999 ? [Math.atan2(-m[1][2], m[2][2]), Math.atan2(-m[0][1], m[0][0])] : [Math.atan2(m[2][1], m[1][1]), 0];
  const deg = (r: number) => {
    let v = Math.round(((r * 180) / Math.PI) * 1e6) / 1e6;
    if (Math.abs(v - Math.round(v)) < 1e-4) v = Math.round(v);
    return v === -180 ? 180 : v === 0 ? 0 : v;
  };
  return [deg(x), deg(y), deg(z)];
}

/** Shortest rotation that turns unit vector u into unit vector v (Rodrigues). */
function rotationBetween(u: V3, v: V3): M3 {
  const c = dot(u, v);
  if (c > 1 - 1e-9) return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  let k: V3;
  if (c < -1 + 1e-9) {
    // opposite: half turn about an axis across u (vertical if u is horizontal)
    k = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    k = unit([k[0] - dot(k, u) * u[0], k[1] - dot(k, u) * u[1], k[2] - dot(k, u) * u[2]]);
  } else k = unit([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
  const s = Math.sqrt(Math.max(0, 1 - c * c));
  const t = 1 - c;
  const [x, y, z] = k;
  return [
    [t * x * x + c, t * x * y - s * z, t * x * z + s * y],
    [t * x * y + s * z, t * y * y + c, t * y * z - s * x],
    [t * x * z - s * y, t * y * z + s * x, t * z * z + c],
  ];
}

/**
 * Face-to-face contact (like a SolidWorks "coincident" mate on two planar faces): turns the part so
 * that its face (point pA, outward normal nA, both as currently placed) faces the target face
 * (pB, nB) and moves it along nB until the faces touch. Sideways position stays free.
 */
export function mateFlush(p: Placement, pA: V3, nA: V3, pB: V3, nB: V3): { move: V3; turn: V3 } {
  const b = unit(nB);
  const q = rotationBetween(unit(nA), [-b[0], -b[1], -b[2]]);
  const turn = matrixEuler(mul(q, eulerMatrix(p.turn)));
  // the part turns about its placed centre
  const pivot: V3 = [p.center[0] + p.move[0], p.center[1] + p.move[1], p.center[2] + p.move[2]];
  const r = apply3(q, [pA[0] - pivot[0], pA[1] - pivot[1], pA[2] - pivot[2]]);
  const a2: V3 = [pivot[0] + r[0], pivot[1] + r[1], pivot[2] + r[2]];
  const d = dot([pB[0] - a2[0], pB[1] - a2[1], pB[2] - a2[2]], b);
  const move = p.move.map((m, i) => Math.round((m + d * b[i]) * 1e9) / 1e9) as V3;
  return { move, turn };
}

/** Rotation matrix (row-major) about unit axis k by `ang` radians (Rodrigues). */
function axisRotation(k: V3, ang: number): M3 {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const t = 1 - c;
  const [x, y, z] = k;
  return [
    [t * x * x + c, t * x * y - s * z, t * x * z + s * y],
    [t * x * y + s * z, t * y * y + c, t * y * z - s * x],
    [t * x * z - s * y, t * y * z + s * x, t * z * z + c],
  ];
}

/** Angle in degrees between two faces with outward normals nA and nB: 0° = lying against each other, 90° = square, 180° = side by side. */
export function faceAngle(nA: V3, nB: V3): number {
  const c = Math.max(-1, Math.min(1, dot(unit(nA), unit(nB))));
  return Math.round((180 - (Math.acos(c) * 180) / Math.PI) * 1e6) / 1e6;
}

/**
 * Angle mate (like SolidWorks' "angle" on two planar faces): turns the part about the axis across
 * both face normals until the faces stand at `deg` degrees (0° = face to face, see faceAngle). The
 * picked point pA of the moving face stays where it is, so a hinge or a contact is kept.
 */
export function mateAngle(p: Placement, pA: V3, nA: V3, nB: V3, deg: number): { move: V3; turn: V3 } {
  const a = unit(nA);
  const b = unit(nB);
  let k: V3 = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  if (Math.hypot(...k) < 1e-9) {
    // parallel faces: turn about an axis across them (vertical if they are upright)
    const g: V3 = Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    k = [g[0] - dot(g, a) * a[0], g[1] - dot(g, a) * a[1], g[2] - dot(g, a) * a[2]];
  }
  k = unit(k);
  const now = Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
  const want = Math.PI - (deg * Math.PI) / 180;
  const q = axisRotation(k, now - want);
  const turn = matrixEuler(mul(q, eulerMatrix(p.turn)));
  const pivot: V3 = [p.center[0] + p.move[0], p.center[1] + p.move[1], p.center[2] + p.move[2]];
  const r = apply3(q, [pA[0] - pivot[0], pA[1] - pivot[1], pA[2] - pivot[2]]);
  const move = p.move.map((m, i) => Math.round((m + pA[i] - (pivot[i] + r[i])) * 1e9) / 1e9) as V3;
  return { move, turn };
}
