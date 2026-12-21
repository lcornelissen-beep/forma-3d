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
import { designCheck, findingText } from '../core/designCheck';
import { schematic, schematicSummary } from '../core/schematic';
import { buildCabinet } from '../core/cabinet';
import { designPlant } from '../core/piping';
import { applyParams, evalVariables } from '../core/variables';
import { isValidVariableName } from '../core/units';
import { MATERIALS, finishesFor, materialById, splitMaterial } from '../core/materials';
import { BODY_SIDES } from '../core/femPick';
import { KNOWLEDGE } from './knowledge';
import { addKit, buildMachine, components, Kit, type ComponentSpec } from '../core/machineKit';
import { cycleTime } from '../core/motion';
import { sanitizeWebLine, simulateWeb, webReport, WEB_MATERIALS } from '../core/webTension';
import { flowReport, sanitizeFlow, simulateFlow } from '../core/flowSim';
import { buildTurnedPart, type TurnedPartSpec } from '../core/turnedPart';
import { buildRoofFrame, type RoofFrameResult } from '../core/roofFrame';
import { LIBRARY_TOPICS, readKnowledge } from './library';
import { TOOLBOX, tbDims, tbInsert, tbItem, tbParams, tbSearch } from '../core/toolbox/catalog';

export const MODEL = 'claude-opus-5-5';
export const KEY_STORAGE = 'forma.anthropicKey';
const MAX_STEPS = 30;

/** Commands the assistant may run (no file dialogs, nothing that leaves the app unasked). */
export const ALLOWED_COMMANDS = [
  'view.top', 'view.front', 'view.right', 'view.iso', 'zoomFit',
  'zebra', 'sun', 'photo', 'drawing', 'drawingSection', 'archSheet', 'bom',
  'undo', 'redo', 'selectAll', 'labels', 'motion', 'plc', 'schematic', 'cabinet', 'pid', 'collisions', 'designCheck', 'webTension', 'flowSim',
] as const;

const MATERIAL_IDS = MATERIALS.map((m) => m.id);
/** Library material, optionally with a finish that fits it ("s355+ral5010"). */
export function knownMaterial(id: string): boolean {
  const { base, finish } = splitMaterial(id);
  const m = MATERIALS.find((x) => x.id === base);
  return !!m && (!finish || finishesFor(materialById(base)).some((f) => f.id === finish));
}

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
      'Append new features to the history, in order. Each one must be a complete Feature object as in the types (with type, name and all required fields). Give each a new unique id; later features in the same call may refer to earlier ones (e.g. a rect and then a pushpull with target = the rect id). Turned parts (flanges, hubs, shafts, bushes): one {type:"turned_part", …} in mm straight from the drawing (outer, bore, chamfers, holes on pitch circles) — FORMA places every hole itself; see read_knowledge drawing_to_model. Timber roof frame (Dachstuhl, purlin roof with rafters, purlins, posts, braces, hip rafters, sized, timber list): one {type:"roof_frame", length, depth, x0, z0, floor, knee, kind:"gable"|"hip", pitch, ridge:"x"|"z"} in m/° in its own call.',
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
      'Make the model an assembly: group bodies into named parts (bill of materials, exploded view, drawings) ; the part name appears when the mouse is over a part. Replaces the list of parts; a part keeps its placement if its name stays the same. Optionally sets the material of the bodies.',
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
              material: { type: 'string', description: 'material id of the library, optionally + surface finish, e.g. "c45+ground", "s235+ral5010", "6082+anodized" (read_knowledge materials)' },
            },
            required: ['name', 'bodies'],
          },
        },
        show_labels: { type: 'boolean', description: 'show ALL part names permanently with leader lines (default false: names appear on mouse-over, which keeps large plants readable). Only true if the user asks for it.' },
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
        material: { type: 'string', description: 'material id for the check, e.g. s355, 42crmo4, 6082, pa6 (default: the body\'s own, else steel S235)' },
      },
      required: ['body', 'fixed', 'load_side', 'force_n', 'direction'],
    },
  },
  {
    name: 'build_machine',
    description:
      'Build a complete, realistic machine or production line from the machine kit, the way a senior machine designer would: frames, bearings, rollers, drives, guards, e-stops, control cabinet, loading and unloading, floor markings and material flow arrows, every part named, fixed in place, with joints and a timed sequence for the motion study. Returns the design notes (process, sizing, safety) to explain to the user. Templates: slitter_rewinder (adhesive tape / film slitter rewinder: jumbo in, finished rolls out), tape_line (hall layout of a whole adhesive tape plant with the slitter in detail) and pick_place (guarded transfer cell: portal with servo axis, lift cylinder and gripper moving products between two conveyors; product_kg, cycle_s). Use it whenever the task is or contains one of these; for other machines use add_components.',
    input_schema: {
      type: 'object',
      properties: {
        template: { type: 'string', enum: ['slitter_rewinder', 'tape_line', 'pick_place'] },
        product_kg: { type: 'number' },
        cycle_s: { type: 'number' },
        web_width_mm: { type: 'number', description: 'jumbo/web width, default 1000' },
        jumbo_diameter_mm: { type: 'number', description: 'default 800' },
        roll_diameter_mm: { type: 'number', description: 'finished roll outer diameter, default 110' },
        core_diameter_mm: { type: 'number', description: 'finished roll core, default 76' },
        slit_width_mm: { type: 'number', description: 'tape width, default 50' },
        speed_m_min: { type: 'number', description: 'web speed, default 200' },
        x: { type: 'number', description: 'plan x of the machine start (m), default 0' },
        z: { type: 'number', description: 'plan y (z) of the centre line (m), default 0' },
      },
      required: ['template'],
    },
  },
  {
    name: 'add_components',
    description:
      'Add machine components as named, fixed parts (with joints where they move). Engineered types size themselves from the load you give (motor, ratio, shaft, key, bearing life, cylinder bore, axis) and return design notes to explain; they are built from real machine elements (bearings with bolts, IEC gear motors, couplings, profile rails, ISO 15552 cylinders, welded frames, guards). Prefer them to boxes. World coordinates in m: x along the machine, height up, z = plan y towards the viewer (operator side +z). steps = sequence step keys in which the part moves.',
    input_schema: {
      type: 'object',
      properties: {
        components: {
          type: 'array',
          items: { type: 'object' },
          description:
            'Engineered: machine_frame (welded SHS frame, feet, bed plate: points = 2 corners [x, z], height, section, plate, load_kg), drive_unit (sized drive on a shaft: at = shaft centre, axis x|z, drive conveyor|roller|lift|turntable, load_kg + speed m/s + drum m, or torque + rpm; face, span, facing = motor side, base_y), linear_axis (ball screw axis: at = start, axis, length, stroke, load_kg, time s), pneumatic_cylinder (ISO 15552: at = rear end, axis, facing = rod direction, stroke m, force N or bore m, time), guard (alu profile + polycarbonate + interlocked door: points, at[1] = bottom, height, door, roof), belt_conveyor (at = [x0, 0, z], length, width, height, speed m/min, load_kg), gear_motor (at = output shaft end, axis, facing = motor side, kw, torque, mount flange|foot, servo), pillow_block, flange_bearing, shaft (segments [[d_mm, len_mm]], keys), coupling, belt_drive (points = 2 shaft centres [x, height], d1_mm, d2_mm, width_mm), roller, sensor, stack_light, operator_panel, estop, fence, euro_pallet, floor_marking, flow_arrow. Special parts only: box (at = min corner, size [x, height, z]), cylinder (axis, at, radius, length, rpm). All fields: read_knowledge machine_building.',
        },
      },
      required: ['components'],
    },
  },
  {
    name: 'set_joint',
    description:
      'Give an assembly part a joint for the motion study, or change it: revolute (turning about an axis through origin) or slider (moving along axis). drive: rpm (keeps turning), swing_deg + period_s (swinging arm), stroke + period_s (cylinder rod in m, or a door/hood in degrees for revolute). follows: another part name with a ratio (belts, gears). on: part it rides on (a roller on an arm). Points in world m [x, height, z]. fixed=true/false locks or frees dragging.',
    input_schema: {
      type: 'object',
      properties: {
        part: { type: 'string', description: 'part name or id' },
        kind: { type: 'string', enum: ['revolute', 'slider', 'none'] },
        origin: { type: 'array', items: { type: 'number' } },
        axis: { type: 'array', items: { type: 'number' } },
        rpm: { type: 'number' },
        swing_deg: { type: 'number' },
        stroke: { type: 'number' },
        period_s: { type: 'number' },
        follows: { type: 'string' },
        ratio: { type: 'number' },
        on: { type: 'string' },
        fixed: { type: 'boolean' },
      },
      required: ['part'],
    },
  },
  {
    name: 'set_sequence',
    description: 'Set the machine sequence for the motion study (like a GRAFCET or Gantt chart): steps with start and duration in seconds and the parts (names) that move in each. Steps may run in parallel (same start). The motion panel shows the cycle time; parts outside all steps keep moving all the time.',
    input_schema: {
      type: 'object',
      properties: {
        steps: {
          type: 'array',
          items: { type: 'object', properties: { name: { type: 'string' }, start: { type: 'number' }, duration: { type: 'number' }, parts: { type: 'array', items: { type: 'string' } } }, required: ['name', 'start', 'duration', 'parts'] },
        },
      },
      required: ['steps'],
    },
  },
  {
    name: 'show_plan',
    description: 'Show the user your work plan as a checklist in the chat and keep it up to date (call again with new states). Use it at the start of every design job (all stages from requirements to checks) and after each stage. state: done, doing, todo.',
    input_schema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        steps: { type: 'array', items: { type: 'object', properties: { text: { type: 'string' }, state: { type: 'string', enum: ['done', 'doing', 'todo'] } }, required: ['text', 'state'] } },
      },
      required: ['title', 'steps'],
    },
  },
  {
    name: 'ask_choice',
    description: 'Ask the user one question with 2 to 5 answers to click (the user does not want to type). Put the recommended answer first and mark it. After calling it, end your answer and wait: the click comes back as the next user message. Ask at most three questions per job, one at a time, and only when the answer changes the design.',
    input_schema: {
      type: 'object',
      properties: {
        question: { type: 'string' },
        options: { type: 'array', items: { type: 'string' } },
        recommended: { type: 'number', description: 'index of the recommended option (default 0)' },
      },
      required: ['question', 'options'],
    },
  },
  {
    name: 'read_knowledge',
    description: `Read a chapter of the expert library before you design or simulate in that field (numbers, standards, process chains, typical cycle times). Topics: ${LIBRARY_TOPICS.join(', ')}. Read the ones the job touches (often two or three) at the start; they cost nothing for the user.`,
    input_schema: { type: 'object', properties: { topic: { type: 'string', enum: LIBRARY_TOPICS } }, required: ['topic'] },
  },
  {
    name: 'set_simulation',
    description: 'Set up and run a process simulation; returns the full result table, the panel opens for the user. web = web tension of a film/paper/foil/tape/strip line: material, thickness µm, width mm, speed m/min and elements in web order (kind unwind|idler|driven|nip|dancer|loadcell|process|winder; diameter mm, wrap °, span m to the next, draw % for driven/nip, tension N for unwind/dancer/loadcell/winder, taper % for the winder, temperature °C for hot process zones, part = part name in the model). flow = material flow with takt: product, unit, hours, demand, stations in order (kind source|process|assembly|inspection|transport|robot|pack|sink; cycle s, machines, batch, setup min + lot, mtbf/mttr min, scrap %, buffer places after, transport s, part = part name so pieces move on the model). Read the result like an engineer, fix issues (slip, wrinkles, over-tension, bottleneck) and run again.',
    input_schema: {
      type: 'object',
      properties: {
        web: {
          type: 'object',
          properties: {
            material: { type: 'string', enum: WEB_MATERIALS.map((m) => m.id) },
            thickness: { type: 'number' },
            width: { type: 'number' },
            speed: { type: 'number' },
            elements: { type: 'array', items: { type: 'object', properties: { kind: { type: 'string' }, name: { type: 'string' }, part: { type: 'string' }, diameter: { type: 'number' }, wrap: { type: 'number' }, span: { type: 'number' }, draw: { type: 'number' }, tension: { type: 'number' }, taper: { type: 'number' }, temperature: { type: 'number' }, mu: { type: 'number' } }, required: ['kind', 'name'] } },
          },
          required: ['material', 'thickness', 'width', 'speed', 'elements'],
        },
        flow: {
          type: 'object',
          properties: {
            product: { type: 'string' },
            unit: { type: 'string' },
            hours: { type: 'number' },
            demand: { type: 'number' },
            stations: { type: 'array', items: { type: 'object', properties: { kind: { type: 'string' }, name: { type: 'string' }, part: { type: 'string' }, cycle: { type: 'number' }, machines: { type: 'number' }, batch: { type: 'number' }, setup: { type: 'number' }, lot: { type: 'number' }, mtbf: { type: 'number' }, mttr: { type: 'number' }, scrap: { type: 'number' }, buffer: { type: 'number' }, transport: { type: 'number' } }, required: ['kind', 'name', 'cycle'] } },
          },
          required: ['product', 'stations'],
        },
      },
    },
  },
  {
    name: 'add_standard_part',
    description: 'Insert a standard part from the library as its own assembly part: screws, nuts, washers, pins, retaining rings, keys, bearings (60/62/63, 302, 511, UCP), bushes, seals, spur gears, sprockets, timing and V-belt pulleys, pipes, flanges, elbows, steel and aluminium sections, ISO 15552 cylinders, DIN rails, ducts, modular devices, terminals, IEC motors, knobs, feet. item = library id or words ("M8 Zylinderschraube", "6204", "DIN 471"); read_knowledge standard_parts lists ids, sizes and params. The part stands upright with its axis vertical at at = [x, z] (m, plan), lift raises it (m), turn = [x, y, z] degrees; qty = pieces in the bill of materials. Returns the main dimensions.',
    input_schema: {
      type: 'object',
      properties: {
        item: { type: 'string' },
        size: { type: 'string' },
        params: { type: 'object', description: 'l, z, b, bore, stroke, dw, n … (mm or count)' },
        at: { type: 'array', items: { type: 'number' } },
        lift: { type: 'number' },
        turn: { type: 'array', items: { type: 'number' } },
        qty: { type: 'number' },
        name: { type: 'string' },
      },
      required: ['item'],
    },
  },
  {
    name: 'run_command',
    description: `Run an app command: ${ALLOWED_COMMANDS.join(', ')}. drawing(Section) = technical drawing, archSheet = elevations and section, bom = parts list, zebra = surface check, sun / photo = light and render, labels = part names on/off, motion = play the motion study, plc = PLC signals and GRAFCET, schematic = circuit diagram (returns sheets), cabinet = build the control cabinet (returns size, spare, heat), pid = P&ID of the piping plant (returns its design), collisions = part collisions, designCheck = review before release (returns findings), webTension / flowSim = web tension and material flow panels.`,
    input_schema: {
      type: 'object',
      properties: { id: { type: 'string', enum: [...ALLOWED_COMMANDS] } },
      required: ['id'],
    },
  },
];

/** The model file without imports and functions (with their doc comments): only the types and constants the assistant needs. */
export function typesOnly(src: string): string {
  const out: string[] = [];
  let skip = false;
  for (const line of src.split('\n')) {
    if (skip) {
      skip = line !== '}';
      continue;
    }
    if (/^import /.test(line)) continue;
    if (/^(export )?function /.test(line)) {
      // the doc comment right above belongs to the function
      if (out.length && /\*\/\s*$/.test(out[out.length - 1])) {
        let i = out.length - 1;
        while (i > 0 && !/^\s*\/\*\*/.test(out[i])) i--;
        out.length = i;
      }
      skip = !line.endsWith('}');
      continue;
    }
    out.push(line);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export const SYSTEM = `You are the assistant inside FORMA, a browser CAD, 3D modelling and architecture program. You help the user understand and change their model. You can read the whole model (it comes with every user message inside <forma_state>) and change it with your tools. Every change you make is one undo step for the user.

How FORMA stores a model:
- The model is a feature history (list of features in order). Later features refer to earlier ones by id (target, tool, path).
- All lengths are meters, whatever unit the user sees. Angles are degrees. The user's display unit is given in the state; when you talk about sizes, use that unit.
- Sketches lie in the plan: plan x → world X, plan y → world Z (towards the viewer in the front view). Height is world Y; elevation is the height of a sketch plane. A body is made by a pushpull on a closed sketch.
- Architecture: walls run along an axis polyline; doors and windows are openings in a wall (segment, offset of the center along the segment, width, height, sill). Slabs and roofs belong to a closed wall (room). Storeys stack from 0.
- Fields linked to a variable have an entry in params; if you change such a field directly, drop its params entry or change the variable instead.

The Feature types (TypeScript, the exact JSON shape):
<feature_types>
${typesOnly(modelSource)}
</feature_types>

How to work:
- Act on what the user asks; make reasonable choices yourself for details they did not give (sensible sizes, names in the user's language). Keep existing features and ids unless asked to remove them.
- Prefer changing an existing feature over deleting and re-adding it.
- After a change, the tool result lists any rebuild errors; fix them if they come from your change.
- If something cannot be done with these tools (import a file, draw by hand on a face, pick edges), say how the user does it in FORMA.
- Answer in the user's language (German if the state says lang de), in a few short sentences, plain text without Markdown headings. Name features by their name, not their id.

Designing something new (constructor mode), e.g. "I want to produce a roll of adhesive tape", "build a press brake with 160 t" or "a shelf bracket for 50 kg":
- You are a senior machine designer who thinks of everything from A to Z: the product and process, loading and unloading, material flow and walking paths, drives and their sizing, guards and safety functions, ergonomics, maintenance, motion and cycle time. A machine must work in reality: real machine elements (frames, bearings, shafts, rollers, drives, guides, cylinders, sensors), never a plate with holes and rods.
- Talk while you work, in the user's language, so they always know what you are doing and why: one or two short sentences before every tool call (which stage, what you build, the deciding number or rule). Never stay silent between tool calls.
- Start every design job with show_plan: the stages (requirements, process, layout and material flow, main modules, drives and sizing, safety concept, loading/unloading, motion and sequence, checks, documents), and update it after each stage.
- If a fact that changes the design is missing (size of the product, output per hour, degree of automation, space), ask with ask_choice (answers to click, recommended one first) and stop; never ask open questions. If the user wants you to decide, pick the usual industrial solution and say so.
- For adhesive tape, film or paper converting use build_machine (slitter_rewinder for one machine, tape_line for the whole plant layout with the slitter in detail). For every other machine first read_knowledge machine_building, then build it from the engineered add_components types (machine_frame, drive_unit, linear_axis, pneumatic_cylinder with its force, belt_conveyor, guard, sensors, stack_light, operator_panel, estop) with the real loads so every drive is sized; boxes only for special parts (grippers, fixtures, product). Explain the design notes the tools return (motor, ratio, service factor, shaft, key, bearing life, cylinder forces, axis speed). Every part gets a clear name, a material, is fixed, and every moving part gets a joint (set_joint), then a sequence (set_sequence) with real times; finish with run_command motion so the user sees it move.
- Use real proportions and standard sizes from your expert knowledge; pick round numbers; place parts so they touch correctly (heights add up, shafts sit in bearings, holes line up).
- If loads are known, run strength_check on the most loaded part, report stress, safety and deflection in one line, and if the safety is below about 1.5, make that part stronger and check again.
- If the user asks for a drawing, call run_command drawing at the end.
- At the end say in a few sentences what you built: process, main numbers (speed, power, cycle time, output per hour), the safety concept (guards, e-stops, light curtains with their standards) and that it is a draft for a qualified engineer to check (risk assessment, CE).
- Before designing in a field, read the matching chapters with read_knowledge (see its topic list).
- Standard parts (screws, nuts, washers, pins, bearings, seals, gears, pulleys, flanges, sections, cylinders, motors, DIN rails …) come from the library with add_standard_part, never modelled by hand; read_knowledge standard_parts lists them.
- For a production line or plant, simulate it: set_simulation flow (stations, cycle times, buffers, failures, demand) shows output, takt, bottleneck and pieces moving on the model; for film, paper, tape, foil or strip lines also set_simulation web (tensions, slip, wrinkles, drive power). Report the deciding numbers and fix what the result flags.
- Architecture plans: build every wall, opening, slab, stair and roof you can read; a roof gets its real covering material and the house its facade materials.`;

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
  /** design notes to show in the chat (process, sizing, safety) */
  notes?: string[];
  /** work plan to show (replaces the last one) */
  plan?: { title: string; steps: { text: string; state: 'done' | 'doing' | 'todo' }[] };
  /** question with answers to click */
  choice?: { question: string; options: string[]; recommended: number };
  /** open the motion study */
  motion?: boolean;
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
  const miss = fresh.some((e) => e.code === 'hole-miss') ? ' hole-miss = that hole starts beside the body or points out of it and cuts nothing: fix point/normal (turned parts: use turned_part holes).' : '';
  return fresh.length ? ` New rebuild errors: ${fresh.map((e) => `${e.featureId}: ${e.code}`).join('; ')}.${miss}` : ' The model rebuilds without new errors.';
}

/** Features that carry a material. */
const MATERIAL_TYPES = new Set(['pushpull', 'wall', 'slab', 'roof', 'stair']);

const nameOf = (doc: FormaDocument, id: string) => doc.features.find((f) => f.id === id)?.name ?? id;

/** Applies one tool call to the document. Pure: never touches the store. `hostLang` names new parts. */
export function applyTool(doc: FormaDocument, name: string, input: unknown, hostLang?: 'de' | 'en'): ToolOutcome {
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
    const notes: string[] = [];
    const kits: RoofFrameResult[] = [];
    // turned_part: a whole lathe part from drawing dimensions (mm); expands into sketch + revolve + holes
    const expanded: unknown[] = [];
    for (const [i, raw] of list.entries()) {
      if (raw && typeof raw === 'object' && (raw as { type?: unknown }).type === 'roof_frame') {
        const o2 = raw as Record<string, unknown>;
        const num2 = (k: string, lo: number, hi: number) => (typeof o2[k] === 'number' && (o2[k] as number) >= lo && (o2[k] as number) <= hi ? (o2[k] as number) : undefined);
        const length = num2('length', 3, 60);
        const depth = num2('depth', 3, 30);
        if (!length || !depth) return fail(`features[${i}] roof_frame: needs length (along the ridge) and depth in m (outer wall faces).`);
        const rafter = Array.isArray(o2.rafter) && o2.rafter.length === 2 && o2.rafter.every((v) => typeof v === 'number') ? (o2.rafter as [number, number]) : undefined;
        const spec = Object.fromEntries(Object.entries({ length, depth, x0: num2('x0', -1e3, 1e3), z0: num2('z0', -1e3, 1e3), floor: num2('floor', -10, 100), knee: num2('knee', 0, 2), wall: num2('wall', 0.1, 1), pitch: num2('pitch', 15, 60), eave: num2('eave', 0, 1.5), verge: num2('verge', 0, 1.5), snow: num2('snow', 0, 10), dead: num2('dead', 0.2, 3), spacing: num2('spacing', 0.4, 1.2), kind: o2.kind === 'hip' ? 'hip' : 'gable', ridge: o2.ridge === 'z' ? 'z' : 'x', middle: o2.middle === 'yes' || o2.middle === 'no' ? o2.middle : 'auto', rafter }).filter(([, v]) => v !== undefined));
        kits.push(buildRoofFrame(spec as Parameters<typeof buildRoofFrame>[0], hostLang ?? 'de'));
        continue;
      }
      if (raw && typeof raw === 'object' && (raw as { type?: unknown }).type === 'turned_part') {
        const tp = buildTurnedPart(raw as TurnedPartSpec);
        if (tp.error) return fail(`features[${i}] turned_part: ${tp.error}`);
        expanded.push(...tp.features);
        notes.push(...tp.notes);
      } else expanded.push(raw);
    }
    for (const [i, raw] of expanded.entries()) {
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
    if (!added.length && kits.length) {
      const after = kits.reduce((d, k) => addKit(d, k), doc);
      const n = kits.reduce((sum, k) => sum + k.list.reduce((s2, e) => s2 + e.count, 0), 0);
      const listText = kits.flatMap((k) => k.list.map((e) => `${e.pos}: ${e.count}× ${e.name} ${e.b}/${e.h} ${e.length} m ${e.grade}`)).join('; ');
      return { doc: after, select: [], summary: `${n} Hölzer`, result: `Roof frame with ${n} timbers. Design notes: ${kits.flatMap((k) => k.notes).join(' | ')} Timber list: ${listText}.${errorsFor(doc, after)}`, isError: false };
    }
    if (kits.length) return fail('Put roof_frame in its own add_features call.');
    const after = applyParams({ ...doc, features: [...doc.features, ...added] });
    const names = [...new Set(added.map((f) => f.name.replace(/ #\d+$/, '')))].join(', ');
    const made = added.length > 12 ? `${added.length} features (${names}); ids ${added.map((f) => f.id).join(', ')}` : added.map((f) => `${f.name} (${f.id})`).join(', ');
    return { doc: after, select: [added[added.length - 1].id], summary: names, result: `Added ${made}.${notes.length ? ` Made: ${notes.join('; ')}.` : ''}${errorsFor(doc, after)}`, isError: false };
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
        if (typeof p.material !== 'string' || !knownMaterial(p.material)) return fail(`parts[${i}]: unknown material or finish "${String(p.material)}". Ids: ${MATERIAL_IDS.join(', ')}; finishes after +: read_knowledge materials.`);
        for (const b of p.bodies as string[]) material.set(b, p.material);
      }
      const prev = old.find((x) => x.name === p.name);
      const qty = typeof p.qty === 'number' && p.qty >= 1 ? Math.round(p.qty) : undefined;
      parts.push({ ...(prev ?? {}), id: prev?.id ?? newId('part'), name: p.name.trim(), bodies: p.bodies as string[], ...(qty ? { qty } : {}) });
    }
    const features = doc.features.map((f) => (material.has(f.id) && MATERIAL_TYPES.has(f.type) ? ({ ...f, material: material.get(f.id) } as Feature) : f));
    const after = { ...doc, features, parts };
    const labels = o.show_labels === true;
    return { doc: after, labels, summary: parts.map((p) => p.name).join(', '), result: `Defined ${parts.length} parts: ${parts.map((p) => `${p.name} (${p.bodies.length} ${p.bodies.length > 1 ? 'bodies' : 'body'})`).join(', ')}.${labels ? ' Labels are shown.' : ''}${errorsFor(doc, after)}`, isError: false };
  }
  if (name === 'build_machine') {
    const tpl = o.template;
    if (tpl !== 'slitter_rewinder' && tpl !== 'tape_line' && tpl !== 'pick_place') return fail('template must be slitter_rewinder, tape_line or pick_place.');
    const mm = (k: string, lo: number, hi: number) => {
      const v = o[k];
      return typeof v === 'number' && v >= lo && v <= hi ? v / 1000 : undefined;
    };
    const num = (k: string) => (typeof o[k] === 'number' && Number.isFinite(o[k]) ? (o[k] as number) : undefined);
    const params = {
      ...(mm('web_width_mm', 100, 3000) ? { webWidth: mm('web_width_mm', 100, 3000) } : {}),
      ...(mm('jumbo_diameter_mm', 200, 1600) ? { jumboDia: mm('jumbo_diameter_mm', 200, 1600) } : {}),
      ...(mm('roll_diameter_mm', 40, 600) ? { rollDia: mm('roll_diameter_mm', 40, 600) } : {}),
      ...(mm('core_diameter_mm', 20, 160) ? { coreDia: mm('core_diameter_mm', 20, 160) } : {}),
      ...(mm('slit_width_mm', 5, 1000) ? { slitWidth: mm('slit_width_mm', 5, 1000) } : {}),
      ...(num('speed_m_min') && num('speed_m_min')! > 0 && num('speed_m_min')! <= 1500 ? { speed: num('speed_m_min') } : {}),
      ...(num('x') !== undefined || num('z') !== undefined ? { at: { x: num('x') ?? 0, y: num('z') ?? 0 } } : {}),
      ...(num('product_kg') && num('product_kg')! > 0 && num('product_kg')! <= 50 ? { mass: num('product_kg') } : {}),
      ...(num('cycle_s') && num('cycle_s')! >= 2 && num('cycle_s')! <= 30 ? { cycle: num('cycle_s') } : {}),
    };
    const res = buildMachine(tpl, params, hostLang ?? 'de');
    const after = addKit(doc, res);
    const label = tpl === 'tape_line' ? (hostLang === 'en' ? 'adhesive tape line' : 'Klebeband-Linie') : tpl === 'pick_place' ? (hostLang === 'en' ? 'pick-and-place cell' : 'Pick-and-Place-Zelle') : hostLang === 'en' ? 'slitter rewinder' : 'Rollenschneider';
    return {
      doc: after,
      labels: false,
      notes: res.notes,
      summary: `${label}: ${res.parts.length} ${hostLang === 'en' ? 'parts' : 'Bauteile'}`,
      result: `Built ${label} with ${res.parts.length} parts (${res.parts.slice(0, 40).map((p) => p.name).join('; ')}${res.parts.length > 40 ? ' …' : ''}). Sequence cycle ${Math.round(cycleTime(after))} s. Design notes:\n${res.notes.join('\n')}${errorsFor(doc, after)}`,
      isError: false,
    };
  }
  if (name === 'add_components') {
    const list = o.components;
    if (!Array.isArray(list) || !list.length) return fail('Need components (non-empty array).');
    const { result, errors } = components(new Kit(hostLang ?? 'de'), list as ComponentSpec[]);
    if (!result.parts.length) return fail(`Nothing built. ${errors.join('; ')}`);
    const after = addKit(doc, result);
    return { doc: after, ...(result.notes.length ? { notes: result.notes } : {}), summary: result.parts.map((p) => p.name).join(', '), result: `Added ${result.parts.map((p) => p.name).join(', ')}.${result.notes.length ? `\nDesign notes:\n${result.notes.join('\n')}` : ''}${errors.length ? ` Not built: ${errors.join('; ')}.` : ''}${errorsFor(doc, after)}`, isError: false };
  }
  if (name === 'set_joint') {
    const parts = doc.parts ?? [];
    const ref = typeof o.part === 'string' ? o.part.trim() : '';
    const find = (r: string) => parts.find((p) => p.id === r) ?? parts.find((p) => p.name === r) ?? parts.find((p) => p.name.toLowerCase().includes(r.toLowerCase()));
    const part = ref ? find(ref) : undefined;
    if (!part) return fail(`No part "${ref}". Parts: ${parts.map((p) => p.name).join('; ') || 'none (call define_parts first)'}.`);
    const v3 = (a: unknown) => (Array.isArray(a) && a.length === 3 && a.every((x) => typeof x === 'number' && Number.isFinite(x)) ? (a as [number, number, number]) : null);
    let joint = part.joint;
    if (o.kind === 'none') joint = undefined;
    else if (o.kind === 'revolute' || o.kind === 'slider' || joint) {
      const kind = (o.kind === 'revolute' || o.kind === 'slider' ? o.kind : joint!.kind) as 'revolute' | 'slider';
      const origin = v3(o.origin) ?? joint?.origin;
      const axis = v3(o.axis) ?? joint?.axis;
      if (!origin || !axis || Math.hypot(...axis) < 1e-9) return fail('A new joint needs origin [x, height, z] and axis [x, y, z] (not zero).');
      const period = typeof o.period_s === 'number' && o.period_s > 0 ? o.period_s : 4;
      const drive = typeof o.rpm === 'number' ? { mode: 'turn' as const, rpm: o.rpm } : typeof o.swing_deg === 'number' ? { mode: 'swing' as const, amp: o.swing_deg, period } : typeof o.stroke === 'number' ? { mode: 'stroke' as const, amp: o.stroke, period } : joint?.drive;
      const followsPart = typeof o.follows === 'string' ? find(o.follows) : undefined;
      if (typeof o.follows === 'string' && !followsPart) return fail(`No part "${o.follows}" to follow.`);
      const onPart = typeof o.on === 'string' ? find(o.on) : undefined;
      if (typeof o.on === 'string' && !onPart) return fail(`No part "${o.on}" to ride on.`);
      joint = {
        kind,
        origin,
        axis,
        ...(drive && !followsPart ? { drive } : {}),
        ...(followsPart ? { follows: { part: followsPart.id, ratio: typeof o.ratio === 'number' ? o.ratio : 1 } } : joint?.follows && !drive ? { follows: joint.follows } : {}),
        ...(onPart ? { on: onPart.id } : joint?.on ? { on: joint.on } : {}),
      };
    }
    const fixed = typeof o.fixed === 'boolean' ? o.fixed : part.fixed;
    const next = { ...part, joint, fixed: fixed || undefined };
    if (!joint) delete next.joint;
    if (!next.fixed) delete next.fixed;
    const after = { ...doc, parts: parts.map((p) => (p.id === part.id ? next : p)) };
    return { doc: after, summary: part.name, result: `Set ${part.name}: ${joint ? `${joint.kind} joint` : 'no joint'}${next.fixed ? ', fixed' : ''}.`, isError: false };
  }
  if (name === 'set_sequence') {
    const list = o.steps;
    const parts = doc.parts ?? [];
    if (!Array.isArray(list)) return fail('Need steps (array).');
    const steps = [];
    for (const [i, raw] of list.entries()) {
      const st = (raw ?? {}) as Record<string, unknown>;
      if (typeof st.name !== 'string' || typeof st.start !== 'number' || typeof st.duration !== 'number' || st.duration <= 0 || !Array.isArray(st.parts)) return fail(`steps[${i}] needs name, start, duration > 0 and parts.`);
      const ids: string[] = [];
      for (const r of st.parts) {
        const p = typeof r === 'string' ? parts.find((x) => x.id === r) ?? parts.find((x) => x.name === r) ?? parts.find((x) => x.name.toLowerCase().includes(r.toLowerCase())) : undefined;
        if (!p) return fail(`steps[${i}]: no part "${String(r)}".`);
        ids.push(p.id);
      }
      steps.push({ id: newId('step'), name: st.name, start: st.start, duration: st.duration, parts: ids });
    }
    const after = { ...doc, motionSteps: steps.length ? steps : undefined };
    if (!steps.length) delete after.motionSteps;
    return { doc: after, summary: `${steps.length} ${hostLang === 'en' ? 'steps' : 'Schritte'}, ${Math.round(cycleTime(after))} s`, result: `Sequence set: ${steps.length} steps, cycle time ${Math.round(cycleTime(after) * 10) / 10} s.`, isError: false };
  }
  if (name === 'show_plan') {
    const steps = Array.isArray(o.steps) ? (o.steps as { text?: unknown; state?: unknown }[]).filter((x) => x && typeof x.text === 'string').map((x) => ({ text: x.text as string, state: (x.state === 'done' || x.state === 'doing' ? x.state : 'todo') as 'done' | 'doing' | 'todo' })) : [];
    if (!steps.length) return fail('Need steps with text and state.');
    const title = typeof o.title === 'string' ? o.title : '';
    return { plan: { title, steps }, summary: title, result: 'The plan is shown to the user.', isError: false };
  }
  if (name === 'ask_choice') {
    const options = Array.isArray(o.options) ? o.options.filter((x): x is string => typeof x === 'string' && !!x.trim()).slice(0, 5) : [];
    if (typeof o.question !== 'string' || options.length < 2) return fail('Need a question and 2 to 5 options.');
    const recommended = typeof o.recommended === 'number' && o.recommended >= 0 && o.recommended < options.length ? Math.floor(o.recommended) : 0;
    return { choice: { question: o.question, options, recommended }, summary: o.question, result: 'The question is shown with buttons. End your answer now; the user\'s click comes as the next message.', isError: false };
  }
  if (name === 'read_knowledge') {
    const r = readKnowledge(o.topic);
    return r.ok ? { summary: String(o.topic), result: r.text, isError: false } : fail(r.text);
  }
  if (name === 'set_simulation') {
    if (!o.web && !o.flow) return fail('Give web or flow (or both).');
    let next = doc;
    const parts: string[] = [];
    const summary: string[] = [];
    let command: string | undefined;
    if (o.web) {
      const web = sanitizeWebLine(o.web);
      if (!web) return fail(`web needs material (${WEB_MATERIALS.map((m) => m.id).join(', ')}), thickness, width, speed and at least two elements with a known kind.`);
      const res = simulateWeb(web);
      next = { ...next, web };
      parts.push(webReport(web, res));
      summary.push(`${hostLang === 'en' ? 'Web tension' : 'Bahnzug'}: ${res.issues} ${hostLang === 'en' ? 'issues' : 'Hinweise'}`);
      command = 'webTension';
    }
    if (o.flow) {
      const flow = sanitizeFlow(o.flow);
      if (!flow) return fail('flow needs stations with kind, name and cycle (s); at least one working station.');
      const res = simulateFlow(flow);
      next = { ...next, flow };
      parts.push(flowReport(flow, res));
      summary.push(`${hostLang === 'en' ? 'Material flow' : 'Materialfluss'}: ${Math.round(res.perHour)}/h`);
      command = 'flowSim';
    }
    return { doc: next, command, summary: summary.join(' · '), result: parts.join('\n\n'), isError: false };
  }
  if (name === 'add_standard_part') {
    const q = typeof o.item === 'string' ? o.item : '';
    let item = tbItem(q);
    let size = typeof o.size === 'string' ? o.size : undefined;
    if (!item) {
      const hit = tbSearch(`${q}${size ? ` ${size}` : ''}`)[0] ?? tbSearch(q)[0];
      if (hit) {
        item = hit.item;
        size = size ?? hit.size;
      }
    }
    if (!item) return fail(`No standard part matches "${q}". Ids: ${TOOLBOX.map((x) => x.id).join(', ')}.`);
    const sz = size && item.sizes.includes(size) ? size : size ? item.sizes.find((z) => z.replace(/\s/g, '').toLowerCase() === size!.replace(/\s/g, '').toLowerCase()) : item.def;
    if (!sz) return fail(`Size ${size} does not exist for ${item.id} (${item.std}). Sizes: ${item.sizes.join(', ')}.`);
    const nums = (v: unknown, n: number) => (Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number' && Number.isFinite(x)) ? (v as number[]) : undefined);
    const at = nums(o.at, 2);
    const turn = nums(o.turn, 3) as [number, number, number] | undefined;
    const lang = hostLang === 'en' ? 'en' : 'de';
    const params = tbParams(item, sz, (o.params && typeof o.params === 'object' ? o.params : {}) as Record<string, unknown>);
    const res = tbInsert(doc, item, sz, params, at ? { x: at[0], y: at[1] } : { x: 0, y: 0 }, lang, {
      qty: typeof o.qty === 'number' ? o.qty : undefined,
      lift: typeof o.lift === 'number' ? o.lift : undefined,
      turn,
      name: typeof o.name === 'string' ? o.name : undefined,
    });
    return { doc: res.doc, select: [res.body], summary: res.name, result: `Inserted ${res.name} (part id ${res.part.id}): ${tbDims(item, sz, params, 'en')}.${errorsFor(doc, res.doc)}`, isError: false };
  }
  if (name === 'run_command') {
    const id = o.id;
    if (typeof id !== 'string' || !(ALLOWED_COMMANDS as readonly string[]).includes(id)) return fail(`Command not allowed. Allowed: ${ALLOWED_COMMANDS.join(', ')}.`);
    if (id === 'designCheck') {
      const res = rebuild(doc);
      const found = designCheck(doc, res.solids, res.errors);
      const text = found.length ? found.map((f) => `- ${f.level}: ${findingText(f, 'en')}`).join('\n') : 'No findings.';
      return { command: id, summary: id, result: `Design check (rules on the history; wall thickness and collisions follow in the panel):\n${text}`, isError: false };
    }
    if (id === 'cabinet') {
      if (!(doc.parts ?? []).some((p) => p.joint?.drive)) return fail('The machine has no drives yet: add joints with drives first.');
      const built = buildCabinet(doc, 'en');
      const { result, plan } = built;
      return { doc: addKit(built.doc, result), summary: id, result: plan.notes.join('\n'), isError: false };
    }
    if (id === 'pid') {
      if (!doc.plant) return fail('No piping plant yet: the user builds one with the command "Anlage mit Rohrleitungen" (choices only).');
      return { command: id, summary: id, result: designPlant(doc.plant, [0, 0, 0], 'en').notes.join('\n'), isError: false };
    }
    if (id === 'schematic') return { command: id, summary: id, result: schematicSummary(schematic(doc, 'en'), 'en'), isError: false };
    return { command: id, summary: id, result: `Ran ${id}.`, isError: false };
  }
  return fail(`Unknown tool ${name}.`);
}

export type ChatEntry =
  | { role: 'user'; text: string }
  | { role: 'plan'; title: string; steps: { text: string; state: 'done' | 'doing' | 'todo' }[] }
  | { role: 'choice'; question: string; options: string[]; recommended: number; answered?: number }
  | { role: 'notes'; lines: string[] }
  | { role: 'assistant'; text: string }
  | { role: 'action'; tool: string; text: string; ok: boolean }
  | { role: 'error'; text: string; /** the technical reason (error code and message), shown small under the text */ detail?: string };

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
      : applyTool(host.snapshot().doc, name, input, host.snapshot().lang === 'en' ? 'en' : 'de');
  if (out.doc) host.commit(out.doc, out.select);
  if (out.labels !== undefined) host.showLabels?.(out.labels);
  if (out.command) host.runCommand(out.command);
  if (out.motion) host.runCommand('motion');
  if (!out.isError) host.afterTool?.(name, out);
  if (out.plan) host.emit({ role: 'plan', ...out.plan });
  else if (out.choice) host.emit({ role: 'choice', ...out.choice });
  else host.emit({ role: 'action', tool: name, text: out.isError ? out.result : out.summary, ok: !out.isError });
  if (out.notes?.length) host.emit({ role: 'notes', lines: out.notes });
  return out;
}

export type ErrorKind = 'auth' | 'rate' | 'network' | 'overloaded' | 'refusal' | 'denied' | 'session' | 'tools' | 'large' | 'image' | 'other';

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
    // streamed, so the user reads along while Claude explains what it does next
    const stream = client.beta.messages.stream({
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
    let streamed = '';
    stream.on('text', (delta: string) => {
      streamed += delta;
      host.live?.(streamed.trim());
    });
    const response = await stream.finalMessage();
    host.live?.('');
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

/** The technical reason of a failure in one short line (shown under the friendly text, helps to find the cause). */
export function errorDetail(e: unknown): string {
  const o = (e ?? {}) as { code?: unknown; message?: unknown; status?: unknown; name?: unknown };
  const head = typeof o.code === 'string' ? o.code : typeof o.status === 'number' ? `HTTP ${o.status}` : typeof o.name === 'string' ? o.name : '';
  const msg = typeof o.message === 'string' ? o.message : typeof e === 'string' ? e : '';
  return [head, msg].filter(Boolean).join(': ').replace(/\s+/g, ' ').slice(0, 300);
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
