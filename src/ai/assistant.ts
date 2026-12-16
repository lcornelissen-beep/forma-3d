/**
 * KI-Assistent: Claude reads the model and changes it through a few tools.
 * Every change goes through the store's commit() (one undo step each).
 * The API key is the user's own and stays in this browser (localStorage).
 */
import type Anthropic from '@anthropic-ai/sdk';
import type { BetaContentBlock, BetaMessageParam, BetaTool, BetaToolResultBlockParam } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import modelSource from '../core/model.ts?raw';
import type { Feature, FormaDocument, Variable } from '../core/model';
import { newId, removeFeatures } from '../core/model';
import { validFeature } from '../core/persistence';
import { rebuild } from '../core/rebuild';
import { applyParams, evalVariables } from '../core/variables';
import { isValidVariableName } from '../core/units';

export const MODEL = 'claude-opus-5-5';
export const KEY_STORAGE = 'forma.anthropicKey';
const MAX_STEPS = 12;

/** Commands the assistant may run (no file dialogs, nothing that leaves the app unasked). */
export const ALLOWED_COMMANDS = [
  'view.top', 'view.front', 'view.right', 'view.iso', 'zoomFit',
  'zebra', 'sun', 'photo', 'drawing', 'drawingSection', 'archSheet', 'bom',
  'undo', 'redo', 'selectAll',
] as const;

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
    name: 'run_command',
    description: `Run an app command: ${ALLOWED_COMMANDS.join(', ')}. drawing / drawingSection open a technical drawing, archSheet the elevations and section sheet, bom the bill of materials, zebra the surface check, sun / photo the lighting and photorealistic view.`,
    input_schema: {
      type: 'object',
      properties: { id: { type: 'string', enum: [...ALLOWED_COMMANDS] } },
      required: ['id'],
    },
  },
];

const SYSTEM = `You are the assistant inside FORMA, a browser CAD, 3D modelling and architecture program. You help the user understand and change their model. You can read the whole model (it comes with every user message inside <forma_state>) and change it with your tools. Every change you make is one undo step for the user.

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
- Answer in the user's language (German if the state says lang de), in a few short sentences, plain text without Markdown headings. Name features by their name, not their id.`;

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
  /** short line for the chat (what happened) */
  summary: string;
  /** text returned to Claude */
  result: string;
  isError: boolean;
}

const fail = (result: string): ToolOutcome => ({ summary: '', result, isError: true });

function errorsFor(before: FormaDocument, after: FormaDocument): string {
  const old = new Set(rebuild(before).errors.map((e) => `${e.featureId}:${e.code}`));
  const fresh = rebuild(after).errors.filter((e) => !old.has(`${e.featureId}:${e.code}`));
  return fresh.length ? ` New rebuild errors: ${fresh.map((e) => `${e.featureId}: ${e.code}`).join('; ')}.` : ' The model rebuilds without new errors.';
}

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
  /** chat output as it happens */
  emit(entry: ChatEntry): void;
}

export type ErrorKind = 'auth' | 'rate' | 'network' | 'overloaded' | 'refusal' | 'other';

/** Runs one user turn: Claude may call tools several times, then answers. `history` is appended to (keep it for the next turn). */
export async function runTurn(client: Anthropic, history: BetaMessageParam[], userText: string, host: AssistantHost): Promise<void> {
  history.push({ role: 'user', content: [{ type: 'text', text: stateText(host.snapshot()) }, { type: 'text', text: userText }] });
  for (let step = 0; step < MAX_STEPS; step++) {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium' },
      system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
      tools: TOOLS,
      messages: history,
    });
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
      const out = applyTool(host.snapshot().doc, block.name, block.input);
      if (out.doc) host.commit(out.doc, out.select);
      if (out.command) host.runCommand(out.command);
      host.emit({ role: 'action', tool: block.name, text: out.isError ? out.result : out.summary, ok: !out.isError });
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
