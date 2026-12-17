import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { memberPoint, type Frame } from '../core/frames';
import type { Vec3 } from '../core/model';
import { expandPolyline } from '../core/sketch';

/**
 * Preview of a weldment before the CAD kernel answers: each member's section extruded along its axis,
 * the end-cap vertices moved onto the mitre planes (exact, the side walls are ruled along the axis).
 */
export function frameGeometry(frame: Frame): THREE.BufferGeometry {
  const ring = (r: { points: { x: number; y: number }[]; bulges: number[] }) => expandPolyline(r.points, true, r.bulges).map((p) => new THREE.Vector2(p.x, p.y));
  const shape = new THREE.Shape(ring(frame.section.outer));
  if (frame.section.inner) shape.holes.push(new THREE.Path(ring(frame.section.inner)));
  const parts = frame.members.map((m) => {
    const depth = m.length + m.ext0 + m.ext1;
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 12 }).toNonIndexed();
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i);
      // caps sit exactly at 0 and depth; everything in between keeps its place along the axis
      const along = z <= 1e-9 ? 0 : z >= depth - 1e-9 ? m.length : z - m.ext0;
      const w = memberPoint(m, pos.getX(i), pos.getY(i), along);
      pos.setXYZ(i, w.x, w.y, w.z);
    }
    g.clearGroups();
    g.deleteAttribute('uv');
    g.computeVertexNormals();
    return g;
  });
  // fillet welds: triangular prisms along the seams
  if (frame.welds?.length) {
    const pos: number[] = [];
    let mid: Vec3 = { x: 0, y: 0, z: 0 };
    // each face looks away from the middle of its bead
    const tri = (a: Vec3, b: Vec3, c: Vec3) => {
      const u = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
      const v = { x: c.x - a.x, y: c.y - a.y, z: c.z - a.z };
      const n = { x: u.y * v.z - u.z * v.y, y: u.z * v.x - u.x * v.z, z: u.x * v.y - u.y * v.x };
      const out = n.x * (a.x - mid.x) + n.y * (a.y - mid.y) + n.z * (a.z - mid.z) >= 0;
      const [q, r] = out ? [b, c] : [c, b];
      pos.push(a.x, a.y, a.z, q.x, q.y, q.z, r.x, r.y, r.z);
    };
    for (const w of frame.welds) {
      const [a, b, c] = w.tri;
      mid = { x: (a.x + b.x + c.x) / 3 + w.along.x / 2, y: (a.y + b.y + c.y) / 3 + w.along.y / 2, z: (a.z + b.z + c.z) / 3 + w.along.z / 2 };
      const [a2, b2, c2] = w.tri.map((p) => ({ x: p.x + w.along.x, y: p.y + w.along.y, z: p.z + w.along.z }));
      tri(a, c, b);
      tri(a2, b2, c2);
      for (const [p, q, p2, q2] of [[a, b, a2, b2], [b, c, b2, c2], [c, a, c2, a2]]) {
        tri(p, q, q2);
        tri(p, q2, p2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    parts.push(g);
  }
  return mergeGeometries(parts, false) ?? new THREE.BufferGeometry();
}
