/**
 * Makros: a small JavaScript script changes the model through the `forma` object.
 * The script works on a copy of the document; the app commits the result as one undo step.
 * Lengths in the helpers are millimetres, angles degrees. Runs in a worker (src/kernel/macroWorker.ts),
 * so an endless loop cannot freeze the app.
 */
import type { Feature, FormaDocument, Variable } from './model';
import { newId, removeFeatures } from './model';
import { validFeature } from './persistence';
import { applyParams, evalVariables } from './variables';
import { isValidVariableName } from './units';

export interface MacroResult {
  doc: FormaDocument;
  logs: string[];
  /** number of model changes the script made */
  changes: number;
  error?: string;
  /** script line of the error, when known */
  line?: number;
}

const MM = 0.001;
type Opts = { x?: number; y?: number; z?: number; name?: string };
type Lang = 'de' | 'en';

const NAMES: Record<string, [string, string]> = {
  rect: ['Rechteck', 'Rectangle'],
  circle: ['Kreis', 'Circle'],
  pushpull: ['Körper', 'Body'],
  boolean: ['Kombinieren', 'Combine'],
  fillet: ['Verrundung', 'Fillet'],
  chamfer: ['Fase', 'Chamfer'],
  shell: ['Wandstärke', 'Shell'],
  pattern: ['Muster', 'Pattern'],
};

class MacroError extends Error {}

function num(v: unknown, what: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new MacroError(`${what}: Zahl erwartet / number expected (${String(v)})`);
  return v;
}
function pos(v: unknown, what: string): number {
  const n = num(v, what);
  if (n <= 0) throw new MacroError(`${what}: muss größer als 0 sein / must be greater than 0`);
  return n;
}

/** Builds the `forma` object for one run. Every helper returns the id of what it made. */
export function macroApi(start: FormaDocument, logs: string[], lang: Lang = 'de') {
  let doc = start;
  let changes = 0;
  const label = (type: string) => {
    const base = NAMES[type]?.[lang === 'de' ? 0 : 1] ?? type;
    let n = 1;
    while (doc.features.some((f) => f.name === `${base} ${n}`)) n++;
    return `${base} ${n}`;
  };
  const byId = (id: unknown, what: string): Feature => {
    const f = doc.features.find((x) => x.id === id || x.name === id);
    if (!f) throw new MacroError(`${what}: „${String(id)}“ nicht gefunden / not found`);
    return f;
  };
  const body = (id: unknown, what: string) => {
    const f = byId(id, what);
    if (f.type !== 'pushpull' && f.type !== 'revolve' && f.type !== 'loft' && f.type !== 'sweep' && f.type !== 'import') throw new MacroError(`${what}: „${f.name}“ ist kein Körper / is not a body`);
    return f.id;
  };
  const push = (raw: Record<string, unknown>): string => {
    const f = { ...raw };
    if (typeof f.id !== 'string' || !f.id) f.id = newId(String(f.type ?? 'f'));
    if (typeof f.name !== 'string' || !f.name) f.name = label(String(f.type) === 'fillet' && f.mode === 'chamfer' ? 'chamfer' : String(f.type));
    if (f.type === 'import') throw new MacroError('import: nur über Datei öffnen / only via opening a file');
    if (doc.features.some((x) => x.id === f.id)) throw new MacroError(`add: id ${String(f.id)} schon vergeben / already used`);
    if (!validFeature(f)) throw new MacroError(`add: ${String(f.type)} ist nicht gültig / is not valid`);
    doc = applyParams({ ...doc, features: [...doc.features, f as unknown as Feature] });
    changes++;
    return f.id as string;
  };
  const elev = (o: Opts) => (o.z ? { elevation: o.z * MM } : {});
  const api = {
    /** all steps: id, type, name */
    features: () => doc.features.map((f) => ({ id: f.id, type: f.type, name: f.name })),
    /** a copy of one step (fields in metres, as stored) */
    get: (id: string) => structuredClone(byId(id, 'get')),
    /** id of the step with this name, or undefined */
    find: (name: string) => doc.features.find((f) => f.name === name)?.id,
    rect(w: number, d: number, o: Opts = {}) {
      return push({ type: 'rect', name: o.name, x: num(o.x ?? 0, 'x') * MM, y: num(o.y ?? 0, 'y') * MM, w: pos(w, 'rect w') * MM, h: pos(d, 'rect d') * MM, ...elev(o) });
    },
    circle(r: number, o: Opts = {}) {
      return push({ type: 'circle', name: o.name, cx: num(o.x ?? 0, 'x') * MM, cy: num(o.y ?? 0, 'y') * MM, r: pos(r, 'circle r') * MM, ...elev(o) });
    },
    extrude(sketch: string, h: number, o: { name?: string } = {}) {
      const s = byId(sketch, 'extrude');
      return push({ type: 'pushpull', name: o.name, target: s.id, distance: num(h, 'extrude h') * MM });
    },
    /** block w × d × h, lower-left corner at (x, y), bottom at z */
    box(w: number, d: number, h: number, o: Opts = {}) {
      const s = api.rect(w, d, { ...o, name: undefined });
      return api.extrude(s, pos(h, 'box h'), { name: o.name });
    },
    /** cylinder radius r, height h, centre at (x, y), bottom at z */
    cylinder(r: number, h: number, o: Opts = {}) {
      const s = api.circle(r, { ...o, name: undefined });
      return api.extrude(s, pos(h, 'cylinder h'), { name: o.name });
    },
    union: (target: string, tool: string) => push({ type: 'boolean', op: 'union', target: body(target, 'union'), tool: body(tool, 'union') }),
    subtract: (target: string, tool: string) => push({ type: 'boolean', op: 'subtract', target: body(target, 'subtract'), tool: body(tool, 'subtract') }),
    intersect: (target: string, tool: string) => push({ type: 'boolean', op: 'intersect', target: body(target, 'intersect'), tool: body(tool, 'intersect') }),
    fillet: (target: string, r: number, edges: 'all' | 'top' | 'vertical' = 'all') =>
      push({ type: 'fillet', target: body(target, 'fillet'), radius: pos(r, 'fillet r') * MM, edges, mode: 'round' }),
    chamfer: (target: string, d: number, edges: 'all' | 'top' | 'vertical' = 'all') =>
      push({ type: 'fillet', target: body(target, 'chamfer'), radius: pos(d, 'chamfer d') * MM, edges, mode: 'chamfer' }),
    shell: (target: string, t: number) => push({ type: 'shell', target: body(target, 'shell'), thickness: pos(t, 'shell t') * MM }),
    /** copies in a row: count including the original, step dx/dy in mm */
    row: (target: string, count: number, dx: number, dy = 0) =>
      push({ type: 'pattern', target: body(target, 'row'), kind: 'linear', count: Math.round(pos(count, 'row count')), dx: num(dx, 'dx') * MM, dy: num(dy, 'dy') * MM, cx: 0, cy: 0, angle: 360, axis: 'x' }),
    /** copies around (cx, cy) in mm, evenly over `angle` degrees */
    around: (target: string, count: number, cx = 0, cy = 0, angle = 360) =>
      push({ type: 'pattern', target: body(target, 'around'), kind: 'circular', count: Math.round(pos(count, 'around count')), dx: 0, dy: 0, cx: num(cx, 'cx') * MM, cy: num(cy, 'cy') * MM, angle: num(angle, 'angle'), axis: 'x' }),
    /** a raw step in model units (metres), checked like a saved file */
    add: (feature: Record<string, unknown>) => push(feature),
    /** changes fields of a step (metres, as stored) */
    update(id: string, fields: Record<string, unknown>) {
      const f = byId(id, 'update');
      const next = { ...f, ...fields, id: f.id, type: f.type };
      if (!validFeature(next)) throw new MacroError(`update: ${f.name} wäre ungültig / would be invalid`);
      doc = applyParams({ ...doc, features: doc.features.map((x) => (x.id === f.id ? (next as Feature) : x)) });
      changes++;
      return f.id;
    },
    remove(id: string) {
      const f = byId(id, 'remove');
      doc = removeFeatures(doc, [f.id]).doc;
      changes++;
    },
    /** creates or changes a variable, e.g. variable('breite', '120', 'mm') */
    variable(name: string, expr: string | number, unit: 'mm' | 'cm' | 'm' = 'mm') {
      if (!isValidVariableName(name)) throw new MacroError(`variable: ungültiger Name / invalid name „${name}“`);
      const e = String(expr);
      const vars = doc.variables ?? [];
      const old = vars.find((v) => v.name.toLowerCase() === name.toLowerCase());
      const v: Variable = old ? { ...old, expr: e, unit } : { id: newId('var'), name, expr: e, unit };
      const next = applyParams({ ...doc, variables: old ? vars.map((x) => (x.id === old.id ? v : x)) : [...vars, v] });
      if (evalVariables(next).errors[v.id]) throw new MacroError(`variable: „${e}“ lässt sich nicht berechnen / cannot be evaluated`);
      doc = next;
      changes++;
      return v.id;
    },
    log: (...parts: unknown[]) => {
      logs.push(parts.map((p) => (typeof p === 'string' ? p : JSON.stringify(p))).join(' '));
    },
  };
  return { api, result: () => ({ doc, changes }) };
}

/** Line of the error inside the script body, from a stack like "<anonymous>:5:3" (Function adds 2 lines, "use strict" one more). */
function errorLine(e: unknown): number | undefined {
  const stack = e instanceof Error ? (e.stack ?? '') : '';
  const m = /<anonymous>:(\d+):\d+/.exec(stack) ?? /eval.*?:(\d+):\d+/.exec(stack);
  return m ? Math.max(1, Number(m[1]) - 3) : undefined;
}

/** Runs a script against a copy of the document. Never throws. */
export function runMacro(doc: FormaDocument, code: string, lang: Lang = 'de'): MacroResult {
  const logs: string[] = [];
  const { api, result } = macroApi(doc, logs, lang);
  try {
    const fn = new Function('forma', 'mm', 'cm', `"use strict";\n${code}\n`) as (f: typeof api, mm: number, cm: number) => unknown;
    fn(Object.freeze(api), 1, 10);
    const r = result();
    return { ...r, logs };
  } catch (e) {
    const r = result();
    return { doc: r.doc, changes: r.changes, logs, error: e instanceof Error ? e.message : String(e), line: e instanceof MacroError ? undefined : errorLine(e) };
  }
}

export interface Macro {
  id: string;
  name: string;
  code: string;
}

/** Ready-made scripts that show the interface. */
export const EXAMPLE_MACROS: Record<Lang, Macro[]> = {
  de: [
    {
      id: 'ex-plate',
      name: 'Lochplatte',
      code: `// Platte mit Lochreihe. Längen in mm.
const platte = forma.box(200, 80, 10, { name: 'Platte' });
for (let i = 0; i < 5; i++) {
  const loch = forma.cylinder(6, 10, { x: 30 + i * 35, y: 40 });
  forma.subtract(platte, loch);
}
forma.fillet(platte, 3, 'vertical');
forma.log('fertig:', forma.features().length, 'Schritte');`,
    },
    {
      id: 'ex-flange',
      name: 'Flansch',
      code: `// Runder Flansch mit 8 Bohrungen im Kreis.
const flansch = forma.cylinder(60, 12, { name: 'Flansch' });
const bohrung = forma.cylinder(5, 12, { x: 45, y: 0 });
forma.around(bohrung, 8, 0, 0);
forma.subtract(flansch, bohrung);`,
    },
    {
      id: 'ex-shelf',
      name: 'Regal',
      code: `// Regal: Breite als Variable, Böden in gleichem Abstand.
forma.variable('breite', 800);
forma.box(18, 300, 1200, { name: 'Seite links' });
forma.box(18, 300, 1200, { x: 782, name: 'Seite rechts' });
for (let i = 0; i < 5; i++) forma.box(764, 300, 18, { x: 18, z: i * 290, name: 'Boden ' + (i + 1) });`,
    },
  ],
  en: [
    {
      id: 'ex-plate',
      name: 'Plate with holes',
      code: `// Plate with a row of holes. Lengths in mm.
const plate = forma.box(200, 80, 10, { name: 'Plate' });
for (let i = 0; i < 5; i++) {
  const hole = forma.cylinder(6, 10, { x: 30 + i * 35, y: 40 });
  forma.subtract(plate, hole);
}
forma.fillet(plate, 3, 'vertical');
forma.log('done:', forma.features().length, 'steps');`,
    },
    {
      id: 'ex-flange',
      name: 'Flange',
      code: `// Round flange with 8 holes on a circle.
const flange = forma.cylinder(60, 12, { name: 'Flange' });
const hole = forma.cylinder(5, 12, { x: 45, y: 0 });
forma.around(hole, 8, 0, 0);
forma.subtract(flange, hole);`,
    },
    {
      id: 'ex-shelf',
      name: 'Shelf',
      code: `// Shelf: width as a variable, evenly spaced boards.
forma.variable('width', 800);
forma.box(18, 300, 1200, { name: 'Left side' });
forma.box(18, 300, 1200, { x: 782, name: 'Right side' });
for (let i = 0; i < 5; i++) forma.box(764, 300, 18, { x: 18, z: i * 290, name: 'Board ' + (i + 1) });`,
    },
  ],
};
