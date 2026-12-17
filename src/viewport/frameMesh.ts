import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { memberPoint, type Frame } from '../core/frames';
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
  return mergeGeometries(parts, false) ?? new THREE.BufferGeometry();
}
