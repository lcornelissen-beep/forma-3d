/**
 * Builds B-rep bodies with OpenCascade (through replicad). Environment independent: the caller
 * initialises OpenCascade and passes the replicad module, so this runs in a Web Worker and in tests.
 *
 * Coordinates: FORMA plan (x, y) with world Y up. OCC uses Z up. We draw with OCC (x, -planY) and
 * map OCC (X, Y, Z) → three.js (X, Z, -Y), which is a proper rotation (keeps triangle winding).
 */
import type * as Replicad from 'replicad';
import { segmentMid } from '../core/sketch';
import { parseStl } from '../io/stl';
import type { BodySpec, PatternSpec, ProfileSpec } from './spec';

type R = typeof Replicad;
type Shape = Replicad.Shape3D;

export interface MeshData {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  edges: Float32Array;
}

export interface KernelError {
  featureId: string;
  code: 'fillet-radius' | 'edge-lost' | 'shell-thickness' | 'split-plane' | 'face-move' | 'mold-geometry' | 'kernel';
}

export interface BodyResult {
  mesh: MeshData | null;
  errors: KernelError[];
}

function drawing(r: R, p: ProfileSpec) {
  if (p.kind === 'circle') return r.drawCircle(p.r).translate([p.cx, -p.cy]);
  if (p.ellipse) {
    // drawEllipse wants the major radius first (along x); OCC has plan y flipped, so turns go the other way
    const e = p.ellipse;
    const major = Math.max(e.rx, e.ry);
    const minor = Math.min(e.rx, e.ry);
    const deg = ((e.rot + (e.rx >= e.ry ? 0 : Math.PI / 2)) * 180) / Math.PI;
    return r.drawEllipse(major, minor).rotate(-deg, [0, 0]).translate([e.cx, -e.cy]);
  }
  const pts = p.points;
  let pen = r.draw([pts[0].x, -pts[0].y]);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const bulge = p.bulges[i] ?? 0;
    if (i === pts.length - 1) {
      // closing segment
      if (Math.abs(bulge) < 1e-9) return pen.close();
      const m = segmentMid(a, b, bulge);
      return pen.threePointsArcTo([b.x, -b.y], [m.x, -m.y]).close();
    }
    if (Math.abs(bulge) < 1e-9) pen = pen.lineTo([b.x, -b.y]);
    else {
      const m = segmentMid(a, b, bulge);
      pen = pen.threePointsArcTo([b.x, -b.y], [m.x, -m.y]);
    }
  }
  return pen.close();
}

function prism(r: R, p: ProfileSpec, y0: number, y1: number, opts: { draft?: { angle: number; from: number }; thin?: number } = {}): Shape {
  const d = drawing(r, p);
  if (opts.thin) {
    // thin feature: the outline minus the outline moved inwards by the wall thickness
    const ring = d.cut(d.offset(-opts.thin));
    return ring.sketchOnPlane('XY', y0).extrude(y1 - y0) as Shape;
  }
  if (opts.draft) {
    // draft: the far end is the outline moved inwards by tan(angle) · height; both ends lofted with straight walls
    const { angle, from } = opts.draft;
    const atBottom = Math.abs(from - y0) <= Math.abs(from - y1);
    const far = atBottom ? y1 : y0;
    const inset = Math.tan((angle * Math.PI) / 180) * Math.abs(far - from);
    const small = d.offset(-inset);
    const a = (atBottom ? d : small).sketchOnPlane('XY', y0);
    const b = (atBottom ? small : d).sketchOnPlane('XY', y1);
    return (a as unknown as { loftWith(o: unknown, c?: unknown): Shape }).loftWith(b, { ruled: true });
  }
  return d.sketchOnPlane('XY', y0).extrude(y1 - y0) as Shape;
}

/** Dome over a profile at height `y`: sections inset like a quarter ellipse whose half width is the profile's inradius. */
function domeShape(r: R, p: ProfileSpec, y: number, height: number): Shape {
  const base = drawing(r, p);
  const inradius = inradiusOf(p);
  const steps = [0, 0.35, 0.6, 0.8, 0.93, 1];
  const sections = steps.map((k) => {
    const inset = inradius * 0.9 * (1 - Math.sqrt(1 - k * k));
    const h = height * k;
    return (inset > 1e-6 ? base.offset(-inset) : base).sketchOnPlane('XY', y + h);
  });
  const [first, ...rest] = sections;
  const loft = (first as unknown as { loftWith(o: unknown[], c?: unknown): Shape }).loftWith(rest, { ruled: false });
  return loft;
}

/** Rough inradius of a profile: circle radius, or half the smaller side of the bounding box. */
function inradiusOf(p: ProfileSpec): number {
  if (p.kind === 'circle') return p.r;
  const xs = p.points.map((q) => q.x);
  const ys = p.points.map((q) => q.y);
  return Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2;
}

type V3 = { x: number; y: number; z: number };
/** World (x, height, plan y) → OCC (x, −plan y, height). */
const occ = (v: V3): [number, number, number] => [v.x, -v.z, v.y];

/**
 * Weldment: every member is its section (with the tube's hole) extruded along its axis, the mitred ends
 * cut by their planes; all members as one compound.
 */
function framed(r: R, fr: NonNullable<BodySpec['frame']>): Shape {
  const sec = fr.section;
  // drawing() flips y (plan → OCC); the member plane's local y is the section's up, so flip it back first
  const flip = (ring: { points: { x: number; y: number }[]; bulges: number[] }): ProfileSpec => ({ kind: 'poly', points: ring.points.map((p) => ({ x: p.x, y: -p.y })), bulges: ring.bulges });
  const shapes: Shape[] = [];
  for (const m of fr.members) {
    const s0 = { x: m.start.x - m.dir.x * m.ext0, y: m.start.y - m.dir.y * m.ext0, z: m.start.z - m.dir.z * m.ext0 };
    const plane = new r.Plane(occ(s0), occ(m.x), occ(m.dir));
    let d = sec.circle ? r.drawCircle(sec.circle.r) : drawing(r, flip(sec.outer));
    if (sec.circle && sec.circle.ri > 0) d = d.cut(r.drawCircle(sec.circle.ri));
    else if (sec.inner) d = d.cut(drawing(r, flip(sec.inner)));
    let shape = (d.sketchOnPlane(plane) as Replicad.Sketch).extrude(m.length + m.ext0 + m.ext1) as Shape;
    const big = 4 * (m.length + m.ext0 + m.ext1) + 1;
    for (const c of [m.cut0, m.cut1]) {
      if (!c) continue;
      // a large block on the outer side of the end plane
      const n = c.normal;
      const helper = Math.abs(n.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
      const xd = { x: helper.y * n.z - helper.z * n.y, y: helper.z * n.x - helper.x * n.z, z: helper.x * n.y - helper.y * n.x };
      const cutPlane = new r.Plane(occ(c.point), occ(xd), occ(n));
      const block = (r.drawRectangle(big, big).sketchOnPlane(cutPlane) as Replicad.Sketch).extrude(big) as Shape;
      shape = shape.cut(block) as Shape;
    }
    shapes.push(shape);
  }
  // fillet welds: each bead is its triangle swept along the seam
  for (const w of fr.welds ?? []) {
    const L = Math.hypot(w.along.x, w.along.y, w.along.z);
    if (L < 1e-9) continue;
    const [p0, p1, p2] = w.tri;
    const nrm = { x: w.along.x / L, y: w.along.y / L, z: w.along.z / L };
    const e1 = { x: p1.x - p0.x, y: p1.y - p0.y, z: p1.z - p0.z };
    const z = Math.hypot(e1.x, e1.y, e1.z);
    const xd = { x: e1.x / z, y: e1.y / z, z: e1.z / z };
    // local y = normal × x
    const ly = { x: nrm.y * xd.z - nrm.z * xd.y, y: nrm.z * xd.x - nrm.x * xd.z, z: nrm.x * xd.y - nrm.y * xd.x };
    const e2 = { x: p2.x - p0.x, y: p2.y - p0.y, z: p2.z - p0.z };
    const u = e2.x * xd.x + e2.y * xd.y + e2.z * xd.z;
    const v = e2.x * ly.x + e2.y * ly.y + e2.z * ly.z;
    const plane = new r.Plane(occ(p0), occ(xd), occ(nrm));
    const tri = r.draw([0, 0]).lineTo([z, 0]).lineTo([u, v]).close();
    shapes.push((tri.sketchOnPlane(plane) as Replicad.Sketch).extrude(L) as Shape);
  }
  return shapes.length === 1 ? shapes[0] : (r.makeCompound(shapes) as unknown as Shape);
}

/** Vertical profile (u, height) swept along w = (−u.y, u.x) in plan. OCC: plan (x, y) → (x, −y, height). */
function sweptSide(r: R, side: NonNullable<BodySpec['side']>): Shape {
  const pts = side.points;
  let pen = r.draw([pts[0].x, pts[0].y]);
  for (let i = 1; i < pts.length; i++) pen = pen.lineTo([pts[i].x, pts[i].y]);
  const xDir: [number, number, number] = [side.u.x, -side.u.y, 0];
  // normal = w·cos(tilt) + up·sin(tilt) with w = (−u.y, u.x) in plan; the local y axis (normal × xDir) runs up the plane
  const t = side.tilt ?? 0;
  const normal: [number, number, number] = [-side.u.y * Math.cos(t), -side.u.x * Math.cos(t), Math.sin(t)];
  const plane = new r.Plane([side.origin.x, -side.origin.y, side.base ?? 0], xDir, normal);
  return pen.close().sketchOnPlane(plane).extrude(side.length) as Shape;
}

/** Revolve a (radius, height) chain around the vertical axis through the plan point `axis`. */
function revolved(r: R, rv: NonNullable<BodySpec['revolve']>, e: number): Shape {
  // the drawing is mapped onto a vertical plane: local x → OCC +X (radius), local y → OCC +Z (height)
  const prof: ProfileSpec = { kind: 'poly', points: rv.chain.points.map((p) => ({ x: p.x, y: -p.y })), bulges: rv.chain.bulges.map((b) => -b) };
  const foot = rv.lie ? (rv.foot ?? e) : e;
  const origin: [number, number, number] = [rv.axis.x, -rv.axis.y, foot];
  const plane = new r.Plane(origin, [1, 0, 0], [0, -1, 0]);
  const up = drawing(r, prof).sketchOnPlane(plane).revolve([0, 0, 1], { origin, angle: rv.angle }) as Shape;
  // lying lathe part: OCC +Z (up) turns onto +X (about +Y) or onto world +z = OCC −Y (about +X)
  if (rv.lie === 'x') return up.rotate(90, origin, [0, 1, 0]) as Shape;
  if (rv.lie === 'z') return up.rotate(90, origin, [1, 0, 0]) as Shape;
  return up;
}

/** Open or closed path drawing in plan (OCC: x, −y); splines are interpolated exactly. */
function pathDrawing(r: R, sw: NonNullable<BodySpec['sweep']>) {
  if (sw.smooth) {
    const pts = sw.smooth.map((p) => [p.x, -p.y] as [number, number]);
    if (sw.closed) pts.push(pts[0]);
    return r.drawPointsInterpolation(pts);
  }
  const pts = sw.path.points;
  let pen = r.draw([pts[0].x, -pts[0].y]);
  const segs = sw.closed ? pts.length : pts.length - 1;
  for (let i = 0; i < segs; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const bulge = sw.path.bulges[i] ?? 0;
    if (Math.abs(bulge) < 1e-9) pen = pen.lineTo([b.x, -b.y]);
    else {
      const m = segmentMid(a, b, bulge);
      pen = pen.threePointsArcTo([b.x, -b.y], [m.x, -m.y]);
    }
  }
  return sw.closed ? pen.close() : pen.done();
}

function swept(r: R, sw: NonNullable<BodySpec['sweep']>): Shape {
  if (!sw.closed && (sw.twist || (sw.scale !== undefined && sw.scale !== 1))) return twistedSweep(r, sw);
  const path = pathDrawing(r, sw).sketchOnPlane('XY', sw.elevation) as Replicad.Sketch;
  return path.sweepSketch((plane) => drawing(r, sw.profile).sketchOnPlane(plane) as Replicad.Sketch, { transitionMode: 'round' }) as Shape;
}

/** Profile turned by `deg` and scaled around its centre (0, 0); arcs keep their bulges. */
function turnedProfile(p: ProfileSpec, deg: number, k: number): ProfileSpec {
  if (p.kind === 'circle') return { kind: 'circle', cx: p.cx * k, cy: p.cy * k, r: p.r * k };
  const a = (deg * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return { kind: 'poly', points: p.points.map((q) => ({ x: (q.x * c - q.y * s) * k, y: (q.x * s + q.y * c) * k })), bulges: p.bulges };
}

/**
 * Sweep with a turn and/or a changing size: a smooth loft through profiles placed across the path
 * (normal = path direction, local y = up), each turned and scaled a bit more.
 */
function twistedSweep(r: R, sw: NonNullable<BodySpec['sweep']>): Shape {
  const wire = (pathDrawing(r, sw).sketchOnPlane('XY', sw.elevation) as Replicad.Sketch).wire;
  const twist = sw.twist ?? 0;
  const scale = sw.scale ?? 1;
  const n = Math.max(6, Math.min(36, Math.ceil(Math.abs(twist) / 20) + 4 + (sw.smooth || sw.path.bulges.some((b) => Math.abs(b) > 1e-9) || sw.path.points.length > 2 ? 8 : 0)));
  const sections: Replicad.Sketch[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = wire.pointAt(t);
    const d = wire.tangentAt(t).normalized();
    const plane = new r.Plane([p.x, p.y, p.z], [-d.y, d.x, 0], [d.x, d.y, d.z]);
    sections.push(drawing(r, turnedProfile(sw.profile, twist * t, 1 + (scale - 1) * t)).sketchOnPlane(plane) as Replicad.Sketch);
  }
  return sections[0].loftWith(sections.slice(1), { ruled: false }) as Shape;
}

/** Open line as a wire at height z (OCC: plan y → −y). */
function openWire(r: R, p: ProfileSpec, z: number): Replicad.Wire {
  if (p.kind !== 'poly') throw new Error('open line expected');
  const pts = p.points;
  let pen = r.draw([pts[0].x, -pts[0].y]);
  for (let i = 0; i + 1 < pts.length; i++) {
    const b = pts[i + 1];
    const bulge = p.bulges[i] ?? 0;
    if (Math.abs(bulge) < 1e-9) pen = pen.lineTo([b.x, -b.y]);
    else {
      const m = segmentMid(pts[i], b, bulge);
      pen = pen.threePointsArcTo([b.x, -b.y], [m.x, -m.y]);
    }
  }
  return (pen.done().sketchOnPlane('XY', z) as Replicad.Sketch).wire;
}

/** Closed wire through section points at height z (OCC: x, −plan y, z): a periodic B-spline or a polygon. */
function sectionWire(r: R, pts: [number, number][], z: number, smooth: boolean): Replicad.Wire {
  const P: [number, number, number][] = pts.map(([x, y]) => [x, -y, z]);
  if (!smooth) return r.assembleWire(P.map((p, i) => r.makeLine(p, P[(i + 1) % P.length])));
  const oc = r.getOC() as any;
  const plain = new oc.NCollection_Array1_gp_Pnt(1, P.length);
  P.forEach((p, i) => {
    const q = new oc.gp_Pnt(p[0], p[1], p[2]);
    plain.SetValue(i + 1, q);
    q.delete();
  });
  const arr = new oc.NCollection_HArray1_gp_Pnt(plain);
  plain.delete();
  const interp = new oc.GeomAPI_Interpolate(arr, true, 1e-9);
  interp.Perform();
  if (!interp.IsDone()) throw new Error('section curve failed');
  const edge = new oc.BRepBuilderAPI_MakeEdge(interp.Curve());
  const wire = r.assembleWire([r.cast(edge.Edge()) as unknown as Replicad.Edge]);
  interp.delete();
  edge.delete();
  return wire;
}

function lofted(r: R, l: NonNullable<BodySpec['loft']>): Shape {
  if (l.guided) {
    const wires = l.guided.sections.map((s) => sectionWire(r, s.pts, s.z, l.guided!.smooth));
    return r.loft(wires, { ruled: false }) as Shape;
  }
  if (l.thickness) {
    // surface through the two lines, thickened (upwards along its normal) into a solid
    const shell = r.loft([openWire(r, l.a, l.ea), openWire(r, l.b, l.eb)], { ruled: false }, true);
    const oc = r.getOC() as any;
    const mk = new oc.BRepOffsetAPI_MakeThickSolid();
    mk.MakeThickSolidBySimple(shell.wrapped, l.thickness);
    const solid = r.cast(mk.Shape()) as Shape;
    mk.delete();
    if (!(Math.abs(r.measureVolume(solid)) > 1e-15)) throw new Error("thicken failed");
    return solid;
  }
  const a = drawing(r, l.a).sketchOnPlane('XY', l.ea) as Replicad.Sketch;
  const b = drawing(r, l.b).sketchOnPlane('XY', l.eb) as Replicad.Sketch;
  return a.loftWith(b) as Shape;
}

/** Cutter of a hole: drawn as (radius, depth) half-section around +Z, revolved, then turned onto the hole axis. */
export function holeCutter(r: R, h: NonNullable<BodySpec['holes']>[number]): Shape {
  const rad = h.diameter / 2;
  const depth = h.depth ?? 50; // through all
  const out = 0.01; // sticks out of the face to avoid coplanar booleans
  const pts: [number, number][] = [[0, -out]];
  if (h.kind === 'countersink') {
    const rh = (h.headDiameter ?? h.diameter * 2) / 2;
    const half = (((h.angle ?? 90) / 2) * Math.PI) / 180;
    const coneDepth = (rh - rad) / Math.tan(half);
    pts.push([rh + out * Math.tan(half), -out], [rad, coneDepth]);
  } else if (h.kind === 'counterbore') {
    const rh = (h.headDiameter ?? h.diameter * 1.8) / 2;
    const hd = h.headDepth ?? h.diameter;
    pts.push([rh, -out], [rh, hd], [rad, hd]);
  } else pts.push([rad, -out]);
  pts.push([rad, depth], [0, depth]);
  let pen = r.draw(pts[0]);
  for (const p of pts.slice(1)) pen = pen.lineTo(p);
  const plane = new r.Plane([0, 0, 0], [1, 0, 0], [0, -1, 0]);
  const cutter = pen.close().sketchOnPlane(plane).revolve([0, 0, 1], { origin: [0, 0, 0] }) as Shape;
  return onHoleAxis(cutter, h);
}

/** Hole axis in OCC coordinates: into the material (−normal); world → OCC: (x, −z, y). */
function holeAxis(h: NonNullable<BodySpec['holes']>[number]): [number, number, number] {
  const d = [-h.normal.x, h.normal.z, -h.normal.y];
  const len = Math.hypot(d[0], d[1], d[2]) || 1;
  return [d[0] / len, d[1] / len, d[2] / len];
}

/**
 * Helical groove of an ISO metric internal thread (60°, flats P/8 at the root and P/4 at the crest),
 * swept along a helix from the face down to `length`, starting a little outside the face.
 */
export function threadCutter(r: R, h: NonNullable<BodySpec['holes']>[number], length: number): Shape | null {
  const g = h.threadGeo;
  if (!g || !(length > g.pitch)) return null;
  const P = g.pitch;
  const rMin = h.diameter / 2;
  const rMaj = g.major / 2;
  const over = 0.15 * P; // reaches into the drilled hole so the groove opens cleanly
  const tan30 = Math.tan(Math.PI / 6);
  const halfMin = (rMaj - rMin) * tan30 + P / 16 + over * tan30;
  const prof = r
    .draw([rMin - over, -halfMin])
    .lineTo([rMaj, -P / 16])
    .lineTo([rMaj, P / 16])
    .lineTo([rMin - over, halfMin])
    .close()
    .sketchOnPlane(new r.Plane([0, 0, -P], [1, 0, 0], [0, -1, 0])) as Replicad.Sketch;
  const helix = r.makeHelix(P, length + P, rMin - over, [0, 0, -P], [0, 0, 1]);
  const groove = r.genericSweep((prof as unknown as { wire: Replicad.Wire }).wire, helix, { frenet: true }, false) as Shape;
  return onHoleAxis(groove, h);
}

/**
 * Helical groove of an ISO metric external thread (60°, crest flat P/8, root flat P/4, depth 0.6134·P),
 * from a little outside the start end along the axis for `length`. Built in millimetres (`k` = 1000):
 * OpenCascade's fixed tolerances make the boolean with a helix sweep fail silently at metre scale.
 */
export function extThreadCutter(r: R, t: NonNullable<BodySpec['extThreads']>[number], k = 1000): Shape | null {
  const P = t.pitch * k;
  const length = t.length * k;
  if (!(length > P)) return null;
  const rMaj = (t.major / 2) * k;
  const rRoot = rMaj - 0.6134 * P;
  // 60° flanks up to the major diameter, then straight out a little (turns must not touch: width < P)
  const over = 0.15 * P;
  const half = (7 * P) / 16;
  const prof = r
    .draw([rRoot, -P / 8])
    .lineTo([rMaj, -half])
    .lineTo([rMaj + over, -half])
    .lineTo([rMaj + over, half])
    .lineTo([rMaj, half])
    .lineTo([rRoot, P / 8])
    .close()
    .sketchOnPlane(new r.Plane([0, 0, -P], [1, 0, 0], [0, -1, 0])) as Replicad.Sketch;
  const helix = r.makeHelix(P, length + P, rRoot, [0, 0, -P], [0, 0, 1]);
  // profile kept square to the helix, otherwise the cut is silently dropped
  const groove = r.genericSweep((prof as unknown as { wire: Replicad.Wire }).wire, helix, { frenet: true, forceProfileSpineOthogonality: true }, false) as Shape;
  // +Z onto the thread axis: the hole helper takes the normal pointing out of the material
  return onHoleAxis(groove, { point: { x: t.start.x * k, y: t.start.y * k, z: t.start.z * k }, normal: { x: -t.dir.x, y: -t.dir.y, z: -t.dir.z } } as NonNullable<BodySpec['holes']>[number]);
}

/** Turns a cutter built around +Z (from the origin into the material) onto the hole's point and axis. */
function onHoleAxis(cutter: Shape, h: NonNullable<BodySpec['holes']>[number]): Shape {
  const d = holeAxis(h);
  const len = Math.hypot(d[0], d[1], d[2]) || 1;
  const dz = d[2] / len;
  const axis: [number, number, number] = [-d[1], d[0], 0];
  if (Math.hypot(axis[0], axis[1]) > 1e-9) cutter = cutter.rotate((Math.acos(Math.max(-1, Math.min(1, dz))) * 180) / Math.PI, [0, 0, 0], axis) as Shape;
  else if (dz < 0) cutter = cutter.rotate(180, [0, 0, 0], [1, 0, 0]) as Shape;
  return cutter.translate([h.point.x, -h.point.z, h.point.y]) as Shape;
}

/** Closed triangle mesh → solid made of planar triangles (sewn). OCC axes: (x, −plan y, height). */
export function meshSolid(r: R, mesh: NonNullable<BodySpec['mesh']>): Shape {
  const p = mesh.positions;
  const at = (i: number): [number, number, number] => [p[i * 3], -p[i * 3 + 2], p[i * 3 + 1]];
  const faces: Replicad.Face[] = [];
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const a = at(mesh.indices[t]);
    const b = at(mesh.indices[t + 1]);
    const c = at(mesh.indices[t + 2]);
    const cross = Math.hypot((b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
    if (cross < 1e-12) continue; // degenerate sliver
    faces.push(r.makePolygon([a, b, c]));
  }
  return r.makeSolid(faces) as unknown as Shape;
}

/** Shapes read from STEP/STL files, by content hash (already in metres). */
const imported = new Map<string, Shape>();

function base64Bytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Reads a STEP or STL file (millimetres, Z up) into a shape in metres and remembers it by hash. */
export async function readImported(r: R, imp: NonNullable<BodySpec['imported']>): Promise<Shape> {
  const hit = imported.get(imp.hash);
  if (hit) return hit;
  let shape: Shape;
  if (imp.format === 'step') {
    const raw = (await r.importSTEP(new Blob([imp.payload], { type: 'application/step' }))) as unknown as Shape;
    shape = raw.scale(0.001, [0, 0, 0]) as Shape;
  } else {
    const mesh = parseStl(base64Bytes(imp.payload));
    if (mesh.indices.length / 3 > 40000) throw new Error('stl-too-large');
    shape = meshSolid(r, mesh);
  }
  imported.set(imp.hash, shape);
  return shape;
}

/** Makes sure every imported file used by these bodies (also inside booleans) has been read. */
export async function loadImports(r: R, specs: BodySpec[]): Promise<void> {
  for (const s of specs) {
    if (s.imported) await readImported(r, s.imported);
    if (s.booleans.length) await loadImports(r, s.booleans.map((b) => b.body));
  }
}

/** Bounding box in world metres (x, y up, z = plan y) and volume in m³ of an imported file. */
export async function inspectImport(r: R, imp: NonNullable<BodySpec['imported']>): Promise<{ min: [number, number, number]; max: [number, number, number]; volume: number }> {
  const shape = await readImported(r, imp);
  const [a, b] = shape.boundingBox.bounds;
  let volume = 0;
  try {
    volume = r.measureVolume(shape);
  } catch {
    /* open shells have no volume */
  }
  return { min: [a[0], a[2], -b[1]], max: [b[0], b[2], -a[1]], volume };
}

/**
 * Reach around each picked point that only takes in the edge nearest to it (world → OCC: x, −z, y). The point may
 * lie up to 10 mm off its edge (coarse display mesh, small changes); on thin plates other edges are closer than that.
 */
function nearestEdges(r: R, shape: Shape, points: { x: number; y: number; z: number }[]): { at: [number, number, number]; reach: number; lost: boolean }[] {
  const edges = shape.edges;
  return points.map((p) => {
    const at: [number, number, number] = [p.x, -p.z, p.y];
    const vertex = r.makeVertex(at);
    const nearest = Math.min(...edges.map((e) => r.measureDistanceBetween(e, vertex)));
    return { at, reach: Math.min(0.01, nearest + 1e-6), lost: nearest > 0.01 };
  });
}

export function buildShape(r: R, spec: BodySpec, opts: { cosmeticThreads?: boolean } = {}): { shape: Shape; errors: KernelError[] } {
  const errors: KernelError[] = [];
  const fromFile = spec.imported ? imported.get(spec.imported.hash) : undefined;
  if (spec.imported && !fromFile) throw new Error('import not loaded');
  let shape = fromFile
    ? (fromFile.clone() as Shape)
    : spec.mesh
    ? meshSolid(r, spec.mesh)
    : spec.frame
    ? framed(r, spec.frame)
    : spec.side
    ? sweptSide(r, spec.side)
    : spec.revolve
      ? revolved(r, spec.revolve, spec.y0)
      : spec.loft
        ? lofted(r, spec.loft)
        : spec.sweep
          ? swept(r, spec.sweep)
          : prism(r, spec.profile, spec.y0, spec.y1, { draft: spec.draft, thin: spec.thin });
  // domes on the top face: smooth loft through outlines moved inwards along a quarter ellipse
  for (const d of spec.domes ?? []) {
    try {
      shape = shape.fuse(domeShape(r, spec.profile, spec.y1, d.height)) as Shape;
    } catch {
      errors.push({ featureId: d.id, code: 'kernel' });
    }
  }
  // Fillets on the base body first: more robust than after the booleans
  for (const f of spec.fillets) {
    if (f.edges === 'picked') continue; // single edges: after cuts and booleans, see below
    try {
      const filter = (e: Replicad.EdgeFinder) =>
        f.edges === 'vertical' ? e.inDirection('Z') : f.edges === 'top' ? e.inPlane('XY', spec.y1) : e;
      shape = (f.mode === 'round' ? shape.fillet(f.radius2 ? [f.radius, f.radius2] : f.radius, filter) : shape.chamfer(f.radius, filter)) as Shape;
    } catch {
      errors.push({ featureId: f.id, code: 'fillet-radius' });
    }
  }
  for (const s of spec.shells) {
    try {
      shape = shape.shell(s.thickness, (f) => f.inPlane('XY', spec.y1)) as Shape;
    } catch {
      errors.push({ featureId: s.id, code: 'shell-thickness' });
    }
  }
  for (const c of spec.cuts) {
    try {
      // the cutter sticks out a little above the face to avoid coplanar booleans
      const cutter = prism(r, c.profile, c.y0, c.exact ? c.y1 : c.y1 + 0.01);
      shape = shape.cut(cutter) as Shape;
    } catch {
      errors.push({ featureId: c.id, code: 'kernel' });
    }
  }
  for (const b of spec.booleans) {
    try {
      const tool = buildShape(r, b.body);
      errors.push(...tool.errors);
      shape = (b.op === 'union' ? shape.fuse(tool.shape) : b.op === 'subtract' ? shape.cut(tool.shape) : shape.intersect(tool.shape)) as Shape;
    } catch {
      errors.push({ featureId: b.id, code: 'kernel' });
    }
  }
  // standard holes: one revolved cutter each (drill, countersink cone or counterbore step), then the thread
  for (const h of spec.holes ?? []) {
    try {
      shape = shape.cut(holeCutter(r, h)) as Shape;
      if (h.threadGeo && !opts.cosmeticThreads) {
        // thread length: the blind depth, or as far as the body reaches along the axis (at most 100 mm)
        const ax = holeAxis(h);
        const p = [h.point.x, -h.point.z, h.point.y];
        const [lo, hi] = shape.boundingBox.bounds;
        let reach = 0;
        for (const x of [lo[0], hi[0]]) for (const y of [lo[1], hi[1]]) for (const z of [lo[2], hi[2]]) reach = Math.max(reach, (x - p[0]) * ax[0] + (y - p[1]) * ax[1] + (z - p[2]) * ax[2]);
        const len = Math.min(h.depth ?? reach, reach, 0.1);
        const groove = threadCutter(r, h, len);
        if (groove) shape = shape.cut(groove) as Shape;
      }
    } catch {
      errors.push({ featureId: h.id, code: 'kernel' });
    }
  }
  // external threads: a helical groove cut into the round face from outside
  // (cut in millimetres, see extThreadCutter)
  const ext = opts.cosmeticThreads ? [] : (spec.extThreads ?? []);
  if (ext.length) {
    let mm = shape.scale(1000, [0, 0, 0]) as Shape;
    let cut = false;
    for (const t of ext) {
      try {
        const groove = extThreadCutter(r, t);
        if (groove) {
          mm = mm.cut(groove) as Shape;
          cut = true;
        }
      } catch {
        errors.push({ featureId: t.id, code: 'kernel' });
      }
    }
    if (cut) shape = mm.scale(0.001, [0, 0, 0]) as Shape;
  }
  // single picked edges, found by a point on them (world → OCC: x, −z, y)
  for (const f of spec.fillets) {
    if (f.edges !== 'picked' || !f.points?.length) continue;
    try {
      const all = nearestEdges(r, shape, f.points);
      const picks = all.filter((k) => !k.lost);
      // the edge is gone (e.g. its body was changed a lot): say so instead of blaming the radius
      if (picks.length < all.length) errors.push({ featureId: f.id, code: 'edge-lost' });
      if (!picks.length) continue;
      const filter = (e: Replicad.EdgeFinder) => e.either(picks.map((k) => (g: Replicad.EdgeFinder) => g.withinDistance(k.reach, k.at)));
      shape = (f.mode === 'round' ? shape.fillet(f.radius2 ? [f.radius, f.radius2] : f.radius, filter) : shape.chamfer(f.radius, filter)) as Shape;
    } catch {
      errors.push({ featureId: f.id, code: 'fillet-radius' });
    }
  }
  for (const m of spec.moveFaces ?? []) {
    try {
      shape = movedFace(r, shape, m);
    } catch {
      errors.push({ featureId: m.id, code: 'face-move' });
    }
  }
  for (const p of spec.patterns) {
    try {
      shape = applyPattern(shape, p);
    } catch {
      errors.push({ featureId: p.id, code: 'kernel' });
    }
  }
  for (const s of spec.splits ?? []) {
    try {
      shape = splitShape(r, shape, s);
    } catch {
      errors.push({ featureId: s.id, code: 'split-plane' });
    }
  }
  if (spec.mold) {
    try {
      shape = moldShape(r, shape, spec.mold);
    } catch {
      errors.push({ featureId: spec.mold.id, code: 'mold-geometry' });
    }
  }
  return { shape, errors };
}

/**
 * Move a flat face along its normal: the face is extruded outwards and fused, or inwards and cut away.
 * The face is found again by a point on it and its normal (world → OCC: x, −z, y).
 */
function movedFace(r: R, shape: Shape, m: NonNullable<BodySpec['moveFaces']>[number]): Shape {
  const p: [number, number, number] = [m.point.x, -m.point.z, m.point.y];
  const n: [number, number, number] = [m.normal.x, -m.normal.z, m.normal.y];
  const len = Math.hypot(...n) || 1;
  const u: [number, number, number] = [n[0] / len, n[1] / len, n[2] / len];
  const helper: [number, number, number] = Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const xDir: [number, number, number] = [helper[1] * u[2] - helper[2] * u[1], helper[2] * u[0] - helper[0] * u[2], helper[0] * u[1] - helper[1] * u[0]];
  const plane = new r.Plane(p, xDir, u);
  const faces = new r.FaceFinder().withinDistance(1e-4, p).parallelTo(plane).find(shape) as Replicad.Face[];
  if (!faces.length) throw new Error('face not found');
  const tool = r.basicFaceExtrusion(faces[0], new r.Vector([u[0] * m.distance, u[1] * m.distance, u[2] * m.distance]));
  return (m.distance > 0 ? shape.fuse(tool) : shape.cut(tool)) as Shape;
}

/**
 * Split with a plane across a world axis. World → OCC: x → x, height y → z, plan z → −y.
 * Each side is the body intersected with a box on that side; an empty side means the plane misses the body.
 */
function splitShape(r: R, shape: Shape, s: NonNullable<BodySpec['splits']>[number]): Shape {
  const [a, b] = shape.boundingBox.bounds;
  const m = Math.max(b[0] - a[0], b[1] - a[1], b[2] - a[2]) + 1;
  const lo: [number, number, number] = [a[0] - m, a[1] - m, a[2] - m];
  const hi: [number, number, number] = [b[0] + m, b[1] + m, b[2] + m];
  const k = s.axis === 'x' ? 0 : s.axis === 'y' ? 2 : 1;
  const v = s.axis === 'z' ? -s.offset : s.offset;
  if (!(v > a[k] + 1e-9 && v < b[k] - 1e-9)) throw new Error('plane misses the body');
  // the side with smaller world coordinates: along OCC −y for plan z
  const lowHi = [...hi] as typeof hi;
  const highLo = [...lo] as typeof lo;
  lowHi[k] = v;
  highLo[k] = v;
  let below = shape.clone().intersect(r.makeBox(lo, lowHi)) as Shape;
  let above = shape.clone().intersect(r.makeBox(highLo, hi)) as Shape;
  if (s.axis === 'z') [below, above] = [above, below];
  if (s.keep === 'below') return below;
  if (s.keep === 'above') return above;
  if (s.gap > 0) {
    const d: [number, number, number] = s.axis === 'x' ? [s.gap, 0, 0] : s.axis === 'y' ? [0, 0, s.gap] : [0, -s.gap, 0];
    above = above.translate(d) as Shape;
  }
  return r.makeCompound([below, above]) as unknown as Shape;
}

/**
 * Mould around the part, opened along the height (OCC z). The block is the part's box grown by the margin;
 * it is split by the parting height, but inside the part's outline the side is decided by the part itself:
 * everything above a face that looks up belongs to the cavity, everything below a face that looks down to
 * the core (prisms of those faces). Steep faces (walls) decide nothing; they need draft, which the draft
 * analysis shows. Result: core, (part,) cavity – lifted apart by the gap.
 */
function moldShape(r: R, part: Shape, m: NonNullable<BodySpec['mold']>): Shape {
  const [a, b] = part.boundingBox.bounds;
  const c: [number, number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  const grown = m.shrink > 0 ? (part.clone().scale(1 + m.shrink, c) as Shape) : part.clone();
  const [ga, gb] = grown.boundingBox.bounds;
  // the parting plane runs through the part (or touches its bottom or top)
  const tol = 1e-6 + (gb[2] - ga[2]) * m.shrink;
  if (!(m.parting >= ga[2] - tol && m.parting <= gb[2] + tol)) throw new Error('parting outside');
  const lo: [number, number, number] = [ga[0] - m.margin, ga[1] - m.margin, ga[2] - m.margin];
  const hi: [number, number, number] = [gb[0] + m.margin, gb[1] + m.margin, gb[2] + m.margin];
  const H = hi[2] - lo[2] + 1;
  let below = r.makeBox(lo, [hi[0], hi[1], m.parting]) as unknown as Shape;
  const ups: Shape[] = [];
  const downs: Shape[] = [];
  for (const f of grown.faces) {
    const n = f.normalAt();
    if (Math.abs(n.z) < 0.02) continue;
    const prism = r.basicFaceExtrusion(f, new r.Vector([0, 0, n.z > 0 ? H : -H])) as unknown as Shape;
    (n.z > 0 ? ups : downs).push(prism);
  }
  // core region: below the parting plane without what lies above up-faces, plus what lies below down-faces
  for (const u of ups) below = below.cut(u) as Shape;
  for (const d of downs) below = below.fuse(d) as Shape;
  const block = r.makeBox(lo, hi) as unknown as Shape;
  const solidBlock = block.cut(grown) as Shape;
  const core = solidBlock.clone().intersect(below) as Shape;
  const cavity = solidBlock.cut(below) as Shape;
  const out: Shape[] = [core];
  if (m.gap > 0) {
    out.push(part.translate([0, 0, m.gap]) as Shape);
    out.push(cavity.translate([0, 0, 2 * m.gap]) as Shape);
  } else out.push(cavity);
  return r.makeCompound(out) as unknown as Shape;
}

/** Plan (x, y) → OCC (x, -y). Rotation angle is counter-clockwise as seen from above in the plan. */
function applyPattern(shape: Shape, p: PatternSpec): Shape {
  const copies: Shape[] = [];
  if (p.kind === 'mirror') {
    copies.push(p.axis === 'x' ? shape.clone().mirror('XZ', [0, -p.cy, 0]) : shape.clone().mirror('YZ', [p.cx, 0, 0]));
  } else if (p.kind === 'points' || p.kind === 'curve') {
    for (const o of p.offsets ?? []) copies.push(shape.clone().translate([o.x, -o.y, 0]));
  } else if (p.kind === 'linear') {
    for (let i = 1; i < p.count; i++) copies.push(shape.clone().translate([p.dx * i, -p.dy * i, 0]));
  } else {
    const full = Math.abs(Math.abs(p.angle) - 360) < 1e-6;
    const step = p.angle / (full ? p.count : p.count - 1);
    for (let i = 1; i < p.count; i++) copies.push(shape.clone().rotate(-step * i, [p.cx, -p.cy, 0], [0, 0, 1]));
  }
  let out = shape;
  for (const c of copies) out = out.fuse(c) as Shape;
  return out;
}

/** Mesh tolerance in proportion to the body: a 40 mm part gets 0.05 mm, a house stays at 5 mm. */
function meshTolerance(shape: Shape): number {
  try {
    const [a, b] = shape.boundingBox.bounds;
    const diag = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    return Math.min(0.005, Math.max(0.00001, diag * 0.0008));
  } catch {
    return 0.005;
  }
}

export function meshShape(shape: Shape, tolerance = meshTolerance(shape)): MeshData {
  const m = shape.mesh({ tolerance, angularTolerance: 0.1 });
  const n = m.vertices.length / 3;
  const positions = new Float32Array(n * 3);
  const normals = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    positions[i * 3] = m.vertices[i * 3];
    positions[i * 3 + 1] = m.vertices[i * 3 + 2];
    positions[i * 3 + 2] = -m.vertices[i * 3 + 1];
    normals[i * 3] = m.normals[i * 3];
    normals[i * 3 + 1] = m.normals[i * 3 + 2];
    normals[i * 3 + 2] = -m.normals[i * 3 + 1];
  }
  const e = shape.meshEdges({ tolerance, angularTolerance: 0.1 }).lines;
  const edges = new Float32Array(e.length);
  for (let i = 0; i < e.length; i += 3) {
    edges[i] = e[i];
    edges[i + 1] = e[i + 2];
    edges[i + 2] = -e[i + 1];
  }
  return { positions, normals, indices: Uint32Array.from(m.triangles), edges };
}

export function buildBody(r: R, spec: BodySpec): BodyResult {
  try {
    const { shape, errors } = buildShape(r, spec);
    return { mesh: meshShape(shape), errors };
  } catch {
    return { mesh: null, errors: [{ featureId: spec.id, code: 'kernel' }] };
  }
}

/** The body where the assembly puts it: turn about the part centre (z, then y, then x), then move. World → OCC is (x, −z, y). */
function placed(r: R, spec: BodySpec, opts: { cosmeticThreads?: boolean } = {}): Shape {
  let shape = buildShape(r, spec, opts).shape;
  const p = spec.place;
  if (!p) return shape;
  const c: [number, number, number] = [p.center[0], -p.center[2], p.center[1]];
  if (p.turn[2]) shape = shape.rotate(p.turn[2], c, [0, -1, 0]) as Shape;
  if (p.turn[1]) shape = shape.rotate(p.turn[1], c, [0, 0, 1]) as Shape;
  if (p.turn[0]) shape = shape.rotate(p.turn[0], c, [1, 0, 0]) as Shape;
  return shape.translate([p.move[0], -p.move[2], p.move[1]]) as Shape;
}

/** A pair of bodies that overlap, with the shared volume (m³) and the centre of the overlap (world). */
export interface Interference {
  a: string;
  b: string;
  volume: number;
  center: [number, number, number];
}

/**
 * Collision check: every pair of bodies (as placed in the assembly) whose boxes overlap is intersected;
 * a shared volume above `minVolume` (default 1 mm³) counts. Touching faces do not.
 */
export function interferences(r: R, specs: BodySpec[], minVolume = 1e-9): Interference[] {
  const shapes = specs.map((s) => {
    try {
      const shape = placed(r, s);
      const [lo, hi] = shape.boundingBox.bounds;
      return { id: s.id, shape, lo, hi };
    } catch {
      return null;
    }
  });
  const out: Interference[] = [];
  for (let i = 0; i < shapes.length; i++) {
    for (let j = i + 1; j < shapes.length; j++) {
      const A = shapes[i];
      const B = shapes[j];
      if (!A || !B) continue;
      if ([0, 1, 2].some((k) => A.hi[k] <= B.lo[k] + 1e-9 || B.hi[k] <= A.lo[k] + 1e-9)) continue;
      try {
        const common = A.shape.clone().intersect(B.shape.clone()) as Shape;
        const vp = r.measureShapeVolumeProperties(common);
        const volume = vp.volume;
        if (volume > minVolume) {
          const c = vp.centerOfMass as [number, number, number];
          out.push({ a: A.id, b: B.id, volume, center: [c[0], c[2], -c[1]] });
        }
      } catch {
        /* no common solid */
      }
    }
  }
  return out;
}

/** Volume, surface, centre of mass and inertia (density 1) of a body as placed, OCC axes, metres. */
export function bodyProps(r: R, spec: BodySpec): import('../core/measure').KernelProps {
  const shape = placed(r, spec);
  const vp = r.measureShapeVolumeProperties(shape);
  // gp_Mat is not bound in this build: the tensor follows from moments about six axes through the centre
  const g = vp.wrapped as unknown as { MomentOfInertia(a: unknown): number };
  const c = vp.centerOfMass as [number, number, number];
  const about = (d: [number, number, number]) => {
    const ax = (r as unknown as { makeAx1(c: [number, number, number], d: [number, number, number]): { delete(): void } }).makeAx1(c, d);
    const v = g.MomentOfInertia(ax);
    ax.delete();
    return v;
  };
  const [ixx, iyy, izz] = [about([1, 0, 0]), about([0, 1, 0]), about([0, 0, 1])];
  // n = (a + b)/√2: nᵀIn = (Iaa + Ibb)/2 + Iab
  const ixy = about([1, 1, 0]) - (ixx + iyy) / 2;
  const ixz = about([1, 0, 1]) - (ixx + izz) / 2;
  const iyz = about([0, 1, 1]) - (iyy + izz) / 2;
  const inertia = [ixx, ixy, ixz, ixy, iyy, iyz, ixz, iyz, izz];
  const res = { volume: vp.volume, area: r.measureArea(shape), center: c, inertia };
  vp.delete();
  return res;
}

/** STEP (text) or binary STL of all bodies. Units: meters in FORMA → millimeters in the file. */
export async function exportBodies(r: R, specs: BodySpec[], format: 'step' | 'stl'): Promise<ArrayBuffer> {
  // drawings show threads by the ISO 6410 symbol (thin circle), not as helices
  const shapes = specs.map((s) => placed(r, s, { cosmeticThreads: true }).scale(1000, [0, 0, 0]) as Shape);
  if (!shapes.length) throw new Error('empty');
  const compound = shapes.length === 1 ? shapes[0] : (r.makeCompound(shapes) as unknown as Shape);
  const blob = format === 'step' ? compound.blobSTEP() : compound.blobSTL({ binary: true, tolerance: 0.05, angularTolerance: 0.1 }) // mm;
  return blob.arrayBuffer();
}

export type DrawingViewName = 'front' | 'top' | 'left' | 'iso' | 'back' | 'right' | 'section';

/** Vertical section plane for architectural sheets: x = pos (seen from the east) or plan y = pos (seen from the south); in meters. */
export interface SectionCut {
  axis: 'x' | 'z';
  pos: number;
}

export interface ProjectedView {
  view: DrawingViewName;
  /** SVG path data in millimeters (SVG orientation: y down) */
  visible: string[];
  hidden: string[];
  /** [minX, minY, maxX, maxY] of the visible lines in SVG coordinates (mm) */
  box: [number, number, number, number];
  /** section only: outlines of the cut faces (drawn as thick lines) */
  cut?: string[];
  /** iso only: where each body (spec id) sits in the view, SVG mm (middle of its bounding box) */
  anchors?: Record<string, [number, number]>;
}

/**
 * replicad's projection names describe the plane normal; these are the cameras that give
 * DIN/ISO first-angle views of FORMA models (front = seen from the south, top = from above,
 * left = seen from the west, so north is on the left of it).
 */
const PROJECTION: Record<Exclude<DrawingViewName, 'iso' | 'section'>, string> = { front: 'front', top: 'bottom', left: 'right', back: 'back', right: 'left' };

/** Hidden-line projections of all bodies (OpenCascade HLR) for technical drawings. */
export function projectBodies(r: R, specs: BodySpec[], views: DrawingViewName[] = ['front', 'top', 'left', 'iso'], cut?: SectionCut): ProjectedView[] {
  // drawings show threads by the ISO 6410 symbol (thin circle), not as helices
  const shapes = specs.map((s) => placed(r, s, { cosmeticThreads: true }).scale(1000, [0, 0, 0]) as Shape);
  if (!shapes.length) return [];
  // middles of the bodies, read before the compound takes the shapes over
  const mid = (sh: Shape) => {
    const [lo, hi] = sh.boundingBox.bounds;
    return [0, 1, 2].map((i) => (lo[i] + hi[i]) / 2);
  };
  const mids = views.includes('iso')
    ? shapes.map((sh) => {
        try {
          return mid(sh);
        } catch {
          return null;
        }
      })
    : [];
  const compound = shapes.length === 1 ? shapes[0] : (r.makeCompound(shapes) as unknown as Shape);
  const flat = (p: string[] | string[][]) => (p as (string | string[])[]).flat();
  return views.map((view) => {
    let target = compound;
    let projection: string | object;
    let cutLines: string[] | undefined;
    if (view === 'section') {
      // keep what lies behind the plane for a viewer in front of it (south of it / east of it)
      const c = cut ?? { axis: 'z', pos: 0 };
      const [lo, hi] = compound.boundingBox.bounds;
      const a = lo.map((v) => v - 1000) as [number, number, number];
      const b = hi.map((v) => v + 1000) as [number, number, number];
      const p = c.pos * 1000;
      const keep = c.axis === 'z' ? r.makeBox([a[0], -p, a[2]], b) : r.makeBox(a, [p, b[1], b[2]]);
      target = (compound as unknown as { intersect(o: unknown): Shape }).intersect(keep);
      projection = c.axis === 'z' ? 'front' : 'left';
      // the cut faces: the bodies intersected with a very thin slab at the plane (outlines drawn thick and hatched)
      const plane = c.axis === 'z' ? r.makeBox([a[0], -p, a[2]], [b[0], -p + 0.01, b[2]]) : r.makeBox([p - 0.01, a[1], a[2]], [p, b[1], b[2]]);
      try {
        const faces = (compound as unknown as { intersect(o: unknown): Shape }).intersect(plane);
        cutLines = flat(r.drawProjection(faces as never, projection as never).visible.toSVGPaths());
      } catch {
        cutLines = [];
      }
    } else {
      projection = view === 'iso' ? new r.ProjectionCamera([1e6, -1e6, 1e6], [-1, 1, -1], [1, 1, 0]).lookAt(compound as never) : PROJECTION[view];
    }
    const { visible, hidden } = r.drawProjection(target as never, projection as never);
    let box: [number, number, number, number] = [0, 0, 0, 0];
    try {
      const b = visible.boundingBox.bounds;
      box = [b[0][0], -b[1][1], b[1][0], -b[0][1]];
    } catch {
      /* empty drawing */
    }
    const vis = flat(visible.toSVGPaths());
    let anchors: Record<string, [number, number]> | undefined;
    if (view === 'iso') {
      // same camera as above: x axis (1, 1, 0), looking along (−1, 1, −1), centred on the whole model
      const k = 1 / Math.sqrt(2);
      const X = [k, k, 0];
      const Y = [1 / Math.sqrt(6), -1 / Math.sqrt(6), -2 / Math.sqrt(6)];
      try {
        const c = mid(compound);
        anchors = {};
        mids.forEach((m, i) => {
          if (!m) return;
          const d = m.map((v, j) => v - c[j]);
          anchors![specs[i].id] = [d[0] * X[0] + d[1] * X[1] + d[2] * X[2], d[0] * Y[0] + d[1] * Y[1] + d[2] * Y[2]];
        });
      } catch {
        anchors = undefined;
      }
    }
    return { view, visible: vis, ...(anchors ? { anchors } : {}), hidden: view === 'iso' || view === 'section' ? [] : hiddenOnly(flat(hidden.toSVGPaths()), vis), box, ...(cutLines ? { cut: cutLines } : {}) };
  });
}

type Seg = [number, number, number, number];

function polylineSegs(d: string): Seg[] | null {
  if (/[AaCcQqSsTtHhVv]/.test(d)) return null;
  const nums = d.replace(/[MLZz]/g, ' ').trim().split(/[\s,]+/).map(Number);
  if (nums.some((n) => !Number.isFinite(n)) || nums.length < 4) return null;
  const pts: [number, number][] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
  if (/[Zz]/.test(d)) pts.push(pts[0]);
  const out: Seg[] = [];
  for (let i = 0; i + 1 < pts.length; i++) out.push([pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]]);
  return out;
}

/** Drops hidden segments that coincide with visible lines (HLR reports some edges in both sets). */
function hiddenOnly(hidden: string[], visible: string[]): string[] {
  const vis = visible.flatMap((d) => polylineSegs(d) ?? []);
  const visSet = new Set(visible);
  const covered = ([x1, y1, x2, y2]: Seg) =>
    vis.some(([a, b, c, d]) => {
      const len = Math.hypot(c - a, d - b);
      if (len < 1e-9) return false;
      const dist = (px: number, py: number) => Math.abs((c - a) * (b - py) - (a - px) * (d - b)) / len;
      const t = (px: number, py: number) => ((px - a) * (c - a) + (py - b) * (d - b)) / (len * len);
      const tol = 1e-3 * Math.max(1, len);
      return dist(x1, y1) < tol && dist(x2, y2) < tol && t(x1, y1) > -1e-6 && t(x1, y1) < 1 + 1e-6 && t(x2, y2) > -1e-6 && t(x2, y2) < 1 + 1e-6;
    });
  const out: string[] = [];
  for (const d of hidden) {
    if (visSet.has(d)) continue;
    const segs = polylineSegs(d);
    if (!segs) {
      out.push(d);
      continue;
    }
    const keep = segs.filter((sg) => !covered(sg));
    if (keep.length === segs.length) out.push(d);
    else for (const [a, b, c, e] of keep) out.push(`M ${a} ${b} L ${c} ${e}`);
  }
  return out;
}
