import { isPlaced, type Placement, type V3 } from './placement';
import { solidBox } from './bom';
import { activeFeatures, elevationOf, findFeature, type PolylineFeature, faceNormal, faceNormal3, faceToWorld, isSketch, type SketchFace, type HoleFeature, type BooleanFeature, type FilletFeature, type PatternFeature, type ShellFeature, type SplitFeature, type MoldFeature, type MoveFaceFeature, type WallFeature, type FormaDocument, type SketchFeature, type Vec2, type CageMoves } from './model';
import { expandPolyline, isSimplePolygon, outlineOf, signedArea } from './sketch';
import { flangeProfile, sheetSection } from './sheetmetal';
import { guidedSections } from './loftGuide';
import { frameMembers, memberPoint, type Frame } from './frames';
import { expandChain, openingOutline, wallGeometry, type Chain } from './walls';
import { discFootprint, revolveShape, sketchChain, type RevolveShape } from './freeform';
import { roofInfills, roofPieces, roofProfile, sideFootprint, sideHeights, stairParts, type SideProfile } from './arch';
import { dormerParts } from './dormer';

/** A push/pull that goes down into an existing body from its top face: removes material. */
export interface CutShape {
  id: string;
  profileId: string;
  outline: Vec2[];
  y0: number;
  y1: number;
  /** exact profile (points + bulges) when it does not come from a sketch feature */
  profile?: Chain;
  /** wall openings and inner rings: cut exactly y0..y1 (pockets stick out a bit above the face) */
  exact?: boolean;
  /** windows get a glass pane */
  glass?: boolean;
}

export interface SketchShape {
  id: string;
  type: SketchFeature['type'];
  points: Vec2[];
  closed: boolean;
  /** closed, simple and with area → can be filled and extruded */
  fillable: boolean;
  elevation: number;
  /** sketch on a vertical side face: points are face coordinates (along the face, height) */
  face?: SketchFace;
  /** construction line: drawn dashed, never a profile */
  construction?: boolean;
}

export interface SolidShape {
  /** id of the push/pull feature */
  id: string;
  profileId: string;
  profileType: SketchFeature['type'];
  outline: Vec2[];
  /** set for rectangles: allows pushing side faces */
  box?: { x: number; z: number; w: number; d: number };
  /** absolute world Y of bottom and top */
  y0: number;
  y1: number;
  /** pockets/holes cut into this body (CAD kernel) */
  cuts: CutShape[];
  /** domes on the top face (heights) */
  domes?: { id: string; height: number }[];
  /** draft angle (degrees) from the sketch plane at `draftFrom` height */
  draft?: { angle: number; from: number };
  /** thin feature: wall thickness along the outline */
  thin?: number;
  fillets: FilletFeature[];
  shells: ShellFeature[];
  /** flat faces moved along their normal */
  moveFaces?: MoveFaceFeature[];
  /** split by planes (applied last) */
  splits?: SplitFeature[];
  /** mould around the body (replaces it by core, part and cavity) */
  mold?: MoldFeature;
  patterns: PatternFeature[];
  /** standard holes (hole wizard) */
  holes?: HoleFeature[];
  /** an external thread is cut as real geometry (set from doc.threads) */
  realThreads?: boolean;
  /** exact profile when the body does not come from a sketch (walls, sheet metal) */
  profile?: Chain;
  /** sheet metal: thickness, radius, flat length and bends (for the flat pattern) */
  sheet?: import('./sheetmetal').SheetData;
  /** weldment: steel members along a line (exact in the kernel, mitres included) */
  frame?: Frame;
  /** set for walls: id of the wall feature */
  wall?: boolean;
  /** material id */
  material?: string;
  /** roofs and stairs: profile in a vertical plane, swept horizontally (outline is the footprint) */
  side?: SideProfile;
  /** roofs and stairs: no push/pull, sizes are edited in Properties */
  fixed?: boolean;
  /** revolved body (lathe) */
  revolve?: RevolveShape;
  /** lying lathe part: height of the axis (y0 / y1 are its box then) */
  revolveFoot?: number;
  /** sweep: profile centered on (0, 0), path in plan at height `elevation` */
  sweep?: {
    profile: Chain;
    /** set when the profile is a circle (exact in the kernel) */
    circle?: number;
    path: Chain;
    /** spline control points of a smooth path (the kernel interpolates them exactly) */
    smooth?: Vec2[];
    closed: boolean;
    elevation: number;
    /** open paths: profile turn (degrees) and end size */
    twist?: number;
    scale?: number;
    /** expanded path for the preview */
    pathPoints: Vec2[];
    radius: number;
  };
  /** smoothed with subdivision (push/pull bodies without CAD-kernel modifiers) */
  subd?: { levels: number; crease: boolean; rings?: number; moves?: CageMoves };
  /** loft between two sketches: exact chains and their heights */
  loft?: { a: Chain; ea: number; b: Chain; eb: number; outlineB: Vec2[]; thickness?: number; guided?: import('./loftGuide').GuidedSections };
  /** other bodies combined into this one, in history order */
  booleans: { feature: BooleanFeature; tool: SolidShape }[];
  /** assembly part moved/turned (display, STEP/STL, drawings) */
  place?: Placement;
  /** instance of an assembly part: the body it copies (its id is `<body>~<n>`) */
  copyOf?: string;
  /** body from a STEP/STL file (always built by the CAD kernel) */
  imported?: { format: 'step' | 'stl'; hash: string; data: string };
}

export type RebuildErrorCode =
  | 'pattern-path'
  | 'dome-height'
  | 'split-plane'
  | 'mold-geometry'
  | 'upto-target'
  | 'face-move'
  | 'rib-profile'
  | 'rib-host'
  | 'missing-target'
  | 'duplicate-target'
  | 'zero-distance'
  | 'degenerate-rect'
  | 'degenerate-circle'
  | 'open-profile'
  | 'sheet-geometry'
  | 'sheet-flange'
  | 'loft-guide'
  | 'frame-geometry'
  | 'self-intersecting'
  | 'fillet-target'
  | 'fillet-radius'
  | 'boolean-target'
  | 'shell-thickness'
  | 'wall-geometry'
  | 'opening-fit'
  | 'slab-open'
  | 'roof-geometry'
  | 'dormer-roof'
  | 'dormer-side'
  | 'dormer-fit'
  | 'dormer-height'
  | 'dormer-pitch'
  | 'revolve-profile'
  | 'loft-profiles'
  | 'sweep-profiles'
  | 'sweep-twist'
  | 'stair-geometry'
  | 'pattern-count'
  | 'hole-size'
  | 'hole-miss'
  | 'kernel';

export interface RebuildError {
  featureId: string;
  code: RebuildErrorCode;
}

export interface RebuildResult {
  sketches: SketchShape[];
  solids: SolidShape[];
  errors: RebuildError[];
}

/** Turns the feature history into displayable shapes. Never throws. */
export function rebuild(doc: FormaDocument): RebuildResult {
  const sketches = new Map<string, { f: SketchFeature; shape: SketchShape }>();
  const consumed = new Set<string>();
  const res: RebuildResult = { sketches: [], solids: [], errors: [] };
  /** every body by push/pull id, also those already combined into another one */
  const bodies = new Map<string, SolidShape>();
  const walls = new Map<string, WallFeature>();

  for (const f of activeFeatures(doc)) {
    if (f.type === 'boolean') {
      const target = res.solids.find((x) => x.id === f.target);
      const tool = res.solids.find((x) => x.id === f.tool);
      if (!target || !tool || target === tool) res.errors.push({ featureId: f.id, code: 'boolean-target' });
      else {
        res.solids.splice(res.solids.indexOf(tool), 1);
        target.booleans.push({ feature: f, tool });
      }
      continue;
    }
    if (f.type === 'moveface') {
      const body = bodies.get(f.target);
      if (!body) res.errors.push({ featureId: f.id, code: 'fillet-target' });
      else if (!Number.isFinite(f.distance) || f.distance === 0) res.errors.push({ featureId: f.id, code: 'face-move' });
      else (body.moveFaces ??= []).push(f);
      continue;
    }
    if (f.type === 'mold') {
      const body = bodies.get(f.target);
      if (!body) res.errors.push({ featureId: f.id, code: 'fillet-target' });
      else if (!(f.margin > 0) || !(f.shrink >= 0 && f.shrink < 0.2) || !(f.gap >= 0) || !Number.isFinite(f.parting)) res.errors.push({ featureId: f.id, code: 'mold-geometry' });
      else body.mold = f;
      continue;
    }
    if (f.type === 'split') {
      const body = bodies.get(f.target);
      if (!body) res.errors.push({ featureId: f.id, code: 'fillet-target' });
      else if (!Number.isFinite(f.offset) || (f.gap !== undefined && !(f.gap >= 0))) res.errors.push({ featureId: f.id, code: 'split-plane' });
      else (body.splits ??= []).push(f);
      continue;
    }
    if (f.type === 'dome') {
      const body = bodies.get(f.target);
      if (!body || body.side || body.revolve || body.loft || body.sweep || body.wall || body.fixed) res.errors.push({ featureId: f.id, code: 'fillet-target' });
      else if (!(f.height > 0)) res.errors.push({ featureId: f.id, code: 'dome-height' });
      else (body.domes ??= []).push({ id: f.id, height: f.height });
      continue;
    }
    if (f.type === 'rib') {
      const sk = sketches.get(f.target);
      const face = sk?.f.face;
      if (!sk || !face || sk.shape.closed || sk.shape.points.length < 2 || face.tilt) {
        res.errors.push({ featureId: f.id, code: 'rib-profile' });
        continue;
      }
      if (!(f.thickness > 0)) {
        res.errors.push({ featureId: f.id, code: 'rib-profile' });
        continue;
      }
      // the body the rib grows from: the face's host, else the body under the middle of the line
      const pts = sk.shape.points;
      const mid = faceToWorld(face, pts[Math.floor(pts.length / 2)]);
      const host =
        (face.host ? bodies.get(face.host) : undefined) ??
        res.solids.find((b) => {
          const xs = b.outline.map((q) => q.x);
          const zs = b.outline.map((q) => q.y);
          return mid.x >= Math.min(...xs) - 1e-6 && mid.x <= Math.max(...xs) + 1e-6 && mid.z >= Math.min(...zs) - 1e-6 && mid.z <= Math.max(...zs) + 1e-6;
        });
      if (!host || !res.solids.includes(host)) {
        res.errors.push({ featureId: f.id, code: 'rib-host' });
        continue;
      }
      consumed.add(f.target);
      const floor = host.y0;
      const ribPts = [...pts, { x: pts[pts.length - 1].x, y: floor }, { x: pts[0].x, y: floor }];
      const n = faceNormal(face);
      const side: SideProfile = { origin: { x: face.origin.x - (n.x * f.thickness) / 2, y: face.origin.y - (n.y * f.thickness) / 2 }, u: face.u, points: ribPts, length: f.thickness };
      const tool: SolidShape = { cuts: [], fillets: [], shells: [], patterns: [], booleans: [], id: `${f.id}:tool`, profileId: f.target, profileType: 'polyline', outline: sideFootprint(side), side, ...sideHeights(side), material: host.material };
      host.booleans.push({ feature: { id: f.id, type: 'boolean', name: f.name, op: 'union', target: host.id, tool: tool.id }, tool });
      continue;
    }
    if (f.type === 'hole') {
      const body = bodies.get(f.target);
      if (!body) res.errors.push({ featureId: f.id, code: 'fillet-target' });
      else if (!(f.diameter > 0) || (f.depth !== undefined && !(f.depth > 0)) || (f.kind !== 'simple' && f.kind !== 'thread' && !((f.headDiameter ?? 0) > f.diameter)))
        res.errors.push({ featureId: f.id, code: 'hole-size' });
      else (body.holes ??= []).push(f);
      continue;
    }
    if (f.type === 'fillet' || f.type === 'shell' || f.type === 'pattern') {
      const body = bodies.get(f.target);
      if (!body) res.errors.push({ featureId: f.id, code: 'fillet-target' });
      else if (f.type === 'fillet') {
        if (!(f.radius > 0)) res.errors.push({ featureId: f.id, code: 'fillet-radius' });
        else body.fillets.push(f);
      } else if (f.type === 'shell') {
        const xs = body.outline.map((p) => p.x);
        const ys = body.outline.map((p) => p.y);
        const minSide = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
        if (!(f.thickness > 0) || f.thickness * 2 >= minSide || f.thickness >= body.y1 - body.y0)
          res.errors.push({ featureId: f.id, code: 'shell-thickness' });
        else body.shells.push(f);
      } else if (f.kind !== 'mirror' && f.kind !== 'points' && !(Number.isInteger(f.count) && f.count >= 2 && f.count <= 200)) {
        res.errors.push({ featureId: f.id, code: 'pattern-count' });
      } else if (f.kind === 'points' || f.kind === 'curve') {
        const path = f.path ? findFeature(doc, f.path) : undefined;
        const xs = body.outline.map((q) => q.x);
        const ys = body.outline.map((q) => q.y);
        const centre = xs.length ? { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 } : undefined;
        const offsets = path?.type === 'polyline' ? patternOffsets(f.kind, path, f.count, centre) : null;
        if (!offsets?.length) res.errors.push({ featureId: f.id, code: 'pattern-path' });
        else body.patterns.push({ ...f, offsets });
      } else body.patterns.push(f);
      continue;
    }
    if (isSketch(f)) {
      if (f.type === 'rect' && !(f.w > 0 && f.h > 0)) {
        res.errors.push({ featureId: f.id, code: 'degenerate-rect' });
        continue;
      }
      if (f.type === 'circle' && !(f.r > 0)) {
        res.errors.push({ featureId: f.id, code: 'degenerate-circle' });
        continue;
      }
      const { points, closed } = outlineOf(f);
      const construction = f.type === 'polyline' && !!f.construction;
      const fillable = !construction && closed && points.length >= 3 && Math.abs(signedArea(points)) > 1e-9 && (f.type !== 'polyline' || isSimplePolygon(points));
      const face = f.face;
      const elevation = face ? Math.min(...points.map((p) => faceToWorld(face, p).y)) : elevationOf(f);
      sketches.set(f.id, { f, shape: { id: f.id, type: f.type, points, closed, fillable, elevation, ...(f.face ? { face: f.face } : {}), ...(construction ? { construction } : {}) } });
      continue;
    }
    if (f.type === 'wall') {
      const g = wallGeometry(f);
      if (!g || !(f.height > 0)) {
        res.errors.push({ featureId: f.id, code: 'wall-geometry' });
        continue;
      }
      const e = f.elevation ?? 0;
      const solid: SolidShape = {
        id: f.id,
        profileId: f.id,
        profileType: 'polyline',
        outline: expandChain(g.outer),
        profile: g.outer,
        wall: true,
        material: f.material,
        y0: e,
        y1: e + f.height,
        cuts: g.inner ? [{ id: f.id, profileId: f.id, outline: expandChain(g.inner), profile: g.inner, y0: e - 0.01, y1: e + f.height + 0.01, exact: true }] : [],
        fillets: [],
        shells: [],
        patterns: [],
        booleans: [],
      };
      res.solids.push(solid);
      bodies.set(f.id, solid);
      walls.set(f.id, f);
      continue;
    }
    if (f.type === 'slab') {
      const w = walls.get(f.target);
      if (!w) {
        res.errors.push({ featureId: f.id, code: 'fillet-target' });
        continue;
      }
      const g = wallGeometry(w);
      if (!g || !w.closed || !(f.thickness > 0)) {
        res.errors.push({ featureId: f.id, code: 'slab-open' });
        continue;
      }
      const e = w.elevation ?? 0;
      const y0 = f.kind === 'floor' ? e - f.thickness : e + w.height;
      const slab: SolidShape = {
        id: f.id,
        profileId: f.id,
        profileType: 'polyline',
        outline: expandChain(g.outer),
        profile: g.outer,
        material: f.material,
        y0,
        y1: y0 + f.thickness,
        cuts: [],
        fillets: [],
        shells: [],
        patterns: [],
        booleans: [],
      };
      res.solids.push(slab);
      bodies.set(f.id, slab);
      continue;
    }
    if (f.type === 'roof' || f.type === 'stair') {
      let side: SideProfile | null = null;
      if (f.type === 'roof') {
        const w = walls.get(f.target);
        if (!w) {
          res.errors.push({ featureId: f.id, code: 'fillet-target' });
          continue;
        }
        side = roofProfile(f, w);
        if (!side) {
          res.errors.push({ featureId: f.id, code: w.closed ? 'roof-geometry' : 'slab-open' });
          continue;
        }
      } else {
        const parts = stairParts(f);
        if (!parts) {
          res.errors.push({ featureId: f.id, code: 'stair-geometry' });
          continue;
        }
        // every flight, landing and spiral tread is its own body; the first one carries the stair id
        const empty = { cuts: [], fillets: [], shells: [], patterns: [], booleans: [] };
        const shapes: SolidShape[] = [
          ...parts.sides.map((sd) => ({ ...empty, id: '', profileId: f.id, profileType: 'polyline' as const, outline: sideFootprint(sd), side: sd, fixed: true, material: f.material, ...sideHeights(sd) })),
          ...parts.blocks.map((b) => ({ ...empty, id: '', profileId: f.id, profileType: 'polyline' as const, outline: b.outline, fixed: true, material: f.material, y0: b.y0, y1: b.y1 })),
        ];
        shapes.forEach((x, i) => {
          x.id = i === 0 ? f.id : `${f.id}:part${i}`;
          res.solids.push(x);
        });
        bodies.set(f.id, shapes[0]);
        continue;
      }
      const solid: SolidShape = {
        id: f.id,
        profileId: f.id,
        profileType: 'polyline',
        outline: sideFootprint(side),
        side,
        fixed: true,
        material: f.material,
        ...sideHeights(side),
        cuts: [],
        fillets: [],
        shells: [],
        patterns: [],
        booleans: [],
      };
      res.solids.push(solid);
      bodies.set(f.id, solid);
      if (f.type === 'roof') {
        const w = walls.get(f.target)!;
        // wings of L, T and U shaped roofs
        (roofPieces(f, w) ?? []).slice(1).forEach((piece, i) =>
          res.solids.push({ ...solid, id: `${f.id}:wing${i}`, side: piece.profile, outline: sideFootprint(piece.profile), ...sideHeights(piece.profile), cuts: [], fillets: [], shells: [], patterns: [], booleans: [] }),
        );
        roofInfills(f, w).forEach((fill, i) =>
          res.solids.push({ ...solid, id: `${f.id}:fill${i}`, side: fill, outline: sideFootprint(fill), material: w.material, ...sideHeights(fill), cuts: [], fillets: [], shells: [], patterns: [], booleans: [] }),
        );
      }
      continue;
    }
    if (f.type === 'dormer') {
      const rf = findFeature(doc, f.target);
      const roof = rf?.type === 'roof' ? rf : undefined;
      const w = roof && walls.get(roof.target);
      const host = bodies.get(f.target);
      if (!roof || !w || !host) {
        res.errors.push({ featureId: f.id, code: 'fillet-target' });
        continue;
      }
      const parts = dormerParts(f, roof, w);
      if (typeof parts === 'string') {
        res.errors.push({ featureId: f.id, code: parts });
        continue;
      }
      host.cuts.push({ id: f.id, profileId: f.id, outline: parts.cut, y0: parts.y0, y1: parts.y1, exact: true });
      const empty = { cuts: [], fillets: [], shells: [], patterns: [], booleans: [] };
      const sideSolid = (id: string, side: SideProfile, material?: string): SolidShape => ({ ...empty, id, profileId: f.id, profileType: 'polyline', outline: sideFootprint(side), side, fixed: true, material, ...sideHeights(side) });
      // the dormer roof carries the dormer id; side and front walls are parts of it
      const top = sideSolid(f.id, parts.roof, roof.material);
      top.booleans = parts.roofCuts.map((c, i) => ({ feature: { id: `${f.id}:cut${i}`, type: 'boolean', name: f.name, op: 'subtract', target: f.id, tool: `${f.id}:cut${i}` }, tool: sideSolid(`${f.id}:cut${i}`, c) }));
      const wallMat = f.material ?? w.material;
      const front = sideSolid(`${f.id}:part3`, parts.front, wallMat);
      if (parts.window) front.cuts.push({ id: `${f.id}:window`, profileId: f.id, outline: parts.window.outline, y0: parts.window.y0, y1: parts.window.y1, exact: true, glass: true });
      res.solids.push(top, sideSolid(`${f.id}:part1`, parts.cheeks[0], wallMat), sideSolid(`${f.id}:part2`, parts.cheeks[1], wallMat), front);
      bodies.set(f.id, top);
      continue;
    }
    if (f.type === 'opening') {
      const w = walls.get(f.target);
      const body = bodies.get(f.target);
      if (!w || !body) {
        res.errors.push({ featureId: f.id, code: 'fillet-target' });
        continue;
      }
      const rect = openingOutline(w, f);
      if (!rect || !(f.height > 0) || f.sill < 0 || f.sill + f.height > w.height + 1e-9) {
        res.errors.push({ featureId: f.id, code: 'opening-fit' });
        continue;
      }
      const e = w.elevation ?? 0;
      // flush with the wall bottom/top → extend a bit to avoid coplanar faces
      const y0 = e + f.sill - (f.sill < 1e-6 ? 0.01 : 0);
      const y1 = e + f.sill + f.height + (f.sill + f.height > w.height - 1e-6 ? 0.01 : 0);
      body.cuts.push({ id: f.id, profileId: f.id, outline: rect, y0, y1, exact: true, ...(f.kind === 'window' ? { glass: true } : {}) });
      continue;
    }
    if (f.type === 'sweep') {
      const prof = sketches.get(f.target);
      const path = sketches.get(f.path);
      if (!prof || !path || prof === path || prof.f.face || path.f.face || !prof.shape.fillable || consumed.has(prof.f.id) || consumed.has(path.f.id) || path.shape.points.length < 2) {
        res.errors.push({ featureId: f.id, code: 'sweep-profiles' });
        continue;
      }
      const twist = f.twist ?? 0;
      const scale = f.scale ?? 1;
      if (!Number.isFinite(twist) || !(scale > 0) || ((twist !== 0 || scale !== 1) && path.shape.closed)) {
        res.errors.push({ featureId: f.id, code: 'sweep-twist' });
        continue;
      }
      consumed.add(prof.f.id);
      consumed.add(path.f.id);
      const pts = prof.shape.points;
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const c = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
      const radius = (Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2) * Math.max(1, scale);
      const ch = sketchChain(prof.f);
      const pf = path.f;
      const pathChain = pf.type === 'circle' ? sketchChain(pf) : pf.type === 'rect' ? sketchChain(pf) : { points: pf.points, bulges: pf.points.map((_, i) => pf.bulges?.[i] ?? 0) };
      const e = elevationOf(pf);
      const pp = path.shape.points;
      const px = pp.map((p) => p.x);
      const py = pp.map((p) => p.y);
      const solid: SolidShape = {
        id: f.id,
        profileId: path.f.id,
        profileType: path.f.type,
        fixed: true,
        material: f.material,
        outline: [
          { x: Math.min(...px) - radius, y: Math.min(...py) - radius },
          { x: Math.max(...px) + radius, y: Math.min(...py) - radius },
          { x: Math.max(...px) + radius, y: Math.max(...py) + radius },
          { x: Math.min(...px) - radius, y: Math.max(...py) + radius },
        ],
        sweep: {
          profile: { points: ch.points.map((p) => ({ x: p.x - c.x, y: p.y - c.y })), bulges: ch.bulges },
          ...(prof.f.type === 'circle' ? { circle: prof.f.r } : {}),
          path: pathChain,
          ...(pf.type === 'polyline' && pf.smooth ? { smooth: pf.points } : {}),
          closed: path.shape.closed,
          elevation: e,
          ...(twist ? { twist } : {}),
          ...(scale !== 1 ? { scale } : {}),
          pathPoints: pp,
          radius,
        },
        y0: e - radius,
        y1: e + radius,
        cuts: [],
        fillets: [],
        shells: [],
        patterns: [],
        booleans: [],
      };
      res.solids.push(solid);
      bodies.set(f.id, solid);
      continue;
    }
    if (f.type === 'import') {
      const { min, max } = f.box;
      const outline: Vec2[] = [
        { x: min[0], y: min[2] },
        { x: max[0], y: min[2] },
        { x: max[0], y: max[2] },
        { x: min[0], y: max[2] },
      ];
      const solid: SolidShape = {
        id: f.id,
        profileId: f.id,
        profileType: 'polyline',
        outline,
        y0: min[1],
        y1: max[1],
        fixed: true,
        material: f.material,
        imported: { format: f.format, hash: f.hash, data: f.data },
        cuts: [],
        fillets: [],
        shells: [],
        patterns: [],
        booleans: [],
      };
      res.solids.push(solid);
      bodies.set(f.id, solid);
      continue;
    }
    if (f.type === 'revolve' || f.type === 'loft') {
      const a = sketches.get(f.target);
      const b = f.type === 'loft' ? sketches.get(f.tool) : undefined;
      // a loft with a thickness spans a surface between two open lines
      const openLine = (x: typeof a) => !!x && x.f.type === 'polyline' && !x.f.closed;
      const surf = f.type === 'loft' && (f.thickness ?? 0) > 0 && openLine(a) && openLine(b);
      const usable = (x: typeof a) => !!x && !x.f.face && (surf || x.shape.fillable) && !consumed.has(x.f.id);
      if (!usable(a) || (f.type === 'loft' && (!usable(b) || b === a))) {
        res.errors.push({ featureId: f.id, code: f.type === 'loft' ? 'loft-profiles' : 'revolve-profile' });
        continue;
      }
      const ea = elevationOf(a!.f);
      const base = { id: f.id, profileId: a!.f.id, profileType: a!.f.type, fixed: true, material: f.material, cuts: [], fillets: [], shells: [], patterns: [], booleans: [] };
      if (f.type === 'revolve') {
        const rv = revolveShape(a!.f, a!.shape.points, f.angle, f.axisEdge, f.axisGap ?? 0);
        if (!rv) {
          res.errors.push({ featureId: f.id, code: 'revolve-profile' });
          continue;
        }
        consumed.add(a!.f.id);
        if (f.lie) rv.lie = f.lie;
        // a lying lathe part keeps a plan box as outline (picking, boxes, hosting)
        const R = rv.radius;
        const H = rv.height;
        const lying = f.lie === 'x'
          ? { outline: [{ x: rv.axis.x, y: rv.axis.y - R }, { x: rv.axis.x + H, y: rv.axis.y - R }, { x: rv.axis.x + H, y: rv.axis.y + R }, { x: rv.axis.x, y: rv.axis.y + R }], y0: ea - R, y1: ea + R }
          : f.lie === 'z'
            ? { outline: [{ x: rv.axis.x - R, y: rv.axis.y }, { x: rv.axis.x + R, y: rv.axis.y }, { x: rv.axis.x + R, y: rv.axis.y + H }, { x: rv.axis.x - R, y: rv.axis.y + H }], y0: ea - R, y1: ea + R }
            : null;
        const solid: SolidShape = { ...base, ...(lying ?? { outline: discFootprint(rv.axis, rv.radius), y0: ea, y1: ea + rv.height }), revolve: rv, ...(lying ? { revolveFoot: ea } : {}) };
        res.solids.push(solid);
        bodies.set(f.id, solid);
        continue;
      }
      const eb = elevationOf(b!.f);
      if (Math.abs(eb - ea) < 1e-6) {
        res.errors.push({ featureId: f.id, code: 'loft-profiles' });
        continue;
      }
      const [lo, hi] = ea < eb ? [a!, b!] : [b!, a!];
      // guide curve: an open line on a vertical plane, from the lower to the upper profile
      let guided: import('./loftGuide').GuidedSections | null = null;
      if (f.type === 'loft' && f.guide && !surf) {
        const g = sketches.get(f.guide);
        const face = g?.f.face;
        const world = g && face && !face.tilt && !g.shape.closed ? g.shape.points.map((p) => faceToWorld(face, p)) : null;
        guided = world ? guidedSections(lo.shape.points, Math.min(ea, eb), hi.shape.points, Math.max(ea, eb), world.map((w) => ({ p: { x: w.x, y: w.z }, h: w.y }))) : null;
        if (!guided) {
          res.errors.push({ featureId: f.id, code: 'loft-guide' });
          continue;
        }
        consumed.add(f.guide);
      }
      consumed.add(a!.f.id);
      consumed.add(b!.f.id);
      // footprint: the widest section
      const widest = guided ? guided.sections.reduce((m, s) => (Math.abs(signedArea(s.pts)) > Math.abs(signedArea(m)) ? s.pts : m), lo.shape.points) : lo.shape.points;
      const solid: SolidShape = {
        ...base,
        profileId: lo.f.id,
        profileType: lo.f.type,
        outline: widest,
        loft: { a: sketchChain(lo.f), ea: Math.min(ea, eb), b: sketchChain(hi.f), eb: Math.max(ea, eb), outlineB: hi.shape.points, ...(surf ? { thickness: f.thickness } : {}), ...(guided ? { guided } : {}) },
        y0: Math.min(ea, eb),
        y1: Math.max(ea, eb),
      };
      res.solids.push(solid);
      bodies.set(f.id, solid);
      continue;
    }
    const target = sketches.get(f.target);
    if (!target) {
      res.errors.push({ featureId: f.id, code: 'missing-target' });
      continue;
    }
    if (f.frame) {
      // weldment: one steel member per straight piece of the line, mitred or butt-jointed at the corners
      const sk = target.f;
      const straight = sk.type === 'polyline' && !sk.smooth && !(sk.bulges ?? []).some((b) => Math.abs(b) > 1e-9);
      const world = sk.type === 'polyline' ? sk.points.map((p) => (sk.face ? faceToWorld(sk.face, p) : { x: p.x, y: elevationOf(sk), z: p.y })) : [];
      const frame = straight && sk.type === 'polyline' && !consumed.has(f.target) ? frameMembers(world, sk.closed, f.frame, sk.face ? faceNormal3(sk.face) : { x: 0, y: 1, z: 0 }) : null;
      if (!frame) {
        res.errors.push({ featureId: f.id, code: 'frame-geometry' });
        continue;
      }
      consumed.add(f.target);
      // bounding box of all member corners (plan outline + heights) for zoom, collisions and the BOM
      const corners = frame.members.flatMap((m) => [-1, 1].flatMap((sx) => [-1, 1].flatMap((sy) => [0, m.length].map((z) => memberPoint(m, (sx * frame.section.w) / 2, (sy * frame.section.h) / 2, z)))));
      const xs = corners.map((q) => q.x);
      const ys = corners.map((q) => q.y);
      const zs = corners.map((q) => q.z);
      const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
      const solid: SolidShape = {
        cuts: [],
        fillets: [],
        shells: [],
        patterns: [],
        booleans: [],
        id: f.id,
        profileId: sk.id,
        profileType: sk.type,
        material: f.material ?? 'steel',
        fixed: true,
        outline: [{ x: x0, y: z0 }, { x: x1, y: z0 }, { x: x1, y: z1 }, { x: x0, y: z1 }],
        y0: Math.min(...ys),
        y1: Math.max(...ys),
        frame,
      };
      res.solids.push(solid);
      bodies.set(solid.id, solid);
      continue;
    }
    if (f.sheet) {
      // sheet metal: the open line is one face of a bent sheet, pulled up by the distance
      const sk = target.f;
      const sec = sk.type === 'polyline' && !sk.closed && !sk.face && !sk.smooth && !(sk.bulges ?? []).some((b) => Math.abs(b) > 1e-9) && !consumed.has(f.target) && Math.abs(f.distance) > 1e-6 ? sheetSection(sk.points, f.sheet) : null;
      if (!sec) {
        res.errors.push({ featureId: f.id, code: 'sheet-geometry' });
        continue;
      }
      consumed.add(f.target);
      const e = elevationOf(sk);
      const solid: SolidShape = {
        cuts: [],
        fillets: [],
        shells: [],
        patterns: [],
        booleans: [],
        id: f.id,
        profileId: sk.id,
        profileType: sk.type,
        material: f.material,
        outline: expandPolyline(sec.points, true, sec.bulges),
        profile: { points: sec.points, bulges: sec.bulges },
        y0: e + Math.min(0, f.distance),
        y1: e + Math.max(0, f.distance),
        sheet: { ...f.sheet, flatLength: sec.flatLength, bends: sec.bends, mid: sec.mid, pieces: sec.pieces },
      };
      // edge flanges: a quarter ring plus the flange swept along their piece, fused to the sheet
      for (const [i, fl] of (f.sheet.flanges ?? []).entries()) {
        const piece = sec.pieces[fl.piece];
        const side = piece ? flangeProfile(f.sheet, piece, fl, solid.y0, solid.y1, sec.mid.points) : null;
        if (!side) {
          res.errors.push({ featureId: f.id, code: 'sheet-flange' });
          continue;
        }
        const tool: SolidShape = { cuts: [], fillets: [], shells: [], patterns: [], booleans: [], id: `${f.id}:flange${i}`, profileId: sk.id, profileType: 'polyline', outline: sideFootprint(side), side, ...sideHeights(side), material: f.material };
        solid.booleans.push({ feature: { id: `${f.id}:flange${i}`, type: 'boolean', name: f.name, op: 'union', target: f.id, tool: tool.id }, tool });
      }
      res.solids.push(solid);
      bodies.set(solid.id, solid);
      continue;
    }
    if (!target.shape.closed) {
      res.errors.push({ featureId: f.id, code: 'open-profile' });
      continue;
    }
    if (!target.shape.fillable) {
      res.errors.push({ featureId: f.id, code: 'self-intersecting' });
      continue;
    }
    if (consumed.has(f.target)) {
      res.errors.push({ featureId: f.id, code: 'duplicate-target' });
      continue;
    }
    if (Math.abs(f.distance) < 1e-6) {
      res.errors.push({ featureId: f.id, code: 'zero-distance' });
      continue;
    }
    consumed.add(f.target);
    const sk = target.f;
    if (sk.face) {
      // sketch on a side face: extrude along the face normal (out = new body, in = pocket in the host body)
      const face = sk.face;
      const n = faceNormal(face);
      const tilt = face.tilt ?? 0;
      // moving `from` along the (possibly sloped) normal: horizontal part along n, vertical part changes the base
      const prism = (from: number, length: number): SideProfile => ({
        origin: { x: face.origin.x + n.x * from * Math.cos(tilt), y: face.origin.y + n.y * from * Math.cos(tilt) },
        u: face.u,
        points: target.shape.points,
        length,
        ...(tilt ? { tilt } : {}),
        ...(tilt || face.base ? { base: (face.base ?? 0) + from * Math.sin(tilt) } : {}),
      });
      const base = { cuts: [], fillets: [], shells: [], patterns: [], booleans: [], profileId: sk.id, profileType: sk.type, material: f.material };
      const host = f.distance < 0 && face.host ? bodies.get(face.host) : undefined;
      if (host && res.solids.includes(host)) {
        // the cutter sticks out of the face a little to avoid coplanar booleans
        const side = prism(f.distance, -f.distance + 0.01);
        const tool: SolidShape = { ...base, id: `${f.id}:tool`, outline: sideFootprint(side), side, ...sideHeights(side) };
        const op: BooleanFeature = { id: f.id, type: 'boolean', name: f.name, op: 'subtract', target: host.id, tool: tool.id };
        host.booleans.push({ feature: op, tool });
        continue;
      }
      const side = prism(Math.min(0, f.distance), Math.abs(f.distance));
      const solid: SolidShape = { ...base, id: f.id, outline: sideFootprint(side), side, ...sideHeights(side) };
      res.solids.push(solid);
      bodies.set(solid.id, solid);
      continue;
    }
    const e = elevationOf(sk);
    let dist = f.distance;
    if (f.upTo) {
      // up to the bottom of a body above the sketch, or down to the top of one below it
      const to = bodies.get(f.upTo);
      const d = !to ? NaN : to.y0 >= e - 1e-9 ? to.y0 - e : to.y1 <= e + 1e-9 ? to.y1 - e : NaN;
      if (!(Math.abs(d) > 1e-6)) {
        res.errors.push({ featureId: f.id, code: 'upto-target' });
        consumed.delete(f.target);
        continue;
      }
      dist = d;
    }
    if (dist < 0 && !f.upTo) {
      const host = hostFor(res.solids, target.shape.points, e);
      if (host) {
        host.cuts.push({ id: f.id, profileId: sk.id, outline: target.shape.points, y0: e + f.distance, y1: e });
        continue;
      }
    }
    const solid: SolidShape = {
      cuts: [],
      fillets: [],
      shells: [],
      patterns: [],
      booleans: [],
      id: f.id,
      profileId: sk.id,
      profileType: sk.type,
      material: f.material,
      outline: target.shape.points,
      box: sk.type === 'rect' && !sk.cornerRadius ? { x: sk.x, z: sk.y, w: sk.w, d: sk.h } : undefined,
      y0: f.midplane && !f.upTo ? e - Math.abs(dist) / 2 : e + Math.min(0, dist),
      y1: f.midplane && !f.upTo ? e + Math.abs(dist) / 2 : e + Math.max(0, dist),
      subd: f.subd && f.subd.levels > 0 ? f.subd : undefined,
      ...(f.thin && f.thin > 0 && target.shape.closed ? { thin: f.thin } : {}),
      ...(f.draft && Math.abs(f.draft) > 1e-6 && !(f.thin && f.thin > 0) ? { draft: { angle: f.draft, from: elevationOf(sk) } } : {}),
    };
    res.solids.push(solid);
    bodies.set(solid.id, solid);
  }
  for (const { shape } of sketches.values()) if (!consumed.has(shape.id)) res.sketches.push(shape);
  for (const s of res.solids) for (const h of s.holes ?? []) if (holeMisses(s, h)) res.errors.push({ featureId: h.id, code: 'hole-miss' });
  placeParts(doc, res.solids);
  // bodies with a modelled external thread go through the CAD kernel (the helix is cut there)
  const real = new Set((doc.threads ?? []).filter((t) => t.modelled).map((t) => t.body));
  if (real.size) for (const s of res.solids) if (real.has(s.copyOf ?? s.id)) s.realThreads = true;
  return res;
}

/**
 * Plan offsets of pattern copies. points: a copy centred on every point of the line (the body's centre
 * `ref` moves there; a point on the body itself is skipped). curve: evenly along the line, the original at
 * its start.
 */
export function patternOffsets(kind: 'points' | 'curve', path: PolylineFeature, count: number, ref?: Vec2): Vec2[] {
  const p0 = path.points[0];
  if (!p0) return [];
  if (kind === 'points') {
    const r = ref ?? p0;
    const seen = new Set<string>();
    return path.points
      .map((p) => ({ x: p.x - r.x, y: p.y - r.y }))
      .filter((o) => {
        const k = `${o.x.toFixed(6)},${o.y.toFixed(6)}`;
        if (Math.hypot(o.x, o.y) < 1e-6 || seen.has(k)) return false;
        seen.add(k);
        return true;
      });
  }
  const { points, closed } = outlineOf(path);
  const pts = closed ? [...points, points[0]] : points;
  const lens = [0];
  for (let i = 1; i < pts.length; i++) lens.push(lens[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const total = lens[lens.length - 1];
  if (!(total > 0) || count < 2) return [];
  const step = total / (closed ? count : count - 1);
  const out: Vec2[] = [];
  for (let k = 1; k < count; k++) {
    const s = Math.min(total, k * step);
    let i = 1;
    while (i < lens.length - 1 && lens[i] < s) i++;
    const f = (s - lens[i - 1]) / (lens[i] - lens[i - 1] || 1);
    const q = { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * f, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * f };
    out.push({ x: q.x - pts[0].x, y: q.y - pts[0].y });
  }
  return out;
}

/** Assembly parts that were moved or turned: every body of the part gets the same placement. */
function placeParts(doc: FormaDocument, solids: SolidShape[]) {
  const byId = new Map(solids.map((s) => [s.id, s]));
  for (const p of doc.parts ?? []) {
    if (!isPlaced(p.move, p.turn) && !p.copies?.length) continue;
    const list = p.bodies.map((b) => byId.get(b)).filter((s): s is SolidShape => !!s);
    if (!list.length) continue;
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (const s of list) {
      const b = solidBox(s);
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], b.min[k]);
        max[k] = Math.max(max[k], b.max[k]);
      }
    }
    const center = [0, 1, 2].map((k) => (min[k] + max[k]) / 2) as V3;
    // instances: the same bodies once more for every copy, each with its own placement
    (p.copies ?? []).forEach((c, k) => {
      for (const s of list) solids.push({ ...s, id: `${s.id}~${k + 1}`, copyOf: s.id, place: { move: c.move, turn: c.turn, center } });
    });
    if (isPlaced(p.move, p.turn)) for (const s of list) s.place = { move: p.move ?? [0, 0, 0], turn: p.turn ?? [0, 0, 0], center };
  }
}

/**
 * Inside test for bodies whose shape is known exactly enough without the kernel (plain extrusions and
 * full revolves); null for everything else (then a hole is not judged).
 */
function insideTest(s: SolidShape): ((x: number, y: number, z: number) => boolean) | null {
  if (s.side || s.sweep || s.frame || s.loft || s.imported || s.subd || s.profile || s.sheet || s.thin || s.draft || s.domes?.length || s.mold || s.splits?.length || s.moveFaces?.length || s.place) return null;
  if (s.revolve) {
    const rv = s.revolve;
    if (rv.angle < 360) return null;
    const foot = s.revolveFoot ?? s.y0;
    // lying: along the axis and the distance from it
    if (rv.lie === 'x') return (x, y, z) => pointInPolygon({ x: Math.hypot(y - foot, z - rv.axis.y), y: x - rv.axis.x }, rv.points);
    if (rv.lie === 'z') return (x, y, z) => pointInPolygon({ x: Math.hypot(x - rv.axis.x, y - foot), y: z - rv.axis.y }, rv.points);
    return (x, y, z) => pointInPolygon({ x: Math.hypot(x - rv.axis.x, z - rv.axis.y), y: y - s.y0 }, rv.points);
  }
  if (s.outline.length < 3) return null;
  return (x, y, z) => y >= s.y0 - 1e-6 && y <= s.y1 + 1e-6 && pointInPolygon({ x, y: z }, s.outline);
}

/** A hole that would cut nothing: no point along its drill axis lies in the body (or a body joined to it). */
function holeMisses(s: SolidShape, h: HoleFeature): boolean {
  if (s.patterns.length) return false;
  const parts = [s, ...s.booleans.filter((b) => b.feature.op === 'union').map((b) => b.tool)];
  const tests = parts.map(insideTest);
  if (tests.some((t) => !t)) return false;
  const n = Math.hypot(h.normal.x, h.normal.y, h.normal.z) || 1;
  const d = { x: -h.normal.x / n, y: -h.normal.y / n, z: -h.normal.z / n };
  const len = h.depth ?? 0.5;
  for (let i = 1; i <= 40; i++) {
    const t = i === 1 ? Math.min(0.0003, len) : (len * (i - 1)) / 39;
    const x = h.point.x + d.x * t;
    const y = h.point.y + d.y * t;
    const z = h.point.z + d.z * t;
    if (tests.some((f) => f!(x, y, z))) return false;
  }
  return true;
}

function pointInPolygon(p: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** The body whose top face carries a sketch at height e (most recent body wins). */
function segmentsCross(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const o = (p: Vec2, q: Vec2, r: Vec2) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

function outlinesOverlap(p: Vec2[], q: Vec2[]): boolean {
  if (p.some((x) => pointInPolygon(x, q)) || q.some((x) => pointInPolygon(x, p))) return true;
  for (let i = 0; i < p.length; i++) for (let j = 0; j < q.length; j++) if (segmentsCross(p[i], p[(i + 1) % p.length], q[j], q[(j + 1) % q.length])) return true;
  return false;
}

function hostFor(solids: SolidShape[], outline: Vec2[], e: number): SolidShape | undefined {
  const c = outline.reduce((acc, p) => ({ x: acc.x + p.x / outline.length, y: acc.y + p.y / outline.length }), { x: 0, y: 0 });
  for (let i = solids.length - 1; i >= 0; i--) {
    const s = solids[i];
    if (Math.abs(s.y1 - e) < 1e-6 && pointInPolygon(c, s.outline)) return s;
  }
  // a thin sheet rarely holds the outline's centre: a notch across its edge still cuts it
  for (let i = solids.length - 1; i >= 0; i--) {
    const s = solids[i];
    if (s.sheet && Math.abs(s.y1 - e) < 1e-6 && outlinesOverlap(s.outline, outline)) return s;
  }
  return undefined;
}

/**
 * Does this body need the CAD kernel (booleans, fillets) or is plain extrusion enough? A lying lathe part
 * (machine shafts, polyline profile) is drawn exactly enough as a lathe mesh; exports still use the kernel.
 */
export function needsKernel(s: SolidShape): boolean {
  return !!s.frame || !!s.imported || !!s.mold || !!s.splits?.length || !!s.moveFaces?.length || !!s.domes?.length || !!s.draft || !!s.thin || (!!s.revolve && !s.revolve.lie) || !!s.loft || !!s.sweep || s.cuts.length > 0 || s.fillets.length > 0 || s.shells.length > 0 || s.patterns.length > 0 || s.booleans.length > 0 || !!s.holes?.length || !!s.realThreads;
}
