/** Binary STL from triangle meshes in viewport coordinates (meters, Y up) → millimeters, Z up. */
export interface TriMesh {
  positions: ArrayLike<number>;
  indices: ArrayLike<number>;
}

export function meshesToStl(meshes: TriMesh[]): ArrayBuffer {
  const count = meshes.reduce((n, m) => n + Math.floor(m.indices.length / 3), 0);
  const buf = new ArrayBuffer(84 + count * 50);
  const dv = new DataView(buf);
  const header = 'FORMA binary STL (mm)';
  for (let i = 0; i < header.length; i++) dv.setUint8(i, header.charCodeAt(i));
  dv.setUint32(80, count, true);
  let o = 84;
  // three (x, y, z) → CAD (x, −z, y), meters → millimeters
  const P = (m: TriMesh, i: number): [number, number, number] => [m.positions[i * 3] * 1000, -m.positions[i * 3 + 2] * 1000, m.positions[i * 3 + 1] * 1000];
  for (const m of meshes) {
    for (let t = 0; t + 2 < m.indices.length; t += 3) {
      const a = P(m, m.indices[t]);
      const b = P(m, m.indices[t + 1]);
      const c = P(m, m.indices[t + 2]);
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const l = Math.hypot(n[0], n[1], n[2]) || 1;
      for (const x of [n[0] / l, n[1] / l, n[2] / l, ...a, ...b, ...c]) {
        dv.setFloat32(o, x, true);
        o += 4;
      }
      dv.setUint16(o, 0, true);
      o += 2;
    }
  }
  return buf;
}

/** Enclosed volume (m³ when given mm: divide by 1e9) of a binary STL, for checks. */
export function stlVolume(buf: ArrayBuffer): number {
  const dv = new DataView(buf);
  const count = dv.getUint32(80, true);
  let vol = 0;
  for (let i = 0; i < count; i++) {
    const o = 84 + i * 50 + 12;
    const f = (k: number) => dv.getFloat32(o + k * 4, true);
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(f);
    vol += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
  }
  return vol;
}

/**
 * Reads a binary or ASCII STL (millimetres, Z up) into a welded triangle mesh in viewport coordinates
 * (metres, Y up): CAD (x, y, z) → (x, z, −y). Equal corners are merged so the mesh can be sewn into a solid.
 */
export function parseStl(bytes: Uint8Array): { positions: number[]; indices: number[] } {
  const raw: number[] = [];
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const binary = bytes.byteLength >= 84 && (84 + dv.getUint32(80, true) * 50 === bytes.byteLength || !new TextDecoder().decode(bytes.subarray(0, 5)).startsWith('solid'));
  if (binary) {
    const n = dv.getUint32(80, true);
    for (let t = 0; t < n; t++) {
      const o = 84 + t * 50 + 12;
      for (let k = 0; k < 9; k++) raw.push(dv.getFloat32(o + k * 4, true));
    }
  } else {
    const text = new TextDecoder().decode(bytes);
    const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
    for (let m = re.exec(text); m; m = re.exec(text)) raw.push(+m[1], +m[2], +m[3]);
  }
  const positions: number[] = [];
  const indices: number[] = [];
  const seen = new Map<string, number>();
  for (let i = 0; i + 2 < raw.length; i += 3) {
    const [x, y, z] = [raw[i], raw[i + 1], raw[i + 2]];
    const key = `${Math.round(x * 1e4)}|${Math.round(y * 1e4)}|${Math.round(z * 1e4)}`;
    let idx = seen.get(key);
    if (idx === undefined) {
      idx = positions.length / 3;
      seen.set(key, idx);
      positions.push(x / 1000, z / 1000, -y / 1000);
    }
    indices.push(idx);
  }
  // drop triangles that collapsed when welding
  const clean: number[] = [];
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const [a, b, c] = [indices[t], indices[t + 1], indices[t + 2]];
    if (a !== b && b !== c && a !== c) clean.push(a, b, c);
  }
  return { positions, indices: clean };
}
