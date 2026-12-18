import * as THREE from 'three';
import type { FormaDocument, HoleFeature } from '../core/model';
import { STD_SIZES, defaultLength } from '../core/stdparts';

/**
 * What SolidWorks shows around holes: the cosmetic thread (a shaded band with a helix inside the tapped
 * hole and the ¾ circle of the nominal size at its mouth, as in ISO 6410) and, while the hole window
 * is open, the matching screw as a see-through ghost so you see what goes in.
 */

/** Coarse thread pitch (mm) per ISO 261. */
export const PITCH: Record<string, number> = { M3: 0.5, M4: 0.7, M5: 0.8, M6: 1, M8: 1.25, M10: 1.5, M12: 1.75, M16: 2, M20: 2.5, M24: 3, M30: 3.5 };

/** Nominal diameter in metres from a label like "M6". */
export function nominal(thread?: string): number | null {
  const m = thread?.match(/^M(\d+(?:[.,]\d+)?)/i);
  return m ? Number(m[1].replace(',', '.')) / 1000 : null;
}

/** Length of the hole: its depth, or how far the axis runs through the body's box. */
export function holeLength(h: HoleFeature, box: THREE.Box3 | null): number {
  if (h.depth !== undefined) return h.depth;
  if (!box || box.isEmpty()) return 0.02;
  const dir = new THREE.Vector3(-h.normal.x, -h.normal.y, -h.normal.z).normalize();
  const start = new THREE.Vector3(h.point.x, h.point.y, h.point.z).addScaledVector(dir, -1e-4);
  // exit of the ray from the box (slab method)
  let tMax = Infinity;
  for (const k of ['x', 'y', 'z'] as const) {
    if (Math.abs(dir[k]) < 1e-12) continue;
    const t1 = (box.min[k] - start[k]) / dir[k];
    const t2 = (box.max[k] - start[k]) / dir[k];
    tMax = Math.min(tMax, Math.max(t1, t2));
  }
  return Number.isFinite(tMax) && tMax > 0 ? tMax : 0.02;
}

/** Matrix that maps local +y (axis into the material) and local origin onto the hole. */
function holeFrame(h: HoleFeature): THREE.Matrix4 {
  const axis = new THREE.Vector3(-h.normal.x, -h.normal.y, -h.normal.z).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
  return new THREE.Matrix4().compose(new THREE.Vector3(h.point.x, h.point.y, h.point.z), q, new THREE.Vector3(1, 1, 1));
}

function helix(r: number, pitch: number, from: number, to: number, color: number, opacity: number): THREE.Line {
  const pts: THREE.Vector3[] = [];
  const turns = Math.max(1, (to - from) / pitch);
  const n = Math.min(4000, Math.ceil(turns * 24));
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * turns * Math.PI * 2;
    pts.push(new THREE.Vector3(r * Math.cos(a), from + (i / n) * (to - from), r * Math.sin(a)));
  }
  return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, transparent: true, opacity }));
}

/** Cosmetic thread of a tapped hole (local frame: y into the material). */
function cosmeticThread(h: HoleFeature, length: number): THREE.Group {
  const g = new THREE.Group();
  const d = nominal(h.thread) ?? h.diameter * 1.2;
  const pitch = (PITCH[h.thread ?? ''] ?? d * 1000 * 0.15) / 1000;
  const r = (h.diameter / 2) * 0.985;
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(r, r, length, 32, 1, true).translate(0, length / 2, 0),
    new THREE.MeshBasicMaterial({ color: 0xc8a23a, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }),
  );
  g.add(band, helix(r * 0.995, pitch, 0, length, 0x8a6a12, 0.9));
  // ¾ circle of the nominal size at the mouth (ISO 6410 view on the thread)
  const arc: THREE.Vector3[] = [];
  for (let i = 0; i <= 48; i++) {
    const a = Math.PI * 0.25 + (i / 48) * Math.PI * 1.5;
    arc.push(new THREE.Vector3((d / 2) * Math.cos(a), -2e-5, (d / 2) * Math.sin(a)));
  }
  g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(arc), new THREE.LineBasicMaterial({ color: 0x8a6a12 })));
  g.userData.kind = 'cosmeticThread';
  return g;
}

/** See-through screw for the hole being placed (ISO 4017 hex bolt, ISO 4762 cap screw, ISO 10642 countersunk). */
export function screwGhost(h: HoleFeature, length: number): THREE.Group {
  const g = new THREE.Group();
  const size = h.thread ?? 'M6';
  const st = STD_SIZES[size] ?? STD_SIZES.M6;
  const d = st.d / 1000;
  // x-ray look: the screw stays visible inside the material
  const mat = new THREE.MeshStandardMaterial({ color: 0x6f9be8, metalness: 0.3, roughness: 0.4, transparent: true, opacity: 0.5, depthWrite: false, depthTest: false });
  const L = Math.max(defaultLength(size) / 1000, Math.min(length, 0.2));
  let top = 0; // where the shank starts (local y, into the material)
  if (h.kind === 'counterbore') {
    const k = d; // ISO 4762: head height = d
    const sink = h.headDepth ?? k;
    top = sink;
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(st.dk / 2000, st.dk / 2000, k, 32).translate(0, sink - k / 2, 0), mat));
  } else if (h.kind === 'countersink') {
    const dk = (h.headDiameter ?? 2 * d);
    const hk = (dk - d) / 2;
    top = hk;
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(d / 2, dk / 2, hk, 32).translate(0, hk / 2, 0), mat));
  } else {
    // hex head sitting on the face
    const k = st.k / 1000;
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(st.s / 1000 / Math.sqrt(3), st.s / 1000 / Math.sqrt(3), k, 6).translate(0, -k / 2, 0), mat));
  }
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(d / 2, d / 2, L, 24).translate(0, top + L / 2, 0), mat));
  g.add(helix(d / 2 * 1.01, (PITCH[size] ?? 1) / 1000, top + L * 0.3, top + L, 0x2f5fb8, 0.8));
  g.traverse((o) => {
    o.renderOrder = 20;
    const m = (o as THREE.Mesh).material as THREE.Material | undefined;
    if (m) m.depthTest = false;
  });
  g.userData.kind = 'screwGhost';
  return g;
}

/** All hole decorations of the model; `ghostFor` = hole whose screw is shown. */
export function buildHoleDecor(
  doc: FormaDocument,
  boxOf: (body: string) => THREE.Box3 | null,
  ghostFor: string | null,
  placeOf: (body: string) => THREE.Matrix4 | null = () => null,
): THREE.Group {
  const out = new THREE.Group();
  for (const f of doc.features) {
    if (f.type !== 'hole') continue;
    const len = holeLength(f, boxOf(f.target));
    const frame = holeFrame(f);
    // a hole in a moved/turned assembly part moves with its body
    const place = placeOf(f.target);
    if (place) frame.premultiply(place);
    if (f.kind === 'thread' && !f.modelled) {
      const c = cosmeticThread(f, len);
      c.applyMatrix4(frame);
      out.add(c);
    }
    if (f.id === ghostFor) {
      const s = screwGhost(f, len);
      s.applyMatrix4(frame);
      out.add(s);
    }
  }
  return out;
}

/**
 * Cosmetic external threads (ISO 6410 in 3D): a shaded band just outside the round face with the
 * helix on it, from the start end along the axis. Modelled threads are real geometry and get none.
 */
export function externalThreadDecor(list: { t: { size: string; length: number; modelled?: boolean }; start: [number, number, number]; dir: [number, number, number] }[]): THREE.Group[] {
  const out: THREE.Group[] = [];
  for (const { t, start, dir } of list) {
    if (t.modelled) continue;
    const d = nominal(t.size);
    if (!d) continue;
    const r = (d / 2) * 1.006;
    const pitch = (PITCH[t.size] ?? d * 150) / 1000;
    const g = new THREE.Group();
    g.add(
      new THREE.Mesh(
        new THREE.CylinderGeometry(r, r, t.length, 32, 1, true).translate(0, t.length / 2, 0),
        new THREE.MeshBasicMaterial({ color: 0xc8a23a, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false }),
      ),
      helix(r * 1.002, pitch, 0, t.length, 0x8a6a12, 0.85),
    );
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...dir).normalize());
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...start), q, new THREE.Vector3(1, 1, 1)));
    g.userData.kind = 'externalThread';
    out.push(g);
  }
  return out;
}
