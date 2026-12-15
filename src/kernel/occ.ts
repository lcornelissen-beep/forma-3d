/**
 * Builds B-rep bodies with OpenCascade (through replicad). Environment independent: the caller
 * initialises OpenCascade and passes the replicad module, so this runs in a Web Worker and in tests.
 *
 * Coordinates: FORMA plan (x, y) with world Y up. OCC uses Z up. We draw with OCC (x, -planY) and
 * map OCC (X, Y, Z) → three.js (X, Z, -Y), which is a proper rotation (keeps triangle winding).
 */
import type * as Replicad from 'replicad';
import { segmentMid } from '../core/sketch';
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
  code: 'fillet-radius' | 'shell-thickness' | 'kernel';
}

export interface BodyResult {
  mesh: MeshData | null;
  errors: KernelError[];
}

function drawing(r: R, p: ProfileSpec) {
  if (p.kind === 'circle') return r.drawCircle(p.r).translate([p.cx, -p.cy]);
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

function prism(r: R, p: ProfileSpec, y0: number, y1: number): Shape {
  return drawing(r, p).sketchOnPlane('XY', y0).extrude(y1 - y0) as Shape;
}

/** Vertical profile (u, height) swept along w = (−u.y, u.x) in plan. OCC: plan (x, y) → (x, −y, height). */
function sweptSide(r: R, side: NonNullable<BodySpec['side']>): Shape {
  const pts = side.points;
  let pen = r.draw([pts[0].x, pts[0].y]);
  for (let i = 1; i < pts.length; i++) pen = pen.lineTo([pts[i].x, pts[i].y]);
  const xDir: [number, number, number] = [side.u.x, -side.u.y, 0];
  // normal = xDir × up, so the local y axis (normal × xDir) is world up
  const normal: [number, number, number] = [-side.u.y, -side.u.x, 0];
  const plane = new r.Plane([side.origin.x, -side.origin.y, 0], xDir, normal);
  return pen.close().sketchOnPlane(plane).extrude(side.length) as Shape;
}

/** Revolve a (radius, height) chain around the vertical axis through the plan point `axis`. */
function revolved(r: R, rv: NonNullable<BodySpec['revolve']>, e: number): Shape {
  // the drawing is mapped onto a vertical plane: local x → OCC +X (radius), local y → OCC +Z (height)
  const prof: ProfileSpec = { kind: 'poly', points: rv.chain.points.map((p) => ({ x: p.x, y: -p.y })), bulges: rv.chain.bulges.map((b) => -b) };
  const plane = new r.Plane([rv.axis.x, -rv.axis.y, e], [1, 0, 0], [0, -1, 0]);
  return drawing(r, prof).sketchOnPlane(plane).revolve([0, 0, 1], { origin: [rv.axis.x, -rv.axis.y, e], angle: rv.angle }) as Shape;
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
  const path = pathDrawing(r, sw).sketchOnPlane('XY', sw.elevation) as Replicad.Sketch;
  return path.sweepSketch((plane) => drawing(r, sw.profile).sketchOnPlane(plane) as Replicad.Sketch, { transitionMode: 'round' }) as Shape;
}

function lofted(r: R, l: NonNullable<BodySpec['loft']>): Shape {
  const a = drawing(r, l.a).sketchOnPlane('XY', l.ea) as Replicad.Sketch;
  const b = drawing(r, l.b).sketchOnPlane('XY', l.eb) as Replicad.Sketch;
  return a.loftWith(b) as Shape;
}

export function buildShape(r: R, spec: BodySpec): { shape: Shape; errors: KernelError[] } {
  const errors: KernelError[] = [];
  let shape = spec.side
    ? sweptSide(r, spec.side)
    : spec.revolve
      ? revolved(r, spec.revolve, spec.y0)
      : spec.loft
        ? lofted(r, spec.loft)
        : spec.sweep
          ? swept(r, spec.sweep)
          : prism(r, spec.profile, spec.y0, spec.y1);
  // Fillets on the base body first: more robust than after the booleans
  for (const f of spec.fillets) {
    if (f.edges === 'picked') continue; // single edges: after cuts and booleans, see below
    try {
      const filter = (e: Replicad.EdgeFinder) =>
        f.edges === 'vertical' ? e.inDirection('Z') : f.edges === 'top' ? e.inPlane('XY', spec.y1) : e;
      shape = (f.mode === 'round' ? shape.fillet(f.radius, filter) : shape.chamfer(f.radius, filter)) as Shape;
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
  // single picked edges, found by a point on them (world → OCC: x, −z, y)
  for (const f of spec.fillets) {
    if (f.edges !== 'picked' || !f.points?.length) continue;
    try {
      const pts = f.points;
      const filter = (e: Replicad.EdgeFinder) => e.either(pts.map((p) => (g: Replicad.EdgeFinder) => g.withinDistance(0.01, [p.x, -p.z, p.y])));
      shape = (f.mode === 'round' ? shape.fillet(f.radius, filter) : shape.chamfer(f.radius, filter)) as Shape;
    } catch {
      errors.push({ featureId: f.id, code: 'fillet-radius' });
    }
  }
  for (const p of spec.patterns) {
    try {
      shape = applyPattern(shape, p);
    } catch {
      errors.push({ featureId: p.id, code: 'kernel' });
    }
  }
  return { shape, errors };
}

/** Plan (x, y) → OCC (x, -y). Rotation angle is counter-clockwise as seen from above in the plan. */
function applyPattern(shape: Shape, p: PatternSpec): Shape {
  const copies: Shape[] = [];
  if (p.kind === 'mirror') {
    copies.push(p.axis === 'x' ? shape.clone().mirror('XZ', [0, -p.cy, 0]) : shape.clone().mirror('YZ', [p.cx, 0, 0]));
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

export function meshShape(shape: Shape, tolerance = 0.005): MeshData {
  const m = shape.mesh({ tolerance, angularTolerance: 0.2 });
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
  const e = shape.meshEdges({ tolerance, angularTolerance: 0.2 }).lines;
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

/** STEP (text) or binary STL of all bodies. Units: meters in FORMA → millimeters in the file. */
export async function exportBodies(r: R, specs: BodySpec[], format: 'step' | 'stl'): Promise<ArrayBuffer> {
  const shapes = specs.map((s) => buildShape(r, s).shape.scale(1000, [0, 0, 0]) as Shape);
  if (!shapes.length) throw new Error('empty');
  const compound = shapes.length === 1 ? shapes[0] : (r.makeCompound(shapes) as unknown as Shape);
  const blob = format === 'step' ? compound.blobSTEP() : compound.blobSTL({ binary: true, tolerance: 0.05, angularTolerance: 0.1 }) // mm;
  return blob.arrayBuffer();
}
