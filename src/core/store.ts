import { EXAMPLES, exampleDocument, type ExampleId } from './examples';
import { freeSpot, primitiveFeatures, sketchName, type PrimitiveId } from './primitives';
import { solidBox, type BomRow } from './bom';
import { applyToPoint, mateFlush, placementMatrix } from './placement';
import { trimAt } from './trim';
import { constraintValid, solveSketch, type SketchConstraint } from './constraints';
import { useSyncExternalStore } from 'react';
import { translate, type Lang, type MessageKey } from '../i18n';
import { fixFor } from './fixes';
import { currentMateAngle, mateKindFor, refAt, solveMates } from './mates';
import { STD_SIZES, stdFeatures, stdName, type StdKind } from './stdparts';
import { tbExtent, tbInsert, tbItem, tbName, tbParams } from './toolbox/catalog';
import type { PmiNote } from './pmi';
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
import { applyDraft, niceRound, pointAtDistance, rectWithTypedSize, type Draft } from './draft';
import { axisOf, faceLoops, mirrorSketch } from './sketchOps';
import { type SavedView, type ExtThread, type Part, updateFeature, MIN_SIZE, emptyDocument, newId, nextName, removeFeatures, isSketch, layersOf, storeysOf, GROUND_STOREY, type Storey, layerState as layerStateOf, DEFAULT_LAYER, type Feature, type FormaDocument, type Layer, type Variable, type Vec2, type SketchFace, type HoleFeature, type HoleKind, type ImportFeature, normalizeHistory, moveFeature, elevationOf, findFeature, pushPullFor, type Mate, type SheetInfo, type RoofFeature, type WallFeature, type DormerFeature } from './model';
import { dist, endTangent, outlineOf, tangentBulge } from './sketch';
import { AUTOSAVE_KEY, deserialize, serialize } from './persistence';
import { parseDims, parseLength, type LengthUnit } from './units';
import type { MeasurePick } from './measure';
import { applyDimension, type DimRef } from './dimensions';
import { dimShape, dimSketch, withSketchDim, type SketchDim } from './sketchDims';
import { rebuild } from './rebuild';
import { unfoldPoint } from './sheetmetal';
import { SECTIONS } from './frames';
import { importDxf, type ImportedSketch } from '../io/dxf';
import { expandChain, nearestSegment, wallGeometry } from './walls';
import { defaultStair } from './arch';
import { defaultDormer, dormerSides, roofFaceSize } from './dormer';
import { splitMaterial } from './materials';
import { applyParams, evalVariables, usesVariables } from './variables';

export type Tool = 'select' | 'line' | 'rect' | 'circle' | 'pushpull' | 'offset' | 'door' | 'window' | 'stair' | 'trim' | 'hole' | 'measure' | 'dim';
export type Theme = 'dark' | 'light';
export type SegmentMode = 'line' | 'arc';
export type NavPreset = 'forma' | 'solidworks' | 'fusion' | 'autocad' | 'blender' | 'sketchup';

export interface Snap {
  label: MessageKey;
}

export interface Toast {
  id: number;
  text: string;
  kind: 'info' | 'error';
}

/** A face, edge or corner of a body, picked with the selection filter (world coordinates, metres). */
export interface SubElement {
  body: string;
  kind: 'face' | 'edge' | 'vertex';
  /** face: triangles (x, y, z per corner) */
  tris?: number[];
  /** edge: polyline points; vertex: the point (x, y, z each) */
  pts?: number[];
  /** face: area (m²), plane normal if flat, centre */
  area?: number;
  normal?: [number, number, number];
  center?: [number, number, number];
  /** edge: length (m), radius if it is a circle or arc */
  length?: number;
  radius?: number;
  closed?: boolean;
}

export type PickFilter = 'body' | 'face' | 'edge' | 'vertex';

export interface FemSummary {
  maxDisp: number;
  maxVm: number;
  safety: number;
  iterations: number;
  converged: boolean;
  cells: number;
  fixedNodes: number;
  loadedNodes: number;
  reaction: [number, number, number];
  h: number;
  yield: number;
  material: string;
}

export interface PrintState {
  status: 'idle' | 'running' | 'done' | 'error';
  check?: import('../io/threemf').PrintCheck;
  /** the model the check was made for (a later change marks it outdated) */
  doc?: FormaDocument;
  error?: string;
}

export interface AnalysisState {
  kind: 'draft' | 'curvature' | 'overhang';
  /** pull direction of the mould (world axis, up = height) */
  pull: 'up' | 'down' | '+x' | '-x' | '+z' | '-z';
  /** smallest draft angle that counts as enough (degrees) */
  minAngle: number;
}

export interface FemRunState {
  status: 'idle' | 'running' | 'done' | 'error';
  progress: number;
  summary?: FemSummary;
  error?: string;
  /** show the deformed shape (exaggerated) */
  deform: boolean;
  /** what the last run computed: strength check or natural frequencies */
  kind?: 'static' | 'modes';
  modes?: FemModesSummary;
  /** shown mode (natural frequencies) */
  mode?: number;
}

export interface FemModesSummary {
  /** Hz, lowest first */
  freqs: number[];
  /** kg */
  mass: number;
  cells: number;
  h: number;
  converged: boolean;
  material: string;
}

export interface AppState {
  doc: FormaDocument;
  /** what a click in the selection tool picks: whole bodies, or their faces, edges or corners */
  pickFilter: PickFilter;
  /** picked faces / edges / corners (two of them: the distance between them is shown) */
  subSel: SubElement[];
  past: FormaDocument[];
  future: FormaDocument[];
  selection: string[];
  tool: Tool;
  draft: Draft | null;
  snap: Snap | null;
  hint: MessageKey | null;
  theme: Theme;
  lang: Lang;
  displayUnit: LengthUnit;
  paletteOpen: boolean;
  helpOpen: boolean;
  tutorialStep: number | null;
  /** which interactive tutorial runs (see src/ui/help.ts) */
  tutorialId: string;
  /** set when a parameter was edited after creation (tutorial step 4) */
  editedParameter: boolean;
  toast: Toast | null;
  /** line tool: next segment straight or tangent arc (Tab toggles) */
  segmentMode: SegmentMode;
  navPreset: NavPreset;
  /** what the user works with right now: mouse/pen with a fine pointer, or a finger (hints, touch targets) */
  inputMode: 'mouse' | 'touch';
  /** round menu; `plane`: a main plane was clicked (offers a sketch on it) */
  contextMenu: { x: number; y: number; plane?: 'top' | 'front' | 'right' } | null;
  /** errors reported by the CAD kernel for the committed model (feature id → code) */
  kernelErrors: Record<string, string>;
  /** layer new sketches are drawn on */
  activeLayer: string;
  /** line tool draws walls */
  wallMode: boolean;
  /** line tool draws a smooth spline */
  splineMode: boolean;
  /** fillet id whose single edges are being picked in the viewport */
  edgePick: string | null;
  /** measure tool: up to two picked points */
  measure: MeasurePick[];
  /** rectangle tool: corner–corner or from the centre */
  rectMode: 'corner' | 'center';
  /** circle tool draws a circle, a regular polygon or a straight slot */
  circleShape: 'circle' | 'polygon' | 'slot' | 'ellipse';
  /** second radius of the ellipse shape; 0 = half the first */
  ellipseRy: number;
  polygonSides: number;
  /** slot width in metres */
  slotWidth: number;
  /** line tool draws construction lines */
  construction: boolean;
  /** tool set: modelling (CAD) or architecture (walls, doors, windows, stairs, storeys) */
  workspace: Workspace;
  /** sketch plane for new drawings: auto = face under the mouse or ground; top/front/right = fixed main planes through the origin */
  workPlane: WorkPlane;
  /** reference plane: distance of the main plane from the origin (m) */
  planeOffset: number;
  /** reference plane: angle of the main plane about its horizontal axis (degrees) */
  planeAngle: number;
  /** small pop-up next to the mouse asking for the next value (height, wall thickness, radius …) */
  quick: Quick | null;
  /** screen position (client px) of the mouse when the pop-up opened */
  quickAt: { x: number; y: number } | null;
  /** section plane: horizontal at height (y) or vertical along x / plan y (z); keeps the part below / before it */
  section: { axis: 'x' | 'y' | 'z'; pos: number } | null;
  /** zebra stripes on bodies (surface continuity / curvature check) */
  zebra: boolean;
  /** name tags with leader lines on the parts (or bodies) in the 3D view */
  labels: boolean;
  /** colour analysis on bodies: draft angle against the pull direction, or curvature */
  analysis: AnalysisState | null;
  /** thickness/height for new walls (last used) */
  wallDefaults: { thickness: number; height: number };
  /** rectangle tool draws a room: walls around the area plus floor slab and ceiling */
  roomMode: boolean;
  /** a closed wall loop gets a concrete floor slab (ground storey) and a ceiling right away */
  roomAuto: boolean;
  /** storey new drawings start on */
  activeStorey: string;
  /** hide everything outside the active storey */
  onlyActiveStorey: boolean;
  /** sun position as hour of day; null = neutral studio light */
  sunHour: number | null;
  /** photorealistic (path traced) view */
  photo: boolean;
  /** light around the model in the photo view (custom = the user's own HDR file) */
  photoEnv: PhotoEnv;
  /** smooth the noisy first samples of the photo view */
  photoDenoise: boolean;
  /** technical drawing sheet shown in the drawing dialog */
  /** tolerance frame or datum waiting to be placed on the drawing by a click */
  sheetPlace: { kind: 'gdt'; sym: import('./model').GdtSym; value: number; datum?: string } | { kind: 'datum'; letter: string } | null;
  drawingSheet: { svg: string; scale: string; kind?: 'arch'; section?: boolean; snaps?: import('../io/drawing').SheetResult['snaps']; page?: number; pages?: string[] } | null;
  /** architect's PDF plan waiting in the import dialog */
  pdfPlan: { name: string; data: ArrayBuffer } | null;
  /** exploded view of the assembly, 0 = assembled … 1 = fully exploded */
  explode: number;
  /** bill of materials shown in its dialog */
  bom: BomRow[] | null;
  /** standard parts dialog open */
  stdParts: boolean;
  /** design check before release: panel, findings of the last run, the finding shown in the model */
  check: { open: boolean; running: boolean; findings: import('./designCheck').Finding[] | null; focus: string | null };
  /** engineering calculators: open tab and a size picked from a standard part */
  calc: { open: boolean; tab: 'stack' | 'bolt' | 'bearing' | 'shaft'; bolt?: string; bearing?: string };
  /** circuit diagram dialog (sheets drawn from the machine) and the sheet shown */
  schematic: { open: boolean; sheet: number; kind?: 'electric' | 'pid' };
  /** process plant (piping) dialog */
  plantOpen: boolean;
  /** what the last control cabinet layout says (size, spare, heat), shown on the PLC tab */
  cabinetNotes: string[] | null;
  /** result of the last collision check: overlapping body pairs (null = not checked) */
  collisions: { a: string; b: string; volume: number }[] | null;
  /** face-to-face contact in progress: part to place and its picked face (step 2 picks the target) */
  mate: { partId: string; a: { body: string; point: [number, number, number]; normal: [number, number, number] } | null } | null;
  /** AI assistant side panel */
  assistantOpen: boolean;
  /** drawing tools stay active after a shape (off: back to Select after every shape, like a click-to-act CAD) */
  stickyTool: boolean;
  /** motion study: panel, playing, speed factor, run the sequence (steps one after another) */
  motion: { open: boolean; playing: boolean; speed: number; sequence: boolean; tab?: 'motion' | 'plc' };
  /** machine templates dialog */
  machineOpen: boolean;
  roofFrameOpen: boolean;
  /** roof membrane (Roiguard) shown on the roof faces */
  foil: boolean;
  /** strength check (FEM) panel and the state of its run */
  femOpen: boolean;
  /** milling panel (2,5D CAM): operations on plan sketches, toolpaths shown in the view */
  camOpen: boolean;
  /** web tension panel (film / paper / strip running through the machine) */
  webOpen: boolean;
  /** material flow panel (stations, buffers, takt, bottleneck) */
  flowOpen: boolean;
  /** Makros panel (scripts with the forma interface) */
  macroOpen: boolean;
  /** 3D-print panel (size, closed mesh, material, overhangs, 3MF) */
  printOpen: boolean;
  print: PrintState;
  fem: FemRunState;
  /** all side panels hidden so the model gets the whole screen */
  panelsHidden: boolean;
  /** how much is shown: everyday tools only, or everything */
  level: Level;
  /** side panels stay open; otherwise they are closed until opened from their tab */
  pinned: boolean;
  /** which closed side panel is open right now */
  sideOpen: { left: boolean; right: boolean };
  /** soft shade in corners (ambient occlusion): automatic = with a graphics card */
  depthShade: 'auto' | 'on' | 'off';
  /** surroundings (studio floor, meadow, hall): automatic = with a graphics card */
  stage: 'auto' | 'on' | 'off';
  /** phone: how much of the screen the property sheet covers at the bottom right now (px); the view makes room */
  sheetPx: number;
  /** list of undo steps (Ctrl+Alt+Z) */
  undoListOpen: boolean;
  /** the shortcut settings wait for a key press: no shortcut runs */
  keyCapture: boolean;
  /** sketch mode: the plane every new sketch goes on until the sketch is ended (Esc or Select) */
  sketchOn: SketchOn | null;
  /** where the last click in Select hit a body (for "Sketch on this face") */
  lastFace: { body: string; point: [number, number, number]; normal: [number, number, number]; pull?: { targetId: string; face: import('./draft').Face } } | null;
  /** the three main planes are shown in the view (also always while the model is empty) */
  showPlanes: boolean;
  /** help topic to show when the help opens (from the command palette) */
  helpTopic: string | null;
  /** bumped when a model is loaded: the viewport fits the camera to it */
  fitRequest: number;
  kernelPending: boolean;
}

const HISTORY_LIMIT = 200;

/** Units per area: modelling in mm, architecture in cm (each can be switched and is remembered). */
const UNIT_DEFAULT: Record<Workspace, LengthUnit> = { model: 'mm', arch: 'cm' };
function unitFor(ws: Workspace): LengthUnit {
  try {
    const v = localStorage.getItem(`forma.unit.${ws}`) as LengthUnit | null;
    if (v === 'mm' || v === 'cm' || v === 'm') return v;
  } catch {
    /* no storage */
  }
  return UNIT_DEFAULT[ws];
}

function initialPrefs() {
  const ls = typeof localStorage !== 'undefined' ? localStorage : null;
  const theme = (ls?.getItem('forma.theme') as Theme | null) ?? 'dark';
  const lang = (ls?.getItem('forma.lang') as Lang | null) ?? (typeof navigator !== 'undefined' && navigator.language.startsWith('en') ? 'en' : 'de');
  const wsPref = (ls?.getItem('forma.workspace') as Workspace | null) === 'arch' ? 'arch' : 'model';
  const unit = unitFor(wsPref);
  const tutorialDone = ls?.getItem('forma.tutorialDone') === '1';
  const nav = (ls?.getItem('forma.nav') as NavPreset | null) ?? 'forma';
  const workspace = (ls?.getItem('forma.workspace') as Workspace | null) === 'arch' ? 'arch' : 'model';
  const stickyTool = ls?.getItem('forma.stickyTool') === '1';
  return { theme, lang, unit, tutorialDone, nav, workspace, stickyTool };
}

/** Opens the motion study and plays it (needs parts with joints). */
export function openMotion() {
  const moving = (state.doc.parts ?? []).some((p) => p.joint);
  if (!moving) {
    toast(t('toast.motion.none'));
    setState({ motion: { ...state.motion, open: true, playing: false }, webOpen: false, flowOpen: false, check: { ...state.check, open: false }, calc: { ...state.calc, open: false } });
    return;
  }
  setState({ motion: { ...state.motion, open: true, playing: true }, femOpen: false, camOpen: false, webOpen: false, flowOpen: false, check: { ...state.check, open: false }, calc: { ...state.calc, open: false } });
}

export function setStickyTool(on: boolean) {
  try {
    localStorage.setItem('forma.stickyTool', on ? '1' : '0');
  } catch {
    /* ignore */
  }
  setState({ stickyTool: on });
}

/** Phone-sized window: panels start closed, the model gets the room. */
export const isPhone = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 700px)').matches;

export type Level = 'simple' | 'pro';

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function saveKey(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode: kept for this visit only */
  }
}

/** First visit starts simple; whoever has worked with FORMA before keeps every function. */
function readLevel(): Level {
  try {
    const v = localStorage.getItem('forma.level');
    if (v === 'simple' || v === 'pro') return v;
    const known = localStorage.getItem('forma.tutorialDone') !== null || localStorage.getItem(AUTOSAVE_KEY) !== null;
    const level = known ? 'pro' : 'simple';
    localStorage.setItem('forma.level', level);
    return level;
  } catch {
    return 'pro';
  }
}

/** Switches between the everyday tools and everything; the model stays as it is. */
export function setLevel(level: Level) {
  saveKey('forma.level', level);
  setState({ level, ...(level === 'simple' ? { pickFilter: 'body' as const, subSel: [] } : {}) });
}

export function setPinned(pinned: boolean) {
  saveKey('forma.pin', pinned ? '1' : '0');
  setState({ pinned, sideOpen: { left: false, right: false } });
}

export function openSide(side: 'left' | 'right', open: boolean) {
  setState({ sideOpen: { ...state.sideOpen, [side]: open } });
}

function readAuto(key: string): 'auto' | 'on' | 'off' {
  try {
    const v = localStorage.getItem(key);
    return v === 'on' || v === 'off' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

export function createInitialState(): AppState {
  const p = initialPrefs();
  return {
    doc: emptyDocument(translate(p.lang, 'app.untitled')),
    past: [],
    future: [],
    selection: [],
    tool: 'select',
    draft: null,
    snap: null,
    hint: null,
    theme: p.theme,
    lang: p.lang,
    displayUnit: p.unit,
    paletteOpen: false,
    helpOpen: false,
    tutorialStep: p.tutorialDone ? null : 0,
    tutorialId: 'basics',
    editedParameter: false,
    toast: null,
    segmentMode: 'line',
    navPreset: p.nav,
    inputMode: typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse',
    workspace: p.workspace as Workspace,
    workPlane: 'auto',
    planeOffset: 0,
    planeAngle: 0,
    contextMenu: null,
    kernelErrors: {},
    activeLayer: DEFAULT_LAYER,
    wallMode: false,
    splineMode: false,
    edgePick: null,
    measure: [],
    rectMode: 'corner',
    circleShape: 'circle',
    polygonSides: 6,
    slotWidth: 0, // automatic: a third of the slot length
    ellipseRy: 0,
    pickFilter: 'body',
    subSel: [],
    construction: false,
    quick: null,
    quickAt: null,
    section: null,
    zebra: false,
    labels: false,
    analysis: null,
    wallDefaults: { thickness: 0.24, height: 2.55 },
    roomMode: false,
    roomAuto: true,
    activeStorey: GROUND_STOREY,
    onlyActiveStorey: false,
    sunHour: null,
    photo: false,
    photoEnv: 'sky',
    photoDenoise: true,
    drawingSheet: null,
    sheetPlace: null,
    pdfPlan: null,
    explode: 0,
    bom: null,
    collisions: null,
    check: { open: false, running: false, findings: null, focus: null },
    calc: { open: false, tab: 'stack' },
    schematic: { open: false, sheet: 0 },
    cabinetNotes: null,
    plantOpen: false,
    stdParts: false,
    assistantOpen: false,
    stickyTool: p.stickyTool,
    motion: { open: false, playing: false, speed: 1, sequence: true },
    machineOpen: false,
    roofFrameOpen: false,
    foil: false,
    femOpen: false,
    printOpen: false,
    camOpen: false,
    webOpen: false,
    flowOpen: false,
    macroOpen: false,
    print: { status: 'idle' },
    fem: { status: 'idle', progress: 0, deform: true },
    panelsHidden: isPhone(),
    level: readLevel(),
    pinned: readFlag('forma.pin'),
    sideOpen: { left: false, right: false },
    depthShade: readAuto('forma.depthShade'),
    stage: readAuto('forma.stage'),
    sheetPx: 0,
    undoListOpen: false,
    keyCapture: false,
    sketchOn: null,
    lastFace: null,
    showPlanes: false,
    helpTopic: null,
    fitRequest: 0,
    mate: null,
    kernelPending: false,
  };
}

let state: AppState = createInitialState();
const listeners = new Set<() => void>();

export function getState(): AppState {
  return state;
}

export function setState(patch: Partial<AppState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function resetStore(s: AppState = createInitialState()) {
  state = s;
  listeners.forEach((l) => l());
}

export function useStore<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state), () => selector(state));
}

export const t = (key: MessageKey | string, params?: Record<string, string | number>) => translate(state.lang, key, params);

/** Name of a stored material in the user's language, with its surface finish ("Baustahl S355J2 · pulverbeschichtet RAL 5010"). */
export function materialName(id: string | undefined): string {
  const { base, finish } = splitMaterial(id);
  if (!base) return t('mat.default');
  return finish ? `${t(`mat.${base}`)} · ${t(`finish.${finish}`)}` : t(`mat.${base}`);
}

let toastId = 0;
export function toast(text: string, kind: Toast['kind'] = 'info') {
  setState({ toast: { id: ++toastId, text, kind } });
}

function autosave(doc: FormaDocument) {
  try {
    localStorage.setItem(AUTOSAVE_KEY, serialize(doc));
  } catch {
    /* storage full or unavailable: ignore, file save still works */
  }
}

/** Every model change goes through here: one undo step per commit. */
export function commit(doc: FormaDocument, extra: Partial<AppState> = {}) {
  doc = normalizeHistory(state.doc, doc);
  // lasting mates: parts follow the faces they are mated to
  if (doc.mates?.length) doc = solveMates(doc).doc;
  const past = [...state.past, state.doc].slice(-HISTORY_LIMIT);
  const validIds = new Set(doc.features.map((f) => f.id));
  setState({ doc, past, future: [], selection: state.selection.filter((id) => validIds.has(id)), subSel: [], ...extra });
  autosave(doc);
}

export function undo() {
  const prev = state.past[state.past.length - 1];
  if (!prev) return toast(t('toast.nothingToUndo'));
  setState({ doc: prev, past: state.past.slice(0, -1), future: [state.doc, ...state.future], draft: null, selection: [], subSel: [] });
  autosave(prev);
}

/** Jump in the undo list: negative = back, positive = forward. */
export function stepHistory(n: number) {
  for (let i = 0; i < Math.abs(n); i++) (n < 0 ? undo : redo)();
}

export function redo() {
  const next = state.future[0];
  if (!next) return toast(t('toast.nothingToRedo'));
  setState({ doc: next, future: state.future.slice(1), past: [...state.past, state.doc], draft: null, selection: [], subSel: [] });
  autosave(next);
}

export type Workspace = 'model' | 'arch';

/** Light around the model in the photo view: sky presets or the user's own HDR image. */
export type PhotoEnv = 'sky' | 'studio' | 'sunset' | 'overcast' | 'custom';

export type WorkPlane = 'auto' | 'top' | 'front' | 'right';

/** Locked sketch plane: a main plane, or a face of a body (`face` null = level at height `y`). */
export interface SketchOn {
  plane?: Exclude<WorkPlane, 'auto'>;
  face?: SketchFace | null;
  y?: number;
  /** body the face belongs to (its name is shown) */
  body?: string;
}

const SKETCH_TOOLS: Tool[] = ['line', 'rect', 'circle', 'trim', 'offset', 'dim'];

/**
 * Main plane a sketch is drawn on, as a sketch face (top without angle = none, drawn in plan at its height).
 * `offset` moves the plane along its normal (m), `angleDeg` turns it about its horizontal axis: a reference
 * plane like "Ebene im Abstand" / "Ebene im Winkel" in SolidWorks.
 */
export function workPlaneFace(p: WorkPlane, offset = 0, angleDeg = 0): SketchFace | null {
  const a = (angleDeg * Math.PI) / 180;
  const tilted = Math.abs(angleDeg) > 1e-9;
  if (p === 'front') return { origin: { x: 0, y: offset * Math.cos(a) }, u: { x: 1, y: 0 }, ...(tilted ? { tilt: a, base: offset * Math.sin(a) } : {}) };
  if (p === 'right') return { origin: { x: offset * Math.cos(a), y: 0 }, u: { x: 0, y: -1 }, ...(tilted ? { tilt: a, base: offset * Math.sin(a) } : {}) };
  if (p === 'top' && tilted) {
    // the top plane turned about the x axis: a face leaning back from "front" by 90° − angle
    const t = Math.PI / 2 - a;
    return { origin: { x: 0, y: offset * Math.cos(t) }, u: { x: 1, y: 0 }, tilt: t, base: offset * Math.sin(t) };
  }
  return null;
}

export function setWorkPlane(workPlane: WorkPlane) {
  setState({ workPlane, draft: null, snap: null });
}

export function setWorkspace(workspace: Workspace) {
  if (state.workspace === workspace) return;
  try {
    localStorage.setItem('forma.workspace', workspace);
  } catch {
    /* private mode */
  }
  const unit = unitFor(workspace);
  if (unit !== state.displayUnit) setState({ displayUnit: unit });
  const archTool = state.tool === 'door' || state.tool === 'window' || state.tool === 'stair' || state.wallMode || state.roomMode;
  const modelTool = state.tool === 'hole' || state.splineMode;
  setState({ workspace, ...((workspace === 'model' && archTool) || (workspace === 'arch' && modelTool) ? { tool: 'select' as Tool, draft: null, wallMode: false, splineMode: false, roomMode: false } : {}) });
}

/** What the quick pop-up asks for. */
export type Quick =
  | { kind: 'extrude'; sketchId: string }
  | { kind: 'shell'; featureId: string }
  | { kind: 'fillet'; featureId: string }
  | { kind: 'hole'; featureId: string };

/** Last mouse position over the viewport (client px), where pop-ups open. */
let lastPointer: { x: number; y: number } | null = null;
/** last place of the mouse over the drawing */
export const pointerAt = () => lastPointer;
export function notePointer(x: number, y: number) {
  lastPointer = { x, y };
}

export function openQuick(quick: Quick) {
  setState({ quick, quickAt: lastPointer });
}

export function closeQuick() {
  if (state.quick?.kind === 'fillet' && state.edgePick === state.quick.featureId) setState({ quick: null, edgePick: null });
  else if (state.quick) setState({ quick: null });
}

/** Extrudes a closed sketch by a typed height (negative = downwards / into the body). */
export function extrudeSketch(sketchId: string, distance: number): boolean {
  const f = state.doc.features.find((x) => x.id === sketchId);
  if (!isSketch(f) || Math.abs(distance) < MIN_SIZE || state.doc.features.some((x) => x.type === 'pushpull' && x.target === sketchId)) return false;
  const pp: Feature = { id: newId('pp'), type: 'pushpull', name: nextName(state.doc, 'pushpull', t('feature.pushpull')), target: sketchId, distance };
  commit({ ...state.doc, features: [...state.doc.features, pp] }, { selection: [pp.id], quick: null, tool: 'select', draft: null });
  return true;
}

export function setTool(tool: Tool, segmentMode: SegmentMode = 'line', wallMode = false, splineMode = false, roomMode = false) {
  // a tool of the other workspace (shortcut or command) switches over to it
  if (wallMode || roomMode || tool === 'door' || tool === 'window' || tool === 'stair') setWorkspace('arch');
  else if (tool === 'hole' || tool === 'dim' || splineMode) setWorkspace('model');
  if (state.quick?.kind === 'fillet' && state.edgePick) setState({ edgePick: null });
  // leaving the sketch tools ends sketch mode (and gives the plane choice back to "face under the mouse")
  const endSketch = state.sketchOn && (!SKETCH_TOOLS.includes(tool) || wallMode || roomMode);
  setState({
    tool, subSel: [], measure: [], draft: null, snap: null, hint: tool === 'measure' ? 'hint.measure.first' : tool === 'dim' ? 'hint.dim.first' : null, quick: null, segmentMode, contextMenu: null, wallMode: tool === 'line' && wallMode, splineMode: tool === 'line' && !wallMode && splineMode, roomMode: tool === 'rect' && roomMode,
    ...(endSketch ? { sketchOn: null, ...(state.sketchOn?.plane ? { workPlane: 'auto' as const, planeOffset: 0, planeAngle: 0 } : {}) } : {}),
  });
}

export function setNavPreset(navPreset: NavPreset) {
  localStorage.setItem('forma.nav', navPreset);
  setState({ navPreset });
}

/** Selection filter: whole bodies, or faces, edges or corners of them. */
export function setPickFilter(pickFilter: PickFilter) {
  setState({ pickFilter, subSel: [], selection: [], tool: 'select', draft: null, hint: pickFilter === 'body' ? null : (`hint.pick.${pickFilter}` as const) });
}

/** A face / edge / corner was clicked: replaces the picked ones, or (Shift) adds a second for a distance. */
export function pickSub(el: SubElement | null, additive = false) {
  if (!el) return setState({ subSel: additive ? state.subSel : [] });
  const same = (a: SubElement) => a.body === el.body && a.kind === el.kind && JSON.stringify(a.pts ?? a.center) === JSON.stringify(el.pts ?? el.center);
  if (additive && state.subSel.some(same)) return setState({ subSel: state.subSel.filter((a) => !same(a)) });
  const subSel = additive ? [...state.subSel, el].slice(-2) : [el];
  // the body itself stays unselected: no grips or size labels over the picked face / edge / corner
  setState({ subSel, selection: [] });
}

/** Rounds (or chamfers) the picked edge: a fillet on its body with just this edge. */
export function filletPickedEdge(mode: 'round' | 'chamfer' = 'round'): boolean {
  const e = state.subSel.find((x) => x.kind === 'edge');
  if (!e?.pts || e.pts.length < 6) return false;
  const pts = e.pts;
  setState({ selection: [e.body] });
  if (!addFillet(mode)) return false;
  const id = state.selection[0];
  // a point in the middle of the edge marks it for the kernel
  const k = Math.floor((pts.length / 3 - 1) / 2) * 3;
  const a = { x: pts[k], y: pts[k + 1], z: pts[k + 2] };
  const b = { x: pts[k + 3], y: pts[k + 4], z: pts[k + 5] };
  toggleFilletEdge(id, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 }, [a, b]);
  setState({ edgePick: id });
  return true;
}

export function select(id: string | null, additive = false) {
  if (id === null) return setState({ selection: additive ? state.selection : [] });
  if (additive) {
    const has = state.selection.includes(id);
    return setState({ selection: has ? state.selection.filter((s) => s !== id) : [...state.selection, id] });
  }
  setState({ selection: [id] });
}

export function selectAll() {
  setState({ selection: state.doc.features.map((f) => f.id) });
}

export function deleteSelection() {
  if (!state.selection.length) return;
  const { doc, removed } = removeFeatures(state.doc, state.selection);
  commit(doc, { selection: [] });
  toast(t('toast.deleted', { n: removed.length }));
}

export function deleteFeature(id: string) {
  const { doc, removed } = removeFeatures(state.doc, [id]);
  commit(doc);
  toast(t('toast.deleted', { n: removed.length }));
}

export function draftContext() {
  return {
    newId,
    rectName: nextName(state.doc, 'rect', t('feature.rect')),
    pushPullName: nextName(state.doc, 'pushpull', t('feature.pushpull')),
    polylineName: nextName(state.doc, 'polyline', t('feature.polyline')),
    circleName: nextName(state.doc, 'circle', t('feature.circle')),
    wallName: nextName(state.doc, 'wall', t('feature.wall')),
    splineName: `${t('feature.spline')} ${state.doc.features.filter((f) => f.type === 'polyline' && f.smooth).length + 1}`,
    polygonName: `${t('feature.polygon')} ${state.doc.features.filter((f) => f.name.startsWith(t('feature.polygon'))).length + 1}`,
    slotName: `${t('feature.slot')} ${state.doc.features.filter((f) => f.name.startsWith(t('feature.slot'))).length + 1}`,
    ellipseName: `${t('feature.ellipse')} ${state.doc.features.filter((f) => f.name.startsWith(t('feature.ellipse'))).length + 1}`,
    constructionName: `${t('shape.construction')} ${state.doc.features.filter((f) => f.type === 'polyline' && f.construction).length + 1}`,
  };
}

/** Preview document while dragging; same function that is used for commit. */
export function previewDoc(s: AppState = state): FormaDocument {
  if (!s.draft) return s.doc;
  return applyDraft(s.doc, s.draft, { newId: () => 'preview', rectName: '', pushPullName: '', polylineName: '', circleName: '' }) ?? s.doc;
}

export function cancelDraft() {
  const k = state.draft?.kind;
  setState({ draft: null, snap: null, ...(k === 'grip' || k === 'cage' || k === 'partMove' ? { hint: null } : {}) });
}

/**
 * Finishes the current interaction. `typed` is optional keyboard input such as "4;3" or "2,5".
 * For polylines, typed input adds a segment of that length and keeps drawing.
 * Returns false if the input was invalid.
 */
export function finishDraft(typed?: string): boolean {
  let draft = state.draft;
  if (!draft) return false;
  const hasTyped = typed !== undefined && typed.trim() !== '';
  if (hasTyped) {
    if (draft.kind === 'rect' || draft.kind === 'grip' || draft.kind === 'partMove') {
      const dims = parseDims(typed!, state.displayUnit);
      if (!dims || (draft.kind === 'rect' && dims.some((d) => d <= 0)) || (draft.kind !== 'rect' && dims.length !== 2)) {
        toast(t('props.invalid'), 'error');
        return false;
      }
      draft = draft.kind === 'rect' ? rectWithTypedSize(draft, dims) : draft.kind === 'partMove' ? { ...draft, delta: [dims[0], 0, dims[1]] } : { ...draft, pos: { x: dims[0], y: dims[1] } };
    } else {
      const v = parseLength(typed!, state.displayUnit);
      if (v === null || (draft.kind !== 'pushpull' && draft.kind !== 'offset' && v <= 0)) {
        toast(t('props.invalid'), 'error');
        return false;
      }
      if (draft.kind === 'polyline') {
        const last = draft.points[draft.points.length - 1];
        addPolylinePoint(pointAtDistance(last, draft.cursor, v));
        return true;
      }
      if (draft.kind === 'circle') draft = { ...draft, edge: pointAtDistance(draft.center, draft.edge, v) };
      else if (draft.kind === 'offset') draft = { ...draft, distance: v };
      else if (draft.kind === 'pushpull') draft = { ...draft, delta: v };
    }
  } else if (draft.kind === 'polyline') {
    draft = { ...draft, cursor: null };
  }
  if ((draft.kind === 'cage' || draft.kind === 'partMove') && Math.hypot(...draft.delta) < 1e-6) {
    cancelDraft();
    return true;
  }
  if (draft.kind === 'grip' && dist(draft.pos, draft.origin) < MIN_SIZE) {
    cancelDraft();
    return true;
  }
  const result = applyDraft(state.doc, draft, draftContext());
  if (!result) {
    if (draft.kind === 'polyline' || draft.kind === 'grip' || draft.kind === 'cage' || draft.kind === 'partMove') {
      cancelDraft();
      return draft.kind === 'polyline';
    }
    toast(t('toast.invalidSize'), 'error');
    return false;
  }
  let added = result.features.length > state.doc.features.length ? result.features[result.features.length - 1] : null;
  // room tool: the drawn area becomes the room inside, walls go around it, plus floor slab and ceiling
  if (added?.type === 'rect' && draft.kind === 'rect' && state.roomMode && !added.face) {
    const { x, y, w, h } = added;
    const n = state.doc.features.filter((f) => f.type === 'wall' && f.name.startsWith(t('feature.room'))).length + 1;
    const wall: Feature = {
      id: added.id.replace(/^rect/, 'wall'),
      type: 'wall',
      name: `${t('feature.room')} ${n}`,
      points: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }],
      closed: true,
      thickness: state.wallDefaults.thickness,
      height: state.wallDefaults.height,
      justify: 'right',
      ...(added.elevation ? { elevation: added.elevation } : {}),
    };
    result.features[result.features.length - 1] = wall;
    added = wall;
  }
  if (added && (isSketch(added) || added.type === 'wall') && state.activeLayer !== DEFAULT_LAYER) {
    added = { ...added, layer: state.activeLayer };
    result.features[result.features.length - 1] = added;
  }
  if (added?.type === 'wall' && added.closed && (state.roomMode || state.roomAuto)) result.features.push(...roomSlabs(state.doc, added));
  const handle = draft.kind === 'grip' || draft.kind === 'cage' || draft.kind === 'partMove';
  // like SolidWorks' click-to-act: after a shape the app is back on Select, so a stray click draws nothing
  // (the line tool keeps going while a line is open; "keep tool" in the settings restores the old way)
  const keepTool: Tool = handle ? 'select' : state.stickyTool ? (draft.kind === 'polyline' ? 'line' : (draft.kind as Tool)) : 'select';
  commit(result, { draft: null, snap: null, tool: keepTool, selection: added ? [added.id] : state.selection, quick: null, ...(handle ? { hint: null } : {}), ...(keepTool === 'select' && !handle ? { roomMode: false, wallMode: false, splineMode: false, hint: null } : {}) });
  // a new closed shape: ask right away how high it should become
  if (added && isSketch(added) && (added.type !== 'polyline' || (added.closed && !added.smooth && !added.construction)) && (draft.kind === 'rect' || draft.kind === 'circle' || draft.kind === 'polyline' || draft.kind === 'offset'))
    openQuick({ kind: 'extrude', sketchId: added.id });
  return true;
}

/** Direction in which the polyline being drawn currently ends (for tangent arcs). */
function polylineEndDir(d: Extract<Draft, { kind: 'polyline' }>) {
  const n = d.points.length;
  if (n < 2) return null;
  return endTangent(d.points[n - 2], d.points[n - 1], d.bulges[n - 2] ?? 0);
}

/** Bulge for a segment from the current end to `q`, depending on line/arc mode. */
export function bulgeTo(d: Extract<Draft, { kind: 'polyline' }>, q: Vec2): number {
  if (state.segmentMode !== 'arc') return 0;
  return tangentBulge(polylineEndDir(d), d.points[d.points.length - 1], q);
}

/** Mouse move with the line tool. */
export function setPolylineCursor(p: Vec2) {
  const d = state.draft;
  if (d?.kind !== 'polyline') return;
  setState({ draft: { ...d, cursor: p, cursorBulge: bulgeTo(d, p) } });
}

/** Tab: switch the next segment between straight line and tangent arc. */
export function toggleSegmentMode() {
  const segmentMode: SegmentMode = state.segmentMode === 'line' ? 'arc' : 'line';
  setState({ segmentMode });
  const d = state.draft;
  if (d?.kind === 'polyline' && d.cursor) setState({ draft: { ...d, cursorBulge: bulgeTo(d, d.cursor) } });
}

/** Click with the line tool: start, add a point, close on the start point, or finish on a double click. */
export function addPolylinePoint(p: Vec2, elevation = 0, face?: SketchFace) {
  const d = state.draft;
  if (!d || d.kind !== 'polyline') {
    const wall = state.wallMode && !face;
    setState({
      draft: { kind: 'polyline', points: [p], bulges: [], cursor: p, cursorBulge: 0, ...(face ? { face } : elevation ? { elevation } : {}), ...(wall ? { wall: { ...state.wallDefaults } } : {}), ...(state.splineMode ? { smooth: true } : {}), ...(state.construction && !wall && !state.splineMode ? { construction: true } : {}) },
      hint: wall ? 'hint.wall.next' : 'hint.line.next',
    });
    return;
  }
  const last = d.points[d.points.length - 1];
  if (d.points.length >= 3 && dist(p, d.points[0]) < MIN_SIZE) {
    setState({ draft: { ...d, closed: true, cursor: null, cursorBulge: bulgeTo(d, p) } });
    finishDraft();
    return;
  }
  if (dist(p, last) < MIN_SIZE) {
    // same point twice = double click → finish open polyline
    if (d.points.length >= 2) finishDraft();
    return;
  }
  setState({ draft: { ...d, points: [...d.points, p], bulges: [...d.bulges, bulgeTo(d, p)], cursor: p, cursorBulge: 0 } });
}

/** Start dragging a handle of a sketch (select tool). */
export function startGrip(featureId: string, index: number, origin: Vec2) {
  setState({ draft: { kind: 'grip', featureId, index, pos: origin, origin }, hint: 'hint.grip' });
}

/** Start dragging a control-cage point of a SubD body (select tool). */
export function startCage(featureId: string, vertex: number) {
  const f = state.doc.features.find((x) => x.id === featureId);
  if (f?.type !== 'pushpull' || !f.subd) return;
  const start = f.subd.moves?.[vertex] ?? [0, 0, 0];
  setState({ draft: { kind: 'cage', featureId, vertex, start: [...start], delta: [0, 0, 0] }, hint: 'hint.cage' });
}

/** Start dragging an assembly part (or one of its copies) with the mouse (select tool). */
export function startPartMove(partId: string, copy: number): boolean {
  const part = (state.doc.parts ?? []).find((p) => p.id === partId);
  if (!part) return false;
  if (part.fixed || part.joint) {
    toast(t('toast.partFixed', { name: part.name }));
    return false;
  }
  const start = copy < 0 ? (part.move ?? [0, 0, 0]) : part.copies?.[copy]?.move;
  if (!start) return false;
  setState({ draft: { kind: 'partMove', partId, copy, start: [...start], delta: [0, 0, 0] }, hint: 'hint.partMove' });
  return true;
}

/** Fixes or frees the parts of the selected bodies ("Fixieren" / "Lösen" in SolidWorks). */
export function toggleFixed(): boolean {
  const ids = new Set(state.selection.map((id) => partOfInstance(state.doc, id)?.part.id).filter((x): x is string => !!x));
  if (!ids.size) {
    toast(t('toast.pickPart'));
    return false;
  }
  const parts = state.doc.parts ?? [];
  const fix = parts.some((p) => ids.has(p.id) && !p.fixed);
  commit({ ...state.doc, parts: parts.map((p) => (ids.has(p.id) ? { ...p, fixed: fix || undefined } : p)) });
  toast(t(fix ? 'toast.fixed' : 'toast.freed'));
  return true;
}

export function movePart(delta: [number, number, number]) {
  const d = state.draft;
  if (d?.kind === 'partMove') setState({ draft: { ...d, delta } });
}

/** The part (and copy, -1 = the part itself) a body or instance id (`<body>~<n>`) belongs to. */
export function partOfInstance(doc: FormaDocument, id: string): { part: Part; copy: number } | null {
  const m = /^(.*)~(\d+)$/.exec(id);
  const body = m ? m[1] : id;
  const part = (doc.parts ?? []).find((p) => p.bodies.includes(body));
  if (!part) return null;
  const copy = m ? Number(m[2]) - 1 : -1;
  if (copy >= 0 && !part.copies?.[copy]) return null;
  return { part, copy };
}

export function moveCage(delta: [number, number, number]) {
  const d = state.draft;
  if (d?.kind === 'cage') setState({ draft: { ...d, delta } });
}

/** Puts every cage point of a SubD body back where the outline and height put it. */
export function resetCage(featureId: string) {
  const f = state.doc.features.find((x) => x.id === featureId);
  if (f?.type !== 'pushpull' || !f.subd?.moves) return;
  editFeature(featureId, { subd: { ...f.subd, moves: undefined } });
}

export function moveGripTo(pos: Vec2) {
  const d = state.draft;
  if (d?.kind === 'grip') setState({ draft: { ...d, pos } });
}

/** Runs a command from the quick menu (registered by the app layer to avoid a cyclic import). */
let commandRunner: (id: string) => void = () => undefined;
export function setCommandRunner(fn: (id: string) => void) {
  commandRunner = fn;
}
export function runContextItem(id: string) {
  setState({ contextMenu: null });
  commandRunner(id);
}

export function openContextMenu(x: number, y: number, plane?: 'top' | 'front' | 'right') {
  setState({ contextMenu: plane ? { x, y, plane } : { x, y } });
}

/** Escape: keep what was drawn with the line tool, cancel everything else. */
export function escapeDraft() {
  const d = state.draft;
  if (d?.kind === 'polyline' && d.points.length >= 2) finishDraft();
  else cancelDraft();
}

/** Edit a parameter from the properties panel or the timeline. */
export function editFeature(id: string, patch: Partial<Feature>) {
  const doc: FormaDocument = {
    ...state.doc,
    features: state.doc.features.map((f) => {
      if (f.id !== id) return f;
      const next = { ...f, ...patch } as Feature;
      // a typed number replaces a formula on the same field
      if ('params' in next && next.params && !('params' in patch)) {
        const params = { ...next.params };
        for (const k of Object.keys(patch)) delete params[k];
        (next as { params?: unknown }).params = Object.keys(params).length ? params : undefined;
      }
      return next;
    }),
  };
  commit(doc, { editedParameter: true });
}

/**
 * Mirrors the selected sketches about the selected straight line (2 points, e.g. a construction line).
 * The copies are new sketches; one undo step.
 */
export function mirrorSelectedSketches(): boolean {
  const sel = state.selection.map((id) => findFeature(state.doc, id)).filter(isSketch);
  const axisF = [...sel].reverse().find((f) => axisOf(f));
  const axis = axisOf(axisF);
  const items = sel.filter((f) => f !== axisF);
  if (!axis || !items.length) {
    toast(t('mirrorSketch.need'), 'error');
    return false;
  }
  let doc = state.doc;
  const added: string[] = [];
  for (const f of items) {
    const m = mirrorSketch(f, axis[0], axis[1]);
    const label = m.type === 'circle' ? t('feature.circle') : m.type === 'rect' ? t('feature.rect') : f.name.replace(/\s+\d+$/, '');
    const nf = { ...m, id: newId(m.type), name: `${label} ${t('mirrorSketch.suffix')}` } as Feature;
    doc = { ...doc, features: [...doc.features, nf] };
    added.push(nf.id);
  }
  commit(doc, { selection: added });
  toast(t('mirrorSketch.done', { n: added.length }));
  return true;
}

/**
 * „Elemente übernehmen“: the outline of the selected flat horizontal face (outer edge and holes) or the
 * selected edges become new sketches at their height. One undo step.
 */
export function convertEntities(): boolean {
  const faces = state.subSel.filter((e) => e.kind === 'face' && e.tris?.length);
  const edges = state.subSel.filter((e) => e.kind === 'edge' && e.pts && e.pts.length >= 6);
  const made: Feature[] = [];
  const base = t('convert.name');
  let n = state.doc.features.filter((f) => f.name.startsWith(base + ' ')).length;
  const add = (points: Vec2[], closed: boolean, y: number) => {
    n++;
    made.push({ id: newId('poly'), type: 'polyline', name: `${base} ${n}`, points, closed, ...(Math.abs(y) > 1e-9 ? { elevation: y } : {}) } as Feature);
  };
  for (const f of faces) {
    const r = faceLoops(f.tris!);
    if (!r) continue;
    for (const loop of r.loops) add(loop, true, r.y);
  }
  for (const e of edges) {
    const p = e.pts!;
    const ys = p.filter((_, i) => i % 3 === 1);
    if (Math.max(...ys) - Math.min(...ys) > 1e-6) continue; // only edges lying flat
    const pts: Vec2[] = [];
    for (let i = 0; i + 2 < p.length; i += 3) pts.push({ x: p[i], y: p[i + 2] });
    const closed = !!e.closed && pts.length > 2;
    if (closed && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < 1e-9) pts.pop();
    add(pts, closed, ys[0]);
  }
  if (!made.length) {
    toast(t('convert.need'), 'error');
    return false;
  }
  commit({ ...state.doc, features: [...state.doc.features, ...made] }, { selection: made.map((f) => f.id), subSel: [] });
  toast(t('convert.done', { n: made.length }));
  return true;
}

/** Replaces the model with an empty part (one undo step brings the old one back). Keeps the units. */
export function newProject() {
  const fresh = emptyDocument(t('app.untitled'));
  commit({ ...fresh, units: state.doc.units }, { selection: [], subSel: [], draft: null, fitRequest: state.fitRequest + 1 });
}

export function loadDocumentText(text: string, fileName: string): boolean {
  try {
    const doc = deserialize(text);
    commit(doc, { selection: [], draft: null, fitRequest: state.fitRequest + 1 });
    toast(t('toast.opened', { name: fileName }));
    return true;
  } catch (e) {
    toast(t((e as Error).message), 'error');
    return false;
  }
}

export function restoreAutosave() {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if (!raw) return;
    const doc = deserialize(raw);
    if (!doc.features.length) return;
    setState({ doc, fitRequest: state.fitRequest + 1 });
    toast(t('toast.recovered'));
  } catch {
    /* ignore broken autosave */
  }
}

export function toggleDepthShade() {
  const depthShade = state.depthShade === 'off' ? 'on' : 'off';
  try {
    localStorage.setItem('forma.depthShade', depthShade);
  } catch {
    /* private mode */
  }
  setState({ depthShade });
  toast(t(`toast.depthShade.${depthShade}`));
}

/** Surroundings on or off. `shown`: what the user sees right now (automatic depends on the graphics card). */
export function setStage(on: boolean) {
  saveKey('forma.stage', on ? 'on' : 'off');
  setState({ stage: on ? 'on' : 'off' });
  toast(t(on ? 'toast.stage.on' : 'toast.stage.off'));
}

export function setTheme(theme: Theme) {
  localStorage.setItem('forma.theme', theme);
  setState({ theme });
}

export function setLang(lang: Lang) {
  localStorage.setItem('forma.lang', lang);
  setState({ lang });
}

export function cycleUnit() {
  const order: LengthUnit[] = ['m', 'cm', 'mm'];
  const unit = order[(order.indexOf(state.displayUnit) + 1) % order.length];
  try {
    localStorage.setItem(`forma.unit.${state.workspace}`, unit);
  } catch {
    /* private mode */
  }
  setState({ displayUnit: unit });
}

export function setTutorialStep(step: number | null, id?: string) {
  if (step === null) localStorage.setItem('forma.tutorialDone', '1');
  setState({ tutorialStep: step, tutorialId: id ?? state.tutorialId, editedParameter: step === null ? state.editedParameter : false, helpOpen: step === null ? state.helpOpen : false });
}

/** Typed value on a dimension label in the viewport. */
/** Smart Dimension: puts a dimension on a sketch (one undo step); `text` = typed value that drives the sketch. */
export function addSketchDimension(sketchId: string, dim: SketchDim, text?: string): boolean {
  let doc = withSketchDim(state.doc, sketchId, dim);
  if (!doc) return false;
  if (text && text.trim()) {
    const f = dimSketch(doc, sketchId);
    const sh = f && dimShape(f, dim);
    const v = parseLength(text, state.displayUnit);
    const next = sh && v !== null ? applyDimension(doc, sketchId, sh.ref, v) : null;
    if (!next) {
      toast(t('props.invalid'), 'error');
      return false;
    }
    doc = next;
  }
  commit(doc, { editedParameter: true });
  return true;
}

/** Removes a placed dimension (the sketch keeps its size). */
export function removeSketchDimension(sketchId: string, index: number) {
  const f = dimSketch(state.doc, sketchId);
  if (!f?.dims?.[index]) return;
  commit(updateFeature(state.doc, sketchId, { dims: f.dims.filter((_, i) => i !== index) } as never));
}

export function editDimension(featureId: string, ref: DimRef, text: string): boolean {
  const v = parseLength(text, state.displayUnit);
  const doc = v === null ? null : applyDimension(state.doc, featureId, ref, v);
  if (!doc) {
    toast(t('props.invalid'), 'error');
    return false;
  }
  commit(doc, { editedParameter: true });
  return true;
}

/** The push/pull id of the visible body a feature belongs to (sketch, push/pull, fillet, boolean). */
export function bodyIdOf(doc: FormaDocument, id: string): string | undefined {
  const f = doc.features.find((x) => x.id === id);
  if (!f) return undefined;
  if (f.type === 'fillet' || f.type === 'boolean' || f.type === 'shell' || f.type === 'pattern' || f.type === 'hole' || f.type === 'opening' || f.type === 'dome' || f.type === 'split' || f.type === 'mold' || f.type === 'moveface') return bodyIdOf(doc, f.target);
  if (f.type !== 'pushpull' && f.type !== 'wall' && f.type !== 'slab' && f.type !== 'roof' && f.type !== 'dormer' && f.type !== 'stair' && f.type !== 'revolve' && f.type !== 'loft' && f.type !== 'sweep') {
    const rv = doc.features.find((x) => (x.type === 'revolve' || x.type === 'loft' || x.type === 'sweep') && (x.target === f.id || (x.type === 'loft' && x.tool === f.id) || (x.type === 'sweep' && x.path === f.id)));
    if (rv) return bodyIdOf(doc, rv.id);
    const pp = doc.features.find((x) => x.type === 'pushpull' && x.target === f.id);
    return pp ? bodyIdOf(doc, pp.id) : undefined;
  }
  const solids = rebuild(doc).solids;
  const live = solids.find((s) => s.id === f.id || s.booleans.some((b) => b.tool.id === f.id));
  return live?.id;
}

/** Rounds or chamfers the edges of the selected body. One undo step. */
export function addFillet(mode: 'round' | 'chamfer' = 'round'): boolean {
  const id = state.selection[0];
  const target = id ? bodyIdOf(state.doc, id) : undefined;
  if (!target) {
    toast(t('toast.fillet.noBody'), 'error');
    return false;
  }
  const label = t(mode === 'round' ? 'feature.fillet' : 'feature.chamfer');
  // starts with picking: click edges or corners in the model, the pop-up asks for the size
  const f: Feature = { id: newId('fillet'), type: 'fillet', name: nextName(state.doc, 'fillet', label), target, radius: sizeFor(target, 0.1, 0.1), edges: 'picked', points: [], mode };
  commit({ ...state.doc, features: [...state.doc.features, f] }, { selection: [f.id], tool: 'select', edgePick: f.id, hint: 'hint.pickEdges' });
  openQuick({ kind: 'fillet', featureId: f.id });
  return true;
}

/** Combines the selected bodies: the first one keeps living, the others are merged/removed/intersected. */
export function combineBodies(op: 'union' | 'subtract' | 'intersect'): boolean {
  const ids = [...new Set(state.selection.map((id) => bodyIdOf(state.doc, id)).filter((x): x is string => !!x))];
  if (ids.length < 2) {
    toast(t('toast.boolean.needTwo'), 'error');
    return false;
  }
  const [target, ...tools] = ids;
  const label = t(`feature.boolean.${op}`);
  let doc = state.doc;
  let last = '';
  for (const tool of tools) {
    const f: Feature = { id: newId('bool'), type: 'boolean', name: nextName(doc, 'boolean', label), op, target, tool };
    doc = { ...doc, features: [...doc.features, f] };
    last = f.id;
  }
  commit(doc, { selection: [last], tool: 'select' });
  return true;
}

// ---------- variables & formulas ----------

/** Sets a length field from text. Text that uses variables stays linked to them. Returns false if it can't be parsed. */
export function editParam(featureId: string, key: string, text: string): boolean {
  const { values } = evalVariables(state.doc);
  const v = parseLength(text, state.displayUnit, values);
  if (v === null || !Number.isFinite(v)) return false;
  const f = state.doc.features.find((x) => x.id === featureId);
  if (!f) return false;
  const params = { ...('params' in f ? f.params : undefined) };
  if (usesVariables(text, values)) params[key] = { expr: text.trim().replace(/^=/, ''), unit: state.displayUnit };
  else delete params[key];
  const next = { ...f, [key]: v, params: Object.keys(params).length ? params : undefined } as Feature;
  commit({ ...state.doc, features: state.doc.features.map((x) => (x.id === featureId ? next : x)) }, { editedParameter: true });
  return true;
}

export function addVariable() {
  const vars = state.doc.variables ?? [];
  const taken = new Set(vars.map((v) => v.name.toLowerCase()));
  let n = vars.length + 1;
  while (taken.has(`v${n}`)) n++;
  const v: Variable = { id: newId('var'), name: `v${n}`, expr: '1', unit: state.displayUnit };
  commit({ ...state.doc, variables: [...vars, v] });
  return v.id;
}

export function updateVariable(id: string, patch: Partial<Pick<Variable, 'name' | 'expr'>>) {
  const variables = (state.doc.variables ?? []).map((v) => (v.id === id ? { ...v, ...patch, unit: patch.expr !== undefined ? state.displayUnit : v.unit } : v));
  let doc: FormaDocument = { ...state.doc, variables };
  const old = state.doc.variables?.find((v) => v.id === id);
  if (old && patch.name && patch.name !== old.name) doc = renameInFormulas(doc, old.name, patch.name);
  commit(applyParams(doc));
}

export function removeVariable(id: string) {
  commit({ ...state.doc, variables: (state.doc.variables ?? []).filter((v) => v.id !== id) });
}

function renameInFormulas(doc: FormaDocument, from: string, to: string): FormaDocument {
  const re = new RegExp(`(^|[^a-z0-9äöüß_])${from.toLowerCase().replace(/[^a-z0-9äöüß_]/g, '')}(?![a-z0-9äöüß_])`, 'gi');
  const fix = (e: string) => e.replace(re, (_m, pre: string) => pre + to);
  return {
    ...doc,
    variables: doc.variables?.map((v) => ({ ...v, expr: fix(v.expr) })),
    features: doc.features.map((f) => {
      if (!('params' in f) || !f.params) return f;
      const params = Object.fromEntries(Object.entries(f.params).map(([k, p]) => [k, { ...p, expr: fix(p.expr) }]));
      return { ...f, params } as Feature;
    }),
  };
}

/**
 * A starting size in proportion to a body (its smallest dimension × share), on a round value:
 * a fillet on a 40 mm part starts at 2 mm, on a 4 m block at 20 cm.
 */
function sizeFor(bodyId: string, share: number, fallback: number): number {
  const solid = rebuild(state.doc).solids.find((x) => x.id === bodyId);
  if (!solid || solid.outline.length < 2) return fallback;
  const xs = solid.outline.map((q) => q.x);
  const ys = solid.outline.map((q) => q.y);
  const dims = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), Math.abs(solid.y1 - solid.y0)].filter((d) => d > 1e-6);
  if (!dims.length) return fallback;
  return niceRound(Math.min(...dims) * share) || fallback;
}

function selectedBody(): string | undefined {
  const id = state.selection[0];
  const target = id ? bodyIdOf(state.doc, id) : undefined;
  if (!target) toast(t('toast.fillet.noBody'), 'error');
  return target;
}

/** Hollows out the selected body (top face open). */
export function addShell(): boolean {
  const target = selectedBody();
  if (!target) return false;
  const f: Feature = { id: newId('shell'), type: 'shell', name: nextName(state.doc, 'shell', t('feature.shell')), target, thickness: sizeFor(target, 0.1, 0.1) };
  commit({ ...state.doc, features: [...state.doc.features, f] }, { selection: [f.id], tool: 'select' });
  openQuick({ kind: 'shell', featureId: f.id });
  return true;
}

/**
 * Splits the selected body with a plane. With a picked flat face that faces along an axis, the plane lies in that
 * face; otherwise it runs horizontally through the middle of the body. Both parts stay, the upper one moved apart a little.
 */
export function addSplit(): boolean {
  const face = state.subSel.length === 1 && state.subSel[0].kind === 'face' ? state.subSel[0] : undefined;
  const target = face ? bodyIdOf(state.doc, face.body) ?? face.body : selectedBody();
  if (!target) return false;
  const solid = rebuild(state.doc).solids.find((s) => s.id === target);
  const round = (v: number) => Math.round(v * 1e4) / 1e4;
  let axis: 'x' | 'y' | 'z' = 'y';
  let offset = solid ? round((solid.y0 + solid.y1) / 2) : 0;
  const n = face?.normal;
  const c = face?.center;
  if (n && c) {
    const k = [0, 1, 2].find((i) => Math.abs(n[i]) > 0.999);
    if (k === undefined) {
      toast(t('toast.split.slanted'), 'error');
      return false;
    }
    axis = (['x', 'y', 'z'] as const)[k];
    offset = round(c[k]);
  }
  const height = solid ? solid.y1 - solid.y0 : 0.1;
  const f: Feature = {
    id: newId('split'),
    type: 'split',
    name: nextName(state.doc, 'split', t('feature.split')),
    target,
    axis,
    offset,
    keep: 'both',
    gap: face ? 0 : niceRound(height * 0.25),
  };
  commit({ ...state.doc, features: [...state.doc.features, f] }, { selection: [f.id], tool: 'select' });
  return true;
}

/**
 * Mould for the selected body: block 10 % of its size around it (at least 5 mm), parted at the open rim
 * (top of a hollowed body, else its bottom), 0,5 % shrinkage, opened so the halves and the part show.
 */
export function addMold(): boolean {
  const target = selectedBody();
  if (!target) return false;
  const solid = rebuild(state.doc).solids.find((s) => s.id === target);
  if (!solid) return false;
  if (state.doc.features.some((f) => f.type === 'mold' && f.target === target)) {
    toast(t('toast.mold.exists'), 'error');
    return false;
  }
  const xs = solid.outline.map((p) => p.x);
  const zs = solid.outline.map((p) => p.y);
  const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs), solid.y1 - solid.y0);
  const margin = Math.max(0.005, niceRound(size * 0.1));
  const f: Feature = {
    id: newId('mold'),
    type: 'mold',
    name: nextName(state.doc, 'mold', t('feature.mold')),
    target,
    // a hollowed body is open at the top: part there, so the inner pin goes with the cavity
    parting: Math.round((state.doc.features.some((x) => x.type === 'shell' && bodyIdOf(state.doc, x.target) === target) ? solid.y1 : solid.y0) * 1e4) / 1e4,
    margin,
    shrink: 0.005,
    gap: niceRound((solid.y1 - solid.y0 + 2 * margin) * 0.8),
  };
  commit({ ...state.doc, features: [...state.doc.features, f] }, { selection: [f.id], tool: 'select' });
  return true;
}

/** Moves the picked flat face along its normal (outwards first); the amount is edited in Properties. */
export function moveFacePicked(): boolean {
  const face = state.subSel.length === 1 && state.subSel[0].kind === 'face' ? state.subSel[0] : undefined;
  const n = face?.normal;
  const tris = face?.tris;
  if (!face || !n || !tris || tris.length < 9) {
    toast(t('toast.moveface.pick'), 'error');
    return false;
  }
  const target = bodyIdOf(state.doc, face.body) ?? face.body;
  // a point surely on the face: centre of its largest triangle
  let best = 0;
  let point = { x: tris[0], y: tris[1], z: tris[2] };
  for (let i = 0; i + 8 < tris.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = tris.slice(i, i + 9);
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    if (area > best) {
      best = area;
      point = { x: (ax + bx + cx) / 3, y: (ay + by + cy) / 3, z: (az + bz + cz) / 3 };
    }
  }
  const f: Feature = {
    id: newId('moveface'),
    type: 'moveface',
    name: nextName(state.doc, 'moveface', t('feature.moveface')),
    target,
    point,
    normal: { x: n[0], y: n[1], z: n[2] },
    distance: sizeFor(target, 0.2, 0.01),
  };
  commit({ ...state.doc, features: [...state.doc.features, f] }, { selection: [f.id], tool: 'select' });
  return true;
}

/** Dome on the top face of the selected body (pushed/pulled from a plan sketch). */
export function addDome(): boolean {
  const target = selectedBody();
  const pp = target ? state.doc.features.find((x) => x.id === target) : undefined;
  if (pp?.type !== 'pushpull') {
    toast(t('dome.needBody'), 'error');
    return false;
  }
  const solid = rebuild(state.doc).solids.find((s) => s.id === target);
  const xs = solid?.outline.map((p) => p.x) ?? [0, 1];
  const ys = solid?.outline.map((p) => p.y) ?? [0, 1];
  const span = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const f: Feature = { id: newId('dome'), type: 'dome', name: nextName(state.doc, 'dome', t('feature.dome')), target: pp.id, height: Math.round(span * 0.25 * 1e4) / 1e4 || 0.01 };
  commit({ ...state.doc, features: [...state.doc.features, f] }, { selection: [f.id], tool: 'select' });
  return true;
}

/** Rib from the selected open line on a side face or main plane. */
export function addRib(): boolean {
  const sk = state.doc.features.find((x) => state.selection.includes(x.id) && x.type === 'polyline');
  if (sk?.type !== 'polyline' || sk.closed || !sk.face || sk.face.tilt) {
    toast(t('rib.needLine'), 'error');
    return false;
  }
  const f: Feature = { id: newId('rib'), type: 'rib', name: nextName(state.doc, 'rib', t('feature.rib')), target: sk.id, thickness: state.workspace === 'model' ? 0.003 : 0.1 };
  commit({ ...state.doc, features: [...state.doc.features, f] }, { selection: [f.id], tool: 'select' });
  return true;
}

/** Linear/circular pattern or mirror of the selected body, with defaults that place copies next to it. */
export function addPattern(kind: 'linear' | 'circular' | 'mirror'): boolean {
  const target = selectedBody();
  if (!target) return false;
  const solid = rebuild(state.doc).solids.find((s) => s.id === target);
  const xs = solid?.outline.map((p) => p.x) ?? [0];
  const ys = solid?.outline.map((p) => p.y) ?? [0];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const w = x1 - x0;
  const round = (v: number) => Math.round(v * 1000) / 1000;
  const f: Feature = {
    id: newId('pattern'),
    type: 'pattern',
    name: nextName(state.doc, 'pattern', t(`feature.pattern.${kind}`)),
    target,
    kind,
    count: kind === 'circular' ? 6 : 3,
    dx: round(w * 1.5),
    dy: 0,
    cx: round(kind === 'circular' ? x1 + w : x1),
    cy: round(kind === 'circular' ? (y0 + y1) / 2 : y1),
    angle: 360,
    axis: 'y',
  };
  commit({ ...state.doc, features: [...state.doc.features, f] }, { selection: [f.id], tool: 'select' });
  return true;
}

/**
 * Pattern along a line: select the body and a drawn line (Shift). points: a copy on every point of the line;
 * curve: copies spread evenly along it.
 */
export function addPathPattern(kind: 'points' | 'curve'): boolean {
  const ids = state.selection;
  const pathId = ids.find((id) => {
    const f = findFeature(state.doc, id);
    return f?.type === 'polyline' && !pushPullFor(state.doc, id);
  });
  const target = ids.map((id) => (id === pathId ? undefined : bodyIdOf(state.doc, id))).find(Boolean);
  if (!target || !pathId) {
    toast(t('toast.pattern.path'), 'error');
    return false;
  }
  const f: Feature = {
    id: newId('pattern'),
    type: 'pattern',
    name: nextName(state.doc, 'pattern', t(`feature.pattern.${kind}`)),
    target,
    kind,
    path: pathId,
    count: kind === 'curve' ? 5 : 2,
    dx: 0,
    dy: 0,
    cx: 0,
    cy: 0,
    angle: 360,
    axis: 'y',
  };
  commit({ ...state.doc, features: [...state.doc.features, f] }, { selection: [f.id], tool: 'select' });
  return true;
}

/** Rounds the corners of the selected rectangle or polyline (a tenth of its smaller side, then edit in Properties). */
export function roundSketchCorners(): boolean {
  const f = state.doc.features.find((x) => state.selection.includes(x.id));
  const sk = !f ? undefined : f.type === 'pushpull' ? state.doc.features.find((x) => x.id === f.target) : f;
  if (!sk || (sk.type !== 'rect' && sk.type !== 'polyline')) {
    toast(t('toast.corner.noSketch'), 'error');
    return false;
  }
  const xs = outlineOf(sk).points.map((q) => q.x);
  const ys = outlineOf(sk).points.map((q) => q.y);
  const side = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  editFeature(sk.id, { cornerRadius: sk.cornerRadius || niceRound(side * 0.1) || 0.1 });
  setState({ selection: [sk.id] });
  return true;
}

/** Adds the sketches of a DXF file to the model (one undo step). */
export function importDxfText(text: string, fileName: string): boolean {
  let items: ImportedSketch[];
  try {
    items = importDxf(text);
  } catch {
    toast(t('error.dxf'), 'error');
    return false;
  }
  if (!items.length) {
    toast(t('toast.dxf.empty', { name: fileName }), 'error');
    return false;
  }
  let doc = state.doc;
  const ids: string[] = [];
  for (const it of items) {
    const label = t(it.type === 'circle' ? 'feature.circle' : 'feature.polyline');
    const f = { ...it, id: newId(it.type === 'circle' ? 'circle' : 'poly'), name: nextName(doc, it.type, label), ...(state.activeLayer !== DEFAULT_LAYER ? { layer: state.activeLayer } : {}) } as Feature;
    doc = { ...doc, features: [...doc.features, f] };
    ids.push(f.id);
  }
  commit(doc, { selection: ids, tool: 'select' });
  toast(t('toast.dxf.imported', { n: items.length, name: fileName }));
  return true;
}

// ---------- layers ----------

export function addLayer(): string {
  const layers = layersOf(state.doc);
  const l: Layer = { id: newId('layer'), name: t('layers.newName', { n: layers.length }), visible: true, locked: false };
  commit({ ...state.doc, layers: [...layers, l] }, { activeLayer: l.id });
  return l.id;
}

export function updateLayer(id: string, patch: Partial<Omit<Layer, 'id'>>) {
  const layers = layersOf(state.doc).map((l) => (l.id === id ? { ...l, ...patch } : l));
  // hidden or locked layers cannot keep selected objects
  const { hidden, locked } = layerStateOf({ ...state.doc, layers });
  commit({ ...state.doc, layers }, { selection: state.selection.filter((s) => !hidden.has(s) && !locked.has(s)) });
}

export function removeLayer(id: string) {
  if (id === DEFAULT_LAYER) return;
  const features = state.doc.features.map((f) => (isSketch(f) && f.layer === id ? ({ ...f, layer: undefined } as Feature) : f));
  commit({ ...state.doc, features, layers: layersOf(state.doc).filter((l) => l.id !== id) }, { activeLayer: state.activeLayer === id ? DEFAULT_LAYER : state.activeLayer });
}

export function setActiveLayer(id: string) {
  setState({ activeLayer: id });
}

/** Moves the selected sketches (and through them their bodies) to a layer. */
export function moveSelectionToLayer(id: string) {
  const ids = new Set<string>();
  for (const sid of state.selection) {
    const f = state.doc.features.find((x) => x.id === sid);
    if (!f) continue;
    if (isSketch(f)) ids.add(f.id);
    else if (f.type === 'pushpull') ids.add(f.target);
  }
  const features = state.doc.features.map((f) => (ids.has(f.id) && isSketch(f) ? ({ ...f, layer: id === DEFAULT_LAYER ? undefined : id } as Feature) : f));
  commit({ ...state.doc, features });
}

// ---------- architecture ----------

/** Places a door or window in a wall at the plan point nearest to `p` (centered there, clamped to the segment). */
export function addOpening(wallId: string, kind: 'door' | 'window', p: Vec2): boolean {
  const w = state.doc.features.find((f) => f.id === wallId);
  if (!w || w.type !== 'wall') return false;
  const near = nearestSegment(w, p);
  const width = kind === 'door' ? 1.01 : 1.26;
  const height = kind === 'door' ? Math.min(2.135, w.height) : Math.min(1.385, w.height - 0.9);
  const sill = kind === 'door' ? 0 : Math.min(0.9, Math.max(0, w.height - height));
  if (!near || near.length < width || height <= 0) {
    toast(t('toast.opening.noRoom'), 'error');
    return false;
  }
  const offset = Math.round(Math.max(width / 2, Math.min(near.length - width / 2, near.offset)) * 100) / 100;
  const f: Feature = {
    id: newId(kind),
    type: 'opening',
    name: `${t(kind === 'door' ? 'feature.door' : 'feature.window')} ${state.doc.features.filter((x) => x.type === 'opening' && x.kind === kind).length + 1}`,
    target: wallId,
    kind,
    segment: near.segment,
    offset,
    width,
    height,
    sill,
  };
  commit({ ...state.doc, features: [...state.doc.features, f] }, { selection: [f.id] });
  return true;
}

/** Remembers wall thickness/height edits as defaults for the next wall. */
export function editWall(id: string, key: 'thickness' | 'height', text: string): boolean {
  const ok = editParam(id, key, text);
  const w = state.doc.features.find((f) => f.id === id);
  if (ok && w?.type === 'wall') setState({ wallDefaults: { ...state.wallDefaults, [key]: w[key] } });
  return ok;
}

// ---------- storeys ----------

/** Base elevation for new drawings (active storey). */
export function activeElevation(s: AppState = state): number {
  const list = storeysOf(s.doc);
  return (list.find((x) => x.id === s.activeStorey) ?? list[0]).elevation;
}

export function addStorey(): string {
  const list = storeysOf(state.doc).map(({ elevation: _e, ...rest }) => rest as Storey);
  const top = list[list.length - 1];
  const st: Storey = { id: newId('storey'), name: t('storey.newName', { n: list.length }), height: top.height };
  commit({ ...state.doc, storeys: [...list, st] }, { activeStorey: st.id });
  return st.id;
}

/** Changes name or height. A new height moves everything in the storeys above by the difference. */
export function updateStorey(id: string, patch: Partial<Pick<Storey, 'name' | 'height'>>) {
  const before = storeysOf(state.doc);
  const idx = before.findIndex((x) => x.id === id);
  if (idx < 0) return;
  const storeys = before.map(({ elevation: _e, ...rest }) => (rest.id === id ? { ...rest, ...patch } : rest) as Storey);
  let features = state.doc.features;
  const delta = patch.height !== undefined ? patch.height - before[idx].height : 0;
  if (Math.abs(delta) > 1e-9 && idx < before.length - 1) {
    const from = before[idx + 1].elevation - 1e-6;
    features = features.map((f) => {
      if ((isSketch(f) || f.type === 'wall') && (f.elevation ?? 0) >= from) return { ...f, elevation: (f.elevation ?? 0) + delta } as Feature;
      return f;
    });
  }
  commit({ ...state.doc, storeys, features });
}

export function removeStorey(id: string) {
  const list = storeysOf(state.doc);
  if (list.length < 2) return;
  const storeys = list.filter((x) => x.id !== id).map(({ elevation: _e, ...rest }) => rest as Storey);
  commit({ ...state.doc, storeys }, { activeStorey: state.activeStorey === id ? storeys[0].id : state.activeStorey });
}

export function setActiveStorey(id: string) {
  setState({ activeStorey: id, draft: null });
}

/** Concrete slabs that come with a new room: a floor slab on the ground storey, a ceiling on every storey. */
export function roomSlabs(doc: FormaDocument, wall: Extract<Feature, { type: 'wall' }>): Feature[] {
  const count = (kind: 'floor' | 'ceiling') => doc.features.filter((f) => f.type === 'slab' && f.kind === kind).length + 1;
  const out: Feature[] = [];
  if (Math.abs(wall.elevation ?? 0) < 1e-6)
    out.push({ id: newId('slab'), type: 'slab', name: `${t('feature.slab.floor')} ${count('floor')}`, target: wall.id, kind: 'floor', thickness: 0.25, material: 'concrete' });
  out.push({ id: newId('slab'), type: 'slab', name: `${t('feature.slab.ceiling')} ${count('ceiling')}`, target: wall.id, kind: 'ceiling', thickness: 0.2, material: 'concrete' });
  return out;
}

export const PLAN_LAYER = 'plan';

/** Pitched roof over the largest closed wall, ridge along its longer side; null without a closed wall. */
export function planRoof(walls: Feature[]): Feature | null {
  const closed = walls.filter((w): w is Extract<Feature, { type: 'wall' }> => w.type === 'wall' && w.closed && w.points.length >= 3);
  if (!closed.length) return null;
  const area = (w: (typeof closed)[number]) => Math.abs(w.points.reduce((a, p, i) => { const q = w.points[(i + 1) % w.points.length]; return a + p.x * q.y - q.x * p.y; }, 0)) / 2;
  const main = closed.reduce((a, b) => (area(b) > area(a) ? b : a));
  const xs = main.points.map((p) => p.x);
  const ys = main.points.map((p) => p.y);
  const ridge = Math.max(...xs) - Math.min(...xs) >= Math.max(...ys) - Math.min(...ys) ? 'x' : 'y';
  return { id: newId('roof'), type: 'roof', name: `${t('feature.roof')} 1`, target: main.id, kind: 'gable', pitch: 35, overhang: 0.5, thickness: 0.3, ridge, material: 'roofTiles' };
}

/**
 * Walls generated from an imported floor plan: one undo step, architecture area. Optionally every line
 * of the plan traced on the locked layer "Plan" (nothing gets lost, nothing moves by accident) and a
 * pitched roof with the Roiguard membrane shown on it. Walls get a plaster facade.
 */
export function addPlanWalls(walls: Feature[], opts: { trace?: Feature[]; roof?: boolean } = {}) {
  if (!walls.length && !opts.trace?.length) return;
  setWorkspace('arch');
  const dressed = walls.map((w) => (w.type === 'wall' && !w.material ? { ...w, material: 'plaster' } : w));
  // closed outlines are rooms: floor slab and ceiling like a closed wall loop drawn by hand
  const slabs = state.roomAuto ? dressed.flatMap((w) => (w.type === 'wall' && w.closed ? roomSlabs(state.doc, w) : [])) : [];
  const roof = opts.roof ? planRoof(dressed) : null;
  const trace = opts.trace ?? [];
  const layers = trace.length && !layersOf(state.doc).some((l) => l.id === PLAN_LAYER) ? [...(state.doc.layers ?? []), { id: PLAN_LAYER, name: t('pdf.layer'), visible: true, locked: true }] : state.doc.layers;
  commit(
    { ...state.doc, ...(layers ? { layers } : {}), features: [...state.doc.features, ...trace, ...dressed, ...slabs, ...(roof ? [roof] : [])] },
    { selection: dressed.map((w) => w.id), tool: 'select', draft: null, pdfPlan: null, ...(roof ? { foil: true } : {}) },
  );
  toast(t(roof ? 'pdf.doneRoof' : 'pdf.done', { n: dressed.length, lines: trace.length }));
}

/** Building elements rebuilt from an IFC file: one undo step, architecture area; storeys when the drawing is empty. */
export function addIfcModel(features: Feature[], storeys: { elevation: number; height: number }[], counts: Record<string, number>, fileName: string): boolean {
  if (!features.length) {
    toast(t('ifc.empty', { name: fileName }), 'error');
    return false;
  }
  setWorkspace('arch');
  let doc = state.doc;
  if (storeys.length > 1 && !doc.features.length && storeysOf(doc).length <= 1)
    doc = { ...doc, storeys: storeys.map((s, i) => ({ id: i === 0 ? GROUND_STOREY : newId('storey'), name: i === 0 ? '' : t('storey.newName', { n: i }), height: s.height })) };
  commit({ ...doc, features: [...doc.features, ...features] }, { selection: [], tool: 'select', draft: null });
  const keys = ['walls', 'openings', 'slabs', 'roofs', 'parts'] as const;
  const list = keys.filter((k) => counts[k]).map((k) => t(`ifc.${k}`, { n: counts[k] }));
  toast(t('ifc.done', { list: list.join(', ') }) + (counts.skipped ? ' ' + t('ifc.skipped', { n: counts.skipped }) : ''));
  return true;
}

/** Body from a STEP/STL file (already read by the kernel: bounding box known). */
export function addImport(f: Omit<ImportFeature, 'id' | 'name' | 'type'>): string {
  const base = f.file.replace(/\.[^.]+$/, '') || t('feature.import');
  const imp: ImportFeature = { ...f, id: newId('import'), type: 'import', name: base, ...(state.activeLayer !== DEFAULT_LAYER ? { layer: state.activeLayer } : {}) };
  if (state.workspace !== 'model') setWorkspace('model');
  commit({ ...state.doc, features: [...state.doc.features, imp] }, { selection: [imp.id], tool: 'select', draft: null });
  return imp.id;
}

/** Measure tool: a third pick starts a new measurement. */
export function addMeasurePick(p: MeasurePick) {
  const next = state.measure.length >= 2 ? [p] : [...state.measure, p];
  setState({ measure: next, hint: next.length === 1 ? 'hint.measure.second' : 'hint.measure.again' });
}

/** Rollback bar: build only the features before `index` (null = everything). */
export function setRollback(index: number | null) {
  const doc = { ...state.doc };
  if (index === null || index >= doc.features.length) delete doc.rollback;
  else doc.rollback = Math.max(0, index);
  if (doc.rollback === state.doc.rollback) return;
  commit(doc);
}

/** Rollback bar right after this feature. */
export function rollbackAfter(id: string) {
  const i = state.doc.features.findIndex((f) => f.id === id);
  if (i >= 0) setRollback(i + 1);
}

/** Suppress or unsuppress features (their children follow). */
/** One-click fix for a broken step (see fixes.ts): one undo step. */
export function applyFix(featureId: string, code: string): boolean {
  const fix = fixFor(state.doc, featureId, code);
  if (fix.patch) editFeature(featureId, fix.patch);
  else toggleSuppress([featureId]);
  return true;
}

export function toggleSuppress(ids: string[]) {
  const ids2 = ids.filter((id) => state.doc.features.some((f) => f.id === id));
  if (!ids2.length) return;
  const cur = new Set(state.doc.suppressed ?? []);
  const on = !ids2.every((id) => cur.has(id));
  for (const id of ids2) {
    if (on) cur.add(id);
    else cur.delete(id);
  }
  const doc: FormaDocument = { ...state.doc, suppressed: [...cur] };
  if (!cur.size) delete doc.suppressed;
  commit(doc);
  toast(t(on ? 'tree.suppressed' : 'tree.unsuppressed', { n: ids2.length }));
}

/** Move a feature in the history to `to` (index among the others); refused if it breaks a dependency. */
export function reorderFeature(id: string, to: number): boolean {
  const doc = moveFeature(state.doc, id, to);
  if (!doc) {
    toast(t('tree.moveRefused'), 'error');
    return false;
  }
  commit(doc, { selection: [id] });
  return true;
}

/** Turns automatic floor slab + ceiling for closed wall loops on or off. */
export function setRoomAuto(roomAuto: boolean) {
  setState({ roomAuto });
}

/** Floor slab or ceiling for a closed room (selected wall). */
export function addSlab(kind: 'floor' | 'ceiling'): boolean {
  const w = state.doc.features.find((f) => state.selection.includes(f.id) && f.type === 'wall');
  if (!w || w.type !== 'wall' || !w.closed) {
    toast(t('toast.slab.noRoom'), 'error');
    return false;
  }
  const label = t(kind === 'floor' ? 'feature.slab.floor' : 'feature.slab.ceiling');
  const n = state.doc.features.filter((f) => f.type === 'slab' && f.kind === kind).length + 1;
  const f: Feature = { id: newId('slab'), type: 'slab', name: `${label} ${n}`, target: w.id, kind, thickness: kind === 'floor' ? 0.25 : 0.2 };
  commit({ ...state.doc, features: [...state.doc.features, f] }, { selection: [f.id] });
  return true;
}

/** Roof over a closed room (selected wall); the ridge runs along the longer side. */
export function addRoof(kind: 'flat' | 'shed' | 'gable'): boolean {
  const w = state.doc.features.find((f) => state.selection.includes(f.id) && f.type === 'wall');
  const g = w?.type === 'wall' ? wallGeometry(w) : null;
  if (!w || w.type !== 'wall' || !w.closed || !g) {
    toast(t('toast.roof.noRoom'), 'error');
    return false;
  }
  const pts = expandChain(g.outer);
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const ridge = Math.max(...xs) - Math.min(...xs) >= Math.max(...ys) - Math.min(...ys) ? 'x' : 'y';
  const n = state.doc.features.filter((f) => f.type === 'roof').length + 1;
  const f: Feature = {
    id: newId('roof'),
    type: 'roof',
    name: `${t('feature.roof')} ${n}`,
    target: w.id,
    kind,
    pitch: kind === 'shed' ? 15 : 35,
    overhang: kind === 'flat' ? 0.1 : 0.5,
    thickness: kind === 'flat' ? 0.3 : 0.25,
    ridge,
  };
  commit({ ...state.doc, features: [...state.doc.features, f] }, { selection: [f.id] });
  return true;
}

/**
 * Dormer on the selected roof (or the selected dormer's roof, or the only pitched roof): a shed dormer in the middle of
 * a face; a second dormer on the same roof goes on the other face or next to the first.
 */
export function addDormer(): boolean {
  const pitched = state.doc.features.filter((f): f is RoofFeature => f.type === 'roof' && f.kind !== 'flat');
  const sel = state.doc.features.find((f) => state.selection.includes(f.id) && (f.type === 'roof' || f.type === 'dormer'));
  const roof = sel?.type === 'roof' ? sel : sel?.type === 'dormer' ? pitched.find((r) => r.id === sel.target) : pitched.length === 1 ? pitched[0] : undefined;
  const wall = roof && state.doc.features.find((f): f is WallFeature => f.type === 'wall' && f.id === roof.target);
  if (!roof || roof.kind === 'flat' || !wall) {
    toast(t('toast.dormer.noRoof'), 'error');
    return false;
  }
  const others = state.doc.features.filter((f): f is DormerFeature => f.type === 'dormer' && f.target === roof.id);
  const sides = dormerSides(roof);
  const side = sides.find((sd) => !others.some((o) => o.side === sd)) ?? sides[0];
  const base = defaultDormer(roof, wall, side);
  if (!base) {
    toast(t('toast.dormer.noRoof'), 'error');
    return false;
  }
  // next to the dormers already on this face (1 m apart), when there is room
  const same = others.filter((o) => o.side === side);
  const size = roofFaceSize(roof, wall, side);
  if (same.length && size) {
    const right = Math.max(...same.map((o) => o.offset + o.width / 2)) + 1 + base.width / 2;
    if (right + base.width / 2 <= size.length) base.offset = Math.round(right * 100) / 100;
  }
  const n = state.doc.features.filter((f) => f.type === 'dormer').length + 1;
  const f: DormerFeature = { id: newId('dormer'), name: `${t('feature.dormer')} ${n}`, ...base };
  commit({ ...state.doc, features: [...state.doc.features, f] }, { selection: [f.id] });
  return true;
}

/** Straight stair on the active storey, climbing to the next floor; starts at p and runs along +x. The tool stays active (like doors). */
export function addStair(p: Vec2): string {
  const list = storeysOf(state.doc);
  const st = list.find((x) => x.id === state.activeStorey) ?? list[0];
  const { steps, going } = defaultStair(st.height);
  const n = state.doc.features.filter((f) => f.type === 'stair').length + 1;
  const f: Feature = {
    id: newId('stair'),
    type: 'stair',
    name: `${t('feature.stair')} ${n}`,
    start: p,
    angle: 0,
    width: 1,
    height: st.height,
    steps,
    going,
    ...(st.elevation ? { elevation: st.elevation } : {}),
    ...(state.activeLayer !== DEFAULT_LAYER ? { layer: state.activeLayer } : {}),
  };
  commit({ ...state.doc, features: [...state.doc.features, f] }, { selection: [f.id], draft: null, hint: null });
  return f.id;
}

/** Photorealistic view on/off. Clears the selection so no highlight ends up in the picture. */
export function setPhoto(on: boolean) {
  setState(on ? { photo: true, selection: [], draft: null, tool: 'select', contextMenu: null, hint: null } : { photo: false });
}

/** Revolved body from the selected closed sketch (turned around its left edge). */
export function addRevolve(): boolean {
  const res = rebuild(state.doc);
  const sk = res.sketches.find((x) => state.selection.includes(x.id) && x.fillable);
  if (!sk) {
    toast(t('toast.revolve.noProfile'), 'error');
    return false;
  }
  const n = state.doc.features.filter((f) => f.type === 'revolve').length + 1;
  const f: Feature = { id: newId('revolve'), type: 'revolve', name: `${t('feature.revolve')} ${n}`, target: sk.id, angle: 360 };
  commit({ ...state.doc, features: [...state.doc.features, f] }, { selection: [f.id] });
  return true;
}

/** Sheet metal from the selected open line: a bent sheet (thickness, bend radius) pulled up to a width. */
export function addSheetMetal(): boolean {
  const sk = state.doc.features.find((f) => state.selection.includes(f.id) && f.type === 'polyline');
  if (!sk || sk.type !== 'polyline' || sk.closed || sk.face || sk.smooth || (sk.bulges ?? []).some((b) => Math.abs(b) > 1e-9) || pushPullFor(state.doc, sk.id)) {
    toast(t('toast.sheet.noLine'), 'error');
    return false;
  }
  let len = 0;
  for (let i = 1; i < sk.points.length; i++) len += dist(sk.points[i - 1], sk.points[i]);
  const thickness = Math.min(0.002, niceRound(len * 0.02)) || 0.0001;
  const f: Feature = { id: newId('pp'), type: 'pushpull', name: `${t('feature.sheet')} ${state.doc.features.filter((x) => x.type === 'pushpull' && x.sheet).length + 1}`, target: sk.id, distance: niceRound(len * 0.4) || 1, sheet: { thickness, radius: thickness } };
  const next = { ...state.doc, features: [...state.doc.features, f] };
  if (rebuild(next).errors.some((e) => e.featureId === f.id)) {
    toast(t('toast.sheet.tooShort'), 'error');
    return false;
  }
  commit(next, { selection: [f.id], tool: 'select', draft: null });
  return true;
}

/**
 * Edge flange: bends a 90° flange off the picked top or bottom edge of a sheet-metal part (the straight
 * piece the edge belongs to). Without a picked edge it says what to pick.
 */
export function addSheetFlange(): boolean {
  const e = state.subSel.find((x) => x.kind === 'edge');
  const solids = rebuild(state.doc).solids;
  const solid = e ? solids.find((x) => x.id === e.body && x.sheet) : undefined;
  const f = solid ? state.doc.features.find((x) => x.id === solid.id) : undefined;
  if (!e?.pts || !solid?.sheet || f?.type !== 'pushpull' || !f.sheet) {
    toast(t('toast.flange.pick'), 'error');
    setPickFilter('edge');
    return false;
  }
  const sh = solid.sheet;
  const n = e.pts.length / 3;
  let x = 0;
  let z = 0;
  let ys = 0;
  let spread = 0;
  for (let i = 0; i < n; i++) {
    x += e.pts[i * 3] / n;
    ys += e.pts[i * 3 + 1] / n;
    z += e.pts[i * 3 + 2] / n;
  }
  for (let i = 0; i < n; i++) spread = Math.max(spread, Math.abs(e.pts[i * 3 + 1] - ys));
  const tol = sh.thickness + 1e-4;
  const edge = Math.abs(ys - solid.y1) < tol && spread < tol ? 'top' : Math.abs(ys - solid.y0) < tol && spread < tol ? 'bottom' : null;
  const at = edge ? unfoldPoint(sh, { x, y: z }) : null;
  const piece = at ? sh.pieces.findIndex((p) => at.s >= p.s0 - 1e-6 && at.s <= p.s1 + 1e-6) : -1;
  if (!edge || piece < 0) {
    toast(t('toast.flange.edge'), 'error');
    return false;
  }
  const list = f.sheet.flanges ?? [];
  if (list.some((fl) => fl.piece === piece && fl.edge === edge)) {
    toast(t('toast.flange.exists'), 'error');
    return false;
  }
  const length = Math.max(0.015, niceRound(sh.radius + sh.thickness + 0.01));
  const doc = updateFeature(state.doc, f.id, { sheet: { ...f.sheet, flanges: [...list, { piece, edge, length }] } });
  commit(doc, { selection: [f.id], subSel: [], tool: 'select' });
  toast(t('toast.flange.added'));
  return true;
}

/** Weldment from the selected line: a steel section along each straight piece, mitred at the corners. */
export function addFrame(): boolean {
  const sk = state.doc.features.find((f) => state.selection.includes(f.id) && f.type === 'polyline');
  if (!sk || sk.type !== 'polyline' || sk.smooth || (sk.bulges ?? []).some((b) => Math.abs(b) > 1e-9) || pushPullFor(state.doc, sk.id)) {
    toast(t('toast.frame.noLine'), 'error');
    return false;
  }
  // section about 1/20 of the longest piece, from the square tubes
  let longest = 0;
  const segs = sk.closed ? sk.points.length : sk.points.length - 1;
  for (let i = 0; i < segs; i++) longest = Math.max(longest, dist(sk.points[i], sk.points[(i + 1) % sk.points.length]));
  const want = (longest * 1000) / 20;
  const tubes = SECTIONS.filter((x) => x.kind === 'shs');
  const section = tubes.reduce((a, b) => (Math.abs(b.dims[0] - want) < Math.abs(a.dims[0] - want) ? b : a)).id;
  const f: Feature = { id: newId('pp'), type: 'pushpull', name: `${t('feature.frame')} ${state.doc.features.filter((x) => x.type === 'pushpull' && x.frame).length + 1}`, target: sk.id, distance: 0.01, frame: { section } };
  const next = { ...state.doc, features: [...state.doc.features, f] };
  if (rebuild(next).errors.some((e) => e.featureId === f.id)) {
    toast(t('toast.frame.bad'), 'error');
    return false;
  }
  commit(next, { selection: [f.id], tool: 'select', draft: null });
  return true;
}

/** Opens the strength check for the selected body (or the one already studied). */
export function openStudy(): boolean {
  const res = rebuild(state.doc);
  const body = res.solids.find((x) => !x.copyOf && (state.selection.includes(x.id) || state.subSel.some((e) => e.body === x.id)))?.id ?? (res.solids.some((x) => x.id === state.doc.study?.body) ? state.doc.study?.body : undefined) ?? (res.solids.filter((x) => !x.copyOf).length === 1 ? res.solids[0].id : undefined);
  if (!body) {
    toast(t('fem.noBody'), 'error');
    return false;
  }
  if (state.doc.study?.body !== body) {
    const material = res.solids.find((x) => x.id === body)?.material;
    commit({ ...state.doc, study: { body, fixtures: [], loads: [], ...(material ? { material } : {}) } });
  }
  setState({ femOpen: true, assistantOpen: false, macroOpen: false, webOpen: false, flowOpen: false, check: { ...state.check, open: false }, calc: { ...state.calc, open: false }, pickFilter: 'face', selection: [], subSel: [], tool: 'select', hint: 'hint.fem.pick' });
  return true;
}

export function closeStudy() {
  setState({ femOpen: false, pickFilter: 'body', subSel: [], hint: null });
}

/** The face picked on the studied body (to hold or load it). */
function pickedStudyFace(): import('./model').StudyFace | null {
  const st = state.doc.study;
  const f = state.subSel.find((e) => e.kind === 'face' && e.body === st?.body && e.tris?.length);
  if (!f?.tris || !f.center) return null;
  return { tris: f.tris.map((v) => Math.round(v * 1e7) / 1e7), center: f.center, area: f.area ?? 0, ...(f.normal ? { normal: f.normal } : {}) };
}

export function addFixture(): boolean {
  const st = state.doc.study;
  const face = pickedStudyFace();
  if (!st || !face) {
    toast(t('fem.pickFace'), 'error');
    return false;
  }
  commit({ ...state.doc, study: { ...st, fixtures: [...st.fixtures, face] } }, { subSel: [] });
  return true;
}

export function addLoad(force: number, dir: import('./model').LoadDir): boolean {
  const st = state.doc.study;
  const face = pickedStudyFace();
  if (!st || !face || !(Math.abs(force) > 0)) {
    toast(t(face ? 'fem.forceInvalid' : 'fem.pickFace'), 'error');
    return false;
  }
  commit({ ...state.doc, study: { ...st, loads: [...st.loads, { ...face, force: Math.abs(force), dir }] } }, { subSel: [] });
  return true;
}

export function removeStudyItem(kind: 'fixtures' | 'loads', index: number) {
  const st = state.doc.study;
  if (!st) return;
  commit({ ...state.doc, study: { ...st, [kind]: st[kind].filter((_, i) => i !== index) } as import('./model').Study });
}

export function updateStudy(patch: Partial<import('./model').Study>) {
  const st = state.doc.study;
  if (!st) return;
  commit({ ...state.doc, study: { ...st, ...patch } });
}

/** Loft between the two selected closed sketches (at different heights). */
export function addLoft(): boolean {
  const res = rebuild(state.doc);
  // two open lines: a surface between them, made solid with a thickness
  const lines = state.doc.features.filter((f): f is Extract<Feature, { type: 'polyline' }> => state.selection.includes(f.id) && f.type === 'polyline' && !f.closed && !f.face);
  if (lines.length === 2 && Math.abs(elevationOf(lines[0]) - elevationOf(lines[1])) > 1e-6) {
    const [lo, hi] = elevationOf(lines[0]) < elevationOf(lines[1]) ? lines : [lines[1], lines[0]];
    const xs = [...lo.points, ...hi.points].map((p) => p.x);
    const ys = [...lo.points, ...hi.points].map((p) => p.y);
    const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), elevationOf(hi) - elevationOf(lo));
    const n = state.doc.features.filter((f) => f.type === 'loft').length + 1;
    const f: Feature = { id: newId('loft'), type: 'loft', name: `${t('feature.surface')} ${n}`, target: lo.id, tool: hi.id, thickness: Math.min(0.02, niceRound(size * 0.01)) || 0.001 };
    commit({ ...state.doc, features: [...state.doc.features, f] }, { selection: [f.id] });
    return true;
  }
  const sks = res.sketches.filter((x) => state.selection.includes(x.id) && x.fillable && !x.face);
  if (sks.length !== 2 || Math.abs(sks[0].elevation - sks[1].elevation) < 1e-6) {
    toast(t('toast.loft.noProfiles'), 'error');
    return false;
  }
  const [lo, hi] = sks[0].elevation < sks[1].elevation ? sks : [sks[1], sks[0]];
  const n = state.doc.features.filter((f) => f.type === 'loft').length + 1;
  // a selected open line on a vertical plane guides the loft
  const guide = state.doc.features.find((g) => state.selection.includes(g.id) && g.type === 'polyline' && !g.closed && !!g.face && !g.face.tilt);
  const f: Feature = { id: newId('loft'), type: 'loft', name: `${t('feature.loft')} ${n}`, target: lo.id, tool: hi.id, ...(guide ? { guide: guide.id } : {}) };
  commit({ ...state.doc, features: [...state.doc.features, f] }, { selection: [f.id] });
  return true;
}

/** Sweep: the selected closed profile along the selected path (the profile is the closed one). */
export function addSweep(): boolean {
  const res = rebuild(state.doc);
  const sel = res.sketches.filter((x) => state.selection.includes(x.id));
  const size = (x: (typeof sel)[number]) => {
    const xs = x.points.map((p) => p.x);
    const ys = x.points.map((p) => p.y);
    return Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys);
  };
  // the profile is the closed sketch; if both are closed, the smaller one
  const closed = sel.filter((x) => x.fillable).sort((a, b) => size(a) - size(b));
  const profile = closed[0];
  const path = sel.find((x) => x !== profile);
  if (sel.length !== 2 || !profile || !path) {
    toast(t('toast.sweep.noProfiles'), 'error');
    return false;
  }
  const n = state.doc.features.filter((f) => f.type === 'sweep').length + 1;
  const f: Feature = { id: newId('sweep'), type: 'sweep', name: `${t('feature.sweep')} ${n}`, target: profile.id, path: path.id };
  commit({ ...state.doc, features: [...state.doc.features, f] }, { selection: [f.id] });
  return true;
}

/** Adds the clicked edge to a "single edges" fillet, or removes it when it was picked already. */
export function toggleFilletEdge(filletId: string, p: { x: number; y: number; z: number }, segment: [{ x: number; y: number; z: number }, { x: number; y: number; z: number }]) {
  const f = state.doc.features.find((x) => x.id === filletId);
  if (f?.type !== 'fillet') return;
  const pts = f.points ?? [];
  // a point already lying on this edge segment → remove it
  const onSegment = (q: { x: number; y: number; z: number }) => {
    const [a, b] = segment;
    const ab = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
    const len2 = ab.x * ab.x + ab.y * ab.y + ab.z * ab.z || 1;
    const t = Math.max(0, Math.min(1, ((q.x - a.x) * ab.x + (q.y - a.y) * ab.y + (q.z - a.z) * ab.z) / len2));
    const c = { x: a.x + ab.x * t - q.x, y: a.y + ab.y * t - q.y, z: a.z + ab.z * t - q.z };
    return Math.hypot(c.x, c.y, c.z) < 0.01;
  };
  const hit = pts.findIndex(onSegment);
  const round = (v: number) => Math.round(v * 1e5) / 1e5;
  const points = hit >= 0 ? pts.filter((_, i) => i !== hit) : [...pts, { x: round(p.x), y: round(p.y), z: round(p.z) }];
  commit({ ...state.doc, features: state.doc.features.map((x) => (x.id === filletId ? { ...x, edges: 'picked', points } as Feature : x)) });
}

/** Metric screws: tap drill, clearance hole (medium), counterbore Ø × depth (DIN 974), countersink Ø (90°). */
export const SCREWS = [
  { size: 'M3', tap: 0.0025, clear: 0.0034, cb: 0.0065, cbDepth: 0.0034, cs: 0.0066 },
  { size: 'M4', tap: 0.0033, clear: 0.0045, cb: 0.008, cbDepth: 0.0044, cs: 0.009 },
  { size: 'M5', tap: 0.0042, clear: 0.0055, cb: 0.01, cbDepth: 0.0054, cs: 0.011 },
  { size: 'M6', tap: 0.005, clear: 0.0066, cb: 0.011, cbDepth: 0.0064, cs: 0.013 },
  { size: 'M8', tap: 0.0068, clear: 0.009, cb: 0.015, cbDepth: 0.0086, cs: 0.0172 },
  { size: 'M10', tap: 0.0085, clear: 0.011, cb: 0.018, cbDepth: 0.0106, cs: 0.0215 },
  { size: 'M12', tap: 0.0102, clear: 0.0135, cb: 0.02, cbDepth: 0.0126, cs: 0.0255 },
  { size: 'M16', tap: 0.014, clear: 0.0175, cb: 0.026, cbDepth: 0.0166, cs: 0.031 },
] as const;

/** Hole sizes for a kind and screw size (diameter, head, thread label). */
export function holeSizes(kind: HoleKind, size: string): Partial<HoleFeature> {
  const s = SCREWS.find((x) => x.size === size) ?? SCREWS[3];
  if (kind === 'thread') return { kind, diameter: s.tap, thread: s.size, headDiameter: undefined, headDepth: undefined, angle: undefined };
  if (kind === 'counterbore') return { kind, diameter: s.clear, headDiameter: s.cb, headDepth: s.cbDepth, thread: s.size, angle: undefined };
  if (kind === 'countersink') return { kind, diameter: s.clear, headDiameter: s.cs, angle: 90, thread: s.size, headDepth: undefined };
  return { kind, diameter: s.clear, thread: undefined, headDiameter: undefined, headDepth: undefined, angle: undefined };
}

/** Hole wizard: a hole into a body at a point on one of its faces; the pop-up asks for type and size. */
export function addHole(target: string, point: { x: number; y: number; z: number }, normal: { x: number; y: number; z: number }): string {
  const round = (v: number) => Math.round(v * 1e5) / 1e5;
  // like the Hole Wizard: a new hole takes the type and size of the last one
  const last = [...state.doc.features].reverse().find((x): x is HoleFeature => x.type === 'hole');
  const f: Feature = {
    id: newId('hole'),
    type: 'hole',
    name: nextName(state.doc, 'hole', t('feature.hole')),
    target,
    point: { x: round(point.x), y: round(point.y), z: round(point.z) },
    normal: { x: round(normal.x), y: round(normal.y), z: round(normal.z) },
    kind: last?.kind ?? 'simple',
    diameter: last?.diameter ?? 0.01,
    ...(last
      ? Object.fromEntries((['depth', 'headDiameter', 'headDepth', 'angle', 'thread', 'modelled', 'fit'] as const).filter((k) => last[k] !== undefined).map((k) => [k, last[k]]))
      : {}),
  };
  commit({ ...state.doc, features: [...state.doc.features, f] }, { selection: [f.id], hint: 'hint.hole.place' });
  openQuick({ kind: 'hole', featureId: f.id });
  return f.id;
}

/** While the hole window is open a click moves the hole instead of adding another one (Hole Wizard "Positions"). */
export function moveHole(id: string, target: string, point: { x: number; y: number; z: number }, normal: { x: number; y: number; z: number }) {
  const round = (v: number) => Math.round(v * 1e5) / 1e5;
  commit({
    ...state.doc,
    features: state.doc.features.map((x) =>
      x.id === id && x.type === 'hole' ? { ...x, target, point: { x: round(point.x), y: round(point.y), z: round(point.z) }, normal: { x: round(normal.x), y: round(normal.y), z: round(normal.z) } } : x,
    ),
  });
}

/** Hole window: OK ends the hole tool (one hole at a time, as in SolidWorks); "another" keeps it for the next click. */
export function finishHole(another = false) {
  if (another) setState({ quick: null, hint: 'hint.hole' });
  else {
    setState({ quick: null });
    setTool('select');
  }
}

/** Corner picked: adds all its edges (points on them), or removes them if they are all picked already. */
export function toggleFilletCorner(filletId: string, edges: { x: number; y: number; z: number }[]) {
  const f = state.doc.features.find((x) => x.id === filletId);
  if (f?.type !== 'fillet') return;
  const pts = f.points ?? [];
  const round = (v: number) => Math.round(v * 1e5) / 1e5;
  const near = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 0.01;
  const all = edges.every((e) => pts.some((p) => near(p, e)));
  const points = all ? pts.filter((p) => !edges.some((e) => near(p, e))) : [...pts, ...edges.filter((e) => !pts.some((p) => near(p, e))).map((e) => ({ x: round(e.x), y: round(e.y), z: round(e.z) }))];
  commit({ ...state.doc, features: state.doc.features.map((x) => (x.id === filletId ? { ...x, edges: 'picked', points } as Feature : x)) });
}

/** Saves a camera view as a station of the camera tour. */
export function addView(cam: { pos: [number, number, number]; target: [number, number, number] }): string {
  const views = state.doc.views ?? [];
  const v: SavedView = { id: newId('view'), name: t('views.newName', { n: views.length + 1 }), ...cam };
  commit({ ...state.doc, views: [...views, v] });
  return v.id;
}

export function updateView(id: string, patch: Partial<SavedView>) {
  commit({ ...state.doc, views: (state.doc.views ?? []).map((v) => (v.id === id ? { ...v, ...patch } : v)) });
}

/** Groups the selected bodies into a new part of the assembly (a body belongs to one part only). */
export function addPart(): string | null {
  const doc = state.doc;
  const bodies = [...new Set(state.selection.map((id) => bodyIdOf(doc, id)).filter((x): x is string => !!x))];
  if (!bodies.length) {
    toast(t('parts.selectFirst'));
    return null;
  }
  const parts = (doc.parts ?? []).map((p) => ({ ...p, bodies: p.bodies.filter((b) => !bodies.includes(b)) })).filter((p) => p.bodies.length);
  const n = (doc.parts ?? []).length + 1;
  const part: Part = { id: newId('part'), name: t('parts.newName', { n }), bodies };
  commit({ ...doc, parts: [...parts, part] });
  return part.id;
}

/** Inserts a standard part (screw, nut, washer) next to the model as its own assembly part. */
export function addStandardPart(kind: StdKind, size: string, lengthMm: number): string | null {
  const doc = state.doc;
  const z = STD_SIZES[size];
  if (!z) return null;
  const solids = rebuild(doc).solids;
  const xs = solids.flatMap((s) => s.outline.map((p) => p.x));
  const ys = solids.flatMap((s) => s.outline.map((p) => p.y));
  const gap = Math.max(z.s, z.d2, z.dk) / 1000;
  const at = xs.length ? { x: Math.round((Math.max(...xs) + gap * 1.5) * 1e5) / 1e5, y: Math.round(((Math.min(...ys) + Math.max(...ys)) / 2) * 1e5) / 1e5 } : { x: 0, y: 0 };
  const name = stdName(kind, size, lengthMm, t(`std.${kind}`));
  const short = `${t(`std.short.${kind}`)} ${size}${kind === 'bolt' || kind === 'capscrew' ? `×${lengthMm}` : ''}`;
  const { features, body } = stdFeatures(kind, size, lengthMm, at, (p) => newId(p), short, { head: t('std.part.head'), shank: t('std.part.shank'), socket: t('std.part.socket'), hole: t('std.part.hole') });
  const part: Part = { id: newId('part'), name, bodies: [body] };
  commit({ ...doc, features: [...doc.features, ...features], parts: [...(doc.parts ?? []), part] }, { selection: [body], tool: 'select', stdParts: false });
  toast(t('std.inserted', { name }));
  return part.id;
}

/** Box, cylinder, sphere or cone next to the model, 100 mm (1 m in the architecture area); one undo step. */
export function addPrimitive(kind: PrimitiveId): string {
  const doc = state.doc;
  const size = state.workspace === 'arch' ? 1 : 0.1;
  const names = { body: t(`cmd.${kind}` as MessageKey), sketch: sketchName(doc, kind, t(kind === 'box' ? 'feature.rect' : kind === 'cylinder' ? 'feature.circle' : 'feature.polyline')) };
  const made = primitiveFeatures(doc, kind, size, freeSpot(doc, size), names, newId);
  commit({ ...doc, features: [...doc.features, ...made] }, { selection: [made[1].id], tool: 'select', draft: null, quick: null, hint: null, fitRequest: state.fitRequest + 1 });
  return made[1].id;
}

/** Opens one of the ready models (undo brings the previous model back). */
export function openExample(id: ExampleId) {
  const area = EXAMPLES.find((e) => e.id === id)?.area;
  if (area) setWorkspace(area);
  commit(exampleDocument(id, state.lang), { selection: [], subSel: [], draft: null, tool: 'select', quick: null, hint: null, fitRequest: state.fitRequest + 1 });
}

/** Inserts an item of the standard parts library next to the model as its own assembly part (one undo step). */
export function addToolboxPart(itemId: string, size: string, given: Record<string, number> = {}, opts: { at?: Vec2; qty?: number } = {}): string | null {
  const item = tbItem(itemId);
  if (!item || !item.sizes.includes(size)) return null;
  const doc = state.doc;
  const p = tbParams(item, size, given);
  let at = opts.at;
  if (!at) {
    const solids = rebuild(doc).solids;
    const xs = solids.flatMap((s) => s.outline.map((q) => q.x));
    const ys = solids.flatMap((s) => s.outline.map((q) => q.y));
    const gap = tbExtent(item, size, p) / 1000;
    at = xs.length ? { x: Math.round((Math.max(...xs) + gap * 1.2) * 1e5) / 1e5, y: Math.round(((Math.min(...ys) + Math.max(...ys)) / 2) * 1e5) / 1e5 } : { x: 0, y: 0 };
  }
  const lang = state.lang === 'en' ? 'en' : 'de';
  const { doc: next, part, body, name } = tbInsert(doc, item, size, p, at, lang, { qty: opts.qty });
  commit(next, { selection: [body], tool: 'select', stdParts: false });
  toast(t('std.inserted', { name }));
  return part.id;
}

/** Face-to-face contact: first pick a face of the part, then the face it should lie on. */
export function startMate(partId: string) {
  setState({ mate: { partId, a: null }, selection: [], tool: 'select', draft: null, hint: 'hint.mate.a' });
}

export function cancelMate() {
  if (state.mate) setState({ mate: null, hint: null });
}

/** A face was clicked while placing (world point and outward normal of the placed body). */
export function pickMateFace(bodyId: string, point: [number, number, number], normal: [number, number, number]) {
  const m = state.mate;
  const part = m && state.doc.parts?.find((p) => p.id === m.partId);
  if (!m || !part) return;
  const own = part.bodies.includes(bodyId);
  if (!m.a) {
    if (!own) return toast(t('parts.mate.pickOwn'), 'error');
    setState({ mate: { ...m, a: { body: bodyId, point, normal } }, hint: 'hint.mate.b' });
    return;
  }
  if (own) return toast(t('parts.mate.pickOther'), 'error');
  const doc = state.doc;
  const ra = refAt(doc, m.a.body, m.a.point, m.a.normal);
  const rb = refAt(doc, bodyId, point, normal);
  const level = Math.abs(m.a.normal[1]) > 0.999 && Math.abs(normal[1]) > 0.999;
  const kind = ra && rb ? mateKindFor(ra, rb, level) : null;
  const placed = rebuild(doc).solids.find((s) => part.bodies.includes(s.id));
  const center = placed?.place?.center ?? partCenter(part.bodies);
  // flat faces: first turn the part so the faces look at each other; round faces keep the turn
  const r: { move?: [number, number, number]; turn?: [number, number, number] } = kind === 'concentric' ? {} : mateFlush({ move: part.move ?? [0, 0, 0], turn: part.turn ?? [0, 0, 0], center }, m.a.point, m.a.normal, point, normal);
  // flat faces: also slide the part along the face so the clicked spot lands where the second click was
  if ((kind === 'stack' || kind === 'flush') && r.move && r.turn) {
    const before = placementMatrix({ move: part.move ?? [0, 0, 0], turn: part.turn ?? [0, 0, 0], center });
    const after = placementMatrix({ move: r.move, turn: r.turn, center });
    const p = m.a.point;
    const d = [p[0] - before[12], p[1] - before[13], p[2] - before[14]];
    const local: [number, number, number] = [0, 1, 2].map((i) => before[i * 4] * d[0] + before[i * 4 + 1] * d[1] + before[i * 4 + 2] * d[2]) as [number, number, number];
    const now = applyToPoint(after, ...local);
    r.move = kind === 'stack' ? [r.move[0] + point[0] - now[0], r.move[1], r.move[2] + point[2] - now[2]] : [0, 1, 2].map((i) => r.move![i] + point[i] - now[i]) as [number, number, number];
  }
  const parts = (doc.parts ?? []).map((p) => (p.id === part.id ? { ...p, ...r } : p));
  if (ra && rb && kind) {
    const mate: Mate = { id: newId('mate'), kind, part: part.id, a: ra, b: rb };
    commit({ ...doc, parts, mates: [...(doc.mates ?? []), mate] }, { mate: null, hint: null });
    toast(t(kind === 'stack' ? 'parts.mate.lastingStack' : kind === 'flush' ? 'parts.mate.lastingFlush' : 'parts.mate.lastingAxis', { name: part.name }));
    return;
  }
  commit({ ...doc, parts }, { mate: null, hint: null });
  toast(t('parts.mate.done', { name: part.name }));
}

function partCenter(bodies: string[]): [number, number, number] {
  const list = rebuild(state.doc).solids.filter((s) => bodies.includes(s.id));
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const s of list) {
    const b = solidBox(s);
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], b.min[k]);
      max[k] = Math.max(max[k], b.max[k]);
    }
  }
  return [0, 1, 2].map((k) => (min[k] + max[k]) / 2) as [number, number, number];
}

export function updatePart(id: string, patch: Partial<Part>) {
  commit({ ...state.doc, parts: (state.doc.parts ?? []).map((p) => (p.id === id ? { ...p, ...patch } : p)) });
}

/** Title block fields of the technical drawing (empty values are removed). */
export function updateSheetInfo(patch: Partial<SheetInfo>) {
  const next: SheetInfo = { ...(state.doc.sheet ?? {}), ...patch };
  for (const k of Object.keys(next) as (keyof SheetInfo)[]) {
    const v = next[k];
    if (v === undefined || v === '' || (Array.isArray(v) && !v.length)) delete next[k];
  }
  commit({ ...state.doc, sheet: Object.keys(next).length ? next : undefined });
}

/** Instances: another copy of the part, set beside the last one (part width plus a gap along X). */
export function addPartCopy(id: string) {
  const part = (state.doc.parts ?? []).find((p) => p.id === id);
  if (!part) return;
  const list = rebuild(state.doc).solids.filter((s) => part.bodies.includes(s.id));
  if (!list.length) return;
  let min = Infinity;
  let max = -Infinity;
  for (const s of list) {
    const b = solidBox(s);
    min = Math.min(min, b.min[0]);
    max = Math.max(max, b.max[0]);
  }
  const w = max - min;
  const step = niceRound(w + Math.max(w * 0.25, 1e-3)) || w + 1;
  const copies = part.copies ?? [];
  const last = copies.length ? copies[copies.length - 1] : { move: part.move ?? [0, 0, 0], turn: part.turn ?? [0, 0, 0] };
  const copy = { move: [last.move[0] + step, last.move[1], last.move[2]] as [number, number, number], turn: [...last.turn] as [number, number, number] };
  commit({ ...state.doc, parts: (state.doc.parts ?? []).map((p) => (p.id === id ? { ...p, copies: [...copies, copy] } : p)) });
  toast(t('parts.copy.added', { name: part.name, n: copies.length + 2 }));
}

export function updatePartCopy(id: string, index: number, patch: Partial<{ move: [number, number, number]; turn: [number, number, number] }>) {
  commit({
    ...state.doc,
    parts: (state.doc.parts ?? []).map((p) => (p.id === id ? { ...p, copies: (p.copies ?? []).map((c, i) => (i === index ? { ...c, ...patch } : c)) } : p)),
  });
}

export function removePartCopy(id: string, index: number) {
  commit({
    ...state.doc,
    parts: (state.doc.parts ?? []).map((p) => {
      if (p.id !== id) return p;
      const copies = (p.copies ?? []).filter((_, i) => i !== index);
      return { ...p, copies: copies.length ? copies : undefined };
    }),
  });
}

/** Display name of a body or an instance (`<body>~<n>` → "Name (Kopie n)"). */
export function instanceName(doc: FormaDocument, id: string): string {
  const m = /^(.*)~(\d+)$/.exec(id);
  const base = m ? m[1] : id;
  const name = findFeature(doc, base)?.name ?? base;
  return m ? t('parts.copy.name', { name, n: Number(m[2]) }) : name;
}

/**
 * Changes size or choices of a standard part that is already placed (like "Edit Toolbox definition"):
 * the steps are built again at the same spot; placement, copies, quantity, joint and mates stay.
 */
export function changeStdPart(partId: string, size: string, given: Record<string, number> = {}) {
  const part = state.doc.parts?.find((p) => p.id === partId);
  const item = part?.std ? tbItem(part.std.item) : undefined;
  if (!part?.std || !item || !item.sizes.includes(size)) return;
  const lang = state.lang === 'en' ? 'en' : 'de';
  const old = tbParams(item, part.std.size, part.std.params ?? {});
  const autoName = part.name === tbName(item, part.std.size, old, lang);
  const at = part.std.at ? { x: part.std.at[0], y: part.std.at[1] } : { x: 0, y: 0 };
  const index = state.doc.features.findIndex((f) => part.std!.features.includes(f.id));
  const { doc: cleared } = removeFeatures(state.doc, part.std.features);
  const built = tbInsert({ ...cleared, parts: [] }, item, size, given, at, lang, { name: autoName ? undefined : part.name });
  const added = built.doc.features.slice(cleared.features.length);
  const features = [...cleared.features];
  features.splice(index < 0 ? features.length : Math.min(index, features.length), 0, ...added);
  const next: Part = { ...part, name: built.part.name, bodies: built.part.bodies, std: built.part.std };
  // the library threads of the old size go, the new ones come; notes on the old bodies go too
  const threads = [...(cleared.threads ?? []).filter((x) => !part.bodies.includes(x.body)), ...(built.doc.threads ?? []).filter((x) => next.bodies.includes(x.body))];
  const pmi = (cleared.pmi ?? []).filter((x) => !part.bodies.includes(x.body));
  commit({ ...cleared, features, threads: threads.length ? threads : undefined, pmi: pmi.length ? pmi : undefined, parts: (cleared.parts ?? []).map((p) => (p.id === partId ? next : p)) }, { selection: [...next.bodies] });
}

/** Puts a tolerance note on a picked face of the model (one undo step); returns its id. */
export function addPmi(note: DistributiveOmit<PmiNote, 'id'>): string {
  const id = newId('pmi');
  // the face stays picked: several notes often go on one face (flatness, then a datum)
  commit({ ...state.doc, pmi: [...(state.doc.pmi ?? []), { ...note, id } as PmiNote] }, { subSel: state.subSel });
  toast(t('pmi.added'));
  return id;
}

export function removePmi(id: string) {
  const left = (state.doc.pmi ?? []).filter((n) => n.id !== id);
  commit({ ...state.doc, pmi: left.length ? left : undefined }, { subSel: state.subSel });
}

/** External thread on a picked round face (cosmetic, or a real groove when `modelled`). */
export function addThread(th: Omit<ExtThread, 'id'>): string {
  const id = newId('thread');
  commit({ ...state.doc, threads: [...(state.doc.threads ?? []), { ...th, id }] }, { subSel: state.subSel });
  toast(t('thread.added', { size: th.size }));
  return id;
}

export function updateThread(id: string, patch: Partial<Omit<ExtThread, 'id' | 'body'>>) {
  commit({ ...state.doc, threads: (state.doc.threads ?? []).map((x) => (x.id === id ? { ...x, ...patch } : x)) }, { subSel: state.subSel });
}

export function removeThread(id: string) {
  const left = (state.doc.threads ?? []).filter((x) => x.id !== id);
  commit({ ...state.doc, threads: left.length ? left : undefined }, { subSel: state.subSel });
}

/** Deletes a standard part from the library completely: its steps and the part entry (one undo step). */
export function deleteStdPart(partId: string) {
  const part = state.doc.parts?.find((p) => p.id === partId);
  if (!part?.std) return;
  const { doc, removed } = removeFeatures(state.doc, part.std.features);
  const mates = (doc.mates ?? []).filter((m) => m.part !== partId);
  const threads = (doc.threads ?? []).filter((x) => !part.bodies.includes(x.body));
  const pmi = (doc.pmi ?? []).filter((x) => !part.bodies.includes(x.body));
  commit({ ...doc, parts: (doc.parts ?? []).filter((p) => p.id !== partId), mates: mates.length ? mates : undefined, threads: threads.length ? threads : undefined, pmi: pmi.length ? pmi : undefined }, { selection: [] });
  toast(t('toast.deleted', { n: removed.length }));
}

export function removePart(id: string) {
  const mates = (state.doc.mates ?? []).filter((m) => m.part !== id);
  commit({ ...state.doc, parts: (state.doc.parts ?? []).filter((p) => p.id !== id), mates: mates.length ? mates : undefined });
}

/** Lasting mates: change the gap of a stack mate or remove a mate (the part stays where it is). */
export function updateMate(id: string, patch: Partial<Pick<Mate, 'offset' | 'angle'>>) {
  commit({ ...state.doc, mates: (state.doc.mates ?? []).map((m) => (m.id === id ? { ...m, ...patch } : m)) });
}

/** Switches a mate between face contact and a set angle; the angle starts at the current one, so nothing jumps. */
export function toggleMateAngle(id: string) {
  const m = state.doc.mates?.find((x) => x.id === id);
  if (!m || m.kind === 'concentric') return;
  // back to contact: a tilted part has to be turned back too, which only "flush" does
  const tilted = (state.doc.parts?.find((p) => p.id === m.part)?.turn ?? []).some((v) => Math.abs(v) > 1e-9);
  const back = mateKindFor(m.a, m.b, true) ?? 'flush';
  const next: Mate =
    m.kind === 'angle'
      ? { id: m.id, part: m.part, a: m.a, b: m.b, kind: back === 'stack' && tilted ? 'flush' : back }
      : { id: m.id, part: m.part, a: m.a, b: m.b, kind: 'angle', angle: currentMateAngle(state.doc, m) ?? 0 };
  commit({ ...state.doc, mates: (state.doc.mates ?? []).map((x) => (x.id === id ? next : x)) });
}

export function removeMate(id: string) {
  const mates = (state.doc.mates ?? []).filter((m) => m.id !== id);
  commit({ ...state.doc, mates: mates.length ? mates : undefined });
}

/** Adds a sketch relation to a polyline and solves the sketch. Conflicts are refused with a message. */
export function addConstraint(featureId: string, c: SketchConstraint | SketchConstraint[]): boolean {
  const f = state.doc.features.find((x) => x.id === featureId);
  if (f?.type !== 'polyline') return false;
  const add = Array.isArray(c) ? c : [c];
  if (add.some((x) => !constraintValid(x, f.points.length, f.closed, f.bulges))) {
    toast(t('constraints.notApplicable'), 'error');
    return false;
  }
  const same = (x: SketchConstraint, y: SketchConstraint) => JSON.stringify({ ...x, value: 0, at: 0 }) === JSON.stringify({ ...y, value: 0, at: 0 });
  const constraints = [...(f.constraints ?? []).filter((x) => !add.some((y) => same(x, y))), ...add];
  const r = solveSketch(f.points, f.closed, constraints, [], f.bulges);
  if (!r.ok) {
    toast(t('constraints.conflict'), 'error');
    return false;
  }
  commit(updateFeature(state.doc, featureId, { points: r.points, constraints }));
  return true;
}

/** Changes the value of a driving relation (length, radius, angle) and solves the sketch again. */
export function setConstraintValue(featureId: string, index: number, value: number): boolean {
  const f = state.doc.features.find((x) => x.id === featureId);
  if (f?.type !== 'polyline') return false;
  const c = f.constraints?.[index];
  if (!c || !('value' in c)) return false;
  const constraints = f.constraints!.map((x, i) => (i === index ? { ...x, value } as SketchConstraint : x));
  const r = solveSketch(f.points, f.closed, constraints, [], f.bulges);
  if (!r.ok) {
    toast(t('constraints.conflict'), 'error');
    return false;
  }
  commit(updateFeature(state.doc, featureId, { points: r.points, constraints }));
  return true;
}

export function removeConstraint(featureId: string, index: number) {
  const f = state.doc.features.find((x) => x.id === featureId);
  if (f?.type !== 'polyline') return;
  const constraints = (f.constraints ?? []).filter((_, i) => i !== index);
  commit(updateFeature(state.doc, featureId, { constraints: constraints.length ? constraints : undefined }));
}

/** Trim tool: removes the clicked piece of a line chain up to the nearest crossings. */
export function trimSketchAt(id: string, p: Vec2): boolean {
  const f = state.doc.features.find((x) => x.id === id);
  if (f?.type !== 'polyline') {
    setState({ hint: 'hint.trim.onlyLines' });
    return false;
  }
  const doc = trimAt(state.doc, id, p, () => newId('poly'), nextName(state.doc, 'polyline', t('feature.polyline')));
  if (!doc) {
    setState({ hint: 'hint.trim.profile' });
    return false;
  }
  commit(doc, { selection: [] });
  return true;
}

export function removeView(id: string) {
  commit({ ...state.doc, views: (state.doc.views ?? []).filter((v) => v.id !== id) });
}

/** Turns a colour analysis on (or off when it is already on); zebra stripes go off. */
export function toggleAnalysis(kind: AnalysisState['kind']) {
  const cur = getState().analysis;
  setState({ zebra: false, analysis: cur?.kind === kind ? null : { kind, pull: cur?.pull ?? 'up', minAngle: cur?.minAngle ?? 1 } });
}

/** Opens the milling panel; a selected closed plan sketch gets a first operation (pocket). */
export function openCam() {
  setState({ camOpen: true, printOpen: false, femOpen: false, assistantOpen: false, macroOpen: false, webOpen: false, flowOpen: false, check: { ...state.check, open: false }, calc: { ...state.calc, open: false } });
  const id = state.selection[0];
  const f = id ? state.doc.features.find((x) => x.id === id) : undefined;
  if (f && isSketch(f) && !f.face && !(state.doc.cam ?? []).some((c) => c.target === f.id)) addCamOp('pocket');
}

/** New milling operation on the selected closed plan sketch (tool 6 mm, 5 mm deep in 2 mm steps). */
export function addCamOp(kind: import('./cam').CamKind): boolean {
  const id = state.selection[0];
  const f = id ? state.doc.features.find((x) => x.id === id) : undefined;
  if (!f || !isSketch(f) || f.face) {
    toast(t('toast.cam.pick'), 'error');
    return false;
  }
  const ops = state.doc.cam ?? [];
  const n = ops.filter((c) => c.kind === kind).length + 1;
  const last = ops[ops.length - 1];
  if (kind === 'drill' && f.type !== 'circle') {
    toast(t('cam.error.not-circle'), 'error');
    return false;
  }
  const op: import('./cam').CamOp = {
    id: newId('cam'),
    name: `${t(`cam.kind.${kind}` as MessageKey)} ${n}`,
    kind,
    target: f.id,
    // drilling: a drill as big as the circle
    tool: kind === 'drill' && f.type === 'circle' ? Math.round(f.r * 2 * 1e5) / 1e5 : last?.tool ?? 0.006,
    depth: 0.005,
    stepdown: last?.stepdown ?? 0.002,
    stepover: 0.4,
    feed: last?.feed ?? 800,
    plunge: last?.plunge ?? 200,
    rpm: last?.rpm ?? 18000,
  };
  commit({ ...state.doc, cam: [...ops, op] });
  return true;
}

export function updateCamOp(id: string, patch: Partial<import('./cam').CamOp>) {
  const ops = state.doc.cam ?? [];
  if (!ops.some((c) => c.id === id)) return;
  commit({ ...state.doc, cam: ops.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
}

export function removeCamOp(id: string) {
  const ops = (state.doc.cam ?? []).filter((c) => c.id !== id);
  const doc = { ...state.doc };
  if (ops.length) doc.cam = ops;
  else delete doc.cam;
  commit(doc);
}

/** Opens the web tension panel (the side panel slot is shared with motion, FEM and milling). */
export function openWeb() {
  setState({ webOpen: true, flowOpen: false, check: { ...state.check, open: false }, calc: { ...state.calc, open: false }, femOpen: false, camOpen: false, printOpen: false, macroOpen: false, motion: { ...state.motion, open: false, playing: false } });
}

/** Opens the motion study on its PLC tab: signals, I/O and the step sequence (GRAFCET) while the machine runs. */
export function openPlc() {
  openMotion();
  setState({ motion: { ...state.motion, tab: 'plc' } });
}

/** Opens the engineering calculators, optionally on a tab with a bolt or bearing size from a standard part. */
export function openCalc(tab: AppState['calc']['tab'] = state.calc.tab, preset: { bolt?: string; bearing?: string } = {}) {
  setState({ calc: { ...state.calc, ...preset, open: true, tab }, check: { ...state.check, open: false }, flowOpen: false, webOpen: false, femOpen: false, camOpen: false, printOpen: false, macroOpen: false, motion: { ...state.motion, open: false, playing: false } });
}

/** Opens the design check panel (same side panel slot as motion, FEM, milling, web tension and flow). */
export function openCheck() {
  setState({ check: { ...state.check, open: true, focus: null }, calc: { ...state.calc, open: false }, flowOpen: false, webOpen: false, femOpen: false, camOpen: false, printOpen: false, macroOpen: false, motion: { ...state.motion, open: false, playing: false } });
}

/** Opens the material flow panel. */
export function openFlow() {
  setState({ flowOpen: true, webOpen: false, check: { ...state.check, open: false }, calc: { ...state.calc, open: false }, femOpen: false, camOpen: false, printOpen: false, macroOpen: false, motion: { ...state.motion, open: false, playing: false } });
}
