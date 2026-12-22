import type { BodyResult, DrawingViewName, ProjectedView, SectionCut } from './occ';
import { specKey, type BodySpec } from './spec';
import type { KernelRequest } from './worker';

type DistributiveOmit<T, K extends keyof T> = T extends unknown ? Omit<T, K> : never;
type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void };

/**
 * Talks to the OpenCascade worker. Mesh results are cached by spec; while the worker is busy only the
 * newest request per body is kept, so dragging stays responsive.
 */
class KernelClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private cache = new Map<string, BodyResult>();
  private busy = false;
  private queue = new Map<string, { key: string; spec: BodySpec }>();
  private requested = new Set<string>();
  private listeners = new Set<() => void>();
  status: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';

  private ensure() {
    if (this.worker) return this.worker;
    this.status = 'loading';
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e) => {
      const msg = e.data as { id: number; ok: boolean; key?: string; result?: BodyResult; data?: ArrayBuffer; error?: string };
      const p = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      if (msg.ok) {
        this.status = 'ready';
        if (msg.key && msg.result) this.cache.set(msg.key, msg.result);
        p?.resolve(msg.data ?? msg.result);
      } else p?.reject(new Error(msg.error));
    };
    this.worker.onerror = () => {
      this.status = 'failed';
    };
    return this.worker;
  }

  private send<T>(req: DistributiveOmit<KernelRequest, 'id'>, transfer: Transferable[] = []): Promise<T> {
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
      this.ensure().postMessage({ ...req, id }, transfer);
    });
  }

  /** Loads the kernel ahead of time (22 MB), while the user still looks at the start card. */
  warm(): Promise<unknown> {
    return this.worker ? Promise.resolve() : this.send({ type: 'warm' }).catch(() => undefined);
  }

  onChange(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Cached result, or null (and the body is scheduled). */
  get(spec: BodySpec): BodyResult | null {
    const key = specKey(spec);
    const hit = this.cache.get(key);
    if (hit) return hit;
    if (!this.requested.has(key)) {
      this.queue.set(spec.id, { key, spec });
      this.pump();
    }
    return null;
  }

  private async pump() {
    if (this.busy) return;
    const next = this.queue.values().next().value;
    if (!next) return;
    this.queue.delete(next.spec.id);
    this.busy = true;
    this.requested.add(next.key);
    try {
      await this.send<BodyResult>({ type: 'mesh', key: next.key, spec: next.spec });
    } catch {
      this.cache.set(next.key, { mesh: null, errors: [{ featureId: next.spec.id, code: 'kernel' }] });
    }
    this.busy = false;
    if (this.cache.size > 300) {
      const first = this.cache.keys().next().value;
      if (first) this.cache.delete(first);
    }
    this.listeners.forEach((l) => l());
    this.pump();
  }

  /** Exact mesh of a body, computed now if it is not cached yet. */
  async meshNow(spec: BodySpec): Promise<BodyResult> {
    const key = specKey(spec);
    const hit = this.cache.get(key);
    if (hit) return hit;
    const res = await this.send<BodyResult>({ type: 'mesh', key, spec });
    return res;
  }

  /** Hidden-line views (front, top, left, iso) for a technical drawing. */
  project(specs: BodySpec[], views?: DrawingViewName[], cut?: SectionCut): Promise<ProjectedView[]> {
    return this.send<ProjectedView[]>({ type: 'project', specs, views, cut });
  }

  /** Reads a STEP/STL file once: world bounding box (metres) and volume (m³). */
  inspect(imported: NonNullable<BodySpec['imported']>): Promise<{ min: [number, number, number]; max: [number, number, number]; volume: number }> {
    return this.send({ type: 'inspect', imported });
  }

  /** Mass properties for density 1 (OCC axes, metres). */
  props(spec: BodySpec): Promise<import('../core/measure').KernelProps> {
    return this.send({ type: 'props', spec });
  }

  /** Pairs of bodies that overlap (collision check). */
  interference(specs: BodySpec[]): Promise<import('./occ').Interference[]> {
    return this.send({ type: 'interference', specs });
  }

  export(specs: BodySpec[], format: 'step' | 'stl'): Promise<ArrayBuffer> {
    return this.send<ArrayBuffer>({ type: 'export', specs, format });
  }
}

export const kernel = new KernelClient();
