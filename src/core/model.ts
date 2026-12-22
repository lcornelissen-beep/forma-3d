import type { SketchConstraint } from './constraints';
import type { SketchDim } from './sketchDims';
import type { LengthUnit } from './units';

/** SubD cage points moved by hand: vertex index → offset (x, height, plan y) in m. */
export type CageMoves = Record<string, [number, number, number]>;

export interface Vec2 {
  x: number;
  y: number;
}

/** Axis-aligned rectangle on the ground plane. Plan x → world X, plan y → world Z. */
export interface RectFeature {
  id: string;
  type: 'rect';
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** height of the sketch plane above ground (world Y); 0 if missing */
  elevation?: number;
  /** set when the sketch lies on a vertical side face of a body instead of a horizontal plane */
  face?: SketchFace;
  /** field → expression with variables, e.g. { w: { expr: 'breite', unit: 'm' } } */
  params?: Record<string, ParamExpr>;
  /** rounds every corner between two straight segments with this radius */
  cornerRadius?: number;
  /** layer id; missing = default layer '0' */
  layer?: string;
  /** dimensions placed on the sketch (Smart Dimension), they drive it */
  dims?: SketchDim[];
}

/** Extrudes a closed sketch (rectangle, closed polyline, circle) along world Y. Negative distance extrudes downwards. */
export interface PushPullFeature {
  id: string;
  type: 'pushpull';
  name: string;
  target: string;
  distance: number;
  /** field → expression with variables, e.g. { w: { expr: 'breite', unit: 'm' } } */
  params?: Record<string, ParamExpr>;
  /** material id from the library (src/core/materials.ts) */
  material?: string;
  /** subdivision surface: smooth the body (Catmull-Clark), levels 1–4 */
  subd?: { levels: number; crease: boolean; rings?: number; moves?: CageMoves };
  /** mid plane: the body grows half the distance to each side of the sketch */
  midplane?: boolean;
  /** draft angle in degrees: side walls lean inwards away from the sketch (moulded/cast parts) */
  draft?: number;
  /** thin feature: only a wall of this thickness along the outline, inwards (m) */
  thin?: number;
  /** "up to body": grow from the sketch to the nearest flat side (bottom or top) of this body instead of `distance` */
  upTo?: string;
  /** sheet metal from an open line: bent sheet of this thickness, inner bend radius and K-factor (missing = DIN 6935) */
  sheet?: SheetSpec;
  /** weldment: a steel section along every straight piece of the line (open or closed) */
  frame?: FrameSpec;
}

export interface FrameSpec {
  /** section id from the table in frames.ts, e.g. "shs-40x40x3" */
  section: string;
  /** corner joints: mitre (default) or butt (the incoming member runs through) */
  corner?: 'miter' | 'butt';
  /** turn of the section around the member axis (degrees) */
  roll?: number;
  /** fillet welds at butt joints: throat thickness a (m), missing = no welds shown */
  weld?: number;
}

export interface SheetSpec {
  thickness: number;
  radius: number;
  /** K-factor (neutral fibre at radius + K·thickness); missing = from DIN 6935 per bend */
  k?: number;
  /** material on the other side of the line */
  flip?: boolean;
  /** edge flanges (90°) along the top or bottom edge of straight pieces */
  flanges?: SheetFlange[];
}

/** An edge flange: bent 90° off the top or bottom edge of one straight piece of the sheet. */
export interface SheetFlange {
  /** index of the straight piece (0 = first piece of the line) */
  piece: number;
  edge: 'top' | 'bottom';
  /** outside length, from the sheet's outer face to the flange end (m) */
  length: number;
  /** bent toward the material side instead of away from it */
  flip?: boolean;
}

/**
 * Open or closed chain of segments on the ground plane. Each segment can be straight or an arc:
 * `bulges[i]` = tan(sweep/4) of the segment from points[i] to points[i+1] (0 or missing = straight,
 * positive = counter-clockwise). Same convention as DXF LWPOLYLINE.
 */
export interface PolylineFeature {
  id: string;
  type: 'polyline';
  name: string;
  points: Vec2[];
  closed: boolean;
  bulges?: number[];
  elevation?: number;
  face?: SketchFace;
  /** field → expression with variables, e.g. { w: { expr: 'breite', unit: 'm' } } */
  params?: Record<string, ParamExpr>;
  /** rounds every corner between two straight segments with this radius */
  cornerRadius?: number;
  /** smooth curve through the points (spline) instead of straight segments */
  smooth?: boolean;
  /** construction line (dashed): reference for snapping and dimensions, never a profile or exported */
  construction?: boolean;
  /** sketch relations (horizontal, length, parallel …), kept true by the solver */
  constraints?: SketchConstraint[];
  /** dimensions placed on the sketch (Smart Dimension), they drive it */
  dims?: SketchDim[];
  /** layer id; missing = default layer '0' */
  layer?: string;
  /**
   * exact ellipse: centre, radii and turn (radians, of rx from plan x). `points` hold it sampled
   * (ELLIPSE_POINTS) for display and plain geometry; the CAD kernel draws the true ellipse as long as the
   * points still match it (moved points make it a normal polygon).
   */
  ellipse?: { cx: number; cy: number; rx: number; ry: number; rot: number };
}

/** Circle on the ground plane (center in plan coordinates). */
export interface CircleFeature {
  id: string;
  type: 'circle';
  name: string;
  cx: number;
  cy: number;
  r: number;
  elevation?: number;
  face?: SketchFace;
  /** field → expression with variables, e.g. { w: { expr: 'breite', unit: 'm' } } */
  params?: Record<string, ParamExpr>;
  /** layer id; missing = default layer '0' */
  layer?: string;
  /** ISO 286 fit of the round pocket (H…) or round body (h, g, f …) in drawings */
  fit?: import('./fits').Fit;
  /** dimensions placed on the sketch (Smart Dimension), they drive it */
  dims?: SketchDim[];
}

/** Rounds or chamfers edges of the body created by a push/pull (computed by the CAD kernel). */
export interface FilletFeature {
  id: string;
  type: 'fillet';
  name: string;
  /** id of the push/pull feature whose body is modified */
  target: string;
  radius: number;
  edges: 'vertical' | 'top' | 'all' | 'picked';
  /** picked edges: world points on them (x, y up, z = plan y) */
  points?: { x: number; y: number; z: number }[];
  mode: 'round' | 'chamfer';
  /** variable fillet: radius at the end of each edge (start is `radius`) */
  radius2?: number;
  /** field → expression with variables, e.g. { w: { expr: 'breite', unit: 'm' } } */
  params?: Record<string, ParamExpr>;
}

/** Combines two bodies: the tool body is merged into / removed from / intersected with the target. */
export interface BooleanFeature {
  id: string;
  type: 'boolean';
  name: string;
  op: 'union' | 'subtract' | 'intersect';
  /** push/pull id of the body that keeps living */
  target: string;
  /** push/pull id of the body that is used up */
  tool: string;
}

/** Hollows a body out: walls of the given thickness, top face open. */
export interface ShellFeature {
  id: string;
  type: 'shell';
  name: string;
  target: string;
  thickness: number;
  params?: Record<string, ParamExpr>;
}

/** Copies a body: in a row (linear), around a point (circular) or mirrored. Copies are merged into the body. */
export interface PatternFeature {
  id: string;
  type: 'pattern';
  name: string;
  target: string;
  kind: 'linear' | 'circular' | 'mirror' | 'points' | 'curve';
  /** points / curve: id of the polyline whose corners (points) or length (curve) place the copies */
  path?: string;
  /** set by the rebuild for points / curve: plan offsets of the copies from the original */
  offsets?: Vec2[];
  /** number of instances including the original (linear, circular, curve) */
  count: number;
  /** spacing in plan (linear) */
  dx: number;
  dy: number;
  /** center (circular) or point on the mirror line (mirror), plan coordinates */
  cx: number;
  cy: number;
  /** total angle in degrees (circular); 360 = evenly around */
  angle: number;
  /** mirror line runs along plan 'x' or 'y' axis direction */
  axis: 'x' | 'y';
  params?: Record<string, ParamExpr>;
}

/** A wall along an axis polyline (straight or curved segments), with thickness and height. */
export interface WallFeature {
  id: string;
  type: 'wall';
  name: string;
  points: Vec2[];
  closed: boolean;
  bulges?: number[];
  thickness: number;
  height: number;
  /** where the wall body lies relative to the drawn axis (direction of drawing) */
  justify: 'center' | 'left' | 'right';
  elevation?: number;
  layer?: string;
  params?: Record<string, ParamExpr>;
  /** material id from the library (src/core/materials.ts) */
  material?: string;
}

/** Door or window: a rectangular opening cut through a wall. */
export interface OpeningFeature {
  id: string;
  type: 'opening';
  name: string;
  /** wall id */
  target: string;
  kind: 'door' | 'window';
  /** axis segment of the wall */
  segment: number;
  /** distance of the opening center from the segment start, along the axis */
  offset: number;
  width: number;
  height: number;
  /** height of the bottom edge above the wall base (0 for doors) */
  sill: number;
  params?: Record<string, ParamExpr>;
}

/** Floor slab under or ceiling slab on top of a closed room (wall). */
export interface SlabFeature {
  id: string;
  type: 'slab';
  name: string;
  /** wall id (closed room) */
  target: string;
  kind: 'floor' | 'ceiling';
  thickness: number;
  params?: Record<string, ParamExpr>;
  /** material id from the library (src/core/materials.ts) */
  material?: string;
}

/** Roof over a closed room (wall): flat, shed (one slope) or gable (two slopes). */
export interface RoofFeature {
  id: string;
  type: 'roof';
  name: string;
  /** wall id (closed room) */
  target: string;
  kind: 'flat' | 'shed' | 'gable';
  /** slope in degrees (ignored for flat roofs) */
  pitch: number;
  /** eave overhang beyond the outer wall face */
  overhang: number;
  thickness: number;
  /** ridge direction in plan: along x or along y */
  ridge: 'x' | 'y';
  params?: Record<string, ParamExpr>;
  material?: string;
}

/**
 * Dormer (Gaube) on one face of a gable or shed roof, sized like in the plan: front wall, side walls and its own roof;
 * the main roof is opened below it. shed = Schleppgaube, gable = Satteldach-/Giebelgaube, hip = Walmgaube,
 * flat = Flachdachgaube.
 */
export interface DormerFeature {
  id: string;
  type: 'dormer';
  name: string;
  /** roof id */
  target: string;
  kind: 'shed' | 'gable' | 'hip' | 'flat';
  /** roof face: ridge along x → front (larger plan y) or back; ridge along y → left (smaller x) or right */
  side: 'front' | 'back' | 'left' | 'right';
  /** centre along the eave, from the left outer wall corner seen from outside */
  offset: number;
  /** outer width over the side walls */
  width: number;
  /** dormer eave (top of its front wall) above the top of the outer wall (Kniestock) */
  height: number;
  /** front wall back from the outer wall face, in plan (0 = in the facade) */
  setback: number;
  /** dormer roof pitch in degrees (flat: ignored) */
  pitch: number;
  /** dormer roof overhang at front and sides */
  overhang: number;
  /** thickness of front and side walls */
  wall: number;
  /** window in the front wall (0 = none), top 10 cm under the eave */
  windowWidth: number;
  windowHeight: number;
  params?: Record<string, ParamExpr>;
  /** side and front walls (default: wall material) */
  material?: string;
}

/** Straight stair: starts at `start` (middle of the first step) and climbs in direction `angle`. */
export type StairShape = 'straight' | 'L' | 'U' | 'spiral';

export interface StairFeature {
  id: string;
  type: 'stair';
  name: string;
  start: Vec2;
  /** run direction in plan, degrees (0 = +x, 90 = +y) */
  angle: number;
  width: number;
  /** total rise (usually the storey height) */
  height: number;
  /** number of risers */
  steps: number;
  /** tread depth (going) */
  going: number;
  /** straight (default), L = quarter landing, U = half landing, spiral = around a column */
  shape?: StairShape;
  /** direction of the turn for L, U and spiral stairs (seen walking up); default left */
  turn?: 'left' | 'right';
  elevation?: number;
  layer?: string;
  params?: Record<string, ParamExpr>;
  material?: string;
}

/**
 * Revolved body (lathe): the closed sketch is stood up and turned around its left edge.
 * Drawn in the top view like a front view: up on screen (−y in plan) becomes height.
 */
export interface RevolveFeature {
  id: string;
  type: 'revolve';
  name: string;
  /** closed sketch id */
  target: string;
  /** degrees, 1–360 */
  angle: number;
  /** edge of the sketch that becomes the axis (default left) */
  axisEdge?: 'left' | 'right' | 'top' | 'bottom';
  /** distance of the axis from that edge (rings, tori) */
  axisGap?: number;
  /** lying lathe part: turned about the axis foot so the axis runs along +x or +z instead of up */
  lie?: 'x' | 'z';
  params?: Record<string, ParamExpr>;
  material?: string;
}

/** Loft: smooth body from one closed sketch to another one at a different height. */
export interface LoftFeature {
  id: string;
  type: 'loft';
  name: string;
  /** lower sketch */
  target: string;
  /** upper sketch */
  tool: string;
  /** two open lines: the surface between them, thickened by this much (m) */
  thickness?: number;
  /** guide curve: an open line drawn on a vertical plane from the lower to the upper profile */
  guide?: string;
  params?: Record<string, ParamExpr>;
  material?: string;
}

/** Sweep: a closed profile sketch moved along a path sketch (pipe, handrail, moulding). */
export interface SweepFeature {
  id: string;
  type: 'sweep';
  name: string;
  /** closed profile sketch (re-centered on the path start, perpendicular to it) */
  target: string;
  /** path sketch (open or closed line, arc chain or spline) */
  path: string;
  /** open paths: turn of the profile from start to end (degrees) */
  twist?: number;
  /** open paths: size of the profile at the end (1 = same) */
  scale?: number;
  params?: Record<string, ParamExpr>;
  material?: string;
}

/**
 * Body imported from another CAD program (STEP or STL). The file stays in the document, so the body can be
 * rebuilt, drilled, filleted, combined and exported again. Coordinates: millimetres in the file, Z up.
 */
export interface ImportFeature {
  id: string;
  type: 'import';
  name: string;
  format: 'step' | 'stl';
  /** STEP text, or STL as base64 */
  data: string;
  /** short content hash (cache key of the kernel shape) */
  hash: string;
  /** file name it came from */
  file: string;
  /** world bounding box in metres (x, y up, z = plan y), measured by the kernel at import */
  box: { min: [number, number, number]; max: [number, number, number] };
  material?: string;
  layer?: string;
  params?: Record<string, ParamExpr>;
}

/** Features that modify an existing body (by its push/pull id). */
/** Dome on the top face of a pushed/pulled body. */
export interface DomeFeature {
  id: string;
  type: 'dome';
  name: string;
  /** push/pull id of the body */
  target: string;
  /** height of the dome above the top face (m) */
  height: number;
  params?: Record<string, ParamExpr>;
}

/** Rib: an open line on a vertical sketch plane, thickened to both sides and filled down into the body. */
export interface RibFeature {
  id: string;
  type: 'rib';
  name: string;
  /** open polyline sketch on a vertical face or main plane */
  target: string;
  thickness: number;
  params?: Record<string, ParamExpr>;
}

/** Splits a body with a plane across a world axis: keep one side or both (the second one can be moved apart). */
export interface SplitFeature {
  id: string;
  type: 'split';
  name: string;
  /** push/pull id of the body */
  target: string;
  /** normal of the cutting plane: x, y (height) or z (plan depth) */
  axis: 'x' | 'y' | 'z';
  /** position of the plane along the axis (m) */
  offset: number;
  /** below: the side with smaller coordinates */
  keep: 'below' | 'above' | 'both';
  /** both: the upper part is moved this far along the axis */
  gap?: number;
  params?: Record<string, ParamExpr>;
}

/** Moves one flat face of a body along its normal (direct editing): outwards adds material, inwards removes it. */
export interface MoveFaceFeature {
  id: string;
  type: 'moveface';
  name: string;
  /** push/pull id of the body */
  target: string;
  /** a point on the face (world: x, y up, z = plan y) */
  point: { x: number; y: number; z: number };
  /** outward face normal (unit, world) */
  normal: { x: number; y: number; z: number };
  /** along the normal (m); negative = inwards */
  distance: number;
  params?: Record<string, ParamExpr>;
}

/**
 * Mould (core and cavity) around a body, opened along the height: a block bigger than the part by `margin`,
 * minus the part (grown by `shrink`), split at the parting height. Faces looking up go with the cavity
 * (upper half), faces looking down with the core (lower half), so a housing open at the bottom keeps its
 * inner pin on the core.
 */
export interface MoldFeature {
  id: string;
  type: 'mold';
  name: string;
  /** push/pull id of the part */
  target: string;
  /** world height of the parting plane (m) */
  parting: number;
  /** wall of the block around the part (m) */
  margin: number;
  /** shrinkage allowance of the material (0.005 = 0,5 %) */
  shrink: number;
  /** opening: the part and the cavity are lifted this far (0 = closed block) */
  gap: number;
  params?: Record<string, ParamExpr>;
}

export type BodyModifier = FilletFeature | ShellFeature | PatternFeature | HoleFeature | DomeFeature | RibFeature | SplitFeature | MoveFaceFeature | MoldFeature;

/** Standard holes (hole wizard): drilled into a body at a point, along the inward face normal. */
export type HoleKind = 'simple' | 'countersink' | 'counterbore' | 'thread';
export interface HoleFeature {
  id: string;
  type: 'hole';
  name: string;
  /** body (push/pull, wall … id) */
  target: string;
  /** point on the face (world: x, y up, z = plan y) */
  point: { x: number; y: number; z: number };
  /** outward face normal (unit, world) — the hole goes the other way */
  normal: { x: number; y: number; z: number };
  kind: HoleKind;
  /** drill diameter (for threads the tap drill, e.g. 5 mm for M6) */
  diameter: number;
  /** depth of the drilled part; missing = through all */
  depth?: number;
  /** countersink / counterbore diameter at the surface */
  headDiameter?: number;
  /** counterbore depth */
  headDepth?: number;
  /** countersink angle in degrees (90 for ISO screws) */
  angle?: number;
  /** thread size for the label, e.g. 'M6' */
  thread?: string;
  /** thread holes: cut the helical thread as real geometry (slower; drawings keep the ISO 6410 symbol) */
  modelled?: boolean;
  /** ISO 286 fit shown in drawings, e.g. 'H7' */
  fit?: import('./fits').Fit;
  params?: Record<string, ParamExpr>;
}

export type SketchFeature = RectFeature | PolylineFeature | CircleFeature;
export type Feature = SketchFeature | PushPullFeature | BooleanFeature | BodyModifier | WallFeature | OpeningFeature | SlabFeature | RoofFeature | DormerFeature | StairFeature | RevolveFeature | LoftFeature | SweepFeature | ImportFeature;

/**
 * Sketch plane on a face of a body or on a reference plane. Sketch coordinates (x, y): x runs along `u`
 * (plan, unit length, always horizontal) from `origin`; y runs up the plane. Without `tilt` the plane is
 * vertical (y = world height) and looks outwards along n = (−u.y, u.x). `tilt` leans it back about u
 * (radians, π/2 = lying flat, facing up); `base` is the world height of the origin.
 */
export interface SketchFace {
  origin: Vec2;
  u: Vec2;
  /** push/pull id of the body the sketch was drawn on (pushing into it cuts a pocket) */
  host?: string;
  /** lean of the plane from vertical, radians (0 = vertical, π/2 = horizontal facing up) */
  tilt?: number;
  /** world height of the origin (default 0) */
  base?: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Outward normal of a sketch face in plan coordinates (its horizontal part, unit length). */
export function faceNormal(f: SketchFace): Vec2 {
  return { x: -f.u.y, y: f.u.x };
}

/** World axes of a sketch face (three.js: x, height, plan y): u along sketch x, v along sketch y, n outwards. */
export function faceAxes(f: SketchFace): { o: Vec3; u: Vec3; v: Vec3; n: Vec3 } {
  const w = faceNormal(f);
  const t = f.tilt ?? 0;
  const c = Math.cos(t);
  const s = Math.sin(t);
  return {
    o: { x: f.origin.x, y: f.base ?? 0, z: f.origin.y },
    u: { x: f.u.x, y: 0, z: f.u.y },
    v: { x: -s * w.x, y: c, z: -s * w.y },
    n: { x: c * w.x, y: s, z: c * w.y },
  };
}

/** Outward unit normal of a sketch face in world coordinates. */
export function faceNormal3(f: SketchFace): Vec3 {
  return faceAxes(f).n;
}

/** World point (three.js: x, height, plan y) of a sketch point on a face, `off` along the outward normal. */
export function faceToWorld(f: SketchFace, p: Vec2, off = 0): Vec3 {
  const { o, u, v, n } = faceAxes(f);
  return { x: o.x + u.x * p.x + v.x * p.y + n.x * off, y: o.y + v.y * p.y + n.y * off, z: o.z + u.z * p.x + v.z * p.y + n.z * off };
}

/** Sketch coordinates of a world point projected onto the face plane. */
export function worldToFace(f: SketchFace, w: Vec3): Vec2 {
  const { o, u, v } = faceAxes(f);
  const d = { x: w.x - o.x, y: w.y - o.y, z: w.z - o.z };
  return { x: d.x * u.x + d.z * u.z, y: d.x * v.x + d.y * v.y + d.z * v.z };
}

/**
 * Sketch face through a world point with the given outward normal (from a picked face). Vertical and
 * sloped faces work; faces lying flat (top faces) return null, they are drawn in plan at their height.
 */
export function faceAt(point: Vec3, normal: Vec3, host?: string): SketchFace | null {
  const len = Math.hypot(normal.x, normal.y, normal.z) || 1;
  const N = { x: normal.x / len, y: normal.y / len, z: normal.z / len };
  const l = Math.hypot(N.x, N.z);
  if (l < 0.05) return null;
  const n = { x: N.x / l, y: N.z / l };
  const round = (v: number) => Math.round(v * 1e9) / 1e9;
  const u = { x: round(n.y), y: round(-n.x) };
  if (Math.abs(N.y) < 1e-6) {
    const d = n.x * point.x + n.y * point.z;
    return { origin: { x: round(n.x * d), y: round(n.y * d) }, u, ...(host ? { host } : {}) };
  }
  // sloped: the origin is the point below/above the picked one where the plane's contour line meets the plan normal through 0
  const tilt = Math.asin(Math.max(-1, Math.min(1, N.y)));
  const d = n.x * point.x + n.y * point.z;
  return { origin: { x: round(n.x * d), y: round(n.y * d) }, u, tilt: round(tilt), base: round(point.y), ...(host ? { host } : {}) };
}

export function sameFace(a?: SketchFace, b?: SketchFace): boolean {
  if (!a || !b) return !a && !b;
  // same plane: same outward normal and the same distance from the world origin
  const A = faceAxes(a);
  const B = faceAxes(b);
  const dot = (p: Vec3, q: Vec3) => p.x * q.x + p.y * q.y + p.z * q.z;
  return Math.abs(A.n.x - B.n.x) < 1e-6 && Math.abs(A.n.y - B.n.y) < 1e-6 && Math.abs(A.n.z - B.n.z) < 1e-6 && Math.abs(dot(A.n, A.o) - dot(B.n, B.o)) < 1e-6;
}

export function elevationOf(f: SketchFeature): number {
  return f.elevation ?? 0;
}

export function isSketch(f: Feature | undefined): f is SketchFeature {
  return !!f && (f.type === 'rect' || f.type === 'polyline' || f.type === 'circle');
}

/** Part of an assembly: one or more bodies with a name and a quantity for the bill of materials. */
export interface Part {
  id: string;
  name: string;
  /** body ids (push/pull, wall, revolve … ids as in rebuild().solids) */
  bodies: string[];
  /** how many of this part the product needs (bill of materials) */
  qty?: number;
  /** placement in the assembly: moved by (x, y, z) m … */
  move?: [number, number, number];
  /** … and turned by (x, y, z) degrees around its own centre */
  turn?: [number, number, number];
  /** more pieces of the same part (instances): each with its own placement, same shape */
  copies?: { move: [number, number, number]; turn: [number, number, number] }[];
  /** fixed in place like "Fixiert" in SolidWorks: cannot be dragged, only mates and joints move it */
  fixed?: boolean;
  /** how the part moves in the motion study (axis, drive); without one the part stands still */
  joint?: Joint;
  /** standard part from the library: item, size, choices and the steps that build it (shown as one row) */
  std?: { item: string; size: string; params?: Record<string, number>; features: string[]; at?: [number, number] };
}

/**
 * Joint of a part for the motion study. Points and axes in world coordinates (x, height, plan y), meters.
 * `drive` makes it move by itself; `follows` couples it to another part's joint (belt, gears) with a ratio;
 * `on` carries the part along with another part (a roll on a swinging arm).
 */
/** One step of a machine's sequence (like a step in a GRAFCET or a Gantt bar). */
export interface MotionStep {
  id: string;
  name: string;
  start: number;
  duration: number;
  /** part ids that move during this step */
  parts: string[];
}

export interface Joint {
  kind: 'revolute' | 'slider';
  origin: [number, number, number];
  axis: [number, number, number];
  /** path: taught program of a robot axis or a servo, keys [time s, value ° or m] over one cycle (smooth between keys) */
  drive?: { mode: 'turn'; rpm: number } | { mode: 'swing' | 'stroke'; amp: number; period: number; phase?: number } | { mode: 'path'; keys: [number, number][]; period: number };
  follows?: { part: string; ratio: number };
  on?: string;
  /** carried by a gripper: inside each span [from, to] (s in the cycle) the part follows `on`, after it stays where it was put */
  carry?: { on: string; spans: [number, number][]; period: number };
}

/**
 * A face or axis of a body by what made it, so it is found again after changes: a horizontal plane
 * (bottom `y0` or top `y1` of the body, of a pocket or of a merged tool body) or the vertical axis of a
 * round feature (circle profile, round pocket, hole).
 */
export interface MateRef {
  /** body (push/pull …) id as in rebuild().solids */
  body: string;
  /** the body itself, a cut, a merged tool or a hole */
  feature: string;
  /** plane: which end; missing = axis */
  end?: 'y0' | 'y1';
  /** flat side face: segment of the outline (prisms) or of the side profile (roofs, ribs …);
   *  the profile's two sweep ends follow as `points.length` and `points.length + 1` */
  side?: number;
  /** the face is looked at from the other side (pocket walls, floors) */
  flip?: boolean;
  /** any other flat face: kept as a fixed plane in the body's own coordinates */
  plane?: { p: [number, number, number]; n: [number, number, number] };
}

/** Lasting assembly mate: `part` is moved so that its reference lies on the other one. */
export interface Mate {
  id: string;
  /** stack: level faces on each other; concentric: axes in line; flush: any two flat faces against each other (turns the part);
   *  angle: two flat faces at a set angle (turns the part only) */
  kind: 'stack' | 'concentric' | 'flush' | 'angle';
  /** the part that moves */
  part: string;
  a: MateRef;
  b: MateRef;
  /** stack and flush: gap between the two planes (m) */
  offset?: number;
  /** angle: degrees between the faces, 0 = face to face, 90 = square */
  angle?: number;
}

export interface FormaDocument {
  format: 'forma';
  version: 1;
  name: string;
  units: LengthUnit;
  features: Feature[];
  /** named values usable in every length field, e.g. breite = 4 m */
  variables?: Variable[];
  /** drawing layers; the default layer '0' always exists */
  layers?: Layer[];
  /** storeys from bottom to top; elevations follow from the heights */
  storeys?: Storey[];
  /** saved camera views (stations of a camera tour) */
  views?: SavedView[];
  /** assembly: named parts made of bodies (bill of materials, exploded view) */
  parts?: Part[];
  /** assembly: lasting mates that keep parts in place when the model changes */
  mates?: Mate[];
  /** suppressed features (and everything built on them) are skipped by the rebuild, like in SolidWorks */
  suppressed?: string[];
  /** rollback bar: only features before this index are built; new features are inserted here */
  rollback?: number;
  /** title block and notes of the technical drawing */
  sheet?: SheetInfo;
  /** strength check (FEM) of one body: supports and loads on picked faces */
  study?: Study;
  /** motion study sequence: steps one after another (start, duration in s) and the parts that move in them */
  motionSteps?: MotionStep[];
  /** milling operations (2,5D CAM) on plan sketches */
  cam?: import('./cam').CamOp[];
  /** web line (film, paper, strip): path of the web through the machine for the web tension simulation */
  web?: import('./webTension').WebLine;
  /** material flow of a production line: stations, buffers, products (takt simulation) */
  flow?: import('./flowSim').FlowLine;
  /** tolerances on the 3D model: fits, geometric tolerances, datums, surfaces on picked faces */
  pmi?: import('./pmi').PmiNote[];
  /** external threads on round faces of bodies (shafts, bolts, studs) */
  threads?: ExtThread[];
  /** process plant (piping): the design choices, so the P&ID and line list can be drawn again */
  plant?: import('./piping').PlantSpec;
}

/**
 * External metric thread (ISO 261/965) on a round face: shown as a cosmetic thread or cut as a real
 * helical groove by the CAD kernel. Start point on the axis at the end where the thread begins and
 * the direction along the axis into the thread, both in the body's own coordinates (m).
 */
export interface ExtThread {
  id: string;
  body: string;
  size: string;
  start: [number, number, number];
  dir: [number, number, number];
  length: number;
  modelled?: boolean;
}

/** A face picked for a study: its triangles (world, 9 numbers each), centre, normal if flat, area. */
export interface StudyFace {
  tris: number[];
  center: [number, number, number];
  normal?: [number, number, number];
  area: number;
}

export type LoadDir = 'down' | 'up' | 'normal' | '+x' | '-x' | '+z' | '-z';

export interface StudyLoad extends StudyFace {
  /** newtons */
  force: number;
  dir: LoadDir;
}

export interface Study {
  body: string;
  /** material for the check (missing = the body's own, or steel) */
  material?: string;
  fixtures: StudyFace[];
  loads: StudyLoad[];
  /** mesh size: number of bricks */
  fineness?: 'coarse' | 'medium' | 'fine';
}

/** Title block fields (DIN EN ISO 7200), general tolerance (ISO 2768-1) and surface (ISO 1302) of the drawing. */
export interface SheetInfo {
  number?: string;
  material?: string;
  drawnBy?: string;
  checkedBy?: string;
  /** ISO 2768-1 tolerance class; missing = none printed */
  tolerance?: 'f' | 'm' | 'c' | 'v';
  /** general surface roughness Ra in µm, e.g. 3.2 */
  ra?: number;
  /** change list, oldest first; the last index is the current revision */
  revisions?: { index: string; date: string; text: string; by?: string }[];
  /** single dimensions set by hand on the drawing */
  dims?: SheetDim[];
  /** geometric tolerances (ISO 1101 frames) and datum features placed on views */
  notes?: SheetNote[];
}

export type GdtSym = 'flatness' | 'straightness' | 'circularity' | 'cylindricity' | 'parallelism' | 'perpendicularity' | 'position' | 'concentricity' | 'runout';
export const GDT_SYMS: GdtSym[] = ['flatness', 'straightness', 'circularity', 'cylindricity', 'parallelism', 'perpendicularity', 'position', 'concentricity', 'runout'];

/** A tolerance frame or a datum feature (letter in a box on a triangle), at a point of a view (view mm). */
export type SheetNote =
  | { kind: 'gdt'; view: SheetDim['view']; p: [number, number]; sym: GdtSym; value: number; datum?: string; sheet?: number }
  | { kind: 'datum'; view: SheetDim['view']; p: [number, number]; letter: string; sheet?: number };

/**
 * A dimension set by hand on the drawing sheet: between two points of one view (view millimetres, SVG
 * orientation), horizontal or vertical, its line `off` paper millimetres beyond the outer point
 * (negative = above / left).
 */
export interface SheetDim {
  view: 'front' | 'top' | 'left';
  a: [number, number];
  b: [number, number];
  dir: 'h' | 'v';
  off: number;
  /** sheet of a multi-sheet drawing (0 = assembly / first sheet, 1… = one sheet per part) */
  sheet?: number;
}

export interface Storey {
  id: string;
  name: string;
  /** floor-to-floor height */
  height: number;
}

export const GROUND_STOREY = 's0';

/** Storeys with their elevations (first storey at 0). There is always at least one. */
export function storeysOf(doc: FormaDocument): (Storey & { elevation: number })[] {
  const list = doc.storeys?.length ? doc.storeys : [{ id: GROUND_STOREY, name: '', height: 2.75 }];
  let e = 0;
  return list.map((s) => {
    const out = { ...s, elevation: e };
    e += s.height;
    return out;
  });
}

/** The storey a height belongs to (below the first: first; above the last: last). */
export function storeyAt(doc: FormaDocument, elevation: number): Storey & { elevation: number } {
  const list = storeysOf(doc);
  for (let i = list.length - 1; i >= 0; i--) if (elevation >= list[i].elevation - 1e-6) return list[i];
  return list[0];
}

export interface Layer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
}

export const DEFAULT_LAYER = '0';

/** All layers, default layer first. */
export function layersOf(doc: FormaDocument): Layer[] {
  const list = doc.layers ?? [];
  return list.some((l) => l.id === DEFAULT_LAYER) ? list : [{ id: DEFAULT_LAYER, name: '', visible: true, locked: false }, ...list];
}

/** Sketch ids on hidden and on locked layers (bodies follow the layer of their profile sketch). */
export function layerState(doc: FormaDocument): { hidden: Set<string>; locked: Set<string> } {
  const layers = new Map(layersOf(doc).map((l) => [l.id, l]));
  const hidden = new Set<string>();
  const locked = new Set<string>();
  for (const f of doc.features) {
    if (!isSketch(f) && f.type !== 'wall' && f.type !== 'stair') continue;
    const l = layers.get(f.layer ?? DEFAULT_LAYER) ?? layers.get(DEFAULT_LAYER);
    if (l && !l.visible) hidden.add(f.id);
    if (l?.locked) locked.add(f.id);
  }
  // push/pulls (bodies), slabs and roofs share the state of their profile sketch or wall
  for (const f of doc.features) {
    if (f.type !== 'pushpull' && f.type !== 'slab' && f.type !== 'roof' && f.type !== 'revolve' && f.type !== 'loft' && f.type !== 'sweep') continue;
    if (hidden.has(f.target)) hidden.add(f.id);
    if (locked.has(f.target)) locked.add(f.id);
  }
  return { hidden, locked };
}

export interface SavedView {
  id: string;
  name: string;
  pos: [number, number, number];
  target: [number, number, number];
}

export interface Variable {
  id: string;
  name: string;
  expr: string;
  /** unit for numbers typed without a unit */
  unit: LengthUnit;
}

export interface ParamExpr {
  expr: string;
  unit: LengthUnit;
}

export const MIN_SIZE = 0.001;

export function emptyDocument(name = 'Unbenannt'): FormaDocument {
  return { format: 'forma', version: 1, name, units: 'm', features: [] };
}

let counter = 0;
export function newId(prefix: string): string {
  counter++;
  const rnd = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${rnd}`;
}

/** Ids of the features this one is built on (profile, tool, path, wall, host face). */
export function featureRefs(f: Feature): string[] {
  const o = f as unknown as Record<string, unknown>;
  const refs = ['target', 'tool', 'path'].map((k) => o[k]).filter((v): v is string => typeof v === 'string');
  const host = (o.face as { host?: unknown } | undefined)?.host;
  if (typeof host === 'string') refs.push(host);
  return refs;
}

/**
 * Features the rebuild uses: those above the rollback bar, minus suppressed ones and everything that
 * depends on them (children of a suppressed feature are suppressed too).
 */
export function activeFeatures(doc: FormaDocument): Feature[] {
  const limit = doc.rollback ?? doc.features.length;
  const sup = new Set(doc.suppressed ?? []);
  const off = new Set<string>();
  const out: Feature[] = [];
  doc.features.forEach((f, i) => {
    if (i >= limit || sup.has(f.id) || featureRefs(f).some((r) => off.has(r))) off.add(f.id);
    else out.push(f);
  });
  return out;
}

/** Why a feature is not built right now: rolled back, suppressed itself, or built on a suppressed one. */
export function inactiveReason(doc: FormaDocument, id: string): 'rolled' | 'suppressed' | 'child' | null {
  const i = doc.features.findIndex((f) => f.id === id);
  if (i < 0) return null;
  if (doc.rollback !== undefined && i >= doc.rollback) return 'rolled';
  if (doc.suppressed?.includes(id)) return 'suppressed';
  return activeFeatures(doc).some((f) => f.id === id) ? null : 'child';
}

/**
 * Moves a feature to a new place in the history. Refused (null) when it would come before something it
 * is built on, or after something built on it.
 */
export function moveFeature(doc: FormaDocument, id: string, to: number): FormaDocument | null {
  const from = doc.features.findIndex((f) => f.id === id);
  if (from < 0) return null;
  const feats = doc.features.filter((f) => f.id !== id);
  const at = Math.max(0, Math.min(to, feats.length));
  const f = doc.features[from];
  feats.splice(at, 0, f);
  const pos = new Map(feats.map((x, i) => [x.id, i]));
  if (featureRefs(f).some((r) => (pos.get(r) ?? -1) > at)) return null;
  if (feats.some((x, i) => i < at && featureRefs(x).includes(id))) return null;
  if (at === from) return null;
  let rollback = doc.rollback;
  if (rollback !== undefined) {
    // keep the bar under the same features
    if (from < rollback && at >= rollback) rollback--;
    else if (from >= rollback && at < rollback) rollback++;
  }
  return { ...doc, features: feats, ...(rollback !== undefined ? { rollback } : {}) };
}

/**
 * Keeps the rollback bar and the suppressed list consistent after a model change: new features land
 * right above the bar (as in SolidWorks), deleted ones leave both lists.
 */
export function normalizeHistory(prev: FormaDocument, next: FormaDocument): FormaDocument {
  let doc = next;
  const ids = new Set(doc.features.map((f) => f.id));
  if (doc.suppressed?.some((id) => !ids.has(id))) {
    const sup = doc.suppressed.filter((id) => ids.has(id));
    doc = { ...doc, suppressed: sup.length ? sup : undefined };
    if (!sup.length) delete doc.suppressed;
  }
  if (doc.rollback === undefined || doc.rollback !== prev.rollback || prev.rollback === undefined) {
    if (doc.rollback !== undefined && doc.rollback >= doc.features.length) {
      doc = { ...doc };
      delete doc.rollback;
    }
    return doc;
  }
  const before = new Set(prev.features.map((f) => f.id));
  const below = new Set(prev.features.slice(prev.rollback).map((f) => f.id));
  const added = doc.features.filter((f) => !before.has(f.id));
  let feats = doc.features.filter((f) => before.has(f.id));
  const firstBelow = feats.findIndex((f) => below.has(f.id));
  if (firstBelow < 0) {
    doc = { ...doc, features: [...feats, ...added] };
    delete doc.rollback;
    return doc;
  }
  feats = [...feats.slice(0, firstBelow), ...added, ...feats.slice(firstBelow)];
  return { ...doc, features: feats, rollback: firstBelow + added.length };
}

export function findFeature(doc: FormaDocument, id: string): Feature | undefined {
  return doc.features.find((f) => f.id === id);
}

export function pushPullFor(doc: FormaDocument, sketchId: string): PushPullFeature | undefined {
  return doc.features.find(
    (f): f is PushPullFeature => f.type === 'pushpull' && f.target === sketchId,
  );
}

export function nextName(doc: FormaDocument, type: Feature['type'], label: string): string {
  const n = doc.features.filter((f) => f.type === type).length + 1;
  return `${label} ${n}`;
}

export function updateFeature(doc: FormaDocument, id: string, patch: Partial<Feature>): FormaDocument {
  return {
    ...doc,
    features: doc.features.map((f) => (f.id === id ? ({ ...f, ...patch } as Feature) : f)),
  };
}

/** Removes features and everything that depends on them. Returns the new doc and removed ids. */
export function removeFeatures(doc: FormaDocument, ids: string[]): { doc: FormaDocument; removed: string[] } {
  const removed = new Set(ids);
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of doc.features) {
      const dependsOnRemoved =
        f.type === 'pushpull' || f.type === 'fillet' || f.type === 'shell' || f.type === 'pattern' || f.type === 'hole' || f.type === 'opening' || f.type === 'slab' || f.type === 'roof' || f.type === 'dormer' || f.type === 'revolve'
          ? removed.has(f.target)
          : f.type === 'sweep'
            ? removed.has(f.target) || removed.has(f.path)
            : (f.type === 'boolean' || f.type === 'loft') && (removed.has(f.target) || removed.has(f.tool));
      if (dependsOnRemoved && !removed.has(f.id)) {
        removed.add(f.id);
        changed = true;
      }
    }
  }
  return {
    doc: { ...doc, features: doc.features.filter((f) => !removed.has(f.id)) },
    removed: [...removed],
  };
}

export function normalizeRect(a: Vec2, b: Vec2) {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(b.x - a.x),
    h: Math.abs(b.y - a.y),
  };
}
