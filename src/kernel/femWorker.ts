/// <reference lib="webworker" />
import { refineMesh, sampleField, solveStatic, voxelize, type FemFace, type FemLoad, type FemMaterial } from '../core/fem';

export interface FemRequest {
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
  summary?: { maxDisp: number; maxVm: number; safety: number; iterations: number; converged: boolean; cells: number; fixedNodes: number; loadedNodes: number; reaction: [number, number, number]; h: number };
}

self.onmessage = (e: MessageEvent<FemRequest>) => {
  const q = e.data;
  try {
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
