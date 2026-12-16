/// <reference lib="webworker" />
import * as replicad from 'replicad';
import opencascade from 'replicad-opencascadejs';
import wasmUrl from 'replicad-opencascadejs/wasm?url';
import { buildBody, exportBodies, projectBodies, type DrawingViewName, type SectionCut } from './occ';
import type { BodySpec } from './spec';

const ready = (async () => {
  const oc = await (opencascade as unknown as (o: object) => Promise<unknown>)({ locateFile: () => wasmUrl });
  replicad.setOC(oc as never);
})();

export type KernelRequest =
  | { id: number; type: 'mesh'; key: string; spec: BodySpec }
  | { id: number; type: 'export'; specs: BodySpec[]; format: 'step' | 'stl' }
  | { id: number; type: 'project'; specs: BodySpec[]; views?: DrawingViewName[]; cut?: SectionCut };

self.onmessage = async (e: MessageEvent<KernelRequest>) => {
  const msg = e.data;
  try {
    await ready;
    if (msg.type === 'mesh') {
      const result = buildBody(replicad, msg.spec);
      const m = result.mesh;
      self.postMessage({ id: msg.id, ok: true, key: msg.key, result }, m ? [m.positions.buffer, m.normals.buffer, m.indices.buffer, m.edges.buffer] : []);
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
