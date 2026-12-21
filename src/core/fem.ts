/**
 * Linear static FEM on a voxel grid (like quick-check simulation tools): the body is filled with equal
 * cubes, each an 8-node brick with incompatible (bending) modes after Wilson–Taylor, so slender parts
 * bend correctly with few cubes across. The global matrix is stored as 3 × 3 node blocks; conjugate
 * gradients with block-Jacobi preconditioning solve it. Units: metres, newtons, pascals.
 */

import { materialById, splitMaterial } from './materials';

export interface FemMaterial {
  /** Young's modulus (Pa) */
  E: number;
  nu: number;
  /** yield / design strength (Pa) for the safety factor */
  yield: number;
  /** kg/m³ (modes) */
  density: number;
}

/** Mechanical values per material id of the library (typical, for a first check). */
export const FEM_MATERIALS: Record<string, FemMaterial> = {
  steel: { E: 210e9, nu: 0.3, yield: 235e6, density: 7850 },
  aluminium: { E: 70e9, nu: 0.33, yield: 160e6, density: 2700 },
  oak: { E: 11e9, nu: 0.3, yield: 40e6, density: 700 },
  walnut: { E: 10e9, nu: 0.3, yield: 35e6, density: 650 },
  concrete: { E: 30e9, nu: 0.2, yield: 2.5e6, density: 2400 },
  stone: { E: 40e9, nu: 0.25, yield: 5e6, density: 2600 },
  glass: { E: 70e9, nu: 0.22, yield: 30e6, density: 2500 },
  black: { E: 2.3e9, nu: 0.35, yield: 40e6, density: 1050 },
  brick: { E: 5e9, nu: 0.2, yield: 1e6, density: 1800 },
};

export function femMaterial(id: string | undefined): { id: string; m: FemMaterial } {
  // a surface finish ("s355+ral5010") does not change the mechanics
  const base = splitMaterial(id).base;
  if (base && FEM_MATERIALS[base]) return { id: base, m: FEM_MATERIALS[base] };
  const def = materialById(base);
  if (def?.E && def.yield && def.density) return { id: def.id, m: { E: def.E, nu: def.nu ?? 0.3, yield: def.yield, density: def.density } };
  return { id: 'steel', m: FEM_MATERIALS.steel };
}

// node order of the brick: (−,−,−) (+,−,−) (+,+,−) (−,+,−) (−,−,+) (+,−,+) (+,+,+) (−,+,+) in (x, y, z)
const SIGNS = [
  [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
  [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
];

/** Elasticity matrix (Voigt: xx, yy, zz, xy, yz, zx with engineering shear). */
function elasticity(E: number, nu: number): number[][] {
  const l = (E * nu) / ((1 + nu) * (1 - 2 * nu));
  const m = E / (2 * (1 + nu));
  return [
    [l + 2 * m, l, l, 0, 0, 0],
    [l, l + 2 * m, l, 0, 0, 0],
    [l, l, l + 2 * m, 0, 0, 0],
    [0, 0, 0, m, 0, 0],
    [0, 0, 0, 0, m, 0],
    [0, 0, 0, 0, 0, m],
  ];
}

/** Strain-displacement rows for one function with gradient g (3 columns: ux, uy, uz). */
function bCols(g: number[]): number[][] {
  const [a, b, c] = g;
  return [
    [a, 0, 0],
    [0, b, 0],
    [0, 0, c],
    [b, a, 0],
    [0, c, b],
    [c, 0, a],
  ];
}

/** Solves A·X = B in place for a small dense system (A n×n, B n×m), Gauss with pivoting. */
function solveDense(A: number[][], B: number[][]): number[][] {
  const n = A.length;
  const a = A.map((r) => r.slice());
  const b = B.map((r) => r.slice());
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r;
    [a[i], a[p]] = [a[p], a[i]];
    [b[i], b[p]] = [b[p], b[i]];
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const f = a[r][i] / a[i][i];
      if (f === 0) continue;
      for (let c = i; c < n; c++) a[r][c] -= f * a[i][c];
      for (let c = 0; c < b[r].length; c++) b[r][c] -= f * b[i][c];
    }
  }
  return b.map((r, i) => r.map((v) => v / a[i][i]));
}

/**
 * Stiffness of a unit cube (h = 1, E = 1) with incompatible modes, condensed to the 24 node dofs.
 * A cube of side h and modulus E has E·h times this matrix.
 */
export function brickStiffness(nu: number, hx = 1, hy = 1, hz = 1): Float64Array {
  return brickMatrices(nu, hx, hy, hz).K;
}

/** Brick stiffness (E = 1) and X = Kaa⁻¹·Kau (9 × 24): the incompatible-mode amplitudes are −X·u. */
export function brickMatrices(nu: number, hx = 1, hy = 1, hz = 1): { K: Float64Array; X: Float64Array } {
  const D = elasticity(1, nu);
  const g = 1 / Math.sqrt(3);
  const kuu = Array.from({ length: 24 }, () => new Array(24).fill(0));
  const kua = Array.from({ length: 24 }, () => new Array(9).fill(0));
  const kaa = Array.from({ length: 9 }, () => new Array(9).fill(0));
  // d/dx = (2/hx) d/dξ …, det J = hx·hy·hz/8, 8 Gauss points of weight 1
  const detJ = (hx * hy * hz) / 8;
  for (const xi of [-g, g])
    for (const eta of [-g, g])
      for (const zeta of [-g, g]) {
        const Bu: number[][] = Array.from({ length: 6 }, () => []);
        for (const [sx, sy, sz] of SIGNS) {
          const grad = [
            (2 * sx * (1 + eta * sy) * (1 + zeta * sz)) / 8 / hx,
            (2 * sy * (1 + xi * sx) * (1 + zeta * sz)) / 8 / hy,
            (2 * sz * (1 + xi * sx) * (1 + eta * sy)) / 8 / hz,
          ];
          const cols = bCols(grad);
          for (let r = 0; r < 6; r++) Bu[r].push(...cols[r]);
        }
        // incompatible modes 1 − ξ², 1 − η², 1 − ζ², each for ux, uy, uz
        const Ba: number[][] = Array.from({ length: 6 }, () => []);
        for (const grad of [[(-4 * xi) / hx, 0, 0], [0, (-4 * eta) / hy, 0], [0, 0, (-4 * zeta) / hz]]) {
          const cols = bCols(grad);
          for (let r = 0; r < 6; r++) Ba[r].push(...cols[r]);
        }
        const DBu = D.map((row) => Bu[0].map((_, c) => row.reduce((s, v, k) => s + v * Bu[k][c], 0)));
        const DBa = D.map((row) => Ba[0].map((_, c) => row.reduce((s, v, k) => s + v * Ba[k][c], 0)));
        for (let i = 0; i < 24; i++) {
          for (let j = 0; j < 24; j++) {
            let s = 0;
            for (let k = 0; k < 6; k++) s += Bu[k][i] * DBu[k][j];
            kuu[i][j] += s * detJ;
          }
          for (let j = 0; j < 9; j++) {
            let s = 0;
            for (let k = 0; k < 6; k++) s += Bu[k][i] * DBa[k][j];
            kua[i][j] += s * detJ;
          }
        }
        for (let i = 0; i < 9; i++)
          for (let j = 0; j < 9; j++) {
            let s = 0;
            for (let k = 0; k < 6; k++) s += Ba[k][i] * DBa[k][j];
            kaa[i][j] += s * detJ;
          }
      }
  // K = Kuu − Kua · Kaa⁻¹ · Kau
  const X = solveDense(kaa, kua[0].map((_, c) => kua.map((r) => r[c])));
  const K = new Float64Array(576);
  for (let i = 0; i < 24; i++)
    for (let j = 0; j < 24; j++) {
      let s = 0;
      for (let k = 0; k < 9; k++) s += kua[i][k] * X[k][j];
      K[i * 24 + j] = kuu[i][j] - s;
    }
  const Xf = new Float64Array(9 * 24);
  for (let k = 0; k < 9; k++) for (let j = 0; j < 24; j++) Xf[k * 24 + j] = X[k][j];
  return { K, X: Xf };
}

/** Strain rows at a point (ξ, η, ζ) of the brick: compatible part (6 × 24) and incompatible part (6 × 9). */
function strainAt(xi: number, eta: number, zeta: number, hx: number, hy: number, hz: number): { Bu: Float64Array; Ba: Float64Array } {
  const Bu = new Float64Array(6 * 24);
  const Ba = new Float64Array(6 * 9);
  SIGNS.forEach(([sx, sy, sz], n) => {
    const cols = bCols([(2 * sx * (1 + eta * sy) * (1 + zeta * sz)) / 8 / hx, (2 * sy * (1 + xi * sx) * (1 + zeta * sz)) / 8 / hy, (2 * sz * (1 + xi * sx) * (1 + eta * sy)) / 8 / hz]);
    for (let r = 0; r < 6; r++) for (let c = 0; c < 3; c++) Bu[r * 24 + n * 3 + c] = cols[r][c];
  });
  [[(-4 * xi) / hx, 0, 0], [0, (-4 * eta) / hy, 0], [0, 0, (-4 * zeta) / hz]].forEach((g, m) => {
    const cols = bCols(g);
    for (let r = 0; r < 6; r++) for (let c = 0; c < 3; c++) Ba[r * 9 + m * 3 + c] = cols[r][c];
  });
  return { Bu, Ba };
}

/** Voxel grid: origin of node (0, 0, 0), brick size h (x, y, z), cells nx × ny × nz, filled flags per cell. */
export interface VoxelGrid {
  origin: [number, number, number];
  h: [number, number, number];
  nx: number;
  ny: number;
  nz: number;
  /** 1 = cell is inside the body; index i + nx·(j + ny·k) */
  cells: Uint8Array;
}

/**
 * Fills a grid with the cells whose centre lies inside the closed triangle mesh (ray parity along x).
 * `target` is the wanted number of filled cells; the cube size follows from the body volume.
 */
export function voxelize(tris: ArrayLike<number>, target = 12000, minAcross = 0): VoxelGrid {
  const n = tris.length / 9;
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  let vol = 0;
  for (let t = 0; t < n; t++) {
    const o = t * 9;
    for (let v = 0; v < 3; v++)
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], tris[o + v * 3 + k]);
        hi[k] = Math.max(hi[k], tris[o + v * 3 + k]);
      }
    // signed volume (divergence theorem)
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) => tris[o + k]);
    vol += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
  }
  vol = Math.abs(vol) || (hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2]);
  let h0 = Math.cbrt(vol / target);
  if (minAcross > 0) h0 = Math.min(h0, minAcross);
  // the grid fits the bounding box exactly: nearly cubic bricks, a whole number of them per side
  const nx = Math.max(1, Math.round((hi[0] - lo[0]) / h0));
  const ny = Math.max(1, Math.round((hi[1] - lo[1]) / h0));
  const nz = Math.max(1, Math.round((hi[2] - lo[2]) / h0));
  const hv: [number, number, number] = [(hi[0] - lo[0]) / nx || h0, (hi[1] - lo[1]) / ny || h0, (hi[2] - lo[2]) / nz || h0];
  const cells = new Uint8Array(nx * ny * nz);
  // triangles binned by the (j, k) rows their y-z box touches
  const bins: number[][] = Array.from({ length: ny * nz }, () => []);
  for (let t = 0; t < n; t++) {
    const o = t * 9;
    const ys = [tris[o + 1], tris[o + 4], tris[o + 7]];
    const zs = [tris[o + 2], tris[o + 5], tris[o + 8]];
    const j0 = Math.max(0, Math.floor((Math.min(...ys) - lo[1]) / hv[1] - 0.5));
    const j1 = Math.min(ny - 1, Math.ceil((Math.max(...ys) - lo[1]) / hv[1] - 0.5));
    const k0 = Math.max(0, Math.floor((Math.min(...zs) - lo[2]) / hv[2] - 0.5));
    const k1 = Math.min(nz - 1, Math.ceil((Math.max(...zs) - lo[2]) / hv[2] - 0.5));
    for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) bins[j + ny * k].push(t);
  }
  const hits: number[] = [];
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++) {
      // ray through the cell centres, nudged off edges
      const y = lo[1] + (j + 0.5) * hv[1] + hv[1] * 1.234e-5;
      const z = lo[2] + (k + 0.5) * hv[2] + hv[2] * 2.345e-5;
      hits.length = 0;
      for (const t of bins[j + ny * k]) {
        const o = t * 9;
        const x = rayX(tris, o, y, z);
        if (x !== null) hits.push(x);
      }
      if (hits.length < 2) continue;
      hits.sort((a, b) => a - b);
      for (let i = 0; i + 1 < hits.length; i += 2) {
        const a = Math.ceil((hits[i] - lo[0]) / hv[0] - 0.5);
        const b = Math.floor((hits[i + 1] - lo[0]) / hv[0] - 0.5);
        for (let c = Math.max(0, a); c <= Math.min(nx - 1, b); c++) cells[c + nx * (j + ny * k)] = 1;
      }
    }
  return { origin: [lo[0], lo[1], lo[2]], h: hv, nx, ny, nz, cells };
}

/** x where the line (·, y, z) crosses the triangle, or null. */
function rayX(tr: ArrayLike<number>, o: number, y: number, z: number): number | null {
  const ay = tr[o + 1], az = tr[o + 2];
  const by = tr[o + 4], bz = tr[o + 5];
  const cy = tr[o + 7], cz = tr[o + 8];
  const d = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
  if (Math.abs(d) < 1e-30) return null;
  const u = ((y - ay) * (cz - az) - (z - az) * (cy - ay)) / d;
  const v = ((by - ay) * (z - az) - (bz - az) * (y - ay)) / d;
  if (u < 0 || v < 0 || u + v > 1) return null;
  return tr[o] + u * (tr[o + 3] - tr[o]) + v * (tr[o + 6] - tr[o]);
}

/** A face picked on the body: its triangles (world, 9 numbers each). */
export interface FemFace {
  tris: number[];
}

export interface FemLoad extends FemFace {
  /** total force (N) */
  force: [number, number, number];
}

export interface FemInput {
  grid: VoxelGrid;
  material: FemMaterial;
  fixtures: FemFace[];
  loads: FemLoad[];
  /** stop after this many CG iterations */
  maxIter?: number;
  tol?: number;
  onProgress?: (fraction: number) => void;
}

export interface FemResult {
  /** active node positions (world) and displacements (3 per node) */
  nodes: Float64Array;
  disp: Float64Array;
  /** von Mises per node (averaged over its cubes) and per cube */
  vmNode: Float64Array;
  vmCell: Float64Array;
  /** node index per grid point (−1 = not in the body), grid point i + (nx+1)·(j + (ny+1)·k) */
  nodeAt: Int32Array;
  maxDisp: number;
  maxVm: number;
  safety: number;
  iterations: number;
  converged: boolean;
  /** number of fixed and loaded nodes, cubes */
  fixedNodes: number;
  loadedNodes: number;
  cellCount: number;
  /** sum of reactions (N) at the fixtures: equals minus the applied load when converged */
  reaction: [number, number, number];
}

/** Squared distance from point p to triangle (a, b, c). */
function distTri2(p: number[], t: ArrayLike<number>, o: number): number {
  const a = [t[o], t[o + 1], t[o + 2]];
  const b = [t[o + 3], t[o + 4], t[o + 5]];
  const c = [t[o + 6], t[o + 7], t[o + 8]];
  const sub = (u: number[], v: number[]) => [u[0] - v[0], u[1] - v[1], u[2] - v[2]];
  const dot = (u: number[], v: number[]) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  // Ericson, closest point on triangle
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a);
  const d1 = dot(ab, ap), d2 = dot(ac, ap);
  let q: number[];
  if (d1 <= 0 && d2 <= 0) q = a;
  else {
    const bp = sub(p, b);
    const d3 = dot(ab, bp), d4 = dot(ac, bp);
    if (d3 >= 0 && d4 <= d3) q = b;
    else {
      const vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) {
        const v = d1 / (d1 - d3);
        q = [a[0] + v * ab[0], a[1] + v * ab[1], a[2] + v * ab[2]];
      } else {
        const cp = sub(p, c);
        const d5 = dot(ab, cp), d6 = dot(ac, cp);
        if (d6 >= 0 && d5 <= d6) q = c;
        else {
          const vb = d5 * d2 - d1 * d6;
          if (vb <= 0 && d2 >= 0 && d6 <= 0) {
            const w = d2 / (d2 - d6);
            q = [a[0] + w * ac[0], a[1] + w * ac[1], a[2] + w * ac[2]];
          } else {
            const va = d3 * d6 - d5 * d4;
            if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
              const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
              q = [b[0] + w * (c[0] - b[0]), b[1] + w * (c[1] - b[1]), b[2] + w * (c[2] - b[2])];
            } else {
              const den = 1 / (va + vb + vc);
              const v = vb * den, w = vc * den;
              q = [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w];
            }
          }
        }
      }
    }
  }
  const d = sub(p, q);
  return dot(d, d);
}

/** Boundary nodes (on the outside of the filled cubes) within `tol` of the face. */
function nodesNear(face: FemFace, nodes: Float64Array, boundary: Uint8Array, tol: number): number[] {
  const out: number[] = [];
  const t = face.tris;
  const nt = t.length / 9;
  // the face's box, grown by the tolerance, rules out most nodes quickly
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < t.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3], t[i]);
    hi[i % 3] = Math.max(hi[i % 3], t[i]);
  }
  const t2 = tol * tol;
  const p = [0, 0, 0];
  for (let n = 0; n < boundary.length; n++) {
    if (!boundary[n]) continue;
    p[0] = nodes[n * 3];
    p[1] = nodes[n * 3 + 1];
    p[2] = nodes[n * 3 + 2];
    if (p[0] < lo[0] - tol || p[0] > hi[0] + tol || p[1] < lo[1] - tol || p[1] > hi[1] + tol || p[2] < lo[2] - tol || p[2] > hi[2] + tol) continue;
    for (let k = 0; k < nt; k++)
      if (distTri2(p, t, k * 9) <= t2) {
        out.push(n);
        break;
      }
  }
  return out;
}

/** Assembled stiffness (3 × 3 node blocks) with the supports, and a preconditioned CG solver for it. */
function buildSystem(grid: VoxelGrid, material: FemMaterial, fixtures: FemFace[]) {
  const { nx, ny, nz, h, cells, origin } = grid;
  const NX = nx + 1, NY = ny + 1;
  const gp = (i: number, j: number, k: number) => i + NX * (j + NY * k);
  const nodeAt = new Int32Array(NX * NY * (nz + 1)).fill(-1);
  const cellList: number[] = [];
  const count = new Uint8Array(NX * NY * (nz + 1));
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        if (!cells[i + nx * (j + ny * k)]) continue;
        cellList.push(i + nx * (j + ny * k));
        for (const [sx, sy, sz] of SIGNS) count[gp(i + (sx > 0 ? 1 : 0), j + (sy > 0 ? 1 : 0), k + (sz > 0 ? 1 : 0))]++;
      }
  let nn = 0;
  for (let g = 0; g < count.length; g++) if (count[g]) nodeAt[g] = nn++;
  const nodes = new Float64Array(nn * 3);
  const boundary = new Uint8Array(nn);
  for (let k = 0; k <= nz; k++)
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        const n = nodeAt[gp(i, j, k)];
        if (n < 0) continue;
        nodes[n * 3] = origin[0] + i * h[0];
        nodes[n * 3 + 1] = origin[1] + j * h[1];
        nodes[n * 3 + 2] = origin[2] + k * h[2];
        if (count[gp(i, j, k)] < 8) boundary[n] = 1;
      }
  const ne = cellList.length;
  const conn = new Int32Array(ne * 8);
  cellList.forEach((c, e) => {
    const i = c % nx;
    const j = Math.floor(c / nx) % ny;
    const k = Math.floor(c / (nx * ny));
    SIGNS.forEach(([sx, sy, sz], a) => (conn[e * 8 + a] = nodeAt[gp(i + (sx > 0 ? 1 : 0), j + (sy > 0 ? 1 : 0), k + (sz > 0 ? 1 : 0))]));
  });
  // block-sparse pattern: neighbours of every node (sharing a cube)
  const neigh: Set<number>[] = Array.from({ length: nn }, () => new Set<number>());
  for (let e = 0; e < ne; e++) for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) neigh[conn[e * 8 + a]].add(conn[e * 8 + b]);
  const rowPtr = new Int32Array(nn + 1);
  for (let n = 0; n < nn; n++) rowPtr[n + 1] = rowPtr[n] + neigh[n].size;
  const cols = new Int32Array(rowPtr[nn]);
  for (let n = 0; n < nn; n++) {
    const s = [...neigh[n]].sort((a, b) => a - b);
    cols.set(s, rowPtr[n]);
  }
  const blockOf = (r: number, c: number) => {
    let lo = rowPtr[r], hi = rowPtr[r + 1] - 1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (cols[m] === c) return m;
      if (cols[m] < c) lo = m + 1;
      else hi = m - 1;
    }
    return -1;
  };
  const vals = new Float64Array(cols.length * 9);
  const { K: Ke, X: Xm } = brickMatrices(material.nu, h[0], h[1], h[2]);
  const s = material.E;
  for (let e = 0; e < ne; e++)
    for (let a = 0; a < 8; a++) {
      const r = conn[e * 8 + a];
      for (let b = 0; b < 8; b++) {
        const blk = blockOf(r, conn[e * 8 + b]) * 9;
        for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++) vals[blk + p * 3 + q] += s * Ke[(a * 3 + p) * 24 + b * 3 + q];
      }
    }
  // supports and loads on the boundary nodes near the picked faces
  const tol = Math.max(h[0], h[1], h[2]) * 0.9;
  const fixed = new Uint8Array(nn * 3);
  let fixedNodes = 0;
  for (const f of fixtures)
    for (const n of nodesNear(f, nodes, boundary, tol)) {
      if (!fixed[n * 3]) fixedNodes++;
      fixed[n * 3] = fixed[n * 3 + 1] = fixed[n * 3 + 2] = 1;
    }
  // block-Jacobi preconditioner: inverse of each node's 3 × 3 diagonal block (fixed dofs dropped)
  const pinv = new Float64Array(nn * 9);
  for (let n = 0; n < nn; n++) {
    const blk = blockOf(n, n) * 9;
    const m = Array.from({ length: 9 }, (_, i) => vals[blk + i]);
    for (let p = 0; p < 3; p++)
      if (fixed[n * 3 + p])
        for (let q = 0; q < 3; q++) {
          m[p * 3 + q] = p === q ? 1 : 0;
          m[q * 3 + p] = p === q ? 1 : 0;
        }
    const inv = invert3(m);
    pinv.set(inv, n * 9);
  }
  const N = nn * 3;
  const mul = (x: Float64Array, y: Float64Array) => {
    for (let r = 0; r < nn; r++) {
      let y0 = 0, y1 = 0, y2 = 0;
      for (let k = rowPtr[r]; k < rowPtr[r + 1]; k++) {
        const c = cols[k] * 3;
        const x0 = fixed[c] ? 0 : x[c], x1 = fixed[c + 1] ? 0 : x[c + 1], x2 = fixed[c + 2] ? 0 : x[c + 2];
        const b = k * 9;
        y0 += vals[b] * x0 + vals[b + 1] * x1 + vals[b + 2] * x2;
        y1 += vals[b + 3] * x0 + vals[b + 4] * x1 + vals[b + 5] * x2;
        y2 += vals[b + 6] * x0 + vals[b + 7] * x1 + vals[b + 8] * x2;
      }
      const o = r * 3;
      y[o] = fixed[o] ? x[o] : y0;
      y[o + 1] = fixed[o + 1] ? x[o + 1] : y1;
      y[o + 2] = fixed[o + 2] ? x[o + 2] : y2;
    }
  };
  const prec = (r: Float64Array, z: Float64Array) => {
    for (let n = 0; n < nn; n++) {
      const o = n * 3, b = n * 9;
      z[o] = pinv[b] * r[o] + pinv[b + 1] * r[o + 1] + pinv[b + 2] * r[o + 2];
      z[o + 1] = pinv[b + 3] * r[o] + pinv[b + 4] * r[o + 1] + pinv[b + 5] * r[o + 2];
      z[o + 2] = pinv[b + 6] * r[o] + pinv[b + 7] * r[o + 1] + pinv[b + 8] * r[o + 2];
    }
  };
  /** Solves K·x = b (fixed dofs of b must be 0), starting from x; returns iterations and convergence. */
  const pcg = (rhs: Float64Array, u: Float64Array, tol = 1e-8, maxIter = 20000, onProgress?: (f: number) => void) => {
    const r = rhs.slice();
    const z = new Float64Array(N);
    const p = new Float64Array(N);
    const Ap = new Float64Array(N);
    mul(u, Ap);
    for (let i = 0; i < N; i++) r[i] -= fixed[i] ? r[i] : Ap[i];
    prec(r, z);
    p.set(z);
    let rz = dotv(r, z);
    const bnorm = Math.sqrt(dotv(rhs, rhs)) || 1;
    const tolR = tol * bnorm;
    let it = 0;
    let converged = Math.sqrt(dotv(r, r)) <= tolR;
    while (!converged && it < maxIter) {
      mul(p, Ap);
      const alpha = rz / dotv(p, Ap);
      for (let i = 0; i < N; i++) {
        u[i] += alpha * p[i];
        r[i] -= alpha * Ap[i];
      }
      it++;
      if (Math.sqrt(dotv(r, r)) <= tolR) {
        converged = true;
        break;
      }
      prec(r, z);
      const rz2 = dotv(r, z);
      const beta = rz2 / rz;
      rz = rz2;
      for (let i = 0; i < N; i++) p[i] = z[i] + beta * p[i];
      if (onProgress && it % 50 === 0) onProgress(Math.min(0.99, Math.log(bnorm / Math.sqrt(dotv(r, r))) / Math.log(bnorm / tolR)));
    }
    return { iterations: it, converged };
  };
  return { nn, N, ne, nodes, boundary, conn, count, nodeAt, gp, rowPtr, cols, vals, fixed, fixedNodes, mul, pcg, tol, Xm };
}

/** Solves the static problem on the grid. */
export function solveStatic(inp: FemInput): FemResult {
  const { grid, material } = inp;
  const { nx, ny, nz, h } = grid;
  const sys = buildSystem(grid, material, inp.fixtures);
  const { nn, N, ne, nodes, boundary, conn, count, nodeAt, gp, rowPtr, cols, vals, fixed, fixedNodes, tol, Xm } = sys;
  const rhs = new Float64Array(nn * 3);
  let loadedNodes = 0;
  for (const l of inp.loads) {
    const ns = nodesNear(l, nodes, boundary, tol);
    loadedNodes += ns.length;
    for (const n of ns) for (let c = 0; c < 3; c++) rhs[n * 3 + c] += l.force[c] / ns.length;
  }
  for (let d = 0; d < rhs.length; d++) if (fixed[d]) rhs[d] = 0;
  const u = new Float64Array(N);
  const { iterations: it, converged } = sys.pcg(rhs, u, inp.tol ?? 1e-8, inp.maxIter ?? 20000, inp.onProgress);
  // reactions at the fixtures: (K u) at fixed dofs with u fixed to 0
  const reaction: [number, number, number] = [0, 0, 0];
  {
    for (let rN = 0; rN < nn; rN++) {
      if (!fixed[rN * 3]) continue;
      for (let k = rowPtr[rN]; k < rowPtr[rN + 1]; k++) {
        const c = cols[k] * 3, b = k * 9;
        for (let q = 0; q < 3; q++) for (let pp = 0; pp < 3; pp++) reaction[q] += vals[b + q * 3 + pp] * u[c + pp];
      }
    }
  }
  // von Mises at the brick corners (incompatible modes included: exact surface stress in bending),
  // averaged per node over its bricks; per brick the largest corner value
  const D = elasticity(material.E, material.nu);
  const corners = SIGNS.map(([sx, sy, sz]) => strainAt(sx, sy, sz, h[0], h[1], h[2]));
  const vmCell = new Float64Array(ne);
  const vmNode = new Float64Array(nn);
  const eps = new Float64Array(6);
  const ue = new Float64Array(24);
  const al = new Float64Array(9);
  for (let e = 0; e < ne; e++) {
    for (let a = 0; a < 8; a++) for (let c = 0; c < 3; c++) ue[a * 3 + c] = u[conn[e * 8 + a] * 3 + c];
    for (let m = 0; m < 9; m++) {
      let v = 0;
      for (let j = 0; j < 24; j++) v -= Xm[m * 24 + j] * ue[j];
      al[m] = v;
    }
    let cellMax = 0;
    for (let a = 0; a < 8; a++) {
      const { Bu, Ba } = corners[a];
      for (let r = 0; r < 6; r++) {
        let v = 0;
        for (let j = 0; j < 24; j++) v += Bu[r * 24 + j] * ue[j];
        for (let m = 0; m < 9; m++) v += Ba[r * 9 + m] * al[m];
        eps[r] = v;
      }
      const sg = D.map((row) => row.reduce((acc, v, k) => acc + v * eps[k], 0));
      const vm = Math.sqrt(0.5 * ((sg[0] - sg[1]) ** 2 + (sg[1] - sg[2]) ** 2 + (sg[2] - sg[0]) ** 2) + 3 * (sg[3] ** 2 + sg[4] ** 2 + sg[5] ** 2));
      vmNode[conn[e * 8 + a]] += vm;
      cellMax = Math.max(cellMax, vm);
    }
    vmCell[e] = cellMax;
  }
  // divide by the number of bricks at each node
  for (let k = 0; k <= nz; k++)
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        const n = nodeAt[gp(i, j, k)];
        if (n >= 0) vmNode[n] /= count[gp(i, j, k)];
      }
  let maxDisp = 0;
  for (let n = 0; n < nn; n++) maxDisp = Math.max(maxDisp, Math.hypot(u[n * 3], u[n * 3 + 1], u[n * 3 + 2]));
  let maxVm = 0;
  for (let n = 0; n < nn; n++) maxVm = Math.max(maxVm, vmNode[n]);
  return {
    nodes,
    disp: u,
    vmNode,
    vmCell,
    nodeAt,
    maxDisp,
    maxVm,
    safety: maxVm > 0 ? material.yield / maxVm : Infinity,
    iterations: it,
    converged,
    fixedNodes,
    loadedNodes,
    cellCount: ne,
    reaction,
  };
}

export interface ModeInput {
  grid: VoxelGrid;
  material: FemMaterial;
  fixtures: FemFace[];
  /** number of modes wanted */
  count?: number;
  onProgress?: (fraction: number) => void;
}

export interface ModeResult {
  /** eigenfrequencies (Hz), lowest first */
  freqs: number[];
  /** mode shapes (3 per node), each scaled to a largest displacement of 1 */
  shapes: Float64Array[];
  nodes: Float64Array;
  nodeAt: Int32Array;
  mass: number;
  iterations: number;
  converged: boolean;
  cellCount: number;
  fixedNodes: number;
}

/**
 * Natural frequencies of the held body: K·φ = ω²·M·φ with lumped mass (a brick's mass split evenly to its
 * corners), solved by subspace iteration (each step solves K·X = M·X with warm-started conjugate gradients,
 * then a Rayleigh–Ritz step on the small subspace). Without supports the body would float: fixtures are needed.
 */
export function solveModes(inp: ModeInput): ModeResult {
  const { grid, material } = inp;
  const want = Math.max(1, inp.count ?? 3);
  const sys = buildSystem(grid, material, inp.fixtures);
  const { nn, N, nodes, count, nodeAt, gp, fixed, fixedNodes, mul } = sys;
  const { nx, ny, nz, h } = grid;
  if (!fixedNodes) throw new Error('no-fixtures');
  const cellMass = material.density * h[0] * h[1] * h[2];
  const m = new Float64Array(N);
  let mass = 0;
  for (let k = 0; k <= nz; k++)
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        const n = nodeAt[gp(i, j, k)];
        if (n < 0) continue;
        const mn = (cellMass / 8) * count[gp(i, j, k)];
        mass += mn;
        for (let c = 0; c < 3; c++) m[n * 3 + c] = fixed[n * 3 + c] ? 0 : mn;
      }
  const p = Math.min(N - 3 * fixedNodes, want + 2);
  if (p < want) throw new Error('too-small');
  // start vectors: rigid motions along x, y, z, then pseudo-random ones
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) - 0.5;
  let X: Float64Array[] = Array.from({ length: p }, (_, c) => {
    const v = new Float64Array(N);
    for (let d = 0; d < N; d++) v[d] = fixed[d] ? 0 : c < 3 ? (d % 3 === c ? 1 : 0) : rnd();
    return v;
  });
  const Y: Float64Array[] = Array.from({ length: p }, () => new Float64Array(N));
  const KX = new Float64Array(N);
  let lam: number[] = [];
  let iterations = 0;
  let converged = false;
  const maxOuter = 40;
  for (let outer = 0; outer < maxOuter; outer++) {
    // Y = K⁻¹ M X (warm start from the last solution)
    for (let c = 0; c < p; c++) {
      const rhs = new Float64Array(N);
      for (let d = 0; d < N; d++) rhs[d] = m[d] * X[c][d];
      sys.pcg(rhs, Y[c], 1e-4, 20000);
      inp.onProgress?.(Math.min(0.99, (outer * p + c + 1) / (p * 6)));
    }
    // Rayleigh–Ritz: Kr = Yᵀ K Y, Mr = Yᵀ M Y
    const Kr = Array.from({ length: p }, () => new Array<number>(p).fill(0));
    const Mr = Array.from({ length: p }, () => new Array<number>(p).fill(0));
    for (let a = 0; a < p; a++) {
      mul(Y[a], KX);
      for (let d = 0; d < N; d++) if (fixed[d]) KX[d] = 0;
      for (let b = a; b < p; b++) {
        let kk = 0, mm = 0;
        const yb = Y[b];
        for (let d = 0; d < N; d++) {
          kk += KX[d] * yb[d];
          mm += m[d] * Y[a][d] * yb[d];
        }
        Kr[a][b] = Kr[b][a] = kk;
        Mr[a][b] = Mr[b][a] = mm;
      }
    }
    const { values, vectors } = generalizedEigen(Kr, Mr);
    const next: Float64Array[] = vectors.map((q) => {
      const v = new Float64Array(N);
      for (let a = 0; a < p; a++) {
        const w = q[a];
        if (w) for (let d = 0; d < N; d++) v[d] += w * Y[a][d];
      }
      return v;
    });
    iterations = outer + 1;
    const done = lam.length && values.slice(0, want).every((v, i) => Math.abs(v - lam[i]) <= 2e-4 * Math.abs(v));
    lam = values;
    X = next;
    // the next solves start from the scaled Ritz vectors (K⁻¹ M φ = φ / λ)
    for (let c = 0; c < p; c++) for (let d = 0; d < N; d++) Y[c][d] = X[c][d] / Math.max(lam[c], 1e-30);
    if (done) {
      converged = true;
      break;
    }
  }
  const shapes = X.slice(0, want).map((v) => {
    let mx = 0;
    for (let n = 0; n < nn; n++) mx = Math.max(mx, Math.hypot(v[n * 3], v[n * 3 + 1], v[n * 3 + 2]));
    const out = new Float64Array(N);
    for (let d = 0; d < N; d++) out[d] = mx > 0 ? v[d] / mx : 0;
    return out;
  });
  return {
    freqs: lam.slice(0, want).map((l) => Math.sqrt(Math.max(l, 0)) / (2 * Math.PI)),
    shapes,
    nodes,
    nodeAt,
    mass,
    iterations,
    converged,
    cellCount: sys.ne,
    fixedNodes,
  };
}

/** Small dense generalized eigenproblem A·x = λ·B·x (A symmetric, B symmetric positive definite), ascending. */
export function generalizedEigen(A: number[][], B: number[][]): { values: number[]; vectors: number[][] } {
  const n = A.length;
  // B = L Lᵀ
  const L = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++)
    for (let j = 0; j <= i; j++) {
      let s = B[i][j];
      for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
      L[i][j] = i === j ? Math.sqrt(Math.max(s, 1e-300)) : s / L[j][j];
    }
  // C = L⁻¹ A L⁻ᵀ
  const solveL = (b: number[]) => {
    const x = new Array<number>(n).fill(0);
    for (let i = 0; i < n; i++) {
      let s = b[i];
      for (let k = 0; k < i; k++) s -= L[i][k] * x[k];
      x[i] = s / L[i][i];
    }
    return x;
  };
  const solveLT = (b: number[]) => {
    const x = new Array<number>(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      let s = b[i];
      for (let k = i + 1; k < n; k++) s -= L[k][i] * x[k];
      x[i] = s / L[i][i];
    }
    return x;
  };
  const T = A.map((row) => solveL(row)); // T = A L⁻ᵀ (rows), since A symmetric: (L⁻¹ A)ᵀ
  const C = Array.from({ length: n }, (_, j) => solveL(T.map((r) => r[j])));
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) C[i][j] = C[j][i] = 0.5 * (C[i][j] + C[j][i]);
  const { values, vectors } = jacobiEigen(C);
  const order = values.map((_, i) => i).sort((a, b) => values[a] - values[b]);
  return { values: order.map((i) => values[i]), vectors: order.map((i) => solveLT(vectors.map((r) => r[i]))) };
}

/** Eigenvalues and eigenvectors (columns) of a small symmetric matrix by cyclic Jacobi rotations. */
function jacobiEigen(S: number[][]): { values: number[]; vectors: number[][] } {
  const n = S.length;
  const a = S.map((r) => r.slice());
  const v: number[][] = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0, diag = 0;
    for (let i = 0; i < n; i++) {
      diag += a[i][i] * a[i][i];
      for (let j = i + 1; j < n; j++) off += a[i][j] * a[i][j];
    }
    if (off <= 1e-30 * diag) break;
    for (let p = 0; p < n; p++)
      for (let q = p + 1; q < n; q++) {
        if (Math.abs(a[p][q]) < 1e-300) continue;
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < n; k++) {
          const akp = a[k][p], akq = a[k][q];
          a[k][p] = c * akp - s * akq;
          a[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < n; k++) {
          const apk = a[p][k], aqk = a[q][k];
          a[p][k] = c * apk - s * aqk;
          a[q][k] = s * apk + c * aqk;
        }
        for (let k = 0; k < n; k++) {
          const vkp = v[k][p], vkq = v[k][q];
          v[k][p] = c * vkp - s * vkq;
          v[k][q] = s * vkp + c * vkq;
        }
      }
  }
  return { values: a.map((r, i) => r[i]), vectors: v };
}

function dotv(a: Float64Array, b: Float64Array): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

function invert3(m: number[]): number[] {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-300) return [0, 0, 0, 0, 0, 0, 0, 0, 0];
  return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, -(a * f - c * d) / det, C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
}

/** Displacement and von Mises at a world point: trilinear over the grid nodes around it (missing ones skipped). */
export function sampleField(grid: VoxelGrid, res: FemResult, x: number, y: number, z: number): { d: [number, number, number]; vm: number } {
  const { origin, h, nx, ny, nz } = grid;
  const NX = nx + 1, NY = ny + 1;
  const fx = Math.max(0, Math.min(nx - 1e-9, (x - origin[0]) / h[0]));
  const fy = Math.max(0, Math.min(ny - 1e-9, (y - origin[1]) / h[1]));
  const fz = Math.max(0, Math.min(nz - 1e-9, (z - origin[2]) / h[2]));
  const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz);
  const tx = fx - i, ty = fy - j, tz = fz - k;
  let w = 0;
  const d: [number, number, number] = [0, 0, 0];
  let vm = 0;
  for (const [a, b, c] of SIGNS) {
    const ii = i + (a > 0 ? 1 : 0), jj = j + (b > 0 ? 1 : 0), kk = k + (c > 0 ? 1 : 0);
    const n = res.nodeAt[ii + NX * (jj + NY * kk)];
    if (n < 0) continue;
    const wt = (a > 0 ? tx : 1 - tx) * (b > 0 ? ty : 1 - ty) * (c > 0 ? tz : 1 - tz) + 1e-9;
    w += wt;
    for (let q = 0; q < 3; q++) d[q] += wt * res.disp[n * 3 + q];
    vm += wt * res.vmNode[n];
  }
  if (w <= 0) return nearestField(grid, res, x, y, z);
  return { d: [d[0] / w, d[1] / w, d[2] / w], vm: vm / w };
}

/** Fallback for points outside the filled cubes (thin edges): the nearest node of the body. */
function nearestField(grid: VoxelGrid, res: FemResult, x: number, y: number, z: number): { d: [number, number, number]; vm: number } {
  let best = -1;
  let bd = Infinity;
  const nn = res.nodes.length / 3;
  for (let n = 0; n < nn; n++) {
    const dd = (res.nodes[n * 3] - x) ** 2 + (res.nodes[n * 3 + 1] - y) ** 2 + (res.nodes[n * 3 + 2] - z) ** 2;
    if (dd < bd) {
      bd = dd;
      best = n;
    }
  }
  void grid;
  if (best < 0) return { d: [0, 0, 0], vm: 0 };
  return { d: [res.disp[best * 3], res.disp[best * 3 + 1], res.disp[best * 3 + 2]], vm: res.vmNode[best] };
}

/**
 * Splits triangles until no edge is longer than `maxEdge` (edges are marked, each triangle splits by its
 * marked edges, so neighbours stay joined). Stops at `maxTris`. For smooth colours on large faces.
 */
export function refineMesh(positions: Float32Array, indices: Uint32Array, maxEdge: number, maxTris = 300000): { positions: Float32Array; indices: Uint32Array } {
  const pos: number[] = Array.from(positions);
  let tri: number[] = Array.from(indices);
  const m2 = maxEdge * maxEdge;
  const len2 = (a: number, b: number) => (pos[a * 3] - pos[b * 3]) ** 2 + (pos[a * 3 + 1] - pos[b * 3 + 1]) ** 2 + (pos[a * 3 + 2] - pos[b * 3 + 2]) ** 2;
  for (let pass = 0; pass < 12; pass++) {
    const mid = new Map<string, number>();
    const key = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`);
    const midOf = (a: number, b: number) => {
      const k = key(a, b);
      let m = mid.get(k);
      if (m === undefined) {
        m = pos.length / 3;
        pos.push((pos[a * 3] + pos[b * 3]) / 2, (pos[a * 3 + 1] + pos[b * 3 + 1]) / 2, (pos[a * 3 + 2] + pos[b * 3 + 2]) / 2);
        mid.set(k, m);
      }
      return m;
    };
    // mark long edges
    const long = new Set<string>();
    for (let t = 0; t < tri.length; t += 3)
      for (let e = 0; e < 3; e++) {
        const a = tri[t + e], b = tri[t + ((e + 1) % 3)];
        if (len2(a, b) > m2) long.add(key(a, b));
      }
    if (!long.size || tri.length / 3 > maxTris / 4) break;
    const out: number[] = [];
    for (let t = 0; t < tri.length; t += 3) {
      const [a, b, c] = [tri[t], tri[t + 1], tri[t + 2]];
      const ab = long.has(key(a, b)), bc = long.has(key(b, c)), ca = long.has(key(c, a));
      const n = +ab + +bc + +ca;
      if (n === 0) out.push(a, b, c);
      else if (n === 3) {
        const x = midOf(a, b), y = midOf(b, c), z = midOf(c, a);
        out.push(a, x, z, x, b, y, z, y, c, x, y, z);
      } else if (n === 1) {
        if (ab) { const x = midOf(a, b); out.push(a, x, c, x, b, c); }
        else if (bc) { const y = midOf(b, c); out.push(a, b, y, a, y, c); }
        else { const z = midOf(c, a); out.push(a, b, z, z, b, c); }
      } else {
        // two edges: split both, three triangles
        if (!ab) { const y = midOf(b, c), z = midOf(c, a); out.push(a, b, y, a, y, z, z, y, c); }
        else if (!bc) { const x = midOf(a, b), z = midOf(c, a); out.push(a, x, z, x, b, c, x, c, z); }
        else { const x = midOf(a, b), y = midOf(b, c); out.push(a, x, c, x, b, y, x, y, c); }
      }
    }
    tri = out;
  }
  return { positions: Float32Array.from(pos), indices: Uint32Array.from(tri) };
}
