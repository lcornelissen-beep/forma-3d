/**
 * KI-Assistent: Claude reads the model and changes it through a few tools.
 * Every change goes through the store's commit() (one undo step each).
 * The API key is the user's own and stays in this browser (localStorage).
 */
import type Anthropic from '@anthropic-ai/sdk';
import type { BetaContentBlock, BetaContentBlockParam, BetaMessageParam, BetaTool, BetaToolResultBlockParam } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import modelSource from '../core/model.ts?raw';
import type { Feature, FormaDocument, Part, Variable } from '../core/model';
import { newId, removeFeatures } from '../core/model';
import { validFeature } from '../core/persistence';
import { rebuild } from '../core/rebuild';
import { applyParams, evalVariables } from '../core/variables';
import { isValidVariableName } from '../core/units';
import { MATERIALS } from '../core/materials';
import { BODY_SIDES } from '../core/femPick';
import { KNOWLEDGE } from './knowledge';

export const MODEL = 'claude-opus-5-5';
export const KEY_STORAGE = 'forma.anthropicKey';
const MAX_STEPS = 30;

/** Commands the assistant may run (no file dialogs, nothing that leaves the app unasked). */
export const ALLOWED_COMMANDS = [
  'view.top', 'view.front', 'view.right', 'view.iso', 'zoomFit',
  'zebra', 'sun', 'photo', 'drawing', 'drawingSection', 'archSheet', 'bom',
  'undo', 'redo', 'selectAll', 'labels',
] as const;

const MATERIAL_IDS = MATERIALS.map((m) => m.id);

export const TOOLS: BetaTool[] = [
  {
    name: 'update_feature',
    description:
      'Change fields of one existing feature, e.g. {"width": 1.2} on a window or {"distance": 0.05} on a push/pull. Lengths in meters, angles in degrees. id and type cannot change. To link a field to a variable, also pass params, e.g. {"w": 2, "params": {"w": {"expr": "breite", "unit": "m"}}}.',
    input_schema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'id of the feature to change' },
        changes: { type: 'object', description: 'fields to set, as in the Feature types' },
      },
      required: ['id', 'changes'],
    },
  },
  {
    name: 'add_features',
    description:
      'Append new features to the history, in order. Each one must be a complete Feature object as in the types (with type, name and all required fields). Give each a new unique id; later features in the same call may refer to earlier ones (e.g. a rect and then a pushpull with target = the rect id).',
    input_schema: {
      type: 'object',
      properties: { features: { type: 'array', items: { type: 'object' } } },
      required: ['features'],
    },
  },
  {
    name: 'delete_features',
    description: 'Delete features by id. Everything that depends on them (push/pull of a sketch, openings in a wall …) is deleted too.',
    input_schema: {
      type: 'object',
      properties: { ids: { type: 'array', items: { type: 'string' } } },
      required: ['ids'],
    },
  },
  {
    name: 'set_variable',
    description: 'Create or change a named variable (e.g. breite = 4). Fields linked to it through params update automatically. expr may use other variables and + - * / ( ).',
    input_schema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        expr: { type: 'string' },
        unit: { type: 'string', enum: ['mm', 'cm', 'm'], description: 'unit for numbers in expr without a unit' },
      },
      required: ['name', 'expr', 'unit'],
    },
  },
  {
    name: 'define_parts',
    description:
      'Make the model an assembly: group bodies into named parts (bill of materials, exploded view, drawings) and show the part names as labels with leader lines in the 3D view. Replaces the list of parts; a part keeps its placement if its name stays the same. Optionally sets the material of the bodies.',
    input_schema: {
      type: 'object',
      properties: {
        parts: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', description: 'part name in the user\'s language, e.g. "Seitenwange links"' },
              bodies: { type: 'array', items: { type: 'string' }, description: 'ids of the body features (push/pull, revolve, loft …) that make this part' },
              qty: { type: 'number', description: 'how many the product needs (default 1)' },
              material: { type: 'string', enum: MATERIAL_IDS, description: 'material of the bodies' },
            },
            required: ['name', 'bodies'],
          },
        },
        show_labels: { type: 'boolean', description: 'show the part names in the 3D view (default true)' },
      },
      required: ['parts'],
    },
  },
  {
    name: 'strength_check',
    description:
      'Run the FEM strength check (linear static, voxel mesh) of one body: it is held on one or more sides and loaded on one side with a force. Returns max von Mises stress, safety factor against yield and max deflection, and shows the stress colours on the body (red = highest). Sides are the outermost faces of the body in that direction: bottom, top, +x, -x, +z, -z (x = plan x, z = plan y, y = height). Takes a few seconds.',
    input_schema: {
      type: 'object',
      properties: {
        body: { type: 'string', description: 'id of the body feature' },
        fixed: { type: 'array', items: { type: 'string', enum: BODY_SIDES }, description: 'sides that are held (e.g. ["bottom"])' },
        load_side: { type: 'string', enum: BODY_SIDES, description: 'side the force acts on' },
        force_n: { type: 'number', description: 'total force in newtons (1 t ≈ 9810 N)' },
        direction: { type: 'string', enum: ['down', 'up', 'normal', '+x', '-x', '+z', '-z'], description: 'direction of the force; normal = pressing into the face' },
        material: { type: 'string', enum: ['steel', 'aluminium', 'oak', 'walnut', 'concrete', 'stone', 'glass', 'black', 'brick'], description: 'material for the check (default: the body\'s own, else steel S235)' },
      },
      required: ['body', 'fixed', 'load_side', 'force_n', 'direction'],
    },
  },
  {
    name: 'run_command',
    description: `Run an app command: ${ALLOWED_COMMANDS.join(', ')}. drawing / drawingSection open a technical drawing, archSheet the elevations and section sheet, bom the bill of materials, zebra the surface check, sun / photo the lighting and photorealistic view, labels switches the part names in the 3D view on or off.`,
    input_schema: {
      type: 'object',
      properties: { id: { type: 'string', enum: [...ALLOWED_COMMANDS] } },
      required: ['id'],
    },
  },
];

export const SYSTEM = `You are the assistant inside FORMA, a browser CAD, 3D modelling and architecture program. You help the user understand and change their model. You can read the whole model (it comes with every user message inside <forma_state>) and change it with your tools. Every change you make is one undo step for the user.

How FORMA stores a model:
- The model is a feature history (list of features in order). Later features refer to earlier ones by id (target, tool, path).
- All lengths are meters, whatever unit the user sees. Angles are degrees. The user's display unit is given in the state; when you talk about sizes, use that unit.
- Sketches lie in the plan: plan x → world X, plan y → world Z (towards the viewer in the front view). Height is world Y; elevation is the height of a sketch plane. A body is made by a pushpull on a closed sketch.
- Architecture: walls run along an axis polyline; doors and windows are openings in a wall (segment, offset of the center along the segment, width, height, sill). Slabs and roofs belong to a closed wall (room). Storeys stack from 0.
- Fields linked to a variable have an entry in params; if you change such a field directly, drop its params entry or change the variable instead.

The Feature types (TypeScript, the exact JSON shape):
<feature_types>
${modelSource}
</feature_types>

How to work:
- Act on what the user asks; make reasonable choices yourself for details they did not give (sensible sizes, names in the user's language). Keep existing features and ids unless asked to remove them.
- Prefer changing an existing feature over deleting and re-adding it.
- After a change, the tool result lists any rebuild errors; fix them if they come from your change.
- If something cannot be done with these tools (import a file, draw by hand on a face, pick edges), say how the user does it in FORMA.
- Answer in the user's language (German if the state says lang de), in a few short sentences, plain text without Markdown headings. Name features by their name, not their id.

Designing something new (constructor mode), e.g. "build a press brake with 160 t" or "a shelf bracket for 50 kg":
- Work step by step so the user can watch it grow: before each tool call write one short sentence what you build now and why (size, rule of thumb). Use one add_features call per group of parts (frame, then main parts, then drives, then attachments), not one huge call.
- Use real proportions and standard sizes from your expert knowledge; pick round numbers; place parts so they touch correctly (heights add up, holes line up).
- Give every body a clear name. At the end call define_parts (names, materials, quantities) so labels appear, then run_command zoomFit.
- If loads are known, run strength_check on the most loaded part, report stress, safety and deflection in one line, and if the safety is below about 1.5, make that part stronger (thicker plates, ribs, bigger section) and check again.
- If the user asks for a drawing, call run_command drawing at the end.
- Say at the end in two or three sentences what you built, the main numbers, and that it is a draft for an engineer to check.
- You cannot simulate motion (bending, kinematics) in FORMA; explain the process with numbers instead.`;

export interface StateSnapshot {
  doc: FormaDocument;
  selection: string[];
  workspace: string;
  displayUnit: string;
  lang: string;
  kernelErrors: Record<string, string>;
}

/** The current model as text for the user turn. */
export function stateText(s: StateSnapshot): string {
  const errors = [...rebuild(s.doc).errors.map((e) => `${e.featureId}: ${e.code}`), ...Object.entries(s.kernelErrors).map(([id, c]) => `${id}: ${c}`)];
  const { features, variables, storeys, parts, layers, name } = s.doc;
  // imported CAD files can be megabytes: the assistant sees only what they are, not their content
  const shown = features.map((f) => (f.type === 'import' ? { ...f, data: `(${f.format.toUpperCase()} file ${f.file}, ${f.data.length} characters, not shown)` } : f));
  const model = { name, features: shown, variables, storeys, parts, layers };
  return [
    '<forma_state>',
    `lang: ${s.lang}`,
    `workspace: ${s.workspace === 'arch' ? 'architecture' : 'modelling'}`,
    `display unit: ${s.displayUnit}`,
    `selected: ${s.selection.length ? s.selection.join(', ') : 'nothing'}`,
    `errors: ${errors.length ? errors.join('; ') : 'none'}`,
    `model: ${JSON.stringify(model)}`,
    '</forma_state>',
  ].join('\n');
}

export interface ToolOutcome {
  /** new document to commit, if the model changed */
  doc?: FormaDocument;
  /** command to run (run_command) */
  command?: string;
  /** feature ids to select afterwards */
  select?: string[];
  /** show part labels in the view */
  labels?: boolean;
  /** short line for the chat (what happened) */
  summary: string;
  /** text returned to Claude */
  result: string;
  isError: boolean;
}

export const fail = (result: string): ToolOutcome => ({ summary: '', result, isError: true });

function errorsFor(before: FormaDocument, after: FormaDocument): string {
  const old = new Set(rebuild(before).errors.map((e) => `${e.featureId}:${e.code}`));
  const fresh = rebuild(after).errors.filter((e) => !old.has(`${e.featureId}:${e.code}`));
  return fresh.length ? ` New rebuild errors: ${fresh.map((e) => `${e.featureId}: ${e.code}`).join('; ')}.` : ' The model rebuilds without new errors.';
}

/** Features that carry a material. */
const MATERIAL_TYPES = new Set(['pushpull', 'wall', 'slab', 'roof', 'stair']);

const nameOf = (doc: FormaDocument, id: string) => doc.features.find((f) => f.id === id)?.name ?? id;

/** Applies one tool call to the document. Pure: never touches the store. */
export function applyTool(doc: FormaDocument, name: string, input: unknown): ToolOutcome {
  const o = (input ?? {}) as Record<string, unknown>;
  if (name === 'update_feature') {
    const id = o.id;
    const changes = o.changes;
    if (typeof id !== 'string' || !changes || typeof changes !== 'object' || Array.isArray(changes)) return fail('Need id (string) and changes (object).');
    const f = doc.features.find((x) => x.id === id);
    if (!f) return fail(`No feature with id ${id}.`);
    const patch = { ...(changes as Record<string, unknown>) };
    delete patch.id;
    delete patch.type;
    if (f.type === 'import') for (const k of ['data', 'hash', 'format', 'box', 'file']) delete (patch as Record<string, unknown>)[k];
    const next = { ...f, ...patch } as Record<string, unknown>;
    // a number set directly replaces a formula on the same field, unless params were given too
    if (!('params' in patch) && next.params && typeof next.params === 'object') {
      const params = { ...(next.params as Record<string, unknown>) };
      for (const k of Object.keys(patch)) delete params[k];
      next.params = Object.keys(params).length ? params : undefined;
    }
    if (next.params === undefined) delete next.params;
    if (!validFeature(next)) return fail(`The changed ${f.type} is not valid. Check field names and types against the Feature types.`);
    const after = applyParams({ ...doc, features: doc.features.map((x) => (x.id === id ? (next as unknown as Feature) : x)) });
    return { doc: after, select: [id], summary: f.name, result: `Changed ${f.name}.${errorsFor(doc, after)}`, isError: false };
  }
  if (name === 'add_features') {
    const list = o.features;
    if (!Array.isArray(list) || !list.length) return fail('Need features (non-empty array).');
    const ids = new Set(doc.features.map((f) => f.id));
    const added: Feature[] = [];
    for (const [i, raw] of list.entries()) {
      if (!raw || typeof raw !== 'object') return fail(`features[${i}] is not an object.`);
      if ((raw as { type?: unknown }).type === 'import') return fail('Imported parts come only from files the user opens (STEP/STL), they cannot be added here.');
      const f = { ...(raw as Record<string, unknown>) };
      if (typeof f.id !== 'string' || !f.id) f.id = newId(typeof f.type === 'string' ? f.type : 'f');
      if (ids.has(f.id as string)) return fail(`features[${i}]: id ${f.id} is already used.`);
      if (!validFeature(f)) return fail(`features[${i}] (${String(f.type)}) is not a valid Feature. Check the required fields.`);
      ids.add(f.id as string);
      added.push(f as unknown as Feature);
    }
    for (const f of added) {
      const refs = ['target', 'tool', 'path'].map((k) => (f as unknown as Record<string, unknown>)[k]).filter((v): v is string => typeof v === 'string');
      const missing = refs.find((r) => !ids.has(r));
      if (missing) return fail(`${f.name} refers to ${missing}, which does not exist.`);
    }
    const after = applyParams({ ...doc, features: [...doc.features, ...added] });
    const names = added.map((f) => f.name).join(', ');
    return { doc: after, select: [added[added.length - 1].id], summary: names, result: `Added ${added.map((f) => `${f.name} (${f.id})`).join(', ')}.${errorsFor(doc, after)}`, isError: false };
  }
  if (name === 'delete_features') {
    const ids = o.ids;
    if (!Array.isArray(ids) || !ids.every((x) => typeof x === 'string')) return fail('Need ids (array of strings).');
    const unknown = ids.filter((id) => !doc.features.some((f) => f.id === id));
    if (unknown.length) return fail(`Unknown ids: ${unknown.join(', ')}.`);
    const { doc: after, removed } = removeFeatures(doc, ids as string[]);
    const names = removed.map((id) => nameOf(doc, id)).join(', ');
    return { doc: after, select: [], summary: names, result: `Deleted ${names}.${errorsFor(doc, after)}`, isError: false };
  }
  if (name === 'set_variable') {
    const { name: vname, expr, unit } = o;
    if (typeof vname !== 'string' || !isValidVariableName(vname)) return fail('Invalid variable name (letters, digits, _; must start with a letter).');
    if (typeof expr !== 'string' || !expr.trim()) return fail('Need expr.');
    if (unit !== 'mm' && unit !== 'cm' && unit !== 'm') return fail('unit must be mm, cm or m.');
    const vars = doc.variables ?? [];
    const old = vars.find((v) => v.name.toLowerCase() === vname.toLowerCase());
    const v: Variable = old ? { ...old, expr, unit } : { id: newId('var'), name: vname, expr, unit };
    const variables = old ? vars.map((x) => (x.id === old.id ? v : x)) : [...vars, v];
    const after = applyParams({ ...doc, variables });
    if (evalVariables(after).errors[v.id]) return fail(`The expression "${expr}" cannot be evaluated.`);
    return { doc: after, summary: `${vname} = ${expr}`, result: `${old ? 'Changed' : 'Created'} variable ${vname} = ${expr} ${unit}.${errorsFor(doc, after)}`, isError: false };
  }
  if (name === 'define_parts') {
    const list = o.parts;
    if (!Array.isArray(list) || !list.length) return fail('Need parts (non-empty array).');
    const bodies = new Set(rebuild(doc).solids.filter((x) => !x.copyOf).map((x) => x.id));
    const used = new Set<string>();
    const old = doc.parts ?? [];
    const parts: Part[] = [];
    const material = new Map<string, string>();
    for (const [i, raw] of list.entries()) {
      const p = (raw ?? {}) as Record<string, unknown>;
      if (typeof p.name !== 'string' || !p.name.trim()) return fail(`parts[${i}] needs a name.`);
      if (!Array.isArray(p.bodies) || !p.bodies.length || !p.bodies.every((b) => typeof b === 'string')) return fail(`parts[${i}] needs bodies (ids).`);
      const missing = (p.bodies as string[]).filter((b) => !bodies.has(b));
      if (missing.length) return fail(`parts[${i}] (${p.name}): ${missing.join(', ')} ${missing.length > 1 ? 'are' : 'is'} not a body. Bodies: ${[...bodies].join(', ') || 'none'}.`);
      const twice = (p.bodies as string[]).find((b) => used.has(b));
      if (twice) return fail(`Body ${twice} is in two parts.`);
      for (const b of p.bodies as string[]) used.add(b);
      if (p.material !== undefined) {
        if (typeof p.material !== 'string' || !MATERIAL_IDS.includes(p.material)) return fail(`parts[${i}]: unknown material. Use one of ${MATERIAL_IDS.join(', ')}.`);
        for (const b of p.bodies as string[]) material.set(b, p.material);
      }
      const prev = old.find((x) => x.name === p.name);
      const qty = typeof p.qty === 'number' && p.qty >= 1 ? Math.round(p.qty) : undefined;
      parts.push({ ...(prev ?? {}), id: prev?.id ?? newId('part'), name: p.name.trim(), bodies: p.bodies as string[], ...(qty ? { qty } : {}) });
    }
    const features = doc.features.map((f) => (material.has(f.id) && MATERIAL_TYPES.has(f.type) ? ({ ...f, material: material.get(f.id) } as Feature) : f));
    const after = { ...doc, features, parts };
    const labels = o.show_labels !== false;
    return { doc: after, labels, summary: parts.map((p) => p.name).join(', '), result: `Defined ${parts.length} parts: ${parts.map((p) => `${p.name} (${p.bodies.length} ${p.bodies.length > 1 ? 'bodies' : 'body'})`).join(', ')}.${labels ? ' Labels are shown.' : ''}${errorsFor(doc, after)}`, isError: false };
  }
  if (name === 'run_command') {
    const id = o.id;
    if (typeof id !== 'string' || !(ALLOWED_COMMANDS as readonly string[]).includes(id)) return fail(`Command not allowed. Allowed: ${ALLOWED_COMMANDS.join(', ')}.`);
    return { command: id, summary: id, result: `Ran ${id}.`, isError: false };
  }
  return fail(`Unknown tool ${name}.`);
}

export type ChatEntry =
  | { role: 'user'; text: string }
  | { role: 'assistant'; text: string }
  | { role: 'action'; tool: string; text: string; ok: boolean }
  | { role: 'error'; text: string };

export interface AssistantHost {
  snapshot(): StateSnapshot;
  /** commits the document (one undo step) */
  commit(doc: FormaDocument, select?: string[]): void;
  runCommand(id: string): void;
  /** show or hide the part labels */
  showLabels?(on: boolean): void;
  /** runs a strength check in the app (needs the mesh and a worker); result as for applyTool */
  strengthCheck?(input: Record<string, unknown>): Promise<ToolOutcome>;
  /** called after each tool call was applied */
  afterTool?(name: string, out: ToolOutcome): void;
  /** chat output as it happens */
  emit(entry: ChatEntry): void;
  /** the answer being written right now (shown live; '' when it moved into the chat) */
  live?(text: string): void;
}

/** Runs one tool call against the app: applies it, commits, shows it in the chat. */
export async function runTool(host: AssistantHost, name: string, input: unknown): Promise<ToolOutcome> {
  const out =
    name === 'strength_check'
      ? host.strengthCheck
        ? await host.strengthCheck((input ?? {}) as Record<string, unknown>)
        : fail('The strength check is not available here.')
      : applyTool(host.snapshot().doc, name, input);
  if (out.doc) host.commit(out.doc, out.select);
  if (out.labels !== undefined) host.showLabels?.(out.labels);
  if (out.command) host.runCommand(out.command);
  if (!out.isError) host.afterTool?.(name, out);
  host.emit({ role: 'action', tool: name, text: out.isError ? out.result : out.summary, ok: !out.isError });
  return out;
}

export type ErrorKind = 'auth' | 'rate' | 'network' | 'overloaded' | 'refusal' | 'denied' | 'session' | 'tools' | 'large' | 'other';

/** Runs one user turn: Claude may call tools several times, then answers. `history` is appended to (keep it for the next turn). */
export async function runTurn(
  client: Anthropic,
  history: BetaMessageParam[],
  userText: string,
  host: AssistantHost,
  opts: { attachments?: BetaContentBlockParam[]; effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max'; signal?: AbortSignal } = {},
): Promise<void> {
  // big attachments (plan images) are cached: the tool loop sends them again with every step
  // only the newest attachment keeps its cache mark (the API allows four marks per request)
  for (const m of history)
    if (m.role === 'user' && Array.isArray(m.content)) m.content = m.content.map((b) => ('cache_control' in b && b.cache_control ? ({ ...b, cache_control: undefined } as typeof b) : b));
  const att = (opts.attachments ?? []).map((b, i, all) => (i === all.length - 1 ? ({ ...b, cache_control: { type: 'ephemeral' } } as BetaContentBlockParam) : b));
  history.push({ role: 'user', content: [{ type: 'text', text: stateText(host.snapshot()) }, ...att, { type: 'text', text: userText }] });
  for (let step = 0; step < MAX_STEPS; step++) {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: opts.effort ?? 'medium' },
      system: [
        { type: 'text', text: SYSTEM },
        { type: 'text', text: KNOWLEDGE, cache_control: { type: 'ephemeral' } },
      ],
      tools: TOOLS,
      messages: history,
    }, opts.signal ? { signal: opts.signal } : undefined);
    // pass the content back unchanged (thinking blocks included)
    history.push({ role: 'assistant', content: response.content as BetaContentBlock[] });
    const text = response.content.filter((b): b is Extract<BetaContentBlock, { type: 'text' }> => b.type === 'text').map((b) => b.text).join('\n').trim();
    if (response.stop_reason === 'refusal') {
      host.emit({ role: 'error', text: 'refusal' });
      return;
    }
    if (text) host.emit({ role: 'assistant', text });
    if (response.stop_reason === 'pause_turn') continue;
    if (response.stop_reason !== 'tool_use') return;
    const results: BetaToolResultBlockParam[] = [];
    for (const block of response.content) {
      if (block.type !== 'tool_use') continue;
      const out = await runTool(host, block.name, block.input);
      results.push({ type: 'tool_result', tool_use_id: block.id, content: out.result, ...(out.isError ? { is_error: true } : {}) });
    }
    history.push({ role: 'user', content: results });
  }
  host.emit({ role: 'error', text: 'steps' });
}

/** Maps SDK errors to a few kinds the UI explains. */
export function errorKind(e: unknown, sdk: typeof Anthropic): ErrorKind {
  if (e instanceof sdk.AuthenticationError || e instanceof sdk.PermissionDeniedError) return 'auth';
  if (e instanceof sdk.RateLimitError) return 'rate';
  if (e instanceof sdk.APIConnectionError) return 'network';
  if (e instanceof sdk.InternalServerError || (e instanceof sdk.APIError && e.status === 529)) return 'overloaded';
  return 'other';
}

/** Loads the SDK on first use (keeps it out of the start bundle). */
export async function createClient(apiKey: string): Promise<{ client: Anthropic; sdk: typeof Anthropic }> {
  const sdk = (await import('@anthropic-ai/sdk')).default;
  // the key is the user's own and is only sent from their browser to Anthropic
  return { client: new sdk({ apiKey, dangerouslyAllowBrowser: true }), sdk };
}
