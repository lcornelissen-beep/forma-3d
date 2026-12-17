import * as store from '../core/store';
import { rebuild, needsKernel, type SolidShape } from '../core/rebuild';
import type { FormaDocument } from '../core/model';
import { bodySpec } from '../kernel/spec';
import { kernel } from '../kernel/client';
import { subdMeshData } from '../core/subd';
import { placeMesh, placementMatrix } from '../core/placement';
import { femMaterial, type FemLoad } from '../core/fem';
import { femView, setFemView, showMode, type FemView } from '../core/femState';
import type { StudyLoad } from '../core/model';
import type { FemReply, FemRequest } from '../kernel/femWorker';

let worker: Worker | null = null;

export const FINENESS = { coarse: 3000, medium: 10000, fine: 25000 } as const;
/** natural frequencies need many solves but converge on coarse grids: fewer cubes */
export const MODE_FINENESS = { coarse: 800, medium: 2000, fine: 5000 } as const;

/** World force vector of a load: down/up along height, ± x / z, or into the face. */
export function loadVector(l: StudyLoad): [number, number, number] {
  const F = l.force;
  switch (l.dir) {
    case 'down':
      return [0, -F, 0];
    case 'up':
      return [0, F, 0];
    case '+x':
      return [F, 0, 0];
    case '-x':
      return [-F, 0, 0];
    case '+z':
      return [0, 0, F];
    case '-z':
      return [0, 0, -F];
    case 'normal': {
      const n = l.normal ?? [0, 1, 0];
      return [-n[0] * F, -n[1] * F, -n[2] * F];
    }
  }
}

/** World mesh of a body (as shown) plus its triangle soup (9 numbers per triangle). */
export async function bodyMesh(doc: FormaDocument, solid: SolidShape): Promise<{ positions: Float32Array; indices: Uint32Array; tris: Float32Array }> {
  let positions: Float32Array;
  let indices: Uint32Array;
  if (solid.subd && !needsKernel(solid)) {
    const m = subdMeshData(solid.outline, solid.y0, solid.y1, solid.subd);
    positions = m.positions.slice();
    indices = m.indices.slice();
  } else {
    const spec = bodySpec(doc, solid);
    const res = spec ? await kernel.meshNow(spec) : null;
    if (!res?.mesh) throw new Error('mesh');
    positions = res.mesh.positions.slice();
    indices = res.mesh.indices.slice();
  }
  if (solid.place) placeMesh(placementMatrix(solid.place), positions);
  const tris = new Float32Array(indices.length * 3);
  for (let i = 0; i < indices.length; i++) for (let k = 0; k < 3; k++) tris[i * 3 + k] = positions[indices[i] * 3 + k];
  return { positions, indices, tris };
}

/**
 * Runs the strength check (or, with kind 'modes', the natural frequencies) of the study in a worker; the
 * result is shown on the body.
 */
export async function runStudy(kind: 'static' | 'modes' = 'static'): Promise<boolean> {
  const st0 = store.getState();
  const study = st0.doc.study;
  if (!study || !study.fixtures.length || (kind === 'static' && !study.loads.length)) {
    store.toast(store.t(kind === 'modes' ? 'fem.needFixture' : 'fem.needBoth'), 'error');
    return false;
  }
  const doc = st0.doc;
  const solid = rebuild(doc).solids.find((x) => x.id === study.body);
  if (!solid) {
    store.toast(store.t('fem.noBody'), 'error');
    return false;
  }
  store.setState({ fem: { ...st0.fem, status: 'running', kind, progress: 0, error: undefined, summary: undefined, modes: undefined, mode: 0 } });
  try {
    const { positions, indices, tris } = await bodyMesh(doc, solid);
    const mat = femMaterial(study.material ?? solid.material);
    const req: FemRequest = {
      kind,
      tris,
      positions,
      indices,
      target: (kind === 'modes' ? MODE_FINENESS : FINENESS)[study.fineness ?? 'medium'],
      material: mat.m,
      fixtures: study.fixtures.map((f) => ({ tris: f.tris })),
      loads: study.loads.map((l): FemLoad => ({ tris: l.tris, force: loadVector(l) })),
    };
    worker?.terminate();
    worker = new Worker(new URL('../kernel/femWorker.ts', import.meta.url), { type: 'module' });
    const reply = await new Promise<FemReply>((resolve, reject) => {
      worker!.onmessage = (e: MessageEvent<FemReply>) => {
        if (e.data.type === 'progress') store.setState({ fem: { ...store.getState().fem, progress: e.data.progress ?? 0 } });
        else resolve(e.data);
      };
      worker!.onerror = (e) => reject(new Error(e.message));
      worker!.postMessage(req, [tris.buffer]);
    });
    worker.terminate();
    worker = null;
    if (reply.type === 'error' || !reply.positions || !reply.indices || (kind === 'modes' ? !reply.modes : !reply.summary || !reply.vertDisp || !reply.vertVm)) throw new Error(reply.error ?? 'fem');
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < positions.length; i++) {
      lo[i % 3] = Math.min(lo[i % 3], positions[i]);
      hi[i % 3] = Math.max(hi[i % 3], positions[i]);
    }
    const size = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
    // only show it if nothing changed meanwhile
    if (store.getState().doc !== doc) {
      store.setState({ fem: { ...store.getState().fem, status: 'idle', progress: 0 } });
      return false;
    }
    if (reply.modes) {
      const { shapes, ...info } = reply.modes;
      const v: FemView = { doc, body: solid.id, kind: 'modes', shapes, positions: reply.positions, indices: reply.indices, vertDisp: shapes[0], vertVm: new Float32Array(0), maxVm: 1, maxDisp: 1, size };
      showMode(v, 0);
      setFemView(v);
      store.setState({ fem: { ...store.getState().fem, status: 'done', progress: 1, mode: 0, modes: { ...info, material: mat.id } } });
      return true;
    }
    setFemView({ doc, body: solid.id, kind: 'static', positions: reply.positions, indices: reply.indices, vertDisp: reply.vertDisp!, vertVm: reply.vertVm!, maxVm: Math.max(reply.summary!.maxVm, 1e-9), maxDisp: reply.summary!.maxDisp, size });
    store.setState({ fem: { ...store.getState().fem, status: 'done', progress: 1, summary: { ...reply.summary!, yield: mat.m.yield, material: mat.id } } });
    return true;
  } catch (e) {
    worker?.terminate();
    worker = null;
    store.setState({ fem: { ...store.getState().fem, status: 'error', error: e instanceof Error ? e.message : String(e) } });
    return false;
  }
}

export function cancelStudy() {
  worker?.terminate();
  worker = null;
  store.setState({ fem: { ...store.getState().fem, status: 'idle', progress: 0 } });
}

/** Shows another mode of the natural-frequency result. */
export function selectMode(i: number) {
  const st = store.getState();
  const v = femView(st.doc);
  if (!v || v.kind !== 'modes') return;
  showMode(v, i);
  store.setState({ fem: { ...st.fem, mode: i } });
}
