/// <reference lib="webworker" />
import * as replicad from 'replicad';
import opencascade from 'replicad-opencascadejs';
import wasmUrl from 'replicad-opencascadejs/wasm?url';
import { bodyProps, buildBody, exportBodies, inspectImport, interferences, loadImports, projectBodies, type DrawingViewName, type SectionCut } from './occ';
import type { BodySpec } from './spec';

const ready = (async () => {
  const oc = await (opencascade as unknown as (o: object) => Promise<unknown>)({ locateFile: () => wasmUrl });
  replicad.setOC(oc as never);
})();

export type KernelRequest =
  /** only loads the kernel, so the first real body does not wait for it */
  | { id: number; type: 'warm' }
  | { id: number; type: 'mesh'; key: string; spec: BodySpec }
  | { id: number; type: 'export'; specs: BodySpec[]; format: 'step' | 'stl' }
  | { id: number; type: 'project'; specs: BodySpec[]; views?: DrawingViewName[]; cut?: SectionCut }
  | { id: number; type: 'inspect'; imported: NonNullable<BodySpec['imported']> }
  | { id: number; type: 'props'; spec: BodySpec }
  | { id: number; type: 'interference'; specs: BodySpec[] };

self.onmessage = async (e: MessageEvent<KernelRequest>) => {
  const msg = e.data;
  try {
    await ready;
    if (msg.type === 'warm') {
      self.postMessage({ id: msg.id, ok: true });
      return;
    }
    if (msg.type === 'inspect') {
      self.postMessage({ id: msg.id, ok: true, data: await inspectImport(replicad, msg.imported) });
      return;
    }
    await loadImports(replicad, msg.type === 'mesh' || msg.type === 'props' ? [msg.spec] : msg.specs);
    if (msg.type === 'props') {
      self.postMessage({ id: msg.id, ok: true, data: bodyProps(replicad, msg.spec) });
    } else if (msg.type === 'mesh') {
      const result = buildBody(replicad, msg.spec);
      const m = result.mesh;
      self.postMessage({ id: msg.id, ok: true, key: msg.key, result }, m ? [m.positions.buffer, m.normals.buffer, m.indices.buffer, m.edges.buffer] : []);
    } else if (msg.type === 'interference') {
      self.postMessage({ id: msg.id, ok: true, data: interferences(replicad, msg.specs) });
    } else if (msg.type === 'project') {
      self.postMessage({ id: msg.id, ok: true, data: projectBodies(replicad, msg.specs, msg.views, msg.cut) });
    } else {
      const data = await exportBodies(replicad, msg.specs, msg.format);
      self.postMessage({ id: msg.id, ok: true, data }, [data]);
    }
  } catch (err) {
    self.postMessage({ id: msg.id, ok: false, error: String(err) });
  }
};
