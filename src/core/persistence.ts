import { cleanPmi } from './pmi';
import { cleanThread } from './threads';
import type { Feature, FormaDocument, Part, SheetInfo, Study, StudyFace, StudyLoad } from './model';
import { sanitizeWebLine } from './webTension';
import { sanitizeFlow } from './flowSim';
import { GDT_SYMS } from './model';

export const AUTOSAVE_KEY = 'forma.autosave.v1';

export function serialize(doc: FormaDocument): string {
  return JSON.stringify(doc, null, 2);
}

function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isVec3(v: unknown): boolean {
  return !!v && typeof v === 'object' && [(v as { x: unknown }).x, (v as { y: unknown }).y, (v as { z: unknown }).z].every(isNum);
}

export function validFeature(f: unknown): f is Feature {
  if (!f || typeof f !== 'object') return false;
  const o = f as Record<string, unknown>;
  if (typeof o.id !== 'string' || typeof o.name !== 'string') return false;
  if (o.type === 'rect') return isNum(o.x) && isNum(o.y) && isNum(o.w) && isNum(o.h);
  if (o.type === 'pushpull') return typeof o.target === 'string' && isNum(o.distance);
  if (o.type === 'circle') return isNum(o.cx) && isNum(o.cy) && isNum(o.r);
  if (o.type === 'polyline')
    return (
      Array.isArray(o.points) &&
      o.points.every((p: unknown) => !!p && isNum((p as { x: unknown }).x) && isNum((p as { y: unknown }).y)) &&
      typeof o.closed === 'boolean' &&
      (o.bulges === undefined || (Array.isArray(o.bulges) && o.bulges.every(isNum))) &&
      (o.ellipse === undefined || (!!o.ellipse && ['cx', 'cy', 'rx', 'ry', 'rot'].every((k) => isNum((o.ellipse as Record<string, unknown>)[k])) && (o.ellipse as { rx: number }).rx > 0 && (o.ellipse as { ry: number }).ry > 0))
    );
  if (o.type === 'fillet')
    return (
      typeof o.target === 'string' &&
      isNum(o.radius) &&
      (o.edges === 'vertical' || o.edges === 'top' || o.edges === 'all' || (o.edges === 'picked' && (o.points === undefined || (Array.isArray(o.points) && o.points.every(isVec3))))) &&
      (o.mode === 'round' || o.mode === 'chamfer')
    );
  if (o.type === 'wall')
    return (
      Array.isArray(o.points) &&
      o.points.every((p: unknown) => !!p && isNum((p as { x: unknown }).x) && isNum((p as { y: unknown }).y)) &&
      typeof o.closed === 'boolean' &&
      (o.bulges === undefined || (Array.isArray(o.bulges) && o.bulges.every(isNum))) &&
      isNum(o.thickness) &&
      isNum(o.height) &&
      (o.justify === 'center' || o.justify === 'left' || o.justify === 'right')
    );
  if (o.type === 'opening')
    return typeof o.target === 'string' && (o.kind === 'door' || o.kind === 'window') && [o.segment, o.offset, o.width, o.height, o.sill].every(isNum);
  if (o.type === 'slab') return typeof o.target === 'string' && (o.kind === 'floor' || o.kind === 'ceiling') && isNum(o.thickness);
  if (o.type === 'moveface') return typeof o.target === 'string' && isNum(o.distance) && isVec3(o.point) && isVec3(o.normal);
  if (o.type === 'mold') return typeof o.target === 'string' && isNum(o.parting) && isNum(o.margin) && isNum(o.shrink) && isNum(o.gap);
  if (o.type === 'split') return typeof o.target === 'string' && (o.axis === 'x' || o.axis === 'y' || o.axis === 'z') && isNum(o.offset) && (o.keep === 'below' || o.keep === 'above' || o.keep === 'both');
  if (o.type === 'shell') return typeof o.target === 'string' && isNum(o.thickness);
  if (o.type === 'dome') return typeof o.target === 'string' && isNum(o.height);
  if (o.type === 'rib') return typeof o.target === 'string' && isNum(o.thickness);
  if (o.type === 'pattern')
    return (
      typeof o.target === 'string' &&
      (o.kind === 'linear' || o.kind === 'circular' || o.kind === 'mirror' || ((o.kind === 'points' || o.kind === 'curve') && typeof o.path === 'string')) &&
      [o.count, o.dx, o.dy, o.cx, o.cy, o.angle].every(isNum) &&
      (o.axis === 'x' || o.axis === 'y')
    );
  if (o.type === 'boolean')
    return typeof o.target === 'string' && typeof o.tool === 'string' && (o.op === 'union' || o.op === 'subtract' || o.op === 'intersect');
  if (o.type === 'roof')
    return (
      typeof o.target === 'string' &&
      (o.kind === 'flat' || o.kind === 'shed' || o.kind === 'gable') &&
      [o.pitch, o.overhang, o.thickness].every(isNum) &&
      (o.ridge === 'x' || o.ridge === 'y')
    );
  if (o.type === 'dormer')
    return (
      typeof o.target === 'string' &&
      ['shed', 'gable', 'hip', 'flat'].includes(o.kind as string) &&
      ['front', 'back', 'left', 'right'].includes(o.side as string) &&
      [o.offset, o.width, o.height, o.setback, o.pitch, o.overhang, o.wall, o.windowWidth, o.windowHeight].every(isNum)
    );
  if (o.type === 'stair') {
    const st = o.start as { x?: unknown; y?: unknown } | undefined;
    return (
      !!st && isNum(st.x) && isNum(st.y) &&
      [o.angle, o.width, o.height, o.steps, o.going].every(isNum) &&
      (o.shape === undefined || o.shape === 'straight' || o.shape === 'L' || o.shape === 'U' || o.shape === 'spiral') &&
      (o.turn === undefined || o.turn === 'left' || o.turn === 'right')
    );
  }
  if (o.type === 'revolve') return typeof o.target === 'string' && isNum(o.angle) && (o.lie === undefined || o.lie === 'x' || o.lie === 'z');
  if (o.type === 'loft') return typeof o.target === 'string' && typeof o.tool === 'string';
  if (o.type === 'sweep') return typeof o.target === 'string' && typeof o.path === 'string';
  if (o.type === 'import') {
    const box = o.box as { min?: unknown; max?: unknown } | undefined;
    const v = (a: unknown) => Array.isArray(a) && a.length === 3 && a.every(isNum);
    return (o.format === 'step' || o.format === 'stl') && typeof o.data === 'string' && typeof o.hash === 'string' && typeof o.file === 'string' && !!box && v(box.min) && v(box.max);
  }
  if (o.type === 'hole') {
    const v3 = (v: unknown) => !!v && typeof v === 'object' && [(v as { x: unknown }).x, (v as { y: unknown }).y, (v as { z: unknown }).z].every(isNum);
    return (
      typeof o.target === 'string' &&
      v3(o.point) &&
      v3(o.normal) &&
      (o.kind === 'simple' || o.kind === 'countersink' || o.kind === 'counterbore' || o.kind === 'thread') &&
      isNum(o.diameter) &&
      [o.depth, o.headDiameter, o.headDepth, o.angle].every((v) => v === undefined || isNum(v))
    );
  }
  return false;
}

/** Parses a .forma file. Throws an Error whose message is an i18n key. */
export function deserialize(text: string): FormaDocument {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('error.file.notJson');
  }
  const o = data as Partial<FormaDocument> | null;
  if (!o || o.format !== 'forma') throw new Error('error.file.notForma');
  if (o.version !== 1) throw new Error('error.file.version');
  if (!Array.isArray(o.features) || !o.features.every(validFeature)) throw new Error('error.file.corrupt');
  const units = o.units === 'mm' || o.units === 'cm' || o.units === 'm' ? o.units : 'm';
  const isUnit = (u: unknown) => u === 'mm' || u === 'cm' || u === 'm';
  const variables = o.variables;
  if (
    variables !== undefined &&
    !(Array.isArray(variables) && variables.every((v) => !!v && typeof v.id === 'string' && typeof v.name === 'string' && typeof v.expr === 'string' && isUnit(v.unit)))
  )
    throw new Error('error.file.corrupt');
  const paramsOk = o.features.every((f) => {
    const p = (f as { params?: unknown }).params;
    return p === undefined || (!!p && typeof p === 'object' && Object.values(p).every((x) => !!x && typeof x.expr === 'string' && isUnit(x.unit)));
  });
  if (!paramsOk) throw new Error('error.file.corrupt');
  const layers = o.layers;
  if (
    layers !== undefined &&
    !(Array.isArray(layers) && layers.every((l) => !!l && typeof l.id === 'string' && typeof l.name === 'string' && typeof l.visible === 'boolean' && typeof l.locked === 'boolean'))
  )
    throw new Error('error.file.corrupt');
  if (!o.features.every((f) => (f as { layer?: unknown }).layer === undefined || typeof (f as { layer?: unknown }).layer === 'string')) throw new Error('error.file.corrupt');
  const doc: FormaDocument = { format: 'forma', version: 1, name: typeof o.name === 'string' ? o.name : 'Unbenannt', units, features: o.features };
  if (variables?.length) doc.variables = variables;
  if (layers?.length) doc.layers = layers;
  const storeys = o.storeys;
  if (storeys !== undefined) {
    if (!(Array.isArray(storeys) && storeys.every((st) => !!st && typeof st.id === 'string' && typeof st.name === 'string' && isNum(st.height))))
      throw new Error('error.file.corrupt');
    if (storeys.length) doc.storeys = storeys;
  }
  const v3 = (a: unknown) => Array.isArray(a) && a.length === 3 && a.every(isNum);
  const views = o.views;
  if (views !== undefined) {
    if (!(Array.isArray(views) && views.every((v) => !!v && typeof v.id === 'string' && typeof v.name === 'string' && v3(v.pos) && v3(v.target)))) throw new Error('error.file.corrupt');
    if (views.length) doc.views = views;
  }
  const parts = o.parts;
  if (parts !== undefined) {
    const ok = (p: Part) =>
      !!p && typeof p.id === 'string' && typeof p.name === 'string' && Array.isArray(p.bodies) && p.bodies.every((b) => typeof b === 'string') &&
      (p.qty === undefined || isNum(p.qty)) && (p.move === undefined || v3(p.move)) && (p.turn === undefined || v3(p.turn)) &&
      (p.copies === undefined || (Array.isArray(p.copies) && p.copies.every((c) => !!c && v3(c.move) && v3(c.turn))));
    if (!(Array.isArray(parts) && parts.every(ok))) throw new Error('error.file.corrupt');
    // joints of the motion study: dropped (not the file) when they do not fit
    const jointOk = (j: unknown) => {
      const x = j as { kind?: unknown; origin?: unknown; axis?: unknown; drive?: { mode?: unknown; rpm?: unknown; amp?: unknown; period?: unknown; keys?: unknown }; follows?: { part?: unknown; ratio?: unknown }; on?: unknown; carry?: { on?: unknown; spans?: unknown; period?: unknown } };
      const pairs = (a: unknown) => Array.isArray(a) && a.every((q) => Array.isArray(q) && q.length === 2 && isNum(q[0]) && isNum(q[1]));
      return (
        !!x && (x.kind === 'revolute' || x.kind === 'slider') && v3(x.origin) && v3(x.axis) &&
        (x.drive === undefined ||
          (x.drive.mode === 'turn' ? isNum(x.drive.rpm) : x.drive.mode === 'path' ? pairs(x.drive.keys) && isNum(x.drive.period) : (x.drive.mode === 'swing' || x.drive.mode === 'stroke') && isNum(x.drive.amp) && isNum(x.drive.period))) &&
        (x.carry === undefined || (typeof x.carry.on === 'string' && pairs(x.carry.spans) && isNum(x.carry.period))) &&
        (x.follows === undefined || (typeof x.follows.part === 'string' && isNum(x.follows.ratio))) && (x.on === undefined || typeof x.on === 'string')
      );
    };
    for (const p of parts) {
      if (p.joint !== undefined && !jointOk(p.joint)) delete p.joint;
      if (p.fixed !== undefined && p.fixed !== true) delete p.fixed;
      if (p.std !== undefined && !(p.std && typeof p.std.item === 'string' && typeof p.std.size === 'string' && Array.isArray(p.std.features) && p.std.features.every((x) => typeof x === 'string'))) delete p.std;
      else if (p.std && p.std.at !== undefined && !(Array.isArray(p.std.at) && p.std.at.length === 2 && p.std.at.every((v) => Number.isFinite(v)))) delete p.std.at;
    }
    if (parts.length) doc.parts = parts;
  }
  if (Array.isArray(o.motionSteps)) {
    const steps = o.motionSteps.filter((s) => !!s && typeof s.id === 'string' && typeof s.name === 'string' && isNum(s.start) && isNum(s.duration) && s.duration > 0 && Array.isArray(s.parts) && s.parts.every((x) => typeof x === 'string'));
    if (steps.length) doc.motionSteps = steps;
  }
  const mates = o.mates;
  if (Array.isArray(mates)) {
    const ref = (r: unknown) => {
      const x = r as { body?: unknown; feature?: unknown; end?: unknown; side?: unknown; flip?: unknown; plane?: { p?: unknown; n?: unknown } };
      return (
        !!x && typeof x.body === 'string' && typeof x.feature === 'string' && (x.end === undefined || x.end === 'y0' || x.end === 'y1') &&
        (x.side === undefined || (Number.isInteger(x.side) && (x.side as number) >= 0)) && (x.flip === undefined || typeof x.flip === 'boolean') &&
        (x.plane === undefined || (!!x.plane && v3(x.plane.p) && v3(x.plane.n)))
      );
    };
    const ok = mates.filter(
      (m) => !!m && typeof m.id === 'string' && (m.kind === 'stack' || m.kind === 'concentric' || m.kind === 'flush' || m.kind === 'angle') && typeof m.part === 'string' && ref(m.a) && ref(m.b) && (m.offset === undefined || isNum(m.offset)) && (m.angle === undefined || isNum(m.angle)),
    );
    if (ok.length) doc.mates = ok;
  }
  const ids = new Set(o.features.map((f) => f.id));
  if (Array.isArray(o.suppressed)) {
    const sup = o.suppressed.filter((id): id is string => typeof id === 'string' && ids.has(id));
    if (sup.length) doc.suppressed = sup;
  }
  if (isNum(o.rollback) && Number.isInteger(o.rollback) && o.rollback >= 0 && o.rollback < o.features.length) doc.rollback = o.rollback;
  const sh = o.sheet as SheetInfo | undefined;
  if (sh && typeof sh === 'object') {
    const str = (v: unknown) => (typeof v === 'string' && v.length <= 200 ? v : undefined);
    const out: SheetInfo = {};
    for (const k of ['number', 'material', 'drawnBy', 'checkedBy'] as const) if (str(sh[k])) out[k] = str(sh[k]);
    if (sh.tolerance === 'f' || sh.tolerance === 'm' || sh.tolerance === 'c' || sh.tolerance === 'v') out.tolerance = sh.tolerance;
    if (isNum(sh.ra) && sh.ra > 0) out.ra = sh.ra;
    if (Array.isArray(sh.revisions)) {
      const revs = sh.revisions.filter((r) => !!r && typeof r.index === 'string' && typeof r.date === 'string' && typeof r.text === 'string' && (r.by === undefined || typeof r.by === 'string')).slice(0, 30);
      if (revs.length) out.revisions = revs;
    }
    if (Array.isArray(sh.dims)) {
      const pt = (p: unknown) => Array.isArray(p) && p.length === 2 && isNum(p[0]) && isNum(p[1]);
      const dims = sh.dims.filter((d) => !!d && (d.view === 'front' || d.view === 'top' || d.view === 'left') && pt(d.a) && pt(d.b) && (d.dir === 'h' || d.dir === 'v') && isNum(d.off) && (d.sheet === undefined || (Number.isInteger(d.sheet) && d.sheet >= 0))).slice(0, 200);
      if (dims.length) out.dims = dims;
    }
    if (Array.isArray(sh.notes)) {
      const pt = (p: unknown) => Array.isArray(p) && p.length === 2 && isNum(p[0]) && isNum(p[1]);
      const letter = (v: unknown) => typeof v === 'string' && /^[A-Z]$/.test(v);
      const notes = sh.notes
        .filter((n) => !!n && (n.view === 'front' || n.view === 'top' || n.view === 'left') && pt(n.p) && (n.sheet === undefined || (Number.isInteger(n.sheet) && n.sheet >= 0)))
        .filter((n) => (n.kind === 'gdt' && GDT_SYMS.includes(n.sym) && isNum(n.value) && n.value > 0 && (n.datum === undefined || letter(n.datum))) || (n.kind === 'datum' && letter(n.letter)))
        .slice(0, 100);
      if (notes.length) out.notes = notes;
    }
    if (Object.keys(out).length) doc.sheet = out;
  }
  if (Array.isArray(o.cam)) {
    const ops = (o.cam as unknown as Record<string, unknown>[]).filter(
      (c) => !!c && typeof c.id === 'string' && typeof c.name === 'string' && typeof c.target === 'string' && (c.kind === 'pocket' || c.kind === 'outside' || c.kind === 'inside' || c.kind === 'drill') && ['tool', 'depth', 'stepdown', 'stepover', 'feed', 'plunge', 'rpm'].every((k) => isNum(c[k]) && (c[k] as number) > 0) &&
        (c.tabs === undefined || (!!c.tabs && ['count', 'width', 'height'].every((k) => isNum((c.tabs as Record<string, unknown>)[k]) && ((c.tabs as Record<string, number>)[k]) >= 0))) &&
        (c.peck === undefined || (isNum(c.peck) && (c.peck as number) >= 0)) && (c.allSame === undefined || typeof c.allSame === 'boolean') && (c.cycles === undefined || typeof c.cycles === 'boolean'),
    );
    if (ops.length) doc.cam = ops as unknown as NonNullable<FormaDocument['cam']>;
  }
  const web = sanitizeWebLine(o.web);
  if (web) doc.web = web;
  if (Array.isArray(o.pmi)) {
    const pmi = (o.pmi as unknown[]).map(cleanPmi).filter((n): n is NonNullable<typeof n> => !!n).slice(0, 500);
    if (pmi.length) doc.pmi = pmi;
  }
  if (Array.isArray(o.threads)) {
    const th = (o.threads as unknown[]).map(cleanThread).filter((n): n is NonNullable<typeof n> => !!n).slice(0, 500);
    if (th.length) doc.threads = th;
  }
  const flow = sanitizeFlow(o.flow);
  if (flow) doc.flow = flow;
  const st = o.study as Study | undefined;
  if (st && typeof st === 'object' && typeof st.body === 'string' && Array.isArray(st.fixtures) && Array.isArray(st.loads)) {
    const v3 = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every(isNum);
    const face = (f: StudyFace) => !!f && Array.isArray(f.tris) && f.tris.length % 9 === 0 && f.tris.length > 0 && f.tris.every(isNum) && v3(f.center) && (f.normal === undefined || v3(f.normal)) && isNum(f.area);
    const dirs = ['down', 'up', 'normal', '+x', '-x', '+z', '-z'];
    doc.study = {
      body: st.body,
      ...(typeof st.material === 'string' ? { material: st.material } : {}),
      ...(st.fineness === 'coarse' || st.fineness === 'medium' || st.fineness === 'fine' ? { fineness: st.fineness } : {}),
      fixtures: st.fixtures.filter(face),
      loads: st.loads.filter((l: StudyLoad) => face(l) && isNum(l.force) && dirs.includes(l.dir)),
    };
  }
  return doc;
}
