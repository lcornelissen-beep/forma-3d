/**
 * Tolerance notes on the 3D model (PMI): a small tag beside each picked face with a leader to it,
 * pushed out along the face normal on screen so it never covers the face it belongs to.
 */
import * as THREE from 'three';
import type { V3 } from '../core/placement';

export interface PmiItem {
  id: string;
  kind: 'fit' | 'gdt' | 'datum' | 'surface';
  text: string;
  p: V3;
  n: V3;
}

export class PmiLabels {
  readonly layer: HTMLDivElement;
  private svg: SVGSVGElement;
  private items: { it: PmiItem; el: HTMLDivElement; line: SVGLineElement; dot: SVGCircleElement }[] = [];

  constructor(container: HTMLElement) {
    this.layer = document.createElement('div');
    this.layer.className = 'label-layer pmi-layer';
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.classList.add('label-lines', 'pmi-lines');
    this.layer.appendChild(this.svg);
    container.appendChild(this.layer);
    this.layer.hidden = true;
  }

  get count() {
    return this.items.length;
  }

  set(list: PmiItem[]) {
    const key = (x: PmiItem) => `${x.id}|${x.text}|${x.p.join(',')}|${x.n.join(',')}`;
    if (list.length === this.items.length && list.every((x, i) => key(x) === key(this.items[i].it))) return;
    for (const x of this.items) {
      x.el.remove();
      x.line.remove();
      x.dot.remove();
    }
    this.items = list.map((it) => {
      const el = document.createElement('div');
      el.className = `pmi-label ${it.kind}`;
      el.dataset.testid = 'pmi-label';
      if (it.kind === 'gdt') {
        // frame cells: symbol | value | datum
        for (const part of splitFrame(it.text)) {
          const c = document.createElement('span');
          c.textContent = part;
          el.appendChild(c);
        }
      } else el.textContent = it.text;
      this.layer.appendChild(el);
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      dot.setAttribute('r', '2.5');
      this.svg.append(line, dot);
      return { it, el, line, dot };
    });
    this.layer.hidden = !list.length;
  }

  position(toScreen: (p: THREE.Vector3) => { x: number; y: number }, W: number, H: number, size: number) {
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    for (const x of this.items) {
      const p = new THREE.Vector3(...x.it.p);
      const a = toScreen(p);
      const b = toScreen(p.clone().add(new THREE.Vector3(...x.it.n).multiplyScalar(size)));
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      const l = Math.hypot(dx, dy);
      // face seen head-on: go up and to the right
      if (l < 6) [dx, dy] = [0.6, -0.8];
      else [dx, dy] = [dx / l, dy / l];
      const w = x.el.offsetWidth;
      const h = x.el.offsetHeight;
      let cx = a.x + dx * (46 + w / 2);
      let cy = a.y + dy * (34 + h / 2);
      for (let k = 0; k < 8; k++) {
        const hit = placed.find((o) => Math.abs(o.x - cx) < (o.w + w) / 2 + 4 && Math.abs(o.y - cy) < (o.h + h) / 2 + 3);
        if (!hit) break;
        cy = hit.y + (dy >= 0 ? 1 : -1) * ((hit.h + h) / 2 + 4);
      }
      cx = Math.min(Math.max(cx, w / 2 + 4), W - w / 2 - 4);
      cy = Math.min(Math.max(cy, h / 2 + 4), H - h / 2 - 4);
      placed.push({ x: cx, y: cy, w, h });
      x.el.style.transform = `translate(${Math.round(cx)}px, ${Math.round(cy)}px) translate(-50%, -50%)`;
      // leader from the tag's nearest edge to the face
      const ex = cx - Math.sign(dx) * Math.min(w / 2, Math.abs((h / 2) * (dx / (dy || 1e-9))));
      const ey = cy - Math.sign(dy) * Math.min(h / 2, Math.abs((w / 2) * (dy / (dx || 1e-9))));
      x.line.setAttribute('x1', String(Math.round(ex)));
      x.line.setAttribute('y1', String(Math.round(ey)));
      x.line.setAttribute('x2', String(Math.round(a.x)));
      x.line.setAttribute('y2', String(Math.round(a.y)));
      x.dot.setAttribute('cx', String(Math.round(a.x)));
      x.dot.setAttribute('cy', String(Math.round(a.y)));
    }
  }

  dispose() {
    this.layer.remove();
  }
}

/** "⊥ 0,02 | A" → ["⊥", "0,02", "A"]; "⏥ 0,05" → ["⏥", "0,05"]. */
function splitFrame(text: string): string[] {
  const [head, datum] = text.split(' | ');
  const i = head.indexOf(' ');
  const cells = i > 0 ? [head.slice(0, i), head.slice(i + 1)] : [head];
  return datum ? [...cells, datum] : cells;
}
