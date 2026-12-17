/**
 * Part labels (callouts): a name tag above each part of the assembly with a thin leader line down to
 * the part, like the labelled parts in a design review. Shown when `labels` is on in the store.
 */
import * as THREE from 'three';
import type { FormaDocument } from '../core/model';
import type { SolidShape } from '../core/rebuild';

export interface LabelTarget {
  id: string;
  name: string;
  bodies: string[];
}

/** What gets a label: the parts of the assembly, or else every body by its feature name. */
export function labelTargets(doc: FormaDocument, solids: SolidShape[]): LabelTarget[] {
  if (doc.parts?.length) return doc.parts.filter((p) => p.bodies.length).map((p) => ({ id: p.id, name: p.name, bodies: p.bodies }));
  return solids
    .filter((x) => !x.copyOf)
    .map((x) => ({ id: x.id, name: doc.features.find((f) => f.id === x.id)?.name ?? x.id, bodies: [x.id] }));
}

export class PartLabels {
  readonly layer: HTMLDivElement;
  private items: { t: LabelTarget; el: HTMLDivElement; line: SVGLineElement; box: THREE.Box3 | null }[] = [];
  private svg: SVGSVGElement;

  constructor(container: HTMLElement) {
    this.layer = document.createElement('div');
    this.layer.className = 'label-layer';
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.classList.add('label-lines');
    this.layer.appendChild(this.svg);
    container.appendChild(this.layer);
  }

  set(targets: LabelTarget[]) {
    for (const it of this.items) {
      it.el.remove();
      it.line.remove();
    }
    this.items = targets.map((t) => {
      const el = document.createElement('div');
      el.className = 'part-label';
      el.textContent = t.name;
      el.dataset.testid = 'part-label';
      this.layer.appendChild(el);
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      this.svg.appendChild(line);
      return { t, el, line, box: null };
    });
    this.layer.toggleAttribute('hidden', !targets.length);
  }

  /** Bounding boxes come from the meshes (they can arrive later from the kernel). */
  measure(boxOf: (bodies: string[]) => THREE.Box3 | null) {
    for (const it of this.items) it.box = boxOf(it.t.bodies);
  }

  get count() {
    return this.items.length;
  }

  position(toScreen: (p: THREE.Vector3) => { x: number; y: number }, W: number, H: number) {
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    const rows = this.items
      .map((it) => {
        if (!it.box) return null;
        const c = it.box.getCenter(new THREE.Vector3());
        const anchor = toScreen(c);
        const top = toScreen(new THREE.Vector3(c.x, it.box.max.y, c.z));
        return { it, anchor, y: Math.min(top.y, anchor.y) - 36 };
      })
      .filter((r): r is NonNullable<typeof r> => !!r)
      .sort((a, b) => a.y - b.y);
    for (const r of rows) {
      const w = r.it.el.offsetWidth;
      const h = r.it.el.offsetHeight;
      let x = Math.min(Math.max(r.anchor.x, w / 2 + 4), W - w / 2 - 4);
      let y = Math.min(Math.max(r.y, h / 2 + 4), H - h / 2 - 4);
      // labels that would overlap move up, then sideways
      for (let k = 0; k < 8; k++) {
        const hit = placed.find((o) => Math.abs(o.x - x) < (o.w + w) / 2 + 4 && Math.abs(o.y - y) < (o.h + h) / 2 + 4);
        if (!hit) break;
        if (hit.y - h - 4 > h / 2) y = hit.y - (hit.h + h) / 2 - 4;
        else x = hit.x + (hit.w + w) / 2 + 6;
      }
      placed.push({ x, y, w, h });
      r.it.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -50%)`;
      r.it.el.style.visibility = '';
      const l = r.it.line;
      l.setAttribute('x1', String(Math.round(x)));
      l.setAttribute('y1', String(Math.round(y + h / 2)));
      l.setAttribute('x2', String(Math.round(r.anchor.x)));
      l.setAttribute('y2', String(Math.round(r.anchor.y)));
    }
    for (const it of this.items) if (!it.box) it.el.style.visibility = 'hidden';
  }

  dispose() {
    this.layer.remove();
  }
}
