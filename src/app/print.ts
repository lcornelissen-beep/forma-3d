import * as store from '../core/store';
import { rebuild, needsKernel } from '../core/rebuild';
import { bodySpec } from '../kernel/spec';
import { kernel } from '../kernel/client';
import { subdMeshData } from '../core/subd';
import { placeMesh, placementMatrix } from '../core/placement';
import { materialById } from '../core/materials';
import { layerState } from '../core/model';
import { meshesTo3mf, printCheck, type PrintObject } from '../io/threemf';

/** Triangle meshes of all visible bodies (world, metres), each with its name and material colour. */
export async function printObjects(): Promise<PrintObject[]> {
  const doc = store.getState().doc;
  const layers = layerState(doc);
  const out: PrintObject[] = [];
  for (const s of rebuild(doc).solids) {
    if (layers.hidden.has(s.profileId)) continue;
    let mesh: { positions: Float32Array; indices: Uint32Array } | null = null;
    if (s.subd && !needsKernel(s)) {
      const m = subdMeshData(s.outline, s.y0, s.y1, s.subd);
      mesh = { positions: m.positions.slice(), indices: m.indices.slice() };
    } else {
      const spec = bodySpec(doc, s);
      const res = spec ? await kernel.meshNow(spec) : null;
      if (res?.mesh) mesh = { positions: res.mesh.positions.slice(), indices: res.mesh.indices.slice() };
    }
    if (!mesh) continue;
    if (s.place) placeMesh(placementMatrix(s.place), mesh.positions);
    const name = doc.features.find((f) => f.id === s.id)?.name ?? s.id;
    out.push({ name, positions: mesh.positions, indices: mesh.indices, color: materialById(s.material)?.color });
  }
  return out;
}

/** Checks the model for printing (size, closed, volume, overhangs); the result shows in the print panel. */
export async function runPrintCheck(): Promise<boolean> {
  store.setState({ print: { status: 'running' } });
  try {
    const objs = await printObjects();
    if (!objs.length) throw new Error('empty');
    store.setState({ print: { status: 'done', check: printCheck(objs), doc: store.getState().doc } });
    return true;
  } catch (e) {
    store.setState({ print: { status: 'error', error: e instanceof Error ? e.message : String(e) } });
    return false;
  }
}

export function openPrint() {
  store.setState({ check: { ...store.getState().check, open: false }, calc: { ...store.getState().calc, open: false }, printOpen: true, femOpen: false, assistantOpen: false, macroOpen: false });
  void runPrintCheck();
}

/** 3MF for slicers (PrusaSlicer, Bambu Studio, Cura): one object per body, in millimetres. */
export async function export3mf(download: (data: ArrayBuffer, name: string, type: string) => void, base: string): Promise<boolean> {
  store.toast(store.t('toast.exportingCad'));
  try {
    const objs = await printObjects();
    if (!objs.length) {
      store.toast(store.t('toast.exportEmpty'), 'error');
      return false;
    }
    const bytes = meshesTo3mf(objs, store.getState().doc.name || 'FORMA');
    const name = `${base}.3mf`;
    download(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, name, 'model/3mf');
    store.toast(store.t('toast.exportedCad', { name }));
    return true;
  } catch (e) {
    store.toast(store.t('toast.exportFailed', { msg: e instanceof Error ? e.message : String(e) }), 'error');
    return false;
  }
}
