/// <reference lib="webworker" />
import { refineMesh, sampleField, solveModes, solveStatic, voxelize, type FemFace, type FemLoad, type FemMaterial, type FemResult } from '../core/fem';

export interface FemRequest {
  /** strength check (default) or natural frequencies */
  kind?: 'static' | 'modes';
  /** body triangles (world, 9 per triangle) for the voxel grid */
  tris: Float32Array;
  /** display mesh (world): refined, then the field is sampled at its vertices */
  positions: Float32Array;
  indices: Uint32Array;
  target: number;
  material: FemMaterial;
  fixtures: FemFace[];
  loads: FemLoad[];
}

export interface FemReply {
  type: 'progress' | 'done' | 'error';
  progress?: number;
  error?: string;
  /** refined display mesh, and per vertex: displacement (3) and von Mises */
  positions?: Float32Array;
  indices?: Uint32Array;
  vertDisp?: Float32Array;
  vertVm?: Float32Array;
  /** natural frequencies: Hz and per vertex the mode shape (3 per vertex, largest 1) */
  modes?: { freqs: number[]; shapes: Float32Array[]; mass: number; cells: number; h: number; converged: boolean };
  summary?: { maxDisp: number; maxVm: number; safety: number; iterations: number; converged: boolean; cells: number; fixedNodes: number; loadedNodes: number; reaction: [number, number, number]; h: number };
}

self.onmessage = (e: MessageEvent<FemRequest>) => {
  const q = e.data;
  try {
    if (q.kind === 'modes') return runModes(q);
    const grid = voxelize(q.tris, q.target);
    const res = solveStatic({
      grid,
      material: q.material,
      fixtures: q.fixtures,
      loads: q.loads,
      onProgress: (f) => self.postMessage({ type: 'progress', progress: f } satisfies FemReply),
    });
    const fine = refineMesh(q.positions, q.indices, Math.max(...grid.h) * 1.5);
    const n = fine.positions.length / 3;
    const vertDisp = new Float32Array(n * 3);
    const vertVm = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const f = sampleField(grid, res, fine.positions[i * 3], fine.positions[i * 3 + 1], fine.positions[i * 3 + 2]);
      vertDisp.set(f.d, i * 3);
      vertVm[i] = f.vm;
    }
    const reply: FemReply = {
      type: 'done',
      positions: fine.positions,
      indices: fine.indices,
      vertDisp,
      vertVm,
      summary: {
        maxDisp: res.maxDisp,
        maxVm: res.maxVm,
        safety: res.safety,
        iterations: res.iterations,
        converged: res.converged,
        cells: res.cellCount,
        fixedNodes: res.fixedNodes,
        loadedNodes: res.loadedNodes,
        reaction: res.reaction,
        h: Math.max(...grid.h),
      },
    };
    self.postMessage(reply, [vertDisp.buffer, vertVm.buffer, fine.positions.buffer, fine.indices.buffer]);
  } catch (err) {
    self.postMessage({ type: 'error', error: err instanceof Error ? err.message : String(err) } satisfies FemReply);
  }
};

function runModes(q: FemRequest) {
  const grid = voxelize(q.tris, q.target);
  const res = solveModes({ grid, material: q.material, fixtures: q.fixtures, count: 3, onProgress: (f) => self.postMessage({ type: 'progress', progress: f } satisfies FemReply) });
  const fine = refineMesh(q.positions, q.indices, Math.max(...grid.h) * 1.5);
  const n = fine.positions.length / 3;
  const zero = new Float64Array(res.nodes.length / 3);
  const shapes = res.shapes.map((disp) => {
    const field = { nodes: res.nodes, nodeAt: res.nodeAt, disp, vmNode: zero } as unknown as FemResult;
    const out = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) out.set(sampleField(grid, field, fine.positions[i * 3], fine.positions[i * 3 + 1], fine.positions[i * 3 + 2]).d, i * 3);
    return out;
  });
  const reply: FemReply = {
    type: 'done',
    positions: fine.positions,
    indices: fine.indices,
    modes: { freqs: res.freqs, shapes, mass: res.mass, cells: res.cellCount, h: Math.max(...grid.h), converged: res.converged },
  };
  self.postMessage(reply, [fine.positions.buffer, fine.indices.buffer, ...shapes.map((x) => x.buffer)]);
}
