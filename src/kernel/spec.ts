import { findFeature, isSketch, type FormaDocument, type SketchFeature, type Vec2 } from '../core/model';
import { rebuild, type SolidShape } from '../core/rebuild';
import { chainOf, ellipseOf } from '../core/sketch';

/** Exact profile for the CAD kernel (arcs stay arcs, circles stay circles). */
/** `ellipse` on a poly profile: draw the exact ellipse (the points are its sampled outline, used elsewhere) */
export type ProfileSpec = { kind: 'poly'; points: Vec2[]; bulges: number[]; ellipse?: { cx: number; cy: number; rx: number; ry: number; rot: number } } | { kind: 'circle'; cx: number; cy: number; r: number };

export interface CutSpec {
  id: string;
  profile: ProfileSpec;
  y0: number;
  y1: number;
  /** cut exactly between y0 and y1 (no extra height above the face) */
  exact?: boolean;
}

export interface FilletSpec {
  id: string;
  radius: number;
  /** variable fillet: radius at the end of each edge */
  radius2?: number;
  edges: 'vertical' | 'top' | 'all' | 'picked';
  points?: { x: number; y: number; z: number }[];
  mode: 'round' | 'chamfer';
}

/** Everything the kernel needs to build one body. Plain data, so it can be sent to a worker and used as a cache key. */
export interface BodySpec {
  id: string;
  profile: ProfileSpec;
  /** roofs and stairs: vertical profile swept horizontally instead of the plan prism */
  side?: import('../core/arch').SideProfile;
  /** revolved body: (radius, height) chain around a vertical axis */
  revolve?: { axis: Vec2; chain: { points: Vec2[]; bulges: number[] }; angle: number; lie?: 'x' | 'z'; foot?: number };
  /** sweep of a centered profile along a path at height `elevation` */
  sweep?: { profile: ProfileSpec; path: { points: Vec2[]; bulges: number[] }; smooth?: Vec2[]; closed: boolean; elevation: number; twist?: number; scale?: number };
  /** weldment members (world coordinates, y up): section swept along each axis, ends cut by mitre planes */
  frame?: { section: Pick<import('../core/frames').Section, 'outer' | 'inner' | 'circle'>; members: import('../core/frames').Member[]; welds?: import('../core/frames').WeldBead[] };
  /** loft from profile a at height ea to profile b at height eb */
  loft?: { a: ProfileSpec; ea: number; b: ProfileSpec; eb: number; thickness?: number; guided?: { sections: { pts: [number, number][]; z: number }[]; smooth: boolean } };
  y0: number;
  y1: number;
  /** plan prism only: draft angle (degrees) measured from the sketch at height `from` */
  draft?: { angle: number; from: number };
  /** plan prism only: thin wall of this thickness inside the outline */
  thin?: number;
  /** domes on the top face */
  domes?: { id: string; height: number }[];
  cuts: CutSpec[];
  fillets: FilletSpec[];
  shells: { id: string; thickness: number }[];
  patterns: PatternSpec[];
  /** flat faces moved along their normal (world point/normal) */
  moveFaces?: { id: string; point: { x: number; y: number; z: number }; normal: { x: number; y: number; z: number }; distance: number }[];
  /** planes that split the finished body (world axes: x, y = height, z = plan depth) */
  /** mould around the finished body (world height of the parting plane) */
  mold?: { id: string; parting: number; margin: number; shrink: number; gap: number };
  splits?: { id: string; axis: 'x' | 'y' | 'z'; offset: number; keep: 'below' | 'above' | 'both'; gap: number }[];
  booleans: BooleanSpec[];
  holes?: HoleSpec[];
  /** modelled external threads: helical groove cut from outside (body coordinates, OCC conversion in the kernel) */
  extThreads?: { id: string; start: { x: number; y: number; z: number }; dir: { x: number; y: number; z: number }; major: number; pitch: number; length: number }[];
  /** smooth (SubD) body as triangles in world coordinates (x, height, plan y): becomes a faceted solid for STEP */
  mesh?: { positions: number[]; indices: number[] };
  /** body from a STEP/STL file; `payload` is the file (left out of the cache key, `hash` stands for it) */
  imported?: { format: 'step' | 'stl'; hash: string; payload: string };
  /** assembly placement: only used for STEP/STL and drawings (the viewport moves the mesh itself) */
  place?: import('../core/placement').Placement;
}

export type HoleSpec = Omit<import('../core/model').HoleFeature, 'type' | 'name' | 'target' | 'params' | 'thread' | 'modelled'> & {
  /** modelled ISO metric thread: nominal (major) diameter and pitch (m) */
  threadGeo?: { major: number; pitch: number };
};

/** ISO 261 coarse pitches (m) by size. */
export const THREAD_PITCH: Record<string, number> = { M3: 0.0005, M4: 0.0007, M5: 0.0008, M6: 0.001, M8: 0.00125, M10: 0.0015, M12: 0.00175, M16: 0.002, M20: 0.0025, M24: 0.003, M30: 0.0035 };

/** Major diameter and pitch of a metric thread label like "M8" (null when unknown). */
export function threadGeometry(size?: string): { major: number; pitch: number } | null {
  const m = /^M(\d+(?:\.\d+)?)$/.exec(size ?? '');
  const pitch = size ? THREAD_PITCH[size] : undefined;
  return m && pitch ? { major: Number(m[1]) / 1000, pitch } : null;
}

export type PatternSpec = Omit<import('../core/model').PatternFeature, 'type' | 'name' | 'target' | 'params'>;

export interface BooleanSpec {
  id: string;
  op: 'union' | 'subtract' | 'intersect';
  body: BodySpec;
}

export function profileOf(f: SketchFeature): ProfileSpec {
  if (f.type === 'circle') return { kind: 'circle', cx: f.cx, cy: f.cy, r: f.r };
  const c = chainOf(f);
  const e = f.type === 'polyline' ? ellipseOf(f) : null;
  return { kind: 'poly', points: c.points, bulges: c.bulges, ...(e ? { ellipse: e } : {}) };
}

export function bodySpec(doc: FormaDocument, solid: SolidShape): BodySpec | null {
  const prof = findFeature(doc, solid.profileId);
  const profile: ProfileSpec | null = solid.profile
    ? { kind: 'poly', ...solid.profile }
    : isSketch(prof)
      ? profileOf(prof)
      : solid.side || solid.fixed
        ? { kind: 'poly', points: solid.outline, bulges: solid.outline.map(() => 0) }
        : null;
  if (!profile) return null;
  const cuts: CutSpec[] = [];
  for (const c of solid.cuts) {
    const cp = findFeature(doc, c.profileId);
    const cprof: ProfileSpec | null = c.profile
      ? { kind: 'poly', ...c.profile }
      : isSketch(cp)
        ? profileOf(cp)
        : { kind: 'poly', points: c.outline, bulges: c.outline.map(() => 0) };
    cuts.push({ id: c.id, profile: cprof, y0: c.y0, y1: c.y1, ...(c.exact ? { exact: true } : {}) });
  }
  return {
    id: solid.id,
    profile,
    ...(solid.side ? { side: solid.side } : {}),
    ...(solid.frame ? { frame: { section: { outer: solid.frame.section.outer, inner: solid.frame.section.inner, circle: solid.frame.section.circle }, members: solid.frame.members, ...(solid.frame.welds?.length ? { welds: solid.frame.welds } : {}) } } : {}),
    ...(solid.revolve ? { revolve: { axis: solid.revolve.axis, chain: solid.revolve.chain, angle: solid.revolve.angle, ...(solid.revolve.lie ? { lie: solid.revolve.lie, foot: solid.revolveFoot } : {}) } } : {}),
    ...(solid.sweep
      ? {
          sweep: {
            profile: solid.sweep.circle ? { kind: 'circle' as const, cx: 0, cy: 0, r: solid.sweep.circle } : { kind: 'poly' as const, ...solid.sweep.profile },
            path: solid.sweep.path,
            ...(solid.sweep.smooth ? { smooth: solid.sweep.smooth } : {}),
            closed: solid.sweep.closed,
            elevation: solid.sweep.elevation,
            ...(solid.sweep.twist ? { twist: solid.sweep.twist } : {}),
            ...(solid.sweep.scale !== undefined && solid.sweep.scale !== 1 ? { scale: solid.sweep.scale } : {}),
          },
        }
      : {}),
    ...(solid.loft ? { loft: { a: loftProfile(doc, solid.profileId, solid.loft.a), ea: solid.loft.ea, b: { kind: 'poly' as const, ...solid.loft.b }, eb: solid.loft.eb, ...(solid.loft.thickness ? { thickness: solid.loft.thickness } : {}), ...(solid.loft.guided ? { guided: { smooth: solid.loft.guided.smooth, sections: solid.loft.guided.sections.map((x) => ({ z: x.z, pts: x.pts.map((p) => [p.x, p.y] as [number, number]) })) } } : {}) } } : {}),
    y0: solid.y0,
    y1: solid.y1,
    ...(solid.draft ? { draft: solid.draft } : {}),
    ...(solid.thin ? { thin: solid.thin } : {}),
    ...(solid.domes?.length ? { domes: solid.domes } : {}),
    cuts,
    fillets: solid.fillets.map((f) => ({ id: f.id, radius: f.radius, ...(f.mode === 'round' && f.radius2 && f.radius2 > 0 && f.radius2 !== f.radius ? { radius2: f.radius2 } : {}), edges: f.edges, mode: f.mode, ...(f.edges === 'picked' ? { points: f.points ?? [] } : {}) })),
    shells: solid.shells.map((s) => ({ id: s.id, thickness: s.thickness })),
    patterns: solid.patterns.map((p) => ({ id: p.id, kind: p.kind, count: p.count, dx: p.dx, dy: p.dy, cx: p.cx, cy: p.cy, angle: p.angle, axis: p.axis, ...(p.offsets ? { offsets: p.offsets } : {}) })),
    ...(solid.moveFaces?.length ? { moveFaces: solid.moveFaces.map((m) => ({ id: m.id, point: m.point, normal: m.normal, distance: m.distance })) } : {}),
    ...(solid.mold ? { mold: { id: solid.mold.id, parting: solid.mold.parting, margin: solid.mold.margin, shrink: solid.mold.shrink, gap: solid.mold.gap } } : {}),
    ...(solid.splits?.length ? { splits: solid.splits.map((s) => ({ id: s.id, axis: s.axis, offset: s.offset, keep: s.keep, gap: s.gap ?? 0 })) } : {}),
    ...(solid.holes?.length
      ? {
          holes: solid.holes.map((h) => {
            const g = h.kind === 'thread' && h.modelled ? threadGeometry(h.thread) : null;
            return { id: h.id, point: h.point, normal: h.normal, kind: h.kind, diameter: h.diameter, depth: h.depth, headDiameter: h.headDiameter, headDepth: h.headDepth, angle: h.angle, ...(g && g.major > h.diameter ? { threadGeo: g } : {}) };
          }),
        }
      : {}),
    booleans: solid.booleans.flatMap((b) => {
      const body = bodySpec(doc, b.tool);
      return body ? [{ id: b.feature.id, op: b.feature.op, body }] : [];
    }),
    ...(() => {
      const ext = (doc.threads ?? []).filter((t) => t.modelled && t.body === (solid.copyOf ?? solid.id)).flatMap((t) => {
        const g = threadGeometry(t.size);
        return g ? [{ id: t.id, start: { x: t.start[0], y: t.start[1], z: t.start[2] }, dir: { x: t.dir[0], y: t.dir[1], z: t.dir[2] }, major: g.major, pitch: g.pitch, length: t.length }] : [];
      });
      return ext.length ? { extThreads: ext } : {};
    })(),
    ...(solid.place ? { place: solid.place } : {}),
    ...(solid.imported ? { imported: { format: solid.imported.format, hash: solid.imported.hash, payload: solid.imported.data } } : {}),
  };
}

/** Lower loft profile: circles stay exact circles in the kernel. */
function loftProfile(doc: FormaDocument, id: string, chain: { points: Vec2[]; bulges: number[] }): ProfileSpec {
  const f = findFeature(doc, id);
  return f?.type === 'circle' ? profileOf(f) : { kind: 'poly', ...chain };
}

export function allBodySpecs(doc: FormaDocument): BodySpec[] {
  return rebuild(doc)
    .solids.map((s) => bodySpec(doc, s))
    .filter((s): s is BodySpec => s !== null);
}

export function specKey(spec: BodySpec): string {
  // moving a part does not change its shape: same mesh, no new kernel run
  // instances of a part (`<id>~<n>`) share one kernel run with the original
  return JSON.stringify({ ...spec, id: spec.id.replace(/~\d+$/, ''), place: undefined }, (k, v) => (k === 'payload' ? undefined : v));
}
