import { buildHoleDecor, externalThreadDecor } from './holeDecor';
import { threadsInWorld } from '../core/threads';
import { motionMatrix } from '../core/motion';
import { flowClock, motionClock } from '../app/motionClock';
import { simulateFlow, type FlowLine, type FlowResult } from '../core/flowSim';
import type { Part } from '../core/model';
import { saveFile } from '../app/files';
import { labelTargets, PartLabels } from './partLabels';
import { PmiLabels } from './pmiLabels';
import { pmiInWorld, pmiText } from '../core/pmi';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { edgeChain, edgeGraph, edgeInfo, faceInfo, faceRegion, planeRefs, triMesh, type EdgeGraph, type TriMesh } from './subpick';
import { bodyMaterial, boxProjectUVs, curvatureMaterial, draftMaterial, glassMaterial, overhangMaterial, pullVector, zebraMaterial } from './materials';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { extrusionCage, subdMeshData } from '../core/subd';
import { frameGeometry } from './frameMesh';
import { deformScale, femColor, femView, type FemView } from '../core/femState';
import { camResults } from '../core/camDoc';
import type { Study } from '../core/model';
import { explodeOffsets } from '../core/bom';
import { isPlaced, placementMatrix } from '../core/placement';
import { PhotoRenderer } from './photo';
import { sunDirection } from '../core/materials';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { AmbientOcclusion, BACKDROPS, backdropTexture, hasGpu, skyBackdrop, studioScene } from './studio';
import { closestParamOnAxis, snapTo } from '../core/geometry';
import { gripsOf, isFarCap, type Face } from '../core/draft';
import { MIN_SIZE, elevationOf, faceAt, faceAxes, faceNormal3, faceToWorld, findFeature, isSketch, layerState, pushPullFor, sameFace, storeysOf, worldToFace, type SketchFace, type Vec2 } from '../core/model';
import { dimensionsFor, placedDimensions, type Dimension } from '../core/dimensions';
import { dimEdges, dimPoints, dimShape, dimSketch, type DimSketch, type SketchDim } from '../core/sketchDims';
import { sketchStatus } from '../core/sketchStatus';
import type { SketchConstraint } from '../core/constraints';
import { formatLength } from '../core/units';
import { needsKernel, rebuild, type SolidShape } from '../core/rebuild';
import { kernel } from '../kernel/client';
import { bodySpec } from '../kernel/spec';
import type { MeshData } from '../kernel/occ';
import type { FormaDocument } from '../core/model';
import { dist, offsetFrame, snapPoints } from '../core/sketch';
import {
  type AppState,
  type SubElement,
  type PickFilter,
  pickSub,
  addPolylinePoint,
  cancelDraft,
  editDimension,
  t as tr,
  addSketchDimension,
  removeSketchDimension,
  escapeDraft,
  finishDraft,
  moveGripTo,
  pickMateFace,
  moveCage,
  startCage,
  startPartMove,
  movePart,
  partOfInstance,
  openContextMenu,
  setPolylineCursor,
  startGrip,
  getState,
  previewDoc,
  select,
  addOpening,
  addStair,
  bodyIdOf,
  toggleFilletEdge,
  toggleFilletCorner,
  addHole,
  moveHole,
  addMeasurePick,
  notePointer,
  openSide,
  activeElevation,
  setState,
  subscribe,
  trimSketchAt,
  removeConstraint,
  workPlaneFace,
  t as translateUi,
} from '../core/store';
import { Stage, stageKind, type StageKind } from './stage';
import type { MessageKey } from '../i18n';

const BOX_FACES: Face[] = ['x+', 'x-', 'y+', 'y-', 'z+', 'z-'];
const FACE_NORMAL: Record<Face, THREE.Vector3> = {
  sketch: new THREE.Vector3(0, 1, 0),
  'y+': new THREE.Vector3(0, 1, 0),
  'y-': new THREE.Vector3(0, -1, 0),
  'x+': new THREE.Vector3(1, 0, 0),
  'x-': new THREE.Vector3(-1, 0, 0),
  'z+': new THREE.Vector3(0, 0, 1),
  'z-': new THREE.Vector3(0, 0, -1),
  side: new THREE.Vector3(1, 0, 0),
};

const MEASURE_SNAP: Record<string, MessageKey> = {
  corner: 'snap.corner',
  mid: 'snap.mid',
  center: 'snap.center',
  edge: 'snap.edge',
  face: 'snap.face',
};

const SNAP_LABEL: Record<string, MessageKey> = {
  end: 'snap.corner',
  mid: 'snap.mid',
  center: 'snap.center',
  start: 'snap.close',
  origin: 'snap.origin',
  cross: 'snap.cross',
};

export type ScreenRect = { x0: number; y0: number; x1: number; y1: number };
let selRect: ScreenRect | null = null;
const selListeners = new Set<() => void>();
function publishSelectionRect(r: ScreenRect | null) {
  if (r && selRect && Math.abs(r.x0 - selRect.x0) < 1 && Math.abs(r.y0 - selRect.y0) < 1 && Math.abs(r.x1 - selRect.x1) < 1 && Math.abs(r.y1 - selRect.y1) < 1) return;
  if (!r && !selRect) return;
  selRect = r;
  selListeners.forEach((l) => l());
}
/** Screen rectangle of the current selection, updated while the camera moves. */
export const selectionRect = {
  get: () => selRect,
  subscribe(l: () => void) {
    selListeners.add(l);
    return () => selListeners.delete(l);
  },
};

/** Pull arrow on the clicked face: where it stands on the screen and which way (px per metre) it points. */
export interface FaceHandle {
  x: number;
  y: number;
  dx: number;
  dy: number;
}
let handle: FaceHandle | null = null;
const handleListeners = new Set<() => void>();
function publishHandle(h: FaceHandle | null) {
  if (h === handle || (h && handle && Math.abs(h.x - handle.x) < 0.5 && Math.abs(h.y - handle.y) < 0.5 && Math.abs(h.dx - handle.dx) < 1 && Math.abs(h.dy - handle.dy) < 1)) return;
  handle = h;
  handleListeners.forEach((l) => l());
}
export const faceHandle = {
  get: () => handle,
  subscribe(l: () => void) {
    handleListeners.add(l);
    return () => handleListeners.delete(l);
  },
};

export type ViewName = 'top' | 'front' | 'right' | 'back' | 'left' | 'iso';

function closestOnSegment(a: Vec2, b: Vec2, p: Vec2): Vec2 {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 < 1e-18 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return { x: a.x + dx * t, y: a.y + dy * t };
}

/** Crossing point of two segments (not at shared ends), or null. */
function segmentCross(a: Vec2, b: Vec2, c: Vec2, d: Vec2): Vec2 | null {
  const r = { x: b.x - a.x, y: b.y - a.y };
  const q = { x: d.x - c.x, y: d.y - c.y };
  const den = r.x * q.y - r.y * q.x;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c.x - a.x) * q.y - (c.y - a.y) * q.x) / den;
  const u = ((c.x - a.x) * r.y - (c.y - a.y) * r.x) / den;
  if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return null;
  return { x: a.x + r.x * t, y: a.y + r.y * t };
}

interface Hit {
  kind: 'sketch' | 'solid';
  /** feature id to select (the sketch for sketches, the push/pull for solids) */
  id: string;
  profileId: string;
  face: Face;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  fillable: boolean;
  /** copy of a part that was hit (assemblies) */
  instance?: string;
}

/** Main light of the working view (without the sun study). */
const WORK_LIGHT = 1.7;

/** From this many bodies on, static bodies are merged per material and hovering skips the scene rebuild. */
const LARGE_MODEL = 60;

interface PlanSnap extends Vec2 {
  label: MessageKey;
  axis?: 'x' | 'z';
}

interface Palette {
  bg: number;
  gridMajor: number;
  gridMinor: number;
  solid: number;
  edge: number;
  accent: number;
  hover: number;
  sketch: number;
  /** fully defined sketch (SolidWorks: black) */
  defined: number;
  /** over defined sketch (SolidWorks: red) */
  over: number;
}

const PALETTES: Record<'dark' | 'light', Palette> = {
  dark: { bg: 0x15171c, gridMajor: 0x5b6475, gridMinor: 0x23262e, solid: 0xc3cad6, edge: 0x14181f, accent: 0x4f8cff, hover: 0x8db4ff, sketch: 0x4f8cff, defined: 0x111318, over: 0xff5c5c },
  light: { bg: 0xeef0f4, gridMajor: 0xb6bfcc, gridMinor: 0xdde0e6, solid: 0xdde2ea, edge: 0x2a2e36, accent: 0x2f6fed, hover: 0x6c9bf5, sketch: 0x2f6fed, defined: 0x15181e, over: 0xd93025 },
};

/** What the Smart Dimension tool can take: a sketch point, edge or circle, or a reference point (body corner, edge middle, point of another sketch) in the plane of the first pick. */
type DimCand =
  | { kind: 'pt'; sketchId: string; index: number; p: Vec2 }
  | { kind: 'seg'; sketchId: string; index: number }
  | { kind: 'circle'; sketchId: string }
  | { kind: 'ref'; p: Vec2 };

/** A relation glyph: beside a segment's middle or a point, `slot` of `count` glyphs at the same place. */
interface Glyph {
  el: HTMLElement;
  f: DimSketch;
  at: 'seg' | 'pt';
  index: number;
  slot: number;
  count: number;
  key: string;
  /** index in the sketch's constraint list; −1 for relations a rectangle has by itself */
  ci: number;
}

const GLYPH: Partial<Record<SketchConstraint['type'], string>> = {
  horizontal: '—', vertical: '|', parallel: '∥', perpendicular: '⊥', equal: '=', tangent: '◠', concentric: '◎',
  fix: '⚓', midpoint: '⊙', coincident: '●', onLine: '⋯', symmetric: '⇋',
};

/** Two sketches on the same plane (same height, or the same side face). */
function samePlane(a: DimSketch, b: DimSketch): boolean {
  if (!a.face && !b.face) return Math.abs((a.elevation ?? 0) - (b.elevation ?? 0)) < 1e-6;
  return !!a.face && !!b.face && JSON.stringify(a.face) === JSON.stringify(b.face);
}

/** Lift of a sketch drawing off its plane: about 0.2 % of its size, between 0.05 mm and 3 mm. */
export function sketchLift(points: Vec2[]): number {
  if (!points.length) return 0.003;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  return Math.min(0.003, Math.max(0.00005, size * 0.002));
}

/**
 * Snapping step from the zoom: the smallest round value (1 or 5 × 10ⁿ) that is still about 6 pixels on
 * screen, so points land on round numbers that match the grid you see, from 0.1 mm to 50 m.
 */
export function snapStepFor(distance: number, viewportPx = 900, fovDeg = 45): number {
  const pixel = (distance * 2 * Math.tan((fovDeg * Math.PI) / 360)) / Math.max(200, viewportPx);
  // about 4 px per step in a 1-2-5 series: fine enough for small parts (80 mm), still easy to hit round values
  const want = Math.max(0.0001, pixel * 4);
  const e = Math.pow(10, Math.floor(Math.log10(want)));
  const m = want / e;
  const step = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * e;
  return Math.round(step * 1e6) / 1e6;
}

/** Identity of a picked face / edge / corner (for hover changes). */
function subKey(el: SubElement | null): string {
  if (!el) return '';
  const pts = el.pts ?? el.center ?? [];
  return `${el.body}:${el.kind}:${pts.length}:${pts.slice(0, 6).map((v) => v.toFixed(6)).join(',')}`;
}

let dotTex: THREE.Texture | null = null;
/** Round dot for corner markers. */
function dotTexture(): THREE.Texture {
  if (dotTex) return dotTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(32, 32, 28, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 8;
  g.strokeStyle = 'rgba(255,255,255,0.0)';
  dotTex = new THREE.CanvasTexture(c);
  return dotTex;
}

/**
 * Size of the working scene, from the area and its unit: mm = a small part (about 20 cm across),
 * cm = furniture size, m and the architecture area = a house.
 */
export function sceneScale(s: { workspace: 'model' | 'arch'; displayUnit: string }): number {
  if (s.workspace === 'arch' || s.displayUnit === 'm') return 1;
  return s.displayUnit === 'cm' ? 0.25 : 0.022;
}

/** Start view: a small part on the desk, or a house on the plot. */
export function homePosition(scale: number): THREE.Vector3 {
  return new THREE.Vector3(9, 7, 11).multiplyScalar(scale);
}

/** Closest the camera gets when it frames the model ("Zoom fit", views). */
function minViewDistance(scale: number): number {
  return Math.max(0.1, 4 * scale);
}


const v3 = (p: { x: number; y: number; z: number }) => new THREE.Vector3(p.x, p.y, p.z);
/** from this many equal bodies on, copies are drawn instanced */
const INSTANCE_MIN = 4;

export class Viewport {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private model = new THREE.Group();
  private grid = new THREE.Group();
  private snapMarker: THREE.Mesh;
  private checkMarker: THREE.Mesh;
  private raycaster = new THREE.Raycaster();
  private mouse = new THREE.Vector2();
  private ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private hover: Hit | null = null;
  private downAt: { x: number; y: number } | null = null;
  private pp: { anchor: THREE.Vector3; axis: THREE.Vector3; baseTop: number; onFace?: boolean } | null = null;
  private lastSnap: PlanSnap | null = null;
  private lineMaterials: LineMaterial[] = [];
  private guide: THREE.Line;
  /** the chosen main sketch plane (Oben/Vorne/Rechts), shown while drawing */
  private planeShow: THREE.Group;
  /** the three main planes to start a sketch on (shown while the model has no body, or on request) */
  private refPlanes = new THREE.Group();
  private refHover: string | null = null;
  private refLang = '';
  private gripGroup = new THREE.Group();
  private grips: { featureId: string; index: number; p: Vec2; elevation: number; face?: SketchFace }[] = [];
  private hoverGrip = -1;
  /** control-cage points of the selected SubD body (world positions) */
  private cageGrips: { featureId: string; vertex: number; p: THREE.Vector3 }[] = [];
  private hoverCage = -1;
  private cagePlane = new THREE.Plane();
  private cageGrab = new THREE.Vector3();
  /** dragging an assembly part: level plane through the grabbed point */
  private partPlane = new THREE.Plane();
  private partGrab = new THREE.Vector3();
  /** world Y of the plane the drawing tools work on (0 = ground, or a top face) */
  private planeY = 0;
  /** drawing on a side face of a body instead of a horizontal plane */
  private face: SketchFace | null = null;
  private dimLayer: HTMLDivElement;
  private partLabels: PartLabels;
  private pmiLabels: PmiLabels;
  private dims: { d: Dimension; el: HTMLElement }[] = [];
  /** relation glyphs of the selected sketch (SolidWorks shows them beside the lines while sketching) */
  private glyphs: Glyph[] = [];
  private selGlyph = '';
  private editingDim = false;
  /** lines of the dimensions (SVG over the model) */
  private dimSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  /** Smart Dimension tool: what is under the mouse, the first picked point, the dimension being placed */
  private dimTool: { hover: DimCand | null; first: (DimCand & { kind: 'pt' }) | null; second: Vec2 | null; placing: { sketchId: string; dim: SketchDim } | null; editNew: boolean } = { hover: null, first: null, second: null, placing: null, editNew: false };
  private last: Partial<AppState> = {};
  private gizmo: HTMLCanvasElement;
  private gizmoQuat = new THREE.Quaternion(0, 0, 0, 0);
  private gizmoEnds: { view: string; x: number; y: number; quad?: [number, number][] }[] = [];
  private gizmoHover: string | null = null;
  /** drag on the axis cross: turns the view (no middle mouse needed) */
  private gizmoDrag: { x: number; y: number; moved: boolean } | null = null;
  private navHint!: HTMLDivElement;
  private frameNo = 0;
  /** face / edge / corner under the mouse (selection filter) and the picked ones, drawn on top */
  private subHover: SubElement | null = null;
  /** dots that keep their size on screen */
  private pxDots: THREE.Mesh[] = [];
  private subGroup = new THREE.Group();
  private triCache = new WeakMap<THREE.Object3D, TriMesh>();
  private edgeCache = new WeakMap<THREE.Object3D, EdgeGraph>();
  private gridPlane: THREE.Mesh | null = null;
  /** after loading a model the camera fits it, also when the CAD kernel delivers bodies a bit later */
  private fitUntil = 0;
  private longPress = 0;
  /** world box of the selection (for the action bar next to it) */
  private selBox: THREE.Box3 | null = null;
  private yAxis: THREE.Line | null = null;
  private sun!: THREE.DirectionalLight;
  private shadowCatcher!: THREE.Mesh<THREE.PlaneGeometry, THREE.ShadowMaterial>;
  private ao: AmbientOcclusion | null = null;
  /** wide accent outlines of the selected bodies (not bodies themselves: never picked, no depth shade) */
  private outlines = new Map<number, LineMaterial>();
  private photo: PhotoRenderer | null = null;
  private tour: { pos: THREE.CatmullRomCurve3; tgt: THREE.CatmullRomCurve3; start: number; ms: number; resolve: () => void } | null = null;
  /** highlighted edge while picking single edges for a fillet */
  private edgeMarks = new THREE.Group();
  /** measure tool: points and the line between them */
  private measureGroup = new THREE.Group();
  private capMaterial = new THREE.MeshBasicMaterial({ color: 0x33302c, side: THREE.BackSide });
  private edgeHover = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xffb020, depthTest: false }));
  private anim: { from: THREE.Vector3; to: THREE.Vector3; tFrom: THREE.Vector3; tTo: THREE.Vector3; start: number } | null = null;
  private disposed = false;
  private unsubscribe: () => void;
  private unsubKernel: () => void;
  private ro: ResizeObserver;

  constructor(private container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // keeps material colours true (ACES turns them pale)
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.domElement.setAttribute('data-testid', 'viewport-canvas');
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.01, 2000);
    // modelling starts at part size (about 25 cm across), architecture at house size
    this.camera.position.copy(homePosition(sceneScale(getState())));

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.15;
    this.controls.screenSpacePanning = true;
    this.controls.zoomToCursor = true;
    // like SolidWorks: the view turns all the way round, also from below
    this.controls.minPolarAngle = 0.002;
    this.controls.maxPolarAngle = Math.PI - 0.002;
    // turning is done here (about the point under the mouse, with a short glide); OrbitControls zooms and pans
    this.renderer.domElement.addEventListener('pointerdown', this.onOrbitDown, { capture: true });

    const hemi = new THREE.HemisphereLight(0xffffff, 0x7d8590, 0.3);
    const sun = new THREE.DirectionalLight(0xfffaf2, WORK_LIGHT);
    sun.position.set(7, 30, 5);
    this.sun = sun;
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera as THREE.OrthographicCamera;
    sc.left = sc.bottom = -30;
    sc.right = sc.top = 30;
    sun.shadow.bias = -0.0005;
    sun.shadow.radius = 3;
    const shadowCatcher = (this.shadowCatcher = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ opacity: 0.1 })));
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.receiveShadow = true;
    shadowCatcher.position.y = -0.001;
    this.scene.add(hemi, sun, shadowCatcher, this.grid, this.model, this.gripGroup, this.subGroup);
    // soft studio reflections, so metals and glossy materials do not turn black
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(studioScene(), 0.01).texture;
    this.scene.environmentIntensity = 0.95;
    pmrem.dispose();

    this.snapMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.72, 1, 32),
      new THREE.MeshBasicMaterial({ color: 0xffb020, depthTest: false, side: THREE.DoubleSide }),
    );
    this.snapMarker.rotation.x = -Math.PI / 2;
    this.snapMarker.renderOrder = 10;
    this.snapMarker.visible = false;
    this.scene.add(this.snapMarker);
    // design check: where the shown finding is (a ring that always faces the camera)
    this.checkMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.6, 1, 40),
      new THREE.MeshBasicMaterial({ color: 0xe5484d, depthTest: false, side: THREE.DoubleSide, transparent: true, opacity: 0.95 }),
    );
    this.checkMarker.renderOrder = 11;
    this.checkMarker.visible = false;
    this.scene.add(this.checkMarker);

    const planeSize = 6;
    this.planeShow = new THREE.Group();
    this.planeShow.add(
      new THREE.Mesh(new THREE.PlaneGeometry(planeSize, planeSize), new THREE.MeshBasicMaterial({ color: 0x4f8cff, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false })),
      new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => new THREE.Vector3((x * planeSize) / 2, (y * planeSize) / 2, 0))),
        new THREE.LineBasicMaterial({ color: 0x4f8cff, transparent: true, opacity: 0.6 }),
      ),
    );
    this.planeShow.visible = false;
    this.scene.add(this.planeShow);
    this.refPlanes.visible = false;
    this.refPlanes.renderOrder = 2;
    this.scene.add(this.refPlanes);

    this.guide = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineDashedMaterial({ color: 0xe5484d, dashSize: 0.15, gapSize: 0.1, depthTest: false }),
    );
    this.guide.renderOrder = 9;
    this.guide.visible = false;
    this.scene.add(this.guide);
    this.edgeHover.renderOrder = 11;
    this.edgeHover.visible = false;
    this.scene.add(this.edgeHover, this.edgeMarks, this.measureGroup);
    this.raycaster.params.Line2 = { threshold: 6 };

    const el = this.renderer.domElement;
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('pointerleave', this.onPointerLeave);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    // a right (or middle) press on a small pop-up over the model (action bar, measure labels, docked
    // windows' empty spots) turns or moves the view as if it hit the model: hand it on to the canvas
    const passThrough = (e: PointerEvent) => {
      if (e.button === 0 || !(e.target instanceof Element) || e.target === el) return;
      if (!e.target.closest('.action-bar, .dim-layer, .quick') || e.target.closest('input, select, textarea')) return;
      e.preventDefault();
      e.stopPropagation();
      const init: PointerEventInit = { bubbles: true, cancelable: true, composed: true, clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY, button: e.button, buttons: e.buttons, pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: e.isPrimary, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, altKey: e.altKey, metaKey: e.metaKey };
      el.dispatchEvent(new PointerEvent('pointerdown', init));
    };
    window.addEventListener('pointerdown', passThrough, true);
    window.addEventListener('contextmenu', (e) => {
      if (e.target instanceof Element && e.target.closest('.action-bar, .dim-layer, .quick') && !e.target.closest('input, select, textarea')) e.preventDefault();
    }, true);

    this.dimLayer = document.createElement('div');
    this.dimLayer.className = 'dim-layer';
    this.dimSvg.classList.add('dim-svg');
    container.appendChild(this.dimLayer);
    this.partLabels = new PartLabels(container);
    this.pmiLabels = new PmiLabels(container);

    // axis triad bottom left: shows how the model is turned, click an axis for that view
    this.gizmo = document.createElement('canvas');
    this.gizmo.className = 'gizmo';
    this.gizmo.setAttribute('role', 'img');
    this.gizmo.setAttribute('data-testid', 'gizmo');
    this.gizmo.addEventListener('click', this.onGizmoClick);
    this.gizmo.addEventListener('pointermove', this.onGizmoMove);
    this.gizmo.addEventListener('pointerdown', this.onGizmoDown);
    this.gizmo.addEventListener('pointerup', this.onGizmoUp);
    container.appendChild(this.gizmo);
    // always visible: how to turn and move the view (the first thing people look for)
    this.navHint = document.createElement('div');
    this.navHint.className = 'nav-hint';
    this.navHint.setAttribute('data-testid', 'nav-hint');
    container.appendChild(this.navHint);

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    this.resize();

    this.unsubscribe = subscribe(() => this.sync());
    this.unsubKernel = kernel.onChange(() => {
      const st = getState();
      this.buildModel(st);
      this.publishKernelState(st);
      if (performance.now() < this.fitUntil) this.setView('iso');
      if (this.photo) this.photo.setModel(this.model, this.sun.position.clone().sub(this.sun.target.position), this.camera);
    });
    this.sync(true);
    // first frame one frame later: the browser paints the interface before the shaders compile
    requestAnimationFrame(() => setTimeout(this.loop, 0));
    // for end-to-end tests: screen position of a world point
    (window as unknown as { __forma?: object }).__forma = {
      project: (x: number, y: number, z: number) => {
        const v = new THREE.Vector3(x, y, z).project(this.camera);
        const r = this.renderer.domElement.getBoundingClientRect();
        return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
      },
      /** camera position and orbit target (tests) */
      camera: () => ({ position: this.camera.position.toArray(), target: this.controls.target.toArray() }),
      /** put the camera at a position looking at a target (tests, screenshots) */
      lookAt: (pos: [number, number, number], target: [number, number, number]) => {
        this.camera.position.set(...pos);
        this.controls.target.set(...target);
        this.camera.lookAt(this.controls.target);
        this.controls.update();
      },
      /** features of the document (tests) */
      features: () => getState().doc.features,
      gizmoPoint: (key: string) => this.gizmoPoint(key),
      state: () => ({ draft: getState().draft, workPlane: getState().workPlane, sketchOn: getState().sketchOn, tool: getState().tool }),
      /** current selection (tests) */
      selection: () => getState().selection,
      /** assembly parts (tests) */
      parts: () => getState().doc.parts ?? [],
      /** size of all bodies together (tests) */
      modelSize: () => {
        const box = new THREE.Box3();
        this.model.traverse((o) => {
          if (o instanceof THREE.Mesh && o.userData.kind === 'solid') box.expandByObject(o);
        });
        const v = box.getSize(new THREE.Vector3());
        return [v.x, v.y, v.z];
      },
      /** triangles of all bodies (tests) */
      buildMs: () => this.lastBuildMs,
      drawingSnaps: () => getState().drawingSheet?.snaps ?? [],
      /** draw calls and GPU geometries of the last frame */
      renderInfo: () => ({ calls: this.lastCalls, geometries: this.renderer.info.memory.geometries, objects: this.model.children.length }),
      triangles: () => {
        let n = 0;
        this.model.traverse((o) => {
          if (o instanceof THREE.Mesh && o.userData.kind === 'solid') {
            const g = o.geometry as THREE.BufferGeometry;
            n += (g.index ? g.index.count : g.attributes.position.count) / 3;
          }
        });
        return n;
      },
    };
  }

  dispose() {
    this.disposed = true;
    this.unsubscribe();
    this.unsubKernel();
    this.ro.disconnect();
    this.controls.dispose();
    this.clearGroup(this.model);
    this.clearGroup(this.grid);
    this.photo?.dispose();
    this.ao?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.dimLayer.remove();
    this.partLabels.dispose();
    this.pmiLabels.dispose();
    this.gizmo.remove();
    this.navHint.remove();
  }

  // ---------- state → scene ----------

  private sync(force = false) {
    const s = getState();
    if (force || s.theme !== this.last.theme) this.buildGrid(s.theme);
    if (force || s.theme !== this.last.theme || s.sunHour !== this.last.sunHour) this.setBackdrop(s);
    if (force || s.depthShade !== this.last.depthShade) this.setDepthShade(s);
    if (force || s.tool !== this.last.tool || s.navPreset !== this.last.navPreset) this.applyToolControls(s);
    if (force || s.sunHour !== this.last.sunHour) {
      this.sun.target.position.set(0, 0, 0);
      // working light from high up: short, soft contact shadows that do not cover the plan view
      if (s.sunHour === null) this.sun.position.set(7, 30, 5);
      else {
        const d = sunDirection(s.sunHour);
        this.sun.position.set(d.x * 30, d.y * 30, d.z * 30);
      }
      this.sun.intensity = s.sunHour === null ? WORK_LIGHT : 2.2;
      this.fitShadow();
    }
    if (force || s.measure !== this.last.measure) this.buildMeasure(s);
    if (force || s.subSel !== this.last.subSel || s.pickFilter !== this.last.pickFilter || s.theme !== this.last.theme || s.doc !== this.last.doc) {
      if ((s.pickFilter === 'body' && s.pickFilter !== this.last.pickFilter) || s.doc !== this.last.doc) this.subHover = null;
      this.drawSub(s);
    }
    const storeyChanged = s.activeStorey !== this.last.activeStorey || s.onlyActiveStorey !== this.last.onlyActiveStorey;
    this.grid.position.y = s.onlyActiveStorey ? activeElevation(s) : 0;
    if (force || storeyChanged || s.doc !== this.last.doc || s.draft !== this.last.draft || s.selection !== this.last.selection || s.theme !== this.last.theme || s.zebra !== this.last.zebra || s.analysis !== this.last.analysis || s.explode !== this.last.explode || s.femOpen !== this.last.femOpen || s.fem !== this.last.fem || s.camOpen !== this.last.camOpen || s.motion.open !== this.last.motion?.open || s.foil !== this.last.foil) {
      this.buildModel(s);
      if (force || s.doc !== this.last.doc) this.publishKernelState(s);
    }
    if (force || s.stage !== this.last.stage || s.doc !== this.last.doc || s.theme !== this.last.theme || s.sunHour !== this.last.sunHour || s.workspace !== this.last.workspace || s.zebra !== this.last.zebra || s.analysis !== this.last.analysis || s.femOpen !== this.last.femOpen) this.syncStage(s);
    if (force || s.doc !== this.last.doc || s.draft !== this.last.draft || s.selection !== this.last.selection || s.tool !== this.last.tool || s.displayUnit !== this.last.displayUnit || s.lang !== this.last.lang) {
      this.buildDims(s);
    }
    if (force || s.photo !== this.last.photo || (s.photo && (s.doc !== this.last.doc || s.sunHour !== this.last.sunHour || storeyChanged))) {
      if (s.photo) {
        this.hover = null;
        this.photo ??= new PhotoRenderer(this.renderer);
        this.photo.setDenoise(s.photoDenoise);
        this.photo.useEnvironment(s.photoEnv);
        this.photo.setModel(this.model, this.sun.position.clone().sub(this.sun.target.position), this.camera);
      } else if (this.photo) {
        this.photo.dispose();
        this.photo = null;
      }
      this.dimLayer.style.display = s.photo ? 'none' : '';
      this.renderer.domElement.toggleAttribute('data-photo', s.photo);
    }
    if (this.photo && !force && s.photo === this.last.photo && (s.photoEnv !== this.last.photoEnv || s.photoDenoise !== this.last.photoDenoise)) {
      this.photo.setDenoise(s.photoDenoise);
      if (s.photoEnv !== this.last.photoEnv) this.photo.setEnvironment(s.photoEnv);
      else this.photo.restart();
      this.renderer.domElement.setAttribute('data-photo-env', s.photoEnv);
    }
    if (force || s.section !== this.last.section) {
      const sec = s.section;
      const normal = !sec ? null : sec.axis === 'y' ? new THREE.Vector3(0, -1, 0) : sec.axis === 'x' ? new THREE.Vector3(-1, 0, 0) : new THREE.Vector3(0, 0, -1);
      this.renderer.clippingPlanes = sec && normal ? [new THREE.Plane(normal, sec.pos)] : [];
      this.renderer.domElement.setAttribute('data-section', sec ? `${sec.axis}:${sec.pos.toFixed(2)}` : '');
      if (!!sec !== !!this.last.section) this.buildModel(s);
    }
    if (force || s.zebra !== this.last.zebra) this.renderer.domElement.toggleAttribute('data-zebra', s.zebra);
    if (force || s.analysis !== this.last.analysis) this.renderer.domElement.setAttribute('data-analysis', s.analysis?.kind ?? '');
    if (!force && (s.femOpen !== this.last.femOpen || s.camOpen !== this.last.camOpen || s.printOpen !== this.last.printOpen || s.sheetPx !== this.last.sheetPx)) this.resize();
    if (!s.edgePick) this.edgeHover.visible = false;
    if (force || s.doc !== this.last.doc || s.edgePick !== this.last.edgePick) this.buildEdgeMarks(s);
    if (s.draft?.kind !== 'grip' && s.draft?.kind !== 'cage' && s.draft?.kind !== 'partMove') this.controls.enabled = true;
    const onFace = s.sketchOn && !s.sketchOn.plane ? s.sketchOn : null;
    this.planeShow.visible = (s.workPlane !== 'auto' || !!onFace) && this.isDrawingTool(s.tool) && s.tool !== 'stair' && !s.wallMode;
    if (this.planeShow.visible) {
      const face = onFace ? onFace.face ?? null : s.workPlane === 'auto' ? null : workPlaneFace(s.workPlane, s.planeOffset, s.planeAngle);
      if (onFace && !face) {
        this.planeShow.matrixAutoUpdate = true;
        this.planeShow.position.set(0, (onFace.y ?? 0) + 0.0005, 0);
        this.planeShow.rotation.set(-Math.PI / 2, 0, 0);
      } else if (face) {
        const ax = faceAxes(face);
        this.planeShow.matrixAutoUpdate = false;
        this.planeShow.matrix.makeBasis(v3(ax.u), v3(ax.v), v3(ax.n)).setPosition(ax.o.x, ax.o.y, ax.o.z);
        this.planeShow.matrixWorldNeedsUpdate = true;
      } else {
        this.planeShow.matrixAutoUpdate = true;
        this.planeShow.position.set(0, activeElevation(s) + s.planeOffset + 0.002, 0);
        this.planeShow.rotation.set(-Math.PI / 2, 0, 0);
      }
    }
    this.syncRefPlanes(s);
    if (force || s.doc !== this.last.doc || s.quick !== this.last.quick || s.photo !== this.last.photo) this.syncHoleDecor(s);
    if (force || s.doc !== this.last.doc || s.labels !== this.last.labels || s.photo !== this.last.photo) this.syncLabels(s);
    if (force || s.doc !== this.last.doc || s.photo !== this.last.photo || s.lang !== this.last.lang || s.workspace !== this.last.workspace || s.explode !== this.last.explode) this.syncPmi(s);
    if (force || s.check !== this.last.check || s.photo !== this.last.photo) this.syncCheckMarker(s);
    if (s.inputMode !== this.last.inputMode && !force) this.navHint.textContent = this.navText(s);
    if (!this.isDrawingTool(s.tool) && s.draft?.kind !== 'grip') {
      this.snapMarker.visible = false;
      this.guide.visible = false;
    }
    // switching area with an empty model: jump to that area's scale (part vs. house)
    if (this.last.workspace && (s.workspace !== this.last.workspace || s.displayUnit !== this.last.displayUnit) && !s.doc.features.length) {
      const scale = sceneScale(s);
      const goal = this.viewDirection().multiplyScalar(homePosition(scale).length());
      // measured against where a running view change will end: halfway there the result would depend on the speed of the computer
      const now = this.anim ? this.anim.to.distanceTo(this.anim.tTo) : this.camDistance();
      if (Math.abs(goal.length() - now) > now * 0.3) this.animateTo(goal, new THREE.Vector3());
    }
    if (force || s.lang !== this.last.lang) {
      this.gizmo.setAttribute('aria-label', translateUi('gizmo.label'));
      this.gizmo.title = translateUi('gizmo.label');
    }
    if (force || s.lang !== this.last.lang || s.theme !== this.last.theme) requestAnimationFrame(() => this.drawGizmo(true));
    if (s.fitRequest !== (this.last.fitRequest ?? 0)) {
      this.fitUntil = performance.now() + 4000;
      this.setView('iso');
    }
    this.last = { sheetPx: s.sheetPx, femOpen: s.femOpen, stage: s.stage, depthShade: s.depthShade, subSel: s.subSel, pickFilter: s.pickFilter, fitRequest: s.fitRequest, labels: s.labels, workspace: s.workspace, theme: s.theme, tool: s.tool, doc: s.doc, draft: s.draft, selection: s.selection, navPreset: s.navPreset, displayUnit: s.displayUnit, lang: s.lang, activeStorey: s.activeStorey, onlyActiveStorey: s.onlyActiveStorey, sunHour: s.sunHour, photo: s.photo, photoEnv: s.photoEnv, photoDenoise: s.photoDenoise, edgePick: s.edgePick, measure: s.measure, section: s.section, zebra: s.zebra, analysis: s.analysis, explode: s.explode, camOpen: s.camOpen, printOpen: s.printOpen };
  }

  /**
   * Mouse mapping per navigation preset. OrbitControls swaps rotate/pan when Shift/Ctrl is held,
   * which gives the Shift/Ctrl + middle mouse behaviour of the other programs for free.
   */
  private applyToolControls(s: AppState) {
    const none = null as unknown as THREE.MOUSE;
    const forma = s.navPreset === 'forma';
    const middlePans = forma || s.navPreset === 'fusion' || s.navPreset === 'autocad';
    // FORMA (Leonard's choice): the right mouse moves the view in every tool, the middle mouse turns it like
    // SolidWorks (left drag in the select tool too). Shift + right turns, for touchpads without a middle
    // button. A right click without moving still opens the quick menu.
    this.navButtons = {
      LEFT: s.tool === 'select' && forma ? THREE.MOUSE.ROTATE : none,
      MIDDLE: middlePans && !forma ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE,
      RIGHT: THREE.MOUSE.PAN,
    };
    // buttons that turn the view are handled by the own orbit (onOrbitDown); OrbitControls keeps pan and zoom
    const own = (b: THREE.MOUSE) => (b === THREE.MOUSE.ROTATE ? none : b);
    this.controls.mouseButtons = { LEFT: own(this.navButtons.LEFT), MIDDLE: own(this.navButtons.MIDDLE), RIGHT: own(this.navButtons.RIGHT) };
    this.navHint.textContent = this.navText(s);
    this.renderer.domElement.style.cursor = s.tool === 'select' ? 'default' : 'crosshair';
    if (!s.draft) this.pp = null;
    this.lastSnap = null;
    this.hover = null;
  }

  /** How to turn and move the view right now (with the select tool the left button turns, too). */
  private navText(s: AppState): string {
    if (s.inputMode === 'touch') return translateUi('navhint.touch');
    return translateUi((s.navPreset === 'forma' && s.tool === 'select' ? 'navhint.forma.select' : `navhint.${s.navPreset}`) as never);
  }

  private clearGroup(g: THREE.Group) {
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.geometry?.userData.shared) m.geometry?.dispose();
      if (o instanceof THREE.InstancedMesh) o.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      // shared materials live in the caches of the scene builder
      if (Array.isArray(mat)) mat.forEach((x) => !x.userData.shared && x.dispose());
      else if (!mat?.userData.shared) mat?.dispose();
    });
    g.clear();
  }

  private gridMaterial: THREE.ShaderMaterial | null = null;

  /**
   * Calm gradient behind the model; with the sun study the sky of that hour.
   * Without a graphics card a plain colour: the full-screen gradient costs a tenth of every frame there.
   */
  private setBackdrop(s: AppState) {
    if (this.scene.background instanceof THREE.Texture) this.scene.background.dispose();
    if (s.sunHour !== null) this.scene.background = backdropTexture(skyBackdrop(s.sunHour, s.theme));
    else this.scene.background = hasGpu(this.renderer) ? backdropTexture(BACKDROPS[s.theme]) : new THREE.Color(BACKDROPS[s.theme].middle);
    this.shadowCatcher.material.opacity = s.theme === 'dark' ? 0.42 : 0.2;
  }

  private stage: Stage | null = null;
  /** the surroundings were switched off because frames took too long (automatic setting only) */
  private stageTooSlow = false;

  get stageOn() {
    return !!this.stage;
  }

  /** Studio floor, meadow or hall behind the model: automatic with a graphics card, or as the user set it. */
  private syncStage(s: AppState) {
    const on = s.stage === 'on' || (s.stage === 'auto' && !this.stageTooSlow && hasGpu(this.renderer));
    // results are read by their colours, a calm background helps there
    const calm = s.femOpen || !!s.analysis || s.zebra;
    if (!on || calm) {
      this.stage?.dispose();
      this.stage = null;
      this.renderer.domElement.removeAttribute('data-stage');
      return;
    }
    if (!this.stage) {
      this.stage = new Stage();
      this.scene.add(this.stage.group);
    }
    const box = this.modelBounds();
    const kind: StageKind = stageKind(s.doc, s.workspace, box.getSize(new THREE.Vector3()).length());
    const d = sunDirection(s.sunHour ?? 11);
    this.stage.update({ kind, theme: s.theme, sun: new THREE.Vector3(d.x, d.y, d.z), low: s.sunHour === null ? 0 : Math.min(1, Math.abs(s.sunHour - 13) / 7) ** 3 }, box);
    this.renderer.domElement.setAttribute('data-stage', kind);
  }

  private slowFrames = 0;
  private lastFrameAt = 0;

  /** Steps back on weaker computers: 60 frames in a row under 25 pictures per second end the automatic surroundings. */
  private watchSpeed() {
    const now = performance.now();
    const ms = now - this.lastFrameAt;
    this.lastFrameAt = now;
    if (!this.stage || getState().stage !== 'auto' || this.stageTooSlow || document.hidden) return;
    this.slowFrames = ms > 40 && ms < 1000 ? this.slowFrames + 1 : 0;
    if (this.slowFrames < 60) return;
    this.stageTooSlow = true;
    this.syncStage(getState());
  }

  /** Soft shade in corners: automatic with a graphics card, or as the user set it. */
  private setDepthShade(s: AppState) {
    const on = s.depthShade === 'on' || (s.depthShade === 'auto' && hasGpu(this.renderer));
    if (on && !this.ao) {
      this.ao = new AmbientOcclusion(this.renderer);
      this.ao.resize(this.container.clientWidth || 1, this.container.clientHeight || 1);
    } else if (!on) {
      this.ao?.dispose();
      this.ao = null;
    }
    this.renderer.domElement.toggleAttribute('data-depth-shade', on);
  }

  private drawDepthShade(force = false) {
    if (!this.ao) return;
    const bodies = this.model.children.filter((o) => o.visible && (o as THREE.Mesh).isMesh && ['solid', 'merged', 'instanced'].includes(o.userData.kind));
    // colour analyses and results are read by their colours: no shade over them
    const s = getState();
    if (!bodies.length || s.zebra || s.analysis || s.femOpen) return;
    this.ao.render(this.model, bodies, this.camera, this.camDistance(), force);
  }

  /** Infinite, anti-aliased shader grid that adapts to the zoom, with colored X/Z axes and a soft fade. */
  private buildGrid(theme: 'dark' | 'light') {
    const p = PALETTES[theme];
    this.clearGroup(this.grid);
    this.gridMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uColor: { value: new THREE.Color(p.gridMajor) },
        uCell: { value: 0.001 },
        uDist: { value: 1 },
      },
      vertexShader: `
        varying vec3 vPos;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vPos = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      // Four grid levels (×1, ×10, ×100, ×1000). Each level fades in by its size on screen: lines closer
      // than a few pixels disappear (no moiré, no grey haze), wide cells get stronger lines. The whole grid
      // fades softly into the background with distance, so there is no hard edge.
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uCell;
        uniform float uDist;
        varying vec3 vPos;
        float level(vec2 p, float size) {
          vec2 c = p / size;
          vec2 fw = fwidth(c);
          float px = 1.0 / max(max(fw.x, fw.y), 1e-6);
          vec2 g = abs(fract(c - 0.5) - 0.5) / max(fw, vec2(1e-6));
          float l = 1.0 - min(min(g.x, g.y), 1.0);
          float vis = smoothstep(5.0, 12.0, px);
          float strength = mix(0.22, 0.9, smoothstep(12.0, 140.0, px));
          return l * vis * strength;
        }
        void main() {
          float d = length(vPos - cameraPosition);
          float fade = 1.0 - smoothstep(uDist * 1.5, uDist * 9.0, d);
          float a = max(max(level(vPos.xz, uCell), level(vPos.xz, uCell * 10.0)), max(level(vPos.xz, uCell * 100.0), level(vPos.xz, uCell * 1000.0)));
          vec4 col = vec4(uColor, a * fade);
          vec2 fw = fwidth(vPos.xz);
          float ax = 1.0 - min(abs(vPos.z) / (fw.y * 1.2), 1.0);
          float az = 1.0 - min(abs(vPos.x) / (fw.x * 1.2), 1.0);
          col = mix(col, vec4(0.90, 0.28, 0.30, 0.62 * fade), ax);
          col = mix(col, vec4(0.24, 0.61, 1.00, 0.62 * fade), az);
          if (col.a < 0.004) discard;
          gl_FragColor = col;
        }`,
    });
    // a unit square, moved under the camera and scaled with the zoom every frame: a fixed 4 km plane loses
    // float precision in its interpolated positions, which showed as stair steps in a millimetre grid
    const plane = (this.gridPlane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.gridMaterial));
    plane.rotation.x = -Math.PI / 2;
    plane.renderOrder = -1;
    const yAxis = (this.yAxis = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1.5, 0)]),
      new THREE.LineBasicMaterial({ color: 0x30a46c }),
    ));
    this.grid.add(plane, yAxis);
  }

  private isDrawingTool(tool: AppState['tool']) {
    return tool === 'rect' || tool === 'line' || tool === 'circle' || tool === 'stair';
  }

  /** World point of a sketch point: on the current side face, or in plan at the current drawing height. */
  private wp(p: Vec2, off = 0, face: SketchFace | null = this.face): THREE.Vector3 {
    if (face) {
      const w = faceToWorld(face, p, off);
      return new THREE.Vector3(w.x, w.y, w.z);
    }
    return new THREE.Vector3(p.x, this.planeY + off, p.y);
  }

  private fatLine(points: Vec2[], closed: boolean, color: number, width: number, y = 0.003, face?: SketchFace) {
    const pts = closed ? [...points, points[0]] : points;
    const geo = new LineGeometry();
    geo.setPositions(pts.flatMap((p) => (face ? this.wp(p, y, face).toArray() : [p.x, y, p.y])));
    const mat = new LineMaterial({ color, linewidth: width, worldUnits: false });
    const size = this.renderer.getSize(new THREE.Vector2());
    mat.resolution.set(size.x, size.y);
    this.lineMaterials.push(mat);
    const line = new Line2(geo, mat);
    line.computeLineDistances();
    line.renderOrder = 2;
    return line;
  }

  /** materials and plain geometries are reused between scene builds (large models rebuild fast) */
  private matCache = new Map<string, THREE.MeshStandardMaterial>();
  private geoCache = new Map<string, THREE.BufferGeometry>();
  private edgeGeoCache = new WeakMap<THREE.BufferGeometry, Map<number, THREE.EdgesGeometry>>();
  private edgeMats = new Map<number, THREE.LineBasicMaterial>();

  private material(id: string | undefined, look: { base: number; accent: number; hover: number }, state: 'normal' | 'selected' | 'hover', doubleSide = false) {
    const key = `${id ?? ''}|${look.base}|${look.accent}|${look.hover}|${state}|${doubleSide ? 2 : 1}`;
    let m = this.matCache.get(key);
    if (!m) {
      m = bodyMaterial(id, look, state);
      if (doubleSide) m.side = THREE.DoubleSide;
      m.userData.shared = true;
      this.matCache.set(key, m);
    }
    return m;
  }

  private geometry(solid: SolidShape, make: () => THREE.BufferGeometry) {
    const key = JSON.stringify([solid.frame, solid.sweep, solid.revolve, solid.side, solid.subd, solid.box, solid.outline, solid.y0, solid.y1]);
    let g = this.geoCache.get(key);
    if (!g) {
      if (this.geoCache.size > 4000) {
        for (const old of this.geoCache.values()) old.dispose();
        this.geoCache.clear();
      }
      g = make();
      g.userData.shared = true;
      this.geoCache.set(key, g);
    }
    return g;
  }

  private edges(geo: THREE.BufferGeometry, angle: number) {
    let byAngle = this.edgeGeoCache.get(geo);
    if (!byAngle) this.edgeGeoCache.set(geo, (byAngle = new Map()));
    let e = byAngle.get(angle);
    if (!e) {
      e = new THREE.EdgesGeometry(geo, angle);
      if (geo.userData.shared) e.userData.shared = true;
      byAngle.set(angle, e);
    }
    return e;
  }

  private edgeMaterial(color: number) {
    let m = this.edgeMats.get(color);
    if (!m) {
      m = new THREE.LineBasicMaterial({ color });
      m.userData.shared = true;
      this.edgeMats.set(color, m);
    }
    return m;
  }

  /** Selected body: its edges as wide accent lines, so its own material stays readable. */
  private addOutline(mesh: THREE.Mesh, edges: THREE.BufferGeometry, color: number) {
    const pos = edges.getAttribute('position');
    if (!pos || pos.count > 60000) return;
    let mat = this.outlines.get(color);
    if (!mat) {
      mat = new LineMaterial({ color, linewidth: 2.4, worldUnits: false });
      mat.userData.shared = true;
      this.outlines.set(color, mat);
    }
    const size = this.renderer.getSize(new THREE.Vector2());
    mat.resolution.set(size.x, size.y);
    const line = new LineSegments2(new LineSegmentsGeometry().setPositions(pos.array as Float32Array), mat);
    line.raycast = () => {};
    line.userData = { kind: 'outline' };
    mesh.add(line);
  }

  private plainSolid(solid: SolidShape, s: AppState, p: Palette) {
    const selected = this.isSolidSelected(solid, s);
    const look = { base: p.solid, accent: p.accent, hover: p.hover };
    const base = this.material(solid.material, look, selected ? 'selected' : 'normal');
    // parts of stairs and roof infills pick and highlight as the whole stair / roof
    const pickId = solid.copyOf ?? (solid.fixed && solid.id.includes(':') ? solid.profileId : solid.id);
    const hover = this.hover && this.hover.kind === 'solid' && this.hover.id === pickId ? this.hover : null;
    const hoverMat = () => this.material(solid.material, look, 'hover');
    const h = solid.y1 - solid.y0;
    let mesh: THREE.Mesh;
    let geo: THREE.BufferGeometry;
    if (solid.frame) {
      const fr = solid.frame;
      geo = this.geometry(solid, () => {
        const g = frameGeometry(fr);
        boxProjectUVs(g);
        return g;
      });
      mesh = new THREE.Mesh(geo, hover ? hoverMat() : base);
    } else if (solid.sweep) {
      const sw = solid.sweep;
      geo = this.geometry(solid, () => {
        const curve = new THREE.CatmullRomCurve3(sw.pathPoints.map((q) => new THREE.Vector3(q.x, sw.elevation, q.y)), sw.closed, 'centripetal');
        const g = new THREE.TubeGeometry(curve, Math.max(16, sw.pathPoints.length * 4), Math.max(0.01, sw.radius), 16, sw.closed);
        boxProjectUVs(g);
        return g;
      });
      mesh = new THREE.Mesh(geo, hover ? hoverMat() : base);
    } else if (solid.revolve) {
      const rv = solid.revolve;
      geo = this.geometry(solid, () => {
        const pts = [...rv.points, rv.points[0]].map((q) => new THREE.Vector2(Math.max(0, q.x), q.y));
        const g = new THREE.LatheGeometry(pts, rv.lie ? 32 : 64, 0, (rv.angle * Math.PI) / 180);
        // lying lathe part: +y of the lathe turns onto +x (about z) or +z (about x)
        if (rv.lie === 'x') g.rotateZ(-Math.PI / 2);
        if (rv.lie === 'z') g.rotateX(Math.PI / 2);
        g.translate(rv.axis.x, solid.revolveFoot ?? solid.y0, rv.axis.y);
        boxProjectUVs(g);
        return g;
      });
      const m = this.material(solid.material, look, selected ? 'selected' : 'normal', true);
      mesh = new THREE.Mesh(geo, hover ? hoverMat() : m);
    } else if (solid.side) {
      const sd = solid.side;
      geo = this.geometry(solid, () => {
        const shape = new THREE.Shape(sd.points.map((q) => new THREE.Vector2(q.x, q.y)));
        const g = new THREE.ExtrudeGeometry(shape, { depth: sd.length, bevelEnabled: false });
        // local x → u, local y → up the (possibly sloped) plane, local z → its normal (plan y = world z)
        const ax = faceAxes({ origin: sd.origin, u: sd.u, tilt: sd.tilt, base: sd.base });
        const m = new THREE.Matrix4().makeBasis(v3(ax.u), v3(ax.v), v3(ax.n));
        m.setPosition(ax.o.x, ax.o.y, ax.o.z);
        g.applyMatrix4(m);
        g.computeVertexNormals();
        boxProjectUVs(g);
        return g;
      });
      mesh = new THREE.Mesh(geo, hover ? hoverMat() : base);
    } else if (solid.subd) {
      const d = subdMeshData(solid.outline, solid.y0, solid.y1, solid.subd);
      const indexed = new THREE.BufferGeometry();
      indexed.setAttribute('position', new THREE.BufferAttribute(d.positions, 3));
      indexed.setIndex(new THREE.BufferAttribute(d.indices, 1));
      geo = solid.subd.crease ? toCreasedNormals(indexed, Math.PI / 4) : indexed;
      if (!solid.subd.crease) geo.setAttribute('normal', new THREE.BufferAttribute(d.normals, 3));
      boxProjectUVs(geo);
      mesh = new THREE.Mesh(geo, hover ? hoverMat() : base);
    } else if (solid.box) {
      const b = solid.box;
      geo = this.geometry(solid, () => {
        const g = new THREE.BoxGeometry(b.w, h, b.d);
        boxProjectUVs(g, new THREE.Vector3(b.x + b.w / 2, solid.y0 + h / 2, b.z + b.d / 2));
        return g;
      });
      const mats = BOX_FACES.map((face) => (hover && (s.tool === 'select' || hover.face === face) ? hoverMat() : base));
      mesh = new THREE.Mesh(geo, mats);
      mesh.position.set(b.x + b.w / 2, solid.y0 + h / 2, b.z + b.d / 2);
    } else {
      geo = this.geometry(solid, () => new THREE.ExtrudeGeometry(new THREE.Shape(solid.outline.map((q) => new THREE.Vector2(q.x, -q.y))), { depth: h, bevelEnabled: false }));
      // ExtrudeGeometry groups: 0 = caps, 1 = side walls
      const capHover = hover && (s.tool === 'select' || hover.face === 'y+' || hover.face === 'y-');
      const sideHover = hover && (s.tool === 'select' || hover.face === 'side');
      mesh = new THREE.Mesh(geo, [capHover ? hoverMat() : base, sideHover ? hoverMat() : base]);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = solid.y0;
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { kind: 'solid', id: pickId, profileId: solid.profileId, box: !!solid.box && !solid.subd, fillable: true, subd: !!solid.subd, sel: selected };
    const edgeGeo = this.edges(geo, solid.subd ? 40 : 25);
    mesh.add(new THREE.LineSegments(edgeGeo, this.edgeMaterial(p.edge)));
    if (selected) this.addOutline(mesh, edgeGeo, p.accent);
    if (solid.subd && selected) {
      // control cage of the subdivision surface
      const cage = extrusionCage(solid.outline, solid.y0, solid.y1, solid.subd.crease, solid.subd.rings ?? 0, solid.subd.moves);
      const seen = new Set<string>();
      const pos: number[] = [];
      for (const f of cage.faces)
        for (let k = 0; k < f.length; k++) {
          const a = f[k];
          const b = f[(k + 1) % f.length];
          const key = a < b ? `${a}_${b}` : `${b}_${a}`;
          if (seen.has(key)) continue;
          seen.add(key);
          pos.push(...cage.verts[a], ...cage.verts[b]);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      const cageLines = new THREE.LineSegments(g, new THREE.LineDashedMaterial({ color: p.accent, dashSize: 0.08, gapSize: 0.06, transparent: true, opacity: 0.8 }));
      cageLines.computeLineDistances();
      cageLines.raycast = () => {};
      // the mesh is placed in world coordinates already
      mesh.add(cageLines);
    }
    return mesh;
  }

  private isSolidSelected(solid: SolidShape, s: AppState): boolean {
    // a picked face / edge / corner is highlighted by itself, not the whole body
    if (s.subSel.length) return false;
    return (
      s.selection.includes(solid.id) ||
      solid.booleans.some((b) => s.selection.includes(b.feature.id) || this.isSolidSelected(b.tool, s)) ||
      s.selection.includes(solid.profileId) ||
      solid.fillets.some((f) => s.selection.includes(f.id)) ||
      solid.shells.some((f) => s.selection.includes(f.id)) ||
      solid.patterns.some((f) => s.selection.includes(f.id)) ||
      solid.cuts.some((c) => s.selection.includes(c.id) || s.selection.includes(c.profileId))
    );
  }

  /** Solid as THREE objects: exact CAD-kernel mesh when needed and ready, otherwise a fast preview. */
  private solidObjects(solid: SolidShape, s: AppState, p: Palette, doc: FormaDocument): THREE.Object3D[] {
    const fv = s.femOpen ? femView(s.doc) : null;
    if (fv && fv.body === solid.id && !solid.copyOf) return [this.femObject(fv, s)];
    if (!needsKernel(solid)) return [this.plainSolid(solid, s, p)];
    const spec = bodySpec(doc, solid);
    const res = spec ? kernel.get(spec) : null;
    if (res?.mesh) return [this.kernelSolid(solid, res.mesh, s, p), ...this.glassPanes(solid)];
    // preview while the kernel computes: plain body, plus translucent cutters while the user works on them
    // (a model that was just opened stays calm instead of turning red all over)
    const out: THREE.Object3D[] = [this.plainSolid(solid, s, p)];
    if (!s.draft && !s.quick && !s.selection.length) return [...out, ...this.wholeTools(solid, s, p)];
    for (const c of solid.cuts) {
      const shape = new THREE.Shape(c.outline.map((q) => new THREE.Vector2(q.x, -q.y)));
      const geo = new THREE.ExtrudeGeometry(shape, { depth: c.y1 - c.y0 + 0.01, bevelEnabled: false });
      const ghost = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xe5484d, transparent: true, opacity: 0.35, depthTest: false }));
      ghost.rotation.x = -Math.PI / 2;
      ghost.position.y = c.y0;
      ghost.renderOrder = 3;
      out.push(ghost);
    }
    for (const b of solid.booleans) {
      const tool = this.plainSolid(b.tool, s, p);
      if (b.feature.op !== 'union') {
        tool.traverse((o) => {
          if (o instanceof THREE.Mesh) o.material = new THREE.MeshBasicMaterial({ color: 0xe5484d, transparent: true, opacity: 0.35, depthTest: false });
        });
        tool.renderOrder = 3;
      }
      out.push(tool);
    }
    return out;
  }

  /** Bodies that are joined to this one and not computed yet: shown as they are. */
  private wholeTools(solid: SolidShape, s: AppState, p: Palette): THREE.Object3D[] {
    return solid.booleans.filter((b) => b.feature.op === 'union').map((b) => this.plainSolid(b.tool, s, p));
  }

  /** FEM result on the body: von Mises as colours, the shape deformed (exaggerated) if asked. World coordinates. */
  private femObject(fv: FemView, s: AppState): THREE.Object3D {
    const k = s.fem.deform ? deformScale(fv) : 0;
    const n = fv.positions.length / 3;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < 3; c++) pos[i * 3 + c] = fv.positions[i * 3 + c] + fv.vertDisp[i * 3 + c] * k;
      // the scale is in sRGB, vertex colours are linear
      const c = femColor(fv.vertVm[i] / fv.maxVm);
      for (let q = 0; q < 3; q++) col[i * 3 + q] = Math.pow(c[q], 2.2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(new THREE.BufferAttribute(fv.indices, 1));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0 }));
    mesh.userData = { kind: 'solid', id: fv.body, profileId: fv.body, fillable: false, world: true, fem: true };
    // a mode shape swings back and forth
    this.femAnim = fv.kind === 'modes' && k > 0 ? { mesh, base: fv.positions, disp: fv.vertDisp, k } : null;
    return mesh;
  }

  /** Toolpaths of the milling operations: each pass at its depth below the sketch, deepest pass strongest. */
  private camLines(s: AppState): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const e of camResults(s.doc)) {
      if (e.missing || !e.res.paths.length) continue;
      const maxZ = Math.max(...e.res.paths.map((p) => p.z));
      const pts: THREE.Vector3[] = [];
      const deep: THREE.Vector3[] = [];
      for (const p of e.res.paths) {
        const arr = p.z >= maxZ - 1e-9 ? deep : pts;
        if (p.drill) {
          // a hole: the drill's way down, with a small cross on top
          const c = p.pts[0];
          const k = Math.max(e.op.tool / 2, 0.0005);
          arr.push(new THREE.Vector3(c.x, e.elevation + 0.001, c.y), new THREE.Vector3(c.x, e.elevation - p.z, c.y));
          arr.push(new THREE.Vector3(c.x - k, e.elevation, c.y), new THREE.Vector3(c.x + k, e.elevation, c.y), new THREE.Vector3(c.x, e.elevation, c.y - k), new THREE.Vector3(c.x, e.elevation, c.y + k));
          continue;
        }
        const n = p.pts.length;
        const segs = p.closed ? n : n - 1;
        const z = (i: number) => e.elevation - (p.zs?.[i % n] ?? p.z);
        for (let i = 0; i < segs; i++) {
          const a = p.pts[i], b = p.pts[(i + 1) % n];
          arr.push(new THREE.Vector3(a.x, z(i), a.y), new THREE.Vector3(b.x, z(i + 1), b.y));
        }
      }
      for (const [list, color, opacity] of [[pts, 0x4f8cff, 0.35], [deep, 0xff7a1a, 1]] as const) {
        if (!list.length) continue;
        const g = new THREE.BufferGeometry().setFromPoints(list as THREE.Vector3[]);
        const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity, depthTest: false }));
        l.renderOrder = 6;
        l.raycast = () => {};
        l.userData = { kind: 'camPath', world: true };
        out.push(l);
      }
    }
    return out;
  }

  /** Supports (green) and loads (orange, with an arrow) of the strength check. */
  private studyMarkers(study: Study, size: number, faint: boolean): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    const faceMesh = (tris: number[], color: number) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tris), 3));
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: faint ? 0.18 : 0.6, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      m.renderOrder = 4;
      m.raycast = () => {};
      m.userData = { kind: 'femMarker', world: true };
      return m;
    };
    for (const f of study.fixtures) out.push(faceMesh(f.tris, 0x22a06b));
    const len = Math.max(size * 0.18, 1e-3);
    for (const l of study.loads) {
      out.push(faceMesh(l.tris, 0xf08c00));
      const v = loadDirection(l);
      const dir = new THREE.Vector3(...v).normalize();
      const tip = new THREE.Vector3(...l.center);
      const arrow = new THREE.ArrowHelper(dir, tip.clone().sub(dir.clone().multiplyScalar(len)), len, 0xf08c00, len * 0.3, len * 0.16);
      arrow.renderOrder = 5;
      arrow.traverse((o) => {
        o.raycast = () => {};
        if ((o as THREE.Mesh).material) ((o as THREE.Mesh).material as THREE.Material).depthTest = false;
      });
      arrow.userData = { kind: 'femMarker', world: true };
      out.push(arrow);
    }
    return out;
  }

  /** Window panes: a thin glass sheet in the middle of each window opening. */
  private glassPanes(solid: SolidShape): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const c of solid.cuts) {
      if (!c.glass || c.outline.length !== 4) continue;
      const [a, b, cc, d] = c.outline;
      const p0 = { x: (a.x + d.x) / 2, y: (a.y + d.y) / 2 };
      const p1 = { x: (b.x + cc.x) / 2, y: (b.y + cc.y) / 2 };
      const len = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const h = c.y1 - c.y0;
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(len, h), glassMaterial());
      pane.position.set((p0.x + p1.x) / 2, c.y0 + h / 2, (p0.y + p1.y) / 2);
      pane.rotation.y = -Math.atan2(p1.y - p0.y, p1.x - p0.x);
      pane.renderOrder = 2;
      pane.raycast = () => {}; // never picked: clicks go to the wall behind it
      pane.userData = { kind: 'glass' };
      out.push(pane);
    }
    return out;
  }

  /** one GPU geometry per kernel result: copies of a part and every rebuild reuse it (not disposed in clearGroup) */
  private kernelGeos = new WeakMap<MeshData, { geo: THREE.BufferGeometry; edges: THREE.BufferGeometry }>();

  private kernelGeometry(m: MeshData, uvs: boolean) {
    let g = this.kernelGeos.get(m);
    if (!g) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(m.positions, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(m.normals, 3));
      geo.setIndex(new THREE.BufferAttribute(m.indices, 1));
      geo.computeBoundingSphere();
      const edges = new THREE.BufferGeometry();
      edges.setAttribute('position', new THREE.BufferAttribute(m.edges, 3));
      geo.userData.shared = edges.userData.shared = true;
      g = { geo, edges };
      this.kernelGeos.set(m, g);
    }
    if (uvs && !g.geo.attributes.uv) boxProjectUVs(g.geo);
    return g;
  }

  private kernelSolid(solid: SolidShape, m: MeshData, s: AppState, p: Palette) {
    const { geo, edges: eg } = this.kernelGeometry(m, !!solid.material);
    const hovered = this.hover?.kind === 'solid' && (this.hover.id === solid.id || solid.cuts.some((c) => c.id === this.hover?.id));
    const mat = this.material(solid.material, { base: p.solid, accent: p.accent, hover: p.hover }, this.isSolidSelected(solid, s) ? 'selected' : hovered ? 'hover' : 'normal');
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = {
      sel: this.isSolidSelected(solid, s),
      kind: 'solid',
      kernel: true,
      id: solid.copyOf ?? solid.id,
      profileId: solid.profileId,
      fillable: true,
      y0: solid.y0,
      y1: solid.y1,
      box: solid.box ?? null,
      cuts: solid.cuts.filter((c) => !c.exact).map((c) => ({ id: c.id, profileId: c.profileId, y0: c.y0 })),
    };
    mesh.add(new THREE.LineSegments(eg, this.edgeMaterial(p.edge)));
    if (mesh.userData.sel) this.addOutline(mesh, eg, p.accent);
    return mesh;
  }

  /**
   * Draws equal bodies (copies of a part) as one InstancedMesh plus one merged edge line, so a large
   * assembly costs a few draw calls instead of three per copy. The single meshes stay in the scene,
   * invisible, for picking, bounds and the photo renderer.
   */
  /** number of bodies in the last scene build */
  private solidCount = 0;
  /** draw calls of the last picture (without the shade layer) */
  private lastCalls = 0;

  /**
   * Large models: bodies that are neither selected, under the mouse nor moving (motion study) are merged into one mesh (and one
   * line set for the edges) per material, so hundreds of parts cost a handful of draw calls. The original
   * meshes stay in the scene, hidden, for picking.
   */
  private mergeStatic(s: AppState) {
    const selected = new Set(s.selection);
    const groups = new Map<string, THREE.Mesh[]>();
    for (const o of this.model.children) {
      const m = o as THREE.Mesh;
      const ud = m.userData;
      // parts with a joint move in the motion study: they stay single meshes
      if (!m.isMesh || ud.kind !== 'solid' || !m.visible || ud.fem || ud.moving) continue;
      // one material for all faces (boxes and cylinders use an array of the same material)
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      if (mats.some((x) => x !== mats[0])) continue;
      if (selected.has(ud.id) || (ud.instance && selected.has(ud.instance)) || this.hover?.id === ud.id) continue;
      if (mats[0].transparent) continue;
      if (!m.children.every((c) => c instanceof THREE.LineSegments && !(c instanceof LineSegments2))) continue;
      const g = m.geometry;
      if (!g.attributes.position || !g.attributes.normal) continue;
      const key = `${ud.matKey ?? ''}|${g.attributes.uv ? 'uv' : ''}`;
      const list = groups.get(key) ?? [];
      list.push(m);
      groups.set(key, list);
    }
    this.model.updateMatrixWorld(true);
    const toModel = new THREE.Matrix4().copy(this.model.matrixWorld).invert();
    const edgeGroups = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
    let merged = 0;
    for (const list of groups.values()) {
      if (list.length < 2) continue;
      const geos = list.map((m) => {
        let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
        g.clearGroups();
        g = g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toModel, m.matrixWorld));
        return g;
      });
      const geo = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!geo) continue;
      const first = list[0].material;
      const mesh = new THREE.Mesh(geo, Array.isArray(first) ? first[0] : first);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData = { kind: 'merged', count: list.length };
      mesh.raycast = () => {};
      this.model.add(mesh);
      for (const m of list) {
        m.visible = false;
        merged++;
        for (const c of m.children as THREE.LineSegments[]) {
          const mat = c.material as THREE.LineBasicMaterial;
          const key = `${mat.color?.getHexString?.() ?? ''}|${mat.opacity}|${mat.type}`;
          const e = edgeGroups.get(key) ?? { mat, geos: [] };
          const g = c.geometry.index ? c.geometry.toNonIndexed() : c.geometry.clone();
          for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name);
          c.updateMatrixWorld();
          e.geos.push(g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toModel, c.matrixWorld)));
          edgeGroups.set(key, e);
        }
      }
    }
    for (const e of edgeGroups.values()) {
      const geo = mergeGeometries(e.geos, false);
      for (const g of e.geos) g.dispose();
      if (!geo) continue;
      const lines = new THREE.LineSegments(geo, e.mat.clone());
      lines.userData = { kind: 'merged' };
      lines.raycast = () => {};
      this.model.add(lines);
    }
    this.renderer.domElement.dataset.merged = String(merged);
  }

  /** see-through highlight over the body under the mouse (large models: no scene rebuild on hover) */
  private hoverLayer = new THREE.Group();
  private hoverMat: THREE.MeshBasicMaterial | null = null;

  private syncHoverOverlay() {
    if (!this.hoverLayer.parent) this.scene.add(this.hoverLayer);
    this.hoverLayer.clear();
    const h = this.hover;
    if (!h || h.kind !== 'solid' || this.solidCount < LARGE_MODEL) return;
    if (!this.hoverMat) this.hoverMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    this.hoverMat.color.setHex(PALETTES[getState().theme].hover);
    this.model.updateMatrixWorld(true);
    for (const o of this.model.children) {
      const m = o as THREE.Mesh;
      if (!m.isMesh || m.userData.kind !== 'solid' || m.userData.id !== h.id) continue;
      const ov = new THREE.Mesh(m.geometry, this.hoverMat);
      ov.matrixAutoUpdate = false;
      ov.matrix.copy(m.matrixWorld);
      ov.raycast = () => {};
      this.hoverLayer.add(ov);
    }
  }

  /** name of the part (or body) under the mouse, next to the cursor */
  private hoverTip: HTMLDivElement | null = null;

  private syncHoverTip(e?: { clientX: number; clientY: number }) {
    const h = this.hover;
    const s = getState();
    let name = '';
    if (h?.kind === 'solid' && s.tool === 'select' && !s.labels && this.solidCount > 1) {
      const info = partOfInstance(s.doc, h.instance ?? h.id);
      name = info?.part.name ?? findFeature(s.doc, h.id)?.name ?? '';
    }
    if (!this.hoverTip) {
      this.hoverTip = document.createElement('div');
      this.hoverTip.className = 'hover-tip';
      this.hoverTip.dataset.testid = 'hover-tip';
      this.container.appendChild(this.hoverTip);
    }
    const tip = this.hoverTip;
    tip.hidden = !name;
    if (!name) return;
    if (tip.textContent !== name) tip.textContent = name;
    if (e) {
      const r = this.container.getBoundingClientRect();
      tip.style.transform = `translate(${Math.round(e.clientX - r.left + 14)}px, ${Math.round(e.clientY - r.top + 16)}px)`;
    }
  }

  private drawInstanced(list: THREE.Mesh[]) {
    const first = list[0];
    const geo = first.geometry;
    if (list.some((m) => m.geometry !== geo)) return;
    const inst = new THREE.InstancedMesh(geo, first.material, list.length);
    const edgeGeo = (first.children[0] as THREE.LineSegments | undefined)?.geometry;
    const edgePos = edgeGeo?.attributes.position;
    const lines = edgePos ? new Float32Array(edgePos.count * 3 * list.length) : null;
    const v = new THREE.Vector3();
    list.forEach((m, i) => {
      m.updateMatrix();
      inst.setMatrixAt(i, m.matrix);
      m.visible = false;
      if (lines && edgePos) {
        const base = i * edgePos.count * 3;
        for (let k = 0; k < edgePos.count; k++) {
          v.fromBufferAttribute(edgePos, k).applyMatrix4(m.matrix);
          lines[base + k * 3] = v.x;
          lines[base + k * 3 + 1] = v.y;
          lines[base + k * 3 + 2] = v.z;
        }
      }
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    inst.castShadow = inst.receiveShadow = true;
    inst.userData = { kind: 'instanced', count: list.length };
    inst.raycast = () => {};
    // the shared geometry belongs to the kernel cache; the instanced mesh must not dispose it
    this.model.add(inst);
    if (lines) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(lines, 3));
      const edges = new THREE.LineSegments(g, ((first.children[0] as THREE.LineSegments).material as THREE.Material).clone());
      edges.userData = { kind: 'instanced' };
      edges.raycast = () => {};
      this.model.add(edges);
    }
  }

  /** Kernel errors of the committed model → store (shown in the timeline), plus a busy flag. */
  private publishKernelState(s: AppState) {
    const errors: Record<string, string> = {};
    let pending = false;
    let done = 0;
    for (const solid of rebuild(s.doc).solids) {
      if (!needsKernel(solid)) continue;
      const spec = bodySpec(s.doc, solid);
      const res = spec ? kernel.get(spec) : null;
      if (!res) pending = true;
      else {
        done++;
        for (const e of res.errors) errors[e.featureId] = e.code;
      }
    }
    // exposed for end-to-end tests: number of bodies computed by the CAD kernel
    this.renderer.domElement.dataset.kernelBodies = String(done);
    const cur = getState();
    if (JSON.stringify(cur.kernelErrors) !== JSON.stringify(errors) || cur.kernelPending !== pending) {
      setState({ kernelErrors: errors, kernelPending: pending });
    }
  }

  /** Shadow box around the model: sharp shadows for a 50 mm part as well as for a house. */
  private fitShadow() {
    const box = this.modelBounds();
    const center = box.getCenter(new THREE.Vector3());
    const r = Math.max(box.getSize(new THREE.Vector3()).length() * 0.75, 0.1);
    const dir = this.sun.position.clone().sub(this.sun.target.position).normalize();
    this.sun.target.position.copy(center);
    this.sun.position.copy(center).addScaledVector(dir, r * 3);
    this.sun.target.updateMatrixWorld();
    // the floor is only as big as the shadow can fall: far out its depth would be too coarse for the soft shade
    this.shadowCatcher.scale.setScalar(Math.max((r * 16) / 400, 1e-3));
    this.shadowCatcher.position.set(center.x, -0.001 * Math.min(1, r), center.z);
    const sc = this.sun.shadow.camera as THREE.OrthographicCamera;
    sc.left = sc.bottom = -r;
    sc.right = sc.top = r;
    sc.near = r * 0.1;
    sc.far = r * 6;
    sc.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0005 * Math.min(1, r / 10);
  }

  /** duration of the last scene build in ms (exposed for performance tests) */
  private lastBuildMs = 0;

  private buildModel(s: AppState) {
    const t0 = performance.now();
    const h = this.hover;
    // large models: the body under the mouse is drawn like the others (merged / instanced), the highlight is an overlay
    if (h?.kind === 'solid' && s.tool === 'select' && this.solidCount >= LARGE_MODEL) {
      this.hover = null;
      try {
        this.buildModelInner(s);
      } finally {
        this.hover = h;
      }
    } else this.buildModelInner(s);
    this.syncHoverOverlay();
    this.ao?.invalidate();
    this.lastBuildMs = performance.now() - t0;
  }

  private buildModelInner(s: AppState) {
    queueMicrotask(() => {
      this.fitShadow();
      this.updateSelBox();
    });
    const p = PALETTES[s.theme];
    this.clearGroup(this.model);
    this.lineMaterials = [];
    const res = rebuild(previewDoc(s));
    const selected = new Set(s.selection);
    const hover = this.hover;

    const doc = previewDoc(s);
    const layers = layerState(doc);
    const st = s.onlyActiveStorey ? storeysOf(doc).find((x) => x.id === s.activeStorey) : undefined;
    const outside = (y: number) => !!st && (y < st.elevation - 1e-6 || y >= st.elevation + st.height - 1e-6);
    const exploded = explodeOffsets(doc, res.solids, s.explode);
    const bedY = res.solids.length ? Math.min(...res.solids.map((x) => x.y0)) : 0;
    // large assemblies: copies of a part body are drawn as one instanced mesh (see drawInstanced)
    const copied = new Set(res.solids.flatMap((x) => (x.copyOf ? [x.copyOf] : [])));
    const batchable = copied.size > 0 && !s.zebra && !s.analysis && !s.section && !s.femOpen && !exploded.size && !s.motion.open;
    this.moving = [];
    const movingByPart = new Map<string, { part: Part; items: { o: THREE.Object3D; base: THREE.Matrix4 }[] }>();
    const batches = new Map<string, THREE.Mesh[]>();
    for (const solid of res.solids) {
      if (layers.hidden.has(solid.profileId)) continue;
      // a body is shown if it starts, ends or passes through the active storey (floor slabs end at its floor)
      if (outside(solid.y0) && outside(solid.y1) && !(st && solid.y0 < st.elevation && solid.y1 > st.elevation + st.height)) continue;
      const objs = this.solidObjects(solid, s, p, doc);
      for (const o of objs) o.traverse((c) => { if (c.userData.kind === 'solid') c.userData.matKey = solid.material ?? ''; });
      // copies pick as the original body; `instance` tells which copy was grabbed (dragging)
      if (solid.copyOf) for (const o of objs) o.traverse((c) => { if (c.userData.kind === 'solid') c.userData.instance = solid.id; });
      if (solid.place) {
        // assembly part moved/turned: the whole body moves, its shape stays
        const m = new THREE.Matrix4().fromArray(placementMatrix(solid.place));
        for (const o of objs) if (!o.userData.world) o.applyMatrix4(m);
      }
      const off = exploded.get(solid.id);
      if (off) for (const o of objs) o.position.add(new THREE.Vector3(...off));
      const an = s.analysis;
      const special = s.zebra ? zebraMaterial() : an?.kind === 'draft' ? draftMaterial(pullVector(an.pull), an.minAngle) : an?.kind === 'overhang' ? overhangMaterial(bedY) : an?.kind === 'curvature' ? curvatureMaterial(objs.reduce((b, o) => b.expandByObject(o), new THREE.Box3()).getSize(new THREE.Vector3()).length() || 1) : null;
      if (special)
        for (const o of objs) o.traverse((c) => {
          if (c instanceof THREE.Mesh && c.userData.kind === 'solid' && !c.userData.fem) c.material = special;
        });
      // with a section plane, back faces show as dark cut surfaces
      if (s.section)
        for (const o of objs)
          if (o instanceof THREE.Mesh && o.userData.kind === 'solid') {
            const cap = new THREE.Mesh(o.geometry, this.capMaterial);
            cap.raycast = () => {};
            o.add(cap);
          }
      if (layers.locked.has(solid.profileId)) for (const o of objs) o.traverse((c) => (c.userData = { ...c.userData, locked: true }));
      const key = solid.copyOf ?? solid.id;
      if (batchable && copied.has(key) && this.hover?.id !== key && !this.isSolidSelected(solid, s)) {
        for (const o of objs)
          if (o instanceof THREE.Mesh && o.userData.kind === 'solid' && o.userData.kernel && o.children.every((c) => c instanceof THREE.LineSegments && !(c instanceof LineSegments2))) {
            const list = batches.get(key) ?? [];
            list.push(o);
            batches.set(key, list);
          }
      }
      this.model.add(...objs);
      if (s.motion.open) {
        const part = partOfInstance(doc, solid.id)?.part;
        if (part?.joint) {
          const entry = movingByPart.get(part.id) ?? { part, items: [] };
          for (const o of objs) {
            o.updateMatrix();
            o.traverse((c) => (c.userData.moving = true));
            entry.items.push({ o, base: o.matrix.clone() });
          }
          movingByPart.set(part.id, entry);
        }
      }
    }
    this.moving = [...movingByPart.values()];
    if (s.foil) this.drawFoil(doc);
    for (const list of batches.values()) if (list.length >= INSTANCE_MIN) this.drawInstanced(list);
    this.solidCount = res.solids.length;
    if (res.solids.length >= LARGE_MODEL && !s.section && !s.analysis && !s.zebra && !s.femOpen) this.mergeStatic(s);

    if (s.camOpen && s.doc.cam?.length) this.model.add(...this.camLines(s));

    if (s.femOpen && s.doc.study) {
      const box = new THREE.Box3();
      this.model.traverse((o) => {
        if (o instanceof THREE.Mesh && o.userData.kind === 'solid') box.expandByObject(o);
      });
      const size = box.isEmpty() ? 1 : box.getSize(new THREE.Vector3()).length();
      this.model.add(...this.studyMarkers(s.doc.study, size, !!femView(s.doc)));
    }

    for (const sk of res.sketches) {
      if (layers.hidden.has(sk.id) || outside(sk.elevation)) continue;
      const isSel = selected.has(sk.id);
      const isHover = hover?.kind === 'sketch' && hover.id === sk.id;
      const color = isSel ? p.accent : isHover ? p.hover : p.sketch;
      // like SolidWorks: blue while it can still move, black once fully defined, red when over defined
      const skf = findFeature(doc, sk.id);
      const state = isSketch(skf) ? sketchStatus(skf)?.state : undefined;
      // dark theme: black on a body face (light grey), white on the dark ground
      const defined = s.theme === 'dark' && !sk.face && sk.elevation < 1e-9 ? 0xf2f4f8 : p.defined;
      const lineColor = isHover ? p.hover : state === 'full' ? defined : state === 'over' ? p.over : color;
      const ud = { kind: 'sketch', id: sk.id, profileId: sk.id, fillable: sk.fillable, locked: layers.locked.has(sk.id), sel: isSel, state };
      // lift off the face in proportion to the sketch size: a fixed 2–3 mm makes a 30 mm sketch look bigger than
      // it is in perspective, and fill and outline drift apart
      const lift = sketchLift(sk.points);
      if (sk.fillable) {
        const shape = new THREE.Shape(sk.points.map((q) => new THREE.Vector2(q.x, sk.face ? q.y : -q.y)));
        const fill = new THREE.Mesh(
          new THREE.ShapeGeometry(shape, 24),
          new THREE.MeshBasicMaterial({ color, transparent: true, opacity: isSel ? 0.4 : isHover ? 0.32 : 0.14, side: THREE.DoubleSide, depthWrite: false }),
        );
        if (sk.face) {
          // face coordinates: x along u, y up, z along the outward normal
          const ax = faceAxes(sk.face);
          const m = new THREE.Matrix4().makeBasis(v3(ax.u), v3(ax.v), v3(ax.n));
          m.setPosition(ax.o.x + ax.n.x * lift * 0.6, ax.o.y + ax.n.y * lift * 0.6, ax.o.z + ax.n.z * lift * 0.6);
          fill.geometry.applyMatrix4(m);
        } else {
          fill.rotation.x = -Math.PI / 2;
          fill.position.y = sk.elevation + lift * 0.6;
        }
        fill.userData = ud;
        this.model.add(fill);
      }
      const line = sk.face
        ? this.fatLine(sk.points, sk.closed, lineColor, isSel || isHover ? 3 : 2, lift, sk.face)
        : this.fatLine(sk.points, sk.closed, lineColor, isSel || isHover ? 3 : 2, sk.elevation + lift);
      if (sk.construction) {
        // dashed, dash length from the size of the line so it reads the same on a bolt and on a house
        let span = 0;
        for (let i = 1; i < sk.points.length; i++) span += Math.hypot(sk.points[i].x - sk.points[i - 1].x, sk.points[i].y - sk.points[i - 1].y);
        const m = line.material as LineMaterial;
        m.dashed = true;
        m.dashSize = Math.max(span / 30, 0.0005);
        m.gapSize = m.dashSize * 0.6;
        m.needsUpdate = true;
      }
      line.userData = ud;
      this.model.add(line);
    }

    this.buildGrips(s, p);

    // vertices of the polyline being drawn: a few pixels wide at any zoom (an 80 mm part as well as a hall)
    this.pxDots = [];
    if (s.draft?.kind === 'polyline') {
      for (const v of s.draft.points) {
        const dot = new THREE.Mesh(new THREE.CircleGeometry(1, 16), new THREE.MeshBasicMaterial({ color: p.accent, depthTest: false }));
        this.pxDots.push(dot);
        if (s.draft.face) {
          dot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), v3(faceNormal3(s.draft.face)));
          // drawn over everything (no depth test): no lift off the face, which would shift it on small parts
          dot.position.copy(this.wp(v, 0, s.draft.face));
        } else {
          dot.rotation.x = -Math.PI / 2;
          dot.position.set(v.x, s.draft.elevation ?? 0, v.y);
        }
        dot.renderOrder = 5;
        this.model.add(dot);
      }
    }
  }

  private buildGrips(s: AppState, p: Palette) {
    this.clearGroup(this.gripGroup);
    this.grips = [];
    this.cageGrips = [];
    if (s.tool !== 'select' || s.selection.length !== 1 || (s.draft && s.draft.kind !== 'grip' && s.draft.kind !== 'cage')) return;
    const doc = previewDoc(s);
    // a moved/turned assembly part: handles would sit where the sketch was drawn, not where the part is
    if (inPlacedPart(doc, s.selection[0])) return;
    const f = findFeature(doc, s.selection[0]);
    // SubD body: the control cage points are the handles
    if (f?.type === 'pushpull' && f.subd && f.subd.levels > 0) {
      const solid = rebuild(doc).solids.find((x) => x.id === f.id);
      if (solid?.subd && !needsKernel(solid)) {
        const cage = extrusionCage(solid.outline, solid.y0, solid.y1, solid.subd.crease, solid.subd.rings ?? 0, solid.subd.moves);
        cage.verts.forEach((v, vertex) => {
          const pos = new THREE.Vector3(...v);
          this.cageGrips.push({ featureId: f.id, vertex, p: pos });
          const active = vertex === this.hoverCage || (s.draft?.kind === 'cage' && s.draft.vertex === vertex);
          const moved = !!solid.subd?.moves?.[vertex];
          const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ color: active ? 0xffffff : moved ? 0xffb020 : p.accent, depthTest: false, sizeAttenuation: false }));
          sprite.scale.setScalar((active ? 0.018 : 0.012) * (s.inputMode === 'touch' ? 1.5 : 1));
          sprite.position.copy(pos);
          sprite.renderOrder = 20;
          this.gripGroup.add(sprite);
        });
        return;
      }
    }
    const sketch = isSketch(f) ? f : f && 'target' in f ? findFeature(doc, f.target) : undefined;
    if (!isSketch(sketch)) return;
    const e = elevationOf(sketch);
    gripsOf(sketch).forEach((q, index) => {
      this.grips.push({ featureId: sketch.id, index, p: q, elevation: e, ...(sketch.face ? { face: sketch.face } : {}) });
      const active = index === this.hoverGrip || (s.draft?.kind === 'grip' && s.draft.index === index);
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ color: active ? 0xffffff : p.accent, depthTest: false, sizeAttenuation: false }));
      sprite.scale.setScalar((active ? 0.018 : 0.013) * (s.inputMode === 'touch' ? 1.5 : 1));
      // exactly on the corner (drawn over everything, so no lift is needed)
      if (sketch.face) sprite.position.copy(this.wp(q, 0, sketch.face));
      else sprite.position.set(q.x, e, q.y);
      sprite.renderOrder = 20;
      this.gripGroup.add(sprite);
    });
  }

  private buildDims(s: AppState) {
    if (this.editingDim) return;
    this.dimLayer.replaceChildren(this.dimSvg);
    this.dims = [];
    this.glyphs = [];
    if (s.tool !== 'dim') this.dimTool = { hover: null, first: null, second: null, placing: null, editNew: false };
    const showFor = s.draft?.kind === 'grip' ? true : !s.draft;
    if (!showFor || (s.tool !== 'select' && s.tool !== 'dim')) return this.positionDims();
    const doc = previewDoc(s);
    const list: Dimension[] = [];
    const sel = s.tool === 'select' && s.selection.length === 1 && !inPlacedPart(doc, s.selection[0]) ? s.selection[0] : null;
    const selSketch = sel ? (() => { const f = findFeature(doc, sel); return isSketch(f) ? f.id : f && 'target' in f ? f.target : null; })() : null;
    if (sel) list.push(...dimensionsFor(doc, sel));
    // dimensions placed on open sketches stay visible, like in a SolidWorks sketch
    for (const sk of rebuild(doc).sketches) if (sk.id !== selSketch) list.push(...placedDimensions(doc, sk.id));
    const pl = this.dimTool.placing;
    if (s.tool === 'dim' && pl) {
      const f = dimSketch(doc, pl.sketchId);
      const sh = f && dimShape(f, pl.dim);
      if (f && sh) list.push({ featureId: f.id, ref: sh.ref, value: sh.value, at: sh.a, y: elevationOf(f), editable: false, line: sh, ...(sh.prefix ? { prefix: sh.prefix } : {}), ...(f.face ? { face: f.face } : {}) });
    }
    for (const d of list) {
      const preview = s.tool === 'dim' && pl && d.featureId === pl.sketchId && d.stored === undefined && !d.editable;
      const el = document.createElement(d.editable ? 'button' : 'span');
      el.className = `dim ${d.editable ? 'editable' : ''} ${d.line ? 'dim-lined' : ''} ${preview ? 'dim-preview' : ''}`;
      el.textContent = `${d.prefix ? d.prefix + ' ' : ''}${formatLength(d.value, s.displayUnit, s.lang)}`;
      el.dataset.testid = preview ? 'dim-preview' : d.stored !== undefined ? `dim-placed-${d.stored}` : `dim-${d.ref.kind}${d.ref.kind === 'seg' ? '-' + d.ref.index : ''}`;
      if (d.editable) el.addEventListener('click', () => this.editDim(d, el, s));
      this.dimLayer.appendChild(el);
      this.dims.push({ d, el });
    }
    this.buildGlyphs(s, doc, sel && isSketch(findFeature(doc, sel)) ? sel : null);
    // a dimension just placed with the tool opens for its value right away (SolidWorks "Modify" box)
    if (this.dimTool.editNew) {
      this.dimTool.editNew = false;
      const last = [...this.dims].reverse().find((x) => x.d.stored !== undefined && x.d.featureId === this.lastPlacedSketch);
      if (last) {
        this.positionDims();
        return this.editDim(last.d, last.el, s);
      }
    }
    this.positionDims();
  }

  private lastPlacedSketch = '';

  /** Relation glyphs of the selected sketch: H/V of a rectangle, and every relation of a line chain. Click one, then × deletes it. */
  private buildGlyphs(s: AppState, doc: FormaDocument, sketchId: string | null) {
    const f = sketchId ? dimSketch(doc, sketchId) : null;
    if (!f || f.type === 'circle' || s.draft) {
      this.selGlyph = '';
      return;
    }
    type G = Omit<Glyph, 'el' | 'slot' | 'count'> & { text: string; sub?: number; title: string };
    const list: G[] = [];
    if (f.type === 'rect') {
      for (let i = 0; i < 4; i++) list.push({ f, at: 'seg', index: i, key: `implicit-${i}`, ci: -1, text: i % 2 ? '|' : '—', title: `${tr(i % 2 ? 'constraints.vertical' : 'constraints.horizontal')} · ${tr('rel.implicit')}` });
    } else {
      let pair = 0;
      (f.constraints ?? []).forEach((c, ci) => {
        const text = GLYPH[c.type];
        if (!text) return;
        const title = tr(`constraints.${c.type}` as never);
        const key = `${c.type}-${ci}`;
        if (c.type === 'horizontal' || c.type === 'vertical') list.push({ f, at: 'seg', index: c.seg, key, ci, text, title });
        else if ('a' in c) {
          pair++;
          list.push({ f, at: 'seg', index: c.a, key, ci, text, sub: pair, title }, { f, at: 'seg', index: c.b, key: key + 'b', ci, text, sub: pair, title });
        } else if (c.type === 'symmetric') {
          pair++;
          list.push({ f, at: 'pt', index: c.p, key, ci, text, sub: pair, title }, { f, at: 'pt', index: c.q, key: key + 'b', ci, text, sub: pair, title });
        } else if (c.type === 'coincident') list.push({ f, at: 'pt', index: c.p, key, ci, text, title });
        else if ('point' in c) list.push({ f, at: 'pt', index: c.point, key, ci, text, title });
      });
    }
    if (!list.some((g) => g.key === this.selGlyph || g.key + 'b' === this.selGlyph)) this.selGlyph = '';
    const count = new Map<string, number>();
    for (const g of list) {
      const place = `${g.at}${g.index}`;
      const slot = count.get(place) ?? 0;
      count.set(place, slot + 1);
      const el = document.createElement(g.ci >= 0 ? 'button' : 'span');
      el.className = `rel-glyph ${g.ci < 0 ? 'implicit' : ''} ${this.selGlyph && g.key.replace(/b$/, '') === this.selGlyph ? 'sel' : ''}`;
      el.textContent = g.text;
      if (g.sub) {
        const sub = document.createElement('sub');
        sub.textContent = String(g.sub);
        el.appendChild(sub);
      }
      el.title = g.title;
      el.dataset.testid = `rel-${g.key}`;
      if (g.ci >= 0) {
        el.addEventListener('pointerdown', (e) => e.stopPropagation());
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          const k = g.key.replace(/b$/, '');
          this.selGlyph = this.selGlyph === k ? '' : k;
          this.buildDims(getState());
        });
      }
      this.dimLayer.appendChild(el);
      this.glyphs.push({ el, f: g.f, at: g.at, index: g.index, slot, count: 0, key: g.key, ci: g.ci });
    }
    for (const g of this.glyphs) g.count = count.get(`${g.at}${g.index}`) ?? 1;
    const selG = this.glyphs.find((g) => g.key === this.selGlyph);
    if (selG) {
      const del = document.createElement('button');
      del.className = 'rel-del';
      del.textContent = '×';
      del.title = tr('rel.remove');
      del.setAttribute('aria-label', tr('rel.remove'));
      del.dataset.testid = 'rel-remove';
      del.addEventListener('pointerdown', (e) => e.stopPropagation());
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        this.selGlyph = '';
        removeConstraint(selG.f.id, selG.ci);
      });
      this.dimLayer.appendChild(del);
    }
  }

  /** Screen positions of the relation glyphs: just inside a segment's middle, or beside a point; several side by side. */
  private positionGlyphs() {
    if (!this.glyphs.length) return;
    const f = this.glyphs[0].f;
    const pts = dimPoints(f);
    const n = pts.length;
    const S = (q: Vec2) => this.toScreen(this.dimW(f, q));
    const sp = pts.map(S);
    const c = { x: sp.reduce((t, q) => t + q.x, 0) / n, y: sp.reduce((t, q) => t + q.y, 0) / n };
    const pos = new Map<string, { x: number; y: number }>();
    for (const g of this.glyphs) {
      let x: number;
      let y: number;
      if (g.at === 'seg') {
        const a = sp[g.index];
        const b = sp[(g.index + 1) % n];
        if (!a || !b) continue;
        const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const ul = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const u = { x: (b.x - a.x) / ul, y: (b.y - a.y) / ul };
        // the side of the segment facing the middle of the sketch
        let nx = -u.y;
        let ny = u.x;
        if ((c.x - m.x) * nx + (c.y - m.y) * ny < 0) {
          nx = -nx;
          ny = -ny;
        }
        const shift = (g.slot - (g.count - 1) / 2) * 20;
        x = m.x + nx * 16 + u.x * shift;
        y = m.y + ny * 16 + u.y * shift;
      } else {
        const q = sp[g.index];
        if (!q) continue;
        const dl = Math.hypot(q.x - c.x, q.y - c.y) || 1;
        x = q.x + ((q.x - c.x) / dl) * 16 + g.slot * 20;
        y = q.y + ((q.y - c.y) / dl) * 16;
      }
      pos.set(g.key, { x, y });
      g.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -50%)`;
    }
    const del = this.dimLayer.querySelector<HTMLElement>('.rel-del');
    const at = pos.get(this.selGlyph);
    if (del && at) del.style.transform = `translate(${Math.round(at.x + 16)}px, ${Math.round(at.y - 16)}px) translate(-50%, -50%)`;
  }

  /** Sketches the Smart Dimension tool works on: open sketches, and the profile of the selected body. */
  private dimSketches(s: AppState): DimSketch[] {
    const ids = new Set(rebuild(s.doc).sketches.map((k) => k.id));
    const out: DimSketch[] = [];
    for (const id of ids) {
      const f = dimSketch(s.doc, id);
      if (f) out.push(f);
    }
    return out;
  }

  private dimW(f: DimSketch, q: Vec2): THREE.Vector3 {
    return f.face ? this.wp(q, 0, f.face) : new THREE.Vector3(q.x, elevationOf(f), q.y);
  }

  /** Mouse on the plane of a sketch, in its coordinates. */
  private dimLocal(f: DimSketch): Vec2 | null {
    const hit = new THREE.Vector3();
    const plane = f.face
      ? new THREE.Plane().setFromNormalAndCoplanarPoint(v3(faceNormal3(f.face)), this.wp({ x: 0, y: 0 }, 0, f.face))
      : new THREE.Plane(new THREE.Vector3(0, 1, 0), -elevationOf(f));
    if (!this.raycaster.ray.intersectPlane(plane, hit)) return null;
    return f.face ? worldToFace(f.face, hit) : { x: hit.x, y: hit.z };
  }

  /** What the Smart Dimension tool would take under the mouse (points first, then edges and circles). */
  private dimCandAt(s: AppState): DimCand | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    const m = { x: ((this.mouse.x + 1) / 2) * r.width, y: ((1 - this.mouse.y) / 2) * r.height };
    const near = (w: THREE.Vector3) => {
      const q = this.toScreen(w);
      return Math.hypot(q.x - m.x, q.y - m.y);
    };
    const segD = (a: THREE.Vector3, b: THREE.Vector3) => {
      const p = this.toScreen(a);
      const q = this.toScreen(b);
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const t = Math.max(0, Math.min(1, ((m.x - p.x) * dx + (m.y - p.y) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(p.x + t * dx - m.x, p.y + t * dy - m.y);
    };
    const first = this.dimTool.first;
    const firstF = first ? dimSketch(s.doc, first.sketchId) : null;
    let best: { c: DimCand; d: number } | null = null;
    const take = (c: DimCand, d: number, lim: number) => {
      if (d < lim && (!best || d < best.d)) best = { c, d };
    };
    const sketches = this.dimSketches(s);
    // points (corners, centres, line ends)
    for (const f of sketches) {
      if (firstF && !samePlane(f, firstF)) continue;
      dimPoints(f).forEach((p, index) => {
        if (first && f.id === first.sketchId) {
          if (index !== first.index) take({ kind: 'pt', sketchId: f.id, index, p }, near(this.dimW(f, p)), 10);
          return;
        }
        take(first ? { kind: 'ref', p } : { kind: 'pt', sketchId: f.id, index, p }, near(this.dimW(f, p)), 10);
      });
    }
    if (best) return (best as { c: DimCand }).c;
    if (firstF) {
      // corners and edge middles of the body face the sketch lies on
      const n = firstF.face ? v3(faceNormal3(firstF.face)) : new THREE.Vector3(0, 1, 0);
      const at = this.dimW(firstF, dimPoints(firstF)[0]);
      if (this.solidCount < LARGE_MODEL)
        for (const mesh of this.solidMeshes()) {
          const eg = this.edgesOf(mesh);
          if (!eg) continue;
          const refs = planeRefs(eg.graph, [at.x, at.y, at.z], [n.x, n.y, n.z], 1e-5);
          for (const c of [...refs.corners, ...refs.mids, ...refs.centers]) {
            const w = new THREE.Vector3(c[0], c[1], c[2]);
            const p = firstF.face ? worldToFace(firstF.face, w) : { x: w.x, y: w.z };
            take({ kind: 'ref', p }, near(w), 12);
          }
        }
      return best ? (best as { c: DimCand }).c : null;
    }
    // edges and circles
    for (const f of sketches) {
      if (f.type === 'circle') {
        const c = { x: f.cx, y: f.cy };
        let dmin = Infinity;
        for (let i = 0; i < 48; i++) {
          const a0 = (i / 48) * Math.PI * 2;
          const a1 = ((i + 1) / 48) * Math.PI * 2;
          dmin = Math.min(dmin, segD(this.dimW(f, { x: c.x + f.r * Math.cos(a0), y: c.y + f.r * Math.sin(a0) }), this.dimW(f, { x: c.x + f.r * Math.cos(a1), y: c.y + f.r * Math.sin(a1) })));
        }
        take({ kind: 'circle', sketchId: f.id }, dmin, 8);
        continue;
      }
      dimEdges(f).forEach((e, index) => {
        if (e) take({ kind: 'seg', sketchId: f.id, index }, segD(this.dimW(f, e[0]), this.dimW(f, e[1])), 8);
      });
    }
    return best ? (best as { c: DimCand }).c : null;
  }

  /** Smart Dimension: mouse move. */
  private dimMove(s: AppState) {
    const pl = this.dimTool.placing;
    if (pl) {
      const f = dimSketch(s.doc, pl.sketchId);
      const m = f && this.dimLocal(f);
      if (f && m) {
        const d = pl.dim;
        if (d.kind === 'len' || d.kind === 'dia') {
          const sh = dimShape(f, d);
          if (sh) {
            const base = d.kind === 'dia' ? { x: (sh.a.x + sh.b.x) / 2, y: (sh.a.y + sh.b.y) / 2 } : sh.a;
            const off = (m.x - base.x) * sh.n.x + (m.y - base.y) * sh.n.y - (d.kind === 'dia' && f.type === 'circle' ? f.r : 0);
            pl.dim = { ...d, off };
          }
        } else if (this.dimTool.first && this.dimTool.second) {
          const P = this.dimTool.first.p;
          const Q = this.dimTool.second;
          const outX = Math.max(0, Math.min(P.x, Q.x) - m.x, m.x - Math.max(P.x, Q.x));
          const outY = Math.max(0, Math.min(P.y, Q.y) - m.y, m.y - Math.max(P.y, Q.y));
          // like SolidWorks: placed above or below → horizontal distance, to the side → vertical distance
          const flatX = Math.abs(Q.x - P.x) < 1e-9;
          const flatY = Math.abs(Q.y - P.y) < 1e-9;
          const axis: 'x' | 'y' = flatX ? 'y' : flatY ? 'x' : outY >= outX ? 'x' : 'y';
          pl.dim = { kind: 'dist', axis, pt: this.dimTool.first.index, to: axis === 'x' ? Q.x : Q.y, off: axis === 'x' ? m.y - P.y : m.x - P.x };
        }
      }
      this.buildDims(s);
      this.renderer.domElement.style.cursor = 'crosshair';
      return;
    }
    const c = this.dimCandAt(s);
    if (JSON.stringify(c) !== JSON.stringify(this.dimTool.hover)) {
      this.dimTool.hover = c;
      this.positionDims();
    }
    this.renderer.domElement.dataset.dimHover = c ? c.kind : '';
    this.renderer.domElement.style.cursor = c ? 'pointer' : 'crosshair';
  }

  /** Smart Dimension: click. */
  private dimClick(s: AppState) {
    const t = this.dimTool;
    if (t.placing) {
      const { sketchId, dim } = t.placing;
      this.dimTool = { hover: null, first: null, second: null, placing: null, editNew: false };
      this.lastPlacedSketch = sketchId;
      if (addSketchDimension(sketchId, dim)) {
        // the value box opens once the button is up (else the release on the model takes its focus)
        const open = () => {
          window.removeEventListener('pointerup', open);
          this.dimTool.editNew = true;
          this.buildDims(getState());
        };
        window.addEventListener('pointerup', open);
      }
      setState({ hint: 'hint.dim.first' });
      return;
    }
    const c = this.dimCandAt(s);
    if (!c) return;
    if (!t.first) {
      if (c.kind === 'seg') t.placing = { sketchId: c.sketchId, dim: { kind: 'len', seg: c.index, off: 0 } };
      else if (c.kind === 'circle') t.placing = { sketchId: c.sketchId, dim: { kind: 'dia', off: 0 } };
      else if (c.kind === 'pt') {
        t.first = c;
        setState({ hint: 'hint.dim.second' });
        this.positionDims();
        return;
      }
      setState({ hint: 'hint.dim.place' });
      this.dimMove(s);
      return;
    }
    if (c.kind === 'pt') {
      setState({ hint: 'hint.dim.sameSketch' });
      return;
    }
    if (c.kind !== 'ref') return;
    // mesh corners carry float noise: 0.1 µm is exact enough for a reference line
    const r7 = (v: number) => Math.round(v * 1e7) / 1e7;
    t.second = { x: r7(c.p.x), y: r7(c.p.y) };
    t.placing = { sketchId: t.first.sketchId, dim: { kind: 'dist', axis: 'x', pt: t.first.index, to: t.second.x, off: 0 } };
    setState({ hint: 'hint.dim.place' });
    this.dimMove(s);
  }

  private editDim(d: Dimension, el: HTMLElement, s: AppState) {
    this.editingDim = true;
    const input = document.createElement('input');
    input.className = 'dim-input';
    input.value = formatLength(d.value, s.displayUnit, s.lang).replace(/ [a-z]+$/, '');
    input.dataset.testid = 'dim-input';
    el.replaceWith(input);
    this.dims = this.dims.map((x) => (x.el === el ? { d, el: input } : x));
    // a placed dimension can be taken off again (the sketch keeps its size)
    let del: HTMLButtonElement | null = null;
    if (d.stored !== undefined) {
      del = document.createElement('button');
      del.className = 'dim-del';
      del.textContent = '×';
      del.title = tr('dim.remove');
      del.setAttribute('aria-label', tr('dim.remove'));
      del.dataset.testid = 'dim-remove';
      del.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        done = true;
        this.editingDim = false;
        removeSketchDimension(d.featureId, d.stored!);
        this.buildDims(getState());
      });
      this.dimLayer.appendChild(del);
    }
    this.positionDims();
    input.focus();
    input.select();
    let done = false;
    const finish = (apply: boolean) => {
      if (done) return;
      done = true;
      this.editingDim = false;
      if (apply && input.value.trim()) editDimension(d.featureId, d.ref, input.value);
      this.buildDims(getState());
    };
    input.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Enter') finish(true);
      if (ev.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
  }

  /**
   * Dimension labels follow the model, stay inside the view and never cover each other. Sketch sizes are
   * drawn like SolidWorks dimensions: extension lines from the edge, a dimension line beside it with arrows,
   * the value on the line (at least 26 px off the edge, so nothing sits on the sketch lines).
   */
  private positionDims() {
    const W = this.container.clientWidth;
    const H = this.container.clientHeight;
    const svg = this.dimSvg;
    svg.setAttribute('width', String(W));
    svg.setAttribute('height', String(H));
    const parts: string[] = [];
    const f2 = (v: number) => v.toFixed(1);
    const arrow = (x: number, y: number, ux: number, uy: number) => {
      // filled arrow head with its tip at (x, y), pointing along (ux, uy)
      const l = 8;
      const w = 3;
      return `<path class="dim-arrow" d="M${f2(x)} ${f2(y)}L${f2(x - ux * l - uy * w)} ${f2(y - uy * l + ux * w)}L${f2(x - ux * l + uy * w)} ${f2(y - uy * l - ux * w)}Z"/>`;
    };
    const boxes: { el: HTMLElement; w: number; h: number; x: number; y: number; fixed: boolean }[] = [];
    for (const { d, el } of this.dims) {
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const W3 = (q: Vec2) => (d.face ? this.wp(q, 0, d.face) : new THREE.Vector3(q.x, d.y, q.y));
      const L = d.line;
      let x: number;
      let y: number;
      if (L) {
        const pa = this.toScreen(W3(L.a));
        const pb = this.toScreen(W3(L.b));
        const len = Math.hypot(L.b.x - L.a.x, L.b.y - L.a.y);
        const probe = Math.max(len * 0.1, 1e-4);
        const pn = this.toScreen(W3({ x: L.a.x + L.n.x * probe, y: L.a.y + L.n.y * probe }));
        let nx = pn.x - pa.x;
        let ny = pn.y - pa.y;
        let nl = Math.hypot(nx, ny);
        if (nl < 1e-6) {
          nx = -(pb.y - pa.y);
          ny = pb.x - pa.x;
          nl = Math.hypot(nx, ny) || 1;
        }
        nx /= nl;
        ny /= nl;
        const po = this.toScreen(W3({ x: L.a.x + L.n.x * L.off, y: L.a.y + L.n.y * L.off }));
        const sign = L.off < 0 ? -1 : 1;
        const cls = el.classList.contains('dim-preview') ? 'dim-line preview' : 'dim-line';
        if (L.leader) {
          // diameter: line across the circle with arrows on it, carried on outside to the value
          const ux = (pb.x - pa.x) / (Math.hypot(pb.x - pa.x, pb.y - pa.y) || 1);
          const uy = (pb.y - pa.y) / (Math.hypot(pb.x - pa.x, pb.y - pa.y) || 1);
          const ext = Math.max(26, Math.abs(Math.hypot(po.x - pa.x, po.y - pa.y) * (L.off / (Math.abs(L.off) || 1))));
          const ex = pb.x + ux * ext;
          const ey = pb.y + uy * ext;
          parts.push(`<g class="${cls}"><path d="M${f2(pa.x)} ${f2(pa.y)}L${f2(ex)} ${f2(ey)}"/>${arrow(pa.x, pa.y, -ux, -uy)}${arrow(pb.x, pb.y, ux, uy)}</g>`);
          x = ex + ux * (w / 2 + 2);
          y = ey + uy * (h / 2 + 2);
        } else {
          const offPx = sign * Math.max(26, Math.hypot(po.x - pa.x, po.y - pa.y));
          const ax = pa.x + nx * offPx;
          const ay = pa.y + ny * offPx;
          const bx = pb.x + nx * offPx;
          const by = pb.y + ny * offPx;
          const gap = 4 * sign;
          const over = 6 * sign;
          const dl = Math.hypot(bx - ax, by - ay);
          if (dl > 1) {
            const ux = (bx - ax) / dl;
            const uy = (by - ay) / dl;
            // arrows inside when there is room, else outside pointing in
            const inside = dl > 36;
            const heads = inside ? arrow(ax, ay, -ux, -uy) + arrow(bx, by, ux, uy) : arrow(ax, ay, ux, uy) + arrow(bx, by, -ux, -uy);
            const tails = inside ? '' : `<path d="M${f2(ax - ux * 14)} ${f2(ay - uy * 14)}L${f2(ax)} ${f2(ay)}M${f2(bx)} ${f2(by)}L${f2(bx + ux * 14)} ${f2(by + uy * 14)}"/>`;
            parts.push(
              `<g class="${cls}"><path d="M${f2(pa.x + nx * gap)} ${f2(pa.y + ny * gap)}L${f2(ax + nx * over)} ${f2(ay + ny * over)}M${f2(pb.x + nx * gap)} ${f2(pb.y + ny * gap)}L${f2(bx + nx * over)} ${f2(by + ny * over)}M${f2(ax)} ${f2(ay)}L${f2(bx)} ${f2(by)}"/>${tails}${heads}</g>`,
            );
          }
          x = (ax + bx) / 2;
          y = (ay + by) / 2;
        }
      } else {
        const p = this.toScreen(d.face ? this.wp(d.at, d.off ?? 0, d.face) : new THREE.Vector3(d.at.x, d.y, d.at.y));
        x = p.x;
        y = p.y;
      }
      boxes.push({ el, w, h, x: Math.min(Math.max(x, w / 2 + 4), W - w / 2 - 4), y: Math.min(Math.max(y, h / 2 + 4), H - h / 2 - 4), fixed: !!L });
    }
    // Smart Dimension tool: what a click would take
    const s = getState();
    if (s.tool === 'dim') {
      const hv = this.dimTool.hover;
      const mark = (w: THREE.Vector3, cls: string) => {
        const q = this.toScreen(w);
        parts.push(`<circle class="${cls}" cx="${f2(q.x)}" cy="${f2(q.y)}" r="5"/>`);
      };
      const first = this.dimTool.first;
      const ff = first ? dimSketch(s.doc, first.sketchId) : null;
      if (first && ff) mark(this.dimW(ff, first.p), 'dim-pick');
      if (hv) {
        const f = hv.kind === 'ref' ? ff : dimSketch(s.doc, hv.sketchId);
        if (f) {
          if (hv.kind === 'pt' || hv.kind === 'ref') mark(this.dimW(f, hv.p), 'dim-hover');
          else if (hv.kind === 'seg') {
            const e = dimEdges(f)[hv.index];
            if (e) {
              const p = this.toScreen(this.dimW(f, e[0]));
              const q = this.toScreen(this.dimW(f, e[1]));
              parts.push(`<path class="dim-hover-line" d="M${f2(p.x)} ${f2(p.y)}L${f2(q.x)} ${f2(q.y)}"/>`);
            }
          } else if (f.type === 'circle') {
            const pts = Array.from({ length: 49 }, (_, i) => this.toScreen(this.dimW(f, { x: f.cx + f.r * Math.cos((i / 48) * Math.PI * 2), y: f.cy + f.r * Math.sin((i / 48) * Math.PI * 2) })));
            parts.push(`<path class="dim-hover-line" d="${pts.map((q, i) => `${i ? 'L' : 'M'}${f2(q.x)} ${f2(q.y)}`).join('')}"/>`);
          }
        }
      }
    }
    svg.innerHTML = parts.join('');
    this.positionGlyphs();
    // simple collision step for free labels: a label that lands on an earlier one moves below it
    const placed: typeof boxes = [];
    for (const b of [...boxes].sort((a, c) => a.y - c.y)) {
      if (!b.fixed)
        for (const o of placed)
          if (Math.abs(o.x - b.x) < (o.w + b.w) / 2 + 2 && Math.abs(o.y - b.y) < (o.h + b.h) / 2 + 2) b.y = o.y + (o.h + b.h) / 2 + 2;
      placed.push(b);
    }
    for (const b of boxes) b.el.style.transform = `translate(${Math.round(b.x)}px, ${Math.round(b.y)}px) translate(-50%, -50%)`;
    const del = this.dimLayer.querySelector<HTMLElement>('.dim-del');
    const input = this.dimLayer.querySelector<HTMLElement>('.dim-input');
    if (del && input) {
      const bi = boxes.find((b) => b.el === input);
      if (bi) del.style.transform = `translate(${Math.round(bi.x + bi.w / 2 + 14)}px, ${Math.round(bi.y)}px) translate(-50%, -50%)`;
    }
  }

  /** Index into this.cageGrips of the cage point under the mouse, or -1 (nearest to the camera wins). */
  private cageGripAt(e: PointerEvent): number {
    const r = this.renderer.domElement.getBoundingClientRect();
    let best = -1;
    let bestD = 10;
    let bestDepth = Infinity;
    this.cageGrips.forEach((g, i) => {
      const sp = this.toScreen(g.p);
      const d = Math.hypot(sp.x - (e.clientX - r.left), sp.y - (e.clientY - r.top));
      const depth = g.p.distanceTo(this.camera.position);
      if (d < 10 && (d < bestD - 3 || (Math.abs(d - bestD) <= 3 && depth < bestDepth))) {
        bestD = d;
        bestDepth = depth;
        best = i;
      }
    });
    return best;
  }

  /** Index into this.grips of the handle under the mouse (screen distance), or -1. */
  private gripAt(e: PointerEvent): number {
    const r = this.renderer.domElement.getBoundingClientRect();
    let best = -1;
    // a finger covers about 1 cm: grips catch from further away on touch
    let bestD = e.pointerType === 'touch' ? 22 : 10;
    this.grips.forEach((g, i) => {
      const sp = this.toScreen(g.face ? this.wp(g.p, 0, g.face) : new THREE.Vector3(g.p.x, g.elevation, g.p.y));
      const d = Math.hypot(sp.x - (e.clientX - r.left), sp.y - (e.clientY - r.top));
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  }

  // ---------- picking & snapping ----------

  private allRefCache = new WeakMap<EdgeGraph, ReturnType<typeof planeRefs>>();

  /**
   * Point for the measure tool, like SolidWorks: corners, middles of straight edges and centres of holes
   * and arcs within 12 px win (even a hole centre in the air); then a point on an edge (5 px); else the face.
   */
  private measurePick(e: PointerEvent, s: AppState): import('../core/measure').MeasurePick | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    const meshes = this.solidMeshes();
    this.model.updateMatrixWorld(true);
    const hits = this.raycaster.intersectObjects(this.model.children, false);
    const h = hits.find((x) => (x.object.userData as { kind?: string }).kind);
    const screen = (v: THREE.Vector3) => {
      const q = v.clone().project(this.camera);
      return Math.hypot(r.left + ((q.x + 1) / 2) * r.width - e.clientX, r.top + ((1 - q.y) / 2) * r.height - e.clientY);
    };
    const hidden = (p: THREE.Vector3) => {
      const far = this.camera.position.distanceTo(p);
      const ray = new THREE.Raycaster(this.camera.position.clone(), p.clone().sub(this.camera.position).normalize());
      const block = ray.intersectObjects(meshes, false)[0];
      return !!block && block.distance < far - this.pixelsToWorld(3, far);
    };
    let best: { p: THREE.Vector3; d: number; body: string; snap: 'corner' | 'mid' | 'center' } | null = null;
    if (this.solidCount < LARGE_MODEL)
      for (const mesh of meshes) {
        const eg = this.edgesOf(mesh);
        if (!eg) continue;
        let refs = this.allRefCache.get(eg.graph);
        if (!refs) {
          refs = planeRefs(eg.graph, null, null);
          this.allRefCache.set(eg.graph, refs);
        }
        const body = bodyIdOf(s.doc, String(mesh.userData.id)) ?? String(mesh.userData.id);
        for (const [list, snap] of [[refs.corners, 'corner'], [refs.centers, 'center'], [refs.mids, 'mid']] as const)
          for (const c of list) {
            const p = new THREE.Vector3(c[0], c[1], c[2]);
            const d = screen(p) + (snap === 'corner' ? 0 : 2);
            if (d < 12 && (!best || d < best.d) && (snap === 'center' || !hidden(p))) best = { p, d, body, snap };
          }
      }
    if (best) return { p: [best.p.x, best.p.y, best.p.z], n: null, body: best.body, snap: best.snap };
    if (!h) return null;
    const ud = h.object.userData as { kind: 'sketch' | 'solid'; id: string };
    const p = h.point.clone();
    const n = ud.kind === 'solid' && h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld).normalize() : null;
    let snap: 'edge' | 'face' = 'face';
    // on an edge: the nearest point of the edge line
    let bestEdge = 5;
    const v = new THREE.Vector3();
    const w = new THREE.Vector3();
    const seg = new THREE.Line3();
    const near = new THREE.Vector3();
    h.object.traverse((o) => {
      if (!(o instanceof THREE.LineSegments) || o === h.object) return;
      const pos = o.geometry.getAttribute('position');
      for (let i = 0; i + 1 < pos.count; i += 2) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        w.fromBufferAttribute(pos, i + 1).applyMatrix4(o.matrixWorld);
        seg.set(v, w);
        seg.closestPointToPoint(h.point, true, near);
        const d = screen(near);
        if (d < bestEdge) {
          bestEdge = d;
          p.copy(near);
          snap = 'edge';
        }
      }
    });
    const body = ud.kind === 'solid' ? (bodyIdOf(s.doc, ud.id) ?? ud.id) : undefined;
    return { p: [p.x, p.y, p.z], n: snap === 'face' && n ? [n.x, n.y, n.z] : null, ...(body ? { body } : {}), snap };
  }

  /** Measure tool: the point a click would take, as a dot with its snap kind (corner, middle, centre …). */
  private measureHover = new THREE.Points(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3()]), new THREE.PointsMaterial({ color: 0xffb020, size: 12, sizeAttenuation: false, depthTest: false, transparent: true }));

  private showMeasureHover(e: PointerEvent, s: AppState) {
    const m = this.measurePick(e, s);
    const dot = this.measureHover;
    if (!dot.parent) {
      dot.renderOrder = 12;
      (dot.material as THREE.PointsMaterial).map = dotTexture();
      (dot.material as THREE.PointsMaterial).alphaTest = 0.5;
      this.scene.add(dot);
    }
    dot.visible = !!m;
    if (m) {
      dot.geometry.setFromPoints([new THREE.Vector3(...m.p)]);
      this.renderer.domElement.dataset.measureSnap = m.snap ?? 'face';
      setState({ snap: { label: MEASURE_SNAP[m.snap ?? 'face'] } });
    } else {
      delete this.renderer.domElement.dataset.measureSnap;
      setState({ snap: null });
    }
  }

  private buildMeasure(s: AppState) {
    this.clearGroup(this.measureGroup);
    if (!s.measure.length) return;
    const pts = s.measure.map((m) => new THREE.Vector3(...m.p));
    const color = 0xffb020;
    const dots = new THREE.Points(new THREE.BufferGeometry().setFromPoints(pts), new THREE.PointsMaterial({ color, size: 9, sizeAttenuation: false, depthTest: false }));
    dots.renderOrder = 10;
    this.measureGroup.add(dots);
    if (pts.length === 2) {
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, depthTest: false }));
      line.renderOrder = 10;
      this.measureGroup.add(line);
      // the result right at the line, as in SolidWorks
      const text = formatLength(pts[0].distanceTo(pts[1]), s.displayUnit, s.lang);
      const c = document.createElement('canvas');
      c.width = 320;
      c.height = 72;
      const x = c.getContext('2d');
      if (x) {
        x.font = '600 34px system-ui, sans-serif';
        const w = Math.min(316, x.measureText(text).width + 36);
        x.fillStyle = 'rgba(20, 22, 28, 0.92)';
        x.beginPath();
        x.roundRect((320 - w) / 2, 6, w, 60, 12);
        x.fill();
        x.fillStyle = '#ffb020';
        x.textAlign = 'center';
        x.textBaseline = 'middle';
        x.fillText(text, 160, 37);
      }
      const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true, sizeAttenuation: false }));
      label.scale.set(0.1, 0.0225, 1);
      label.position.copy(pts[0]).add(pts[1]).multiplyScalar(0.5);
      label.renderOrder = 13;
      label.raycast = () => {};
      this.measureGroup.add(label);
      this.renderer.domElement.dataset.measureLabel = text;
    } else delete this.renderer.domElement.dataset.measureLabel;
  }

  private setMouse(e: PointerEvent) {
    // on a slow computer the next frame may be long in coming: aim in the view as it is due now, not in the last drawn one
    if (this.anim) {
      this.stepAnim();
      this.controls.update();
      this.camera.updateMatrixWorld();
    }
    const r = this.renderer.domElement.getBoundingClientRect();
    this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.mouse, this.camera);
  }

  /** Dots on the edges picked for the fillet being edited. */
  private buildEdgeMarks(s: AppState) {
    this.clearGroup(this.edgeMarks);
    const f = s.edgePick ? findFeature(s.doc, s.edgePick) : undefined;
    if (f?.type !== 'fillet') return;
    const r = this.camDistance() * 0.006;
    for (const p of f.points ?? []) {
      const dot = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffb020, depthTest: false }));
      dot.position.set(p.x, p.y, p.z);
      dot.renderOrder = 12;
      this.edgeMarks.add(dot);
    }
  }

  /** Edge segment of the fillet's body under the mouse (any edge line drawn for it). */
  private pickEdge(s: AppState): { a: THREE.Vector3; b: THREE.Vector3; p: THREE.Vector3; corner?: [THREE.Vector3, THREE.Vector3][] } | null {
    const f = findFeature(s.doc, s.edgePick ?? '');
    if (f?.type !== 'fillet') return null;
    const bodyId = bodyIdOf(s.doc, f.target);
    const lines: THREE.LineSegments[] = [];
    for (const top of this.model.children) {
      if (top.userData.kind !== 'solid' || top.userData.id !== bodyId) continue;
      top.traverse((o) => {
        if (o instanceof THREE.LineSegments) lines.push(o);
      });
    }
    this.raycaster.params.Line = { threshold: this.camDistance() * 0.01 };
    const hit = this.raycaster.intersectObjects(lines, false)[0] as (THREE.Intersection & { pointOnLine?: THREE.Vector3 }) | undefined;
    if (!hit || hit.index === undefined) return null;
    const pos = (hit.object as THREE.LineSegments).geometry.getAttribute('position');
    const i = hit.index - (hit.index % 2);
    const a = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(hit.object.matrixWorld);
    const b = new THREE.Vector3().fromBufferAttribute(pos, i + 1).applyMatrix4(hit.object.matrixWorld);
    const p = new THREE.Line3(a, b).closestPointToPoint(hit.pointOnLine ?? hit.point, true, new THREE.Vector3());
    // close to an end of the edge on screen → the corner: every edge segment that meets there
    const r = this.renderer.domElement.getBoundingClientRect();
    const mouse = { x: ((this.mouse.x + 1) / 2) * r.width, y: ((1 - this.mouse.y) / 2) * r.height };
    const px = (v: THREE.Vector3) => {
      const q = this.toScreen(v);
      return Math.hypot(q.x - mouse.x, q.y - mouse.y);
    };
    const end = px(a) < px(b) ? a : b;
    if (px(end) < 12) {
      const corner: [THREE.Vector3, THREE.Vector3][] = [];
      for (const l of lines) {
        const lp = l.geometry.getAttribute('position');
        for (let k = 0; k + 1 < lp.count; k += 2) {
          const u = new THREE.Vector3().fromBufferAttribute(lp, k).applyMatrix4(l.matrixWorld);
          const w = new THREE.Vector3().fromBufferAttribute(lp, k + 1).applyMatrix4(l.matrixWorld);
          if (u.distanceTo(w) < 1e-6) continue;
          if (u.distanceTo(end) < 1e-4) corner.push([u, w]);
          else if (w.distanceTo(end) < 1e-4) corner.push([w, u]);
        }
      }
      if (corner.length >= 2) return { a, b, p: end.clone(), corner };
    }
    return { a, b, p };
  }

  /** Where a hole goes: a face of a body under the mouse, or the center of a circle sketched on one. */
  private holeTarget(s: AppState): { body: string; point: THREE.Vector3; normal: THREE.Vector3 } | null {
    let hit = this.pick();
    if (!hit) return null;
    if (hit.kind === 'sketch' && findFeature(s.doc, hit.profileId)?.type !== 'circle') {
      // a rectangle or line sketched on the face: the hole goes into the body below, onto the sketch corners
      const skip = hit.profileId;
      hit = this.pick((id) => id !== skip);
      if (!hit || hit.kind === 'sketch') return null;
    }
    if (hit.kind === 'sketch') {
      const f = findFeature(s.doc, hit.profileId);
      if (f?.type !== 'circle') return null;
      if (f.face) {
        if (!f.face.host) return null;
        const w = faceToWorld(f.face, { x: f.cx, y: f.cy });
        return { body: bodyIdOf(s.doc, f.face.host) ?? f.face.host, point: new THREE.Vector3(w.x, w.y, w.z), normal: v3(faceNormal3(f.face)) };
      }
      // circle on a top face: the body whose top is at the sketch height and contains the center
      const e = elevationOf(f);
      const body = rebuild(s.doc)
        .solids.filter((b) => Math.abs(b.y1 - e) < 1e-6 && b.outline.length >= 3)
        .reverse()
        .find((b) => {
          let inside = false;
          const poly = b.outline;
          for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
            const a = poly[i];
            const c = poly[j];
            if (a.y > f.cy !== c.y > f.cy && f.cx < ((c.x - a.x) * (f.cy - a.y)) / (c.y - a.y) + a.x) inside = !inside;
          }
          return inside;
        });
      return body ? { body: body.id, point: new THREE.Vector3(f.cx, e, f.cy), normal: new THREE.Vector3(0, 1, 0) } : null;
    }
    const body = bodyIdOf(s.doc, hit.id) ?? hit.id;
    const normal = hit.normal.clone().normalize();
    return { body, point: this.holeSnap(s, hit.point, normal) ?? hit.point.clone(), normal };
  }

  /**
   * Hole position like the SolidWorks Hole Wizard: within 12 px a sketch point, the centre of a circle or arc,
   * a corner or the middle of an edge on that face takes the hole exactly.
   */
  private holeSnap(s: AppState, at: THREE.Vector3, n: THREE.Vector3): THREE.Vector3 | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    const mouse = { x: ((this.mouse.x + 1) / 2) * r.width, y: ((1 - this.mouse.y) / 2) * r.height };
    const on = (p: THREE.Vector3) => Math.abs(p.clone().sub(at).dot(n)) < 1e-5;
    const cands: THREE.Vector3[] = [];
    for (const c of snapPoints(s.doc)) {
      const w = c.face ? faceToWorld(c.face, c.p) : { x: c.p.x, y: c.elevation, z: c.p.y };
      cands.push(new THREE.Vector3(w.x, w.y, w.z));
    }
    if (this.solidCount < LARGE_MODEL)
      for (const mesh of this.solidMeshes()) {
        const eg = this.edgesOf(mesh);
        if (!eg) continue;
        const refs = planeRefs(eg.graph, [at.x, at.y, at.z], [n.x, n.y, n.z]);
        for (const c of [...refs.centers, ...refs.mids, ...refs.corners]) cands.push(new THREE.Vector3(c[0], c[1], c[2]));
      }
    let best: { p: THREE.Vector3; d: number } | null = null;
    for (const p of cands) {
      if (!on(p)) continue;
      const q = this.toScreen(p);
      const d = Math.hypot(q.x - mouse.x, q.y - mouse.y);
      if (d < 12 && (!best || d < best.d)) best = { p, d };
    }
    return best?.p ?? null;
  }

  private pick(only?: (profileId: string) => boolean): Hit | null {
    const hits = this.raycaster.intersectObjects(this.model.children, false);
    // Prefer solids and filled sketches over thin lines when both are hit at similar depth
    for (const h of hits) {
      const ud = h.object.userData as { kind?: 'sketch' | 'solid'; id: string; profileId: string; box?: boolean; fillable?: boolean };
      if (!ud.kind || (ud as { locked?: boolean }).locked) continue;
      if (only && !only(ud.profileId)) continue;
      const normal = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
      let face: Face = 'sketch';
      if (ud.kind === 'solid' && (ud as { kernel?: boolean }).kernel) {
        const k = h.object.userData as { y0: number; y1: number; box: { x: number; z: number; w: number; d: number } | null; cuts: { id: string; profileId: string; y0: number }[] };
        const pt = h.point;
        const near = (a: number, b: number) => Math.abs(a - b) < 1e-3;
        face = 'side';
        if (normal.y > 0.9) {
          if (near(pt.y, k.y1)) face = 'y+';
          else {
            // floor of a pocket → push/pull acts on the cut (deeper / shallower)
            const cut = k.cuts.find((c) => near(pt.y, c.y0));
            if (cut) return { kind: 'solid', id: cut.id, profileId: cut.profileId, face: 'y-', point: h.point.clone(), normal, fillable: true };
          }
        } else if (normal.y < -0.9 && near(pt.y, k.y0)) face = 'y-';
        else if (k.box) {
          const b = k.box;
          if (normal.x > 0.9 && near(pt.x, b.x + b.w)) face = 'x+';
          else if (normal.x < -0.9 && near(pt.x, b.x)) face = 'x-';
          else if (normal.z > 0.9 && near(pt.z, b.z + b.d)) face = 'z+';
          else if (normal.z < -0.9 && near(pt.z, b.z)) face = 'z-';
        }
      } else if (ud.kind === 'solid') {
        if (ud.box) face = BOX_FACES[h.face?.materialIndex ?? 2];
        else face = normal.y > 0.98 ? 'y+' : normal.y < -0.98 ? 'y-' : 'side';
      }
      return { kind: ud.kind, id: ud.id, profileId: ud.profileId, face, point: h.point.clone(), normal, fillable: !!ud.fillable, instance: (ud as { instance?: string }).instance };
    }
    return null;
  }

  private toScreen(v: THREE.Vector3) {
    const p = v.clone().project(this.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: ((p.x + 1) / 2) * r.width, y: ((1 - p.y) / 2) * r.height };
  }

  /** Solid meshes of the model (bodies), for picking faces / edges / corners. */
  private solidMeshes(): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const o of this.model.children) if (o instanceof THREE.Mesh && o.userData.kind === 'solid' && !o.userData.locked) out.push(o);
    return out;
  }

  private trisOf(mesh: THREE.Mesh): TriMesh {
    let m = this.triCache.get(mesh);
    if (!m) {
      const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
      const pos = g.getAttribute('position');
      const arr = new Float32Array(pos.count * 3);
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        arr.set([v.x, v.y, v.z], i * 3);
      }
      m = triMesh(arr);
      this.triCache.set(mesh, m);
    }
    return m;
  }

  private edgesOf(mesh: THREE.Mesh): { line: THREE.LineSegments; graph: EdgeGraph } | null {
    const line = mesh.children.find((c): c is THREE.LineSegments => c instanceof THREE.LineSegments);
    if (!line) return null;
    let graph = this.edgeCache.get(line);
    if (!graph) {
      const pos = line.geometry.getAttribute('position');
      const arr = new Float32Array(pos.count * 3);
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(line.matrixWorld);
        arr.set([v.x, v.y, v.z], i * 3);
      }
      graph = edgeGraph(arr);
      this.edgeCache.set(line, graph);
    }
    return { line, graph };
  }

  /** World size of a few screen pixels at a distance from the camera. */
  private pixelsToWorld(px: number, distance: number) {
    const h = this.renderer.domElement.clientHeight || 900;
    return (distance * 2 * Math.tan((this.camera.fov * Math.PI) / 360) * px) / h;
  }

  /** The face, edge or corner under the mouse, by the selection filter. */
  private pickSubAt(s: AppState, filter: PickFilter = s.pickFilter, edgePx = 7, cornerPx = 14): SubElement | null {
    const meshes = this.solidMeshes();
    if (!meshes.length) return null;
    this.model.updateMatrixWorld(true);
    const surface = this.raycaster.intersectObjects(meshes, false)[0];
    const bodyOf = (o: THREE.Object3D) => String(o.userData.id);
    if (filter === 'face') {
      if (!surface || surface.faceIndex == null) return null;
      const mesh = surface.object as THREE.Mesh;
      const m = this.trisOf(mesh);
      const f = faceInfo(m, faceRegion(m, surface.faceIndex));
      return { body: bodyOf(mesh), kind: 'face', tris: f.tris, area: f.area, center: f.center, ...(f.normal ? { normal: f.normal } : {}) };
    }
    if (filter === 'edge') {
      const lines = meshes.map((m) => this.edgesOf(m)).filter((x): x is NonNullable<typeof x> => !!x);
      const reach = this.pixelsToWorld(edgePx, surface ? surface.distance : this.camDistance());
      this.raycaster.params.Line = { threshold: reach };
      const hits = this.raycaster.intersectObjects(lines.map((l) => l.line), false);
      // an edge behind the body is not pickable
      const hit = hits.find((h) => !surface || h.distance <= surface.distance + reach * 2);
      if (!hit || hit.index == null) return null;
      const owner = lines.find((l) => l.line === hit.object)!;
      const e = edgeInfo(edgeChain(owner.graph, Math.floor(hit.index / 2)));
      return { body: bodyOf(hit.object.parent!), kind: 'edge', pts: e.pts, length: e.length, closed: e.closed, ...(e.radius ? { radius: e.radius } : {}), ...(e.center ? { center: e.center } : {}) };
    }
    // corners: the nearest one on screen that is not hidden behind a body
    const r = this.renderer.domElement.getBoundingClientRect();
    const mouse = { x: ((this.mouse.x + 1) / 2) * r.width, y: ((1 - this.mouse.y) / 2) * r.height };
    let best: { p: THREE.Vector3; d: number; body: string } | null = null;
    for (const mesh of meshes) {
      const eg = this.edgesOf(mesh);
      if (!eg) continue;
      for (const c of eg.graph.corners) {
        const p = new THREE.Vector3(c[0], c[1], c[2]);
        const q = this.toScreen(p);
        const d = Math.hypot(q.x - mouse.x, q.y - mouse.y);
        if (d < cornerPx && (!best || d < best.d)) {
          const ray = new THREE.Raycaster(this.camera.position.clone(), p.clone().sub(this.camera.position).normalize());
          const block = ray.intersectObjects(meshes, false)[0];
          const far = this.camera.position.distanceTo(p);
          if (block && block.distance < far - this.pixelsToWorld(3, far)) continue;
          best = { p, d, body: bodyOf(mesh) };
        }
      }
    }
    return best ? { body: best.body, kind: 'vertex', pts: [best.p.x, best.p.y, best.p.z] } : null;
  }

  /**
   * Like SolidWorks without a filter: close to a corner or an edge of a body, that corner or edge is what the
   * mouse points at (corner first); elsewhere on the body the body itself.
   */
  private smartSubAt(s: AppState): SubElement | null {
    if (s.tool !== 'select' || s.pickFilter !== 'body' || s.photo || s.edgePick || s.workspace === 'arch') return null;
    if (this.solidCount >= LARGE_MODEL) return null;
    return this.pickSubAt(s, 'vertex', 7, 9) ?? this.pickSubAt(s, 'edge', 4);
  }

  /** Picked faces / edges / corners in the accent colour, the one under the mouse in the hover colour. */
  private drawSub(s: AppState) {
    this.clearGroup(this.subGroup);
    const p = PALETTES[s.theme];
    const size = this.renderer.getSize(new THREE.Vector2());
    const draw = (el: SubElement, color: number, hover: boolean) => {
      if (el.kind === 'face' && el.tris) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(el.tris, 3));
        const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: hover ? 0.3 : 0.5, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
        const mesh = new THREE.Mesh(g, mat);
        mesh.renderOrder = 5;
        this.subGroup.add(mesh);
      } else if (el.kind === 'edge' && el.pts) {
        const pts = el.pts;
        const seg: number[] = [];
        const n = pts.length / 3;
        for (let i = 0; i + 1 < n + (el.closed ? 1 : 0); i++) {
          const a = i * 3;
          const b = ((i + 1) % n) * 3;
          seg.push(pts[a], pts[a + 1], pts[a + 2], pts[b], pts[b + 1], pts[b + 2]);
        }
        const g = new LineSegmentsGeometry().setPositions(seg);
        const mat = new LineMaterial({ color, linewidth: hover ? 3 : 4, worldUnits: false, depthTest: false, transparent: true });
        mat.resolution.set(size.x, size.y);
        const line = new LineSegments2(g, mat);
        line.renderOrder = 6;
        this.subGroup.add(line);
      } else if (el.kind === 'vertex' && el.pts) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(el.pts.slice(0, 3), 3));
        const mat = new THREE.PointsMaterial({ color, size: hover ? 11 : 13, sizeAttenuation: false, depthTest: false, transparent: true, map: dotTexture(), alphaTest: 0.5 });
        const pt = new THREE.Points(g, mat);
        pt.renderOrder = 7;
        this.subGroup.add(pt);
      }
    };
    for (const el of s.subSel) draw(el, p.accent, false);
    if (this.subHover && s.tool === 'select' && !s.subSel.some((x) => subKey(x) === subKey(this.subHover))) draw(this.subHover, p.hover, true);
  }

  private camDistance() {
    return this.camera.position.distanceTo(this.controls.target);
  }

  private snapStep() {
    return snapStepFor(this.camDistance(), this.renderer.domElement.clientHeight || 900, this.camera.fov);
  }

  /**
   * Snapped point on the ground plane. Priority: start point (close) > endpoints/midpoints/centers >
   * origin > axis inference from `from` > grid. Shift disables snapping.
   */
  private snapPlan(e: PointerEvent, from: Vec2 | null): PlanSnap | null {
    const hitPt = new THREE.Vector3();
    const y0 = this.planeY;
    const face = this.face;
    if (face) {
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(v3(faceNormal3(face)), this.wp({ x: 0, y: 0 }, 0, face));
      if (!this.raycaster.ray.intersectPlane(plane, hitPt)) return null;
    } else {
      this.ground.constant = -y0;
      if (!this.raycaster.ray.intersectPlane(this.ground, hitPt)) return null;
    }
    // pt: x/z = sketch coordinates (plan, or along the face / height)
    const local = face ? worldToFace(face, hitPt) : { x: hitPt.x, y: hitPt.z };
    const pt = { x: local.x, z: local.y };
    if (e.shiftKey) return { x: pt.x, y: pt.z, label: 'snap.free' };
    const r = this.renderer.domElement.getBoundingClientRect();
    const mouse = { x: e.clientX - r.left, y: e.clientY - r.top };
    const pxDist = (q: Vec2) => {
      const sp = this.toScreen(this.wp(q));
      return Math.hypot(sp.x - mouse.x, sp.y - mouse.y);
    };
    const s = getState();
    const candidates: { p: Vec2; kind: string }[] = [];
    if (s.draft?.kind === 'polyline' && s.draft.points.length >= 3) candidates.push({ p: s.draft.points[0], kind: 'start' });
    candidates.push(...snapPoints(s.doc).filter((c) => (face ? sameFace(c.face, face) : !c.face && Math.abs(c.elevation - y0) < 1e-6)));
    // corners, edge middles and hole centres of the bodies on this plane (SolidWorks: snap to model geometry)
    const model = this.modelRefs(s, face, y0);
    candidates.push(...model.points);
    if (face ? Math.hypot(face.origin.x, face.origin.y) < 1e-9 : Math.abs(y0) < 1e-9) candidates.push({ p: { x: 0, y: 0 }, kind: 'origin' });
    // lines on this plane: sketch outlines and body edges, for crossings and "on line"
    const segs = this.planeSegments(s, face, y0);
    const near = segs.filter(([a, b]) => {
      const q = closestOnSegment(a, b, { x: pt.x, y: pt.z });
      return pxDist(q) < 40;
    });
    for (let i = 0; i < near.length; i++)
      for (let j = i + 1; j < near.length; j++) {
        const x = segmentCross(near[i][0], near[i][1], near[j][0], near[j][1]);
        if (x) candidates.push({ p: x, kind: 'cross' });
      }
    let best: { p: Vec2; kind: string; d: number } | null = null;
    for (const c of candidates) {
      const d = pxDist(c.p);
      if (d < 12 && (!best || d < best.d - 2)) best = { ...c, d };
    }
    if (best) return { ...best.p, label: SNAP_LABEL[best.kind] };
    // on a line: the nearest point of the nearest line (keeps the drawn point exactly on it)
    let onLine: { p: Vec2; d: number } | null = null;
    for (const [a, b] of near) {
      const q = closestOnSegment(a, b, { x: pt.x, y: pt.z });
      const d = pxDist(q);
      if (d < 7 && (!onLine || d < onLine.d)) onLine = { p: q, d };
    }
    if (onLine) return { ...onLine.p, label: 'snap.onLine' };

    const step = this.snapStep();
    const g = { x: snapTo(pt.x, step), y: snapTo(pt.z, step) };
    if (from) {
      const onX = { x: g.x, y: from.y };
      const onZ = { x: from.x, y: g.y };
      if (pxDist(onX) < 10 && dist(onX, from) > MIN_SIZE) return { ...onX, label: 'snap.axisX', axis: 'x' };
      if (pxDist(onZ) < 10 && dist(onZ, from) > MIN_SIZE) return { ...onZ, label: 'snap.axisZ', axis: 'z' };
    }
    return { ...g, label: 'snap.grid' };
  }

  /** Straight pieces of every line lying in the current drawing plane (sketch coordinates). */
  private planeSegments(s: AppState, face: SketchFace | null, y0: number): [Vec2, Vec2][] {
    const res = rebuild(s.doc);
    const out: [Vec2, Vec2][] = [];
    const add = (pts: Vec2[], closed: boolean) => {
      const n = closed ? pts.length : pts.length - 1;
      for (let i = 0; i < n; i++) out.push([pts[i], pts[(i + 1) % pts.length]]);
    };
    for (const sk of res.sketches) if (face ? sameFace(sk.face, face) : !sk.face && Math.abs(sk.elevation - y0) < 1e-6) add(sk.points, sk.closed);
    if (!face)
      for (const b of res.solids) {
        if (b.side) continue;
        if (Math.abs(b.y1 - y0) < 1e-6 || Math.abs(b.y0 - y0) < 1e-6) add(b.outline, true);
      }
    out.push(...this.modelRefs(s, face, y0).segs);
    return out;
  }

  private refCache: { doc: unknown; key: string; val: { segs: [Vec2, Vec2][]; points: { p: Vec2; kind: string }[] } } | null = null;

  /** Edges of every body lying in the drawing plane, in sketch coordinates, with their corners, middles and centres. */
  private modelRefs(s: AppState, face: SketchFace | null, y0: number): { segs: [Vec2, Vec2][]; points: { p: Vec2; kind: string }[] } {
    const key = face ? JSON.stringify(face) : `y${y0}`;
    if (this.refCache && this.refCache.doc === s.doc && this.refCache.key === key) return this.refCache.val;
    const val: { segs: [Vec2, Vec2][]; points: { p: Vec2; kind: string }[] } = { segs: [], points: [] };
    if (this.solidCount < LARGE_MODEL) {
      this.model.updateMatrixWorld(true);
      const p0 = face ? this.wp({ x: 0, y: 0 }, 0, face) : new THREE.Vector3(0, y0, 0);
      const n = face ? faceNormal3(face) : { x: 0, y: 1, z: 0 };
      const to2 = (q: [number, number, number]): Vec2 => (face ? worldToFace(face, { x: q[0], y: q[1], z: q[2] }) : { x: q[0], y: q[2] });
      for (const mesh of this.solidMeshes()) {
        const eg = this.edgesOf(mesh);
        if (!eg) continue;
        const r = planeRefs(eg.graph, [p0.x, p0.y, p0.z], [n.x, n.y, n.z]);
        for (const [a, b] of r.segs) val.segs.push([to2(a), to2(b)]);
        for (const c of r.corners) val.points.push({ p: to2(c), kind: 'end' });
        for (const c of r.mids) val.points.push({ p: to2(c), kind: 'mid' });
        for (const c of r.centers) val.points.push({ p: to2(c), kind: 'center' });
      }
    }
    this.refCache = { doc: s.doc, key, val };
    return val;
  }

  private showSnap(p: PlanSnap, from: Vec2 | null) {
    this.snapMarker.visible = true;
    if (this.face) {
      this.snapMarker.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), v3(faceNormal3(this.face)));
    } else this.snapMarker.rotation.set(-Math.PI / 2, 0, 0);
    this.snapMarker.position.copy(this.wp(p, 0));
    if (from && p.axis) {
      const pos = this.guide.geometry.attributes.position as THREE.BufferAttribute;
      const a = this.wp(from, 0.004);
      const b = this.wp(p, 0.004);
      pos.setXYZ(0, a.x, a.y, a.z);
      pos.setXYZ(1, b.x, b.y, b.z);
      pos.needsUpdate = true;
      this.guide.computeLineDistances();
      (this.guide.material as THREE.LineDashedMaterial).color.set(p.axis === 'x' ? 0xe5484d : 0x3e9bff);
      this.guide.visible = true;
    } else this.guide.visible = false;
  }

  // ---------- pointer handlers ----------

  /**
   * Plane for drawing: the draft's plane, else the face under the mouse (top face → horizontal plane at its
   * height, side face → vertical plane on it), else the ground of the active storey. Sets planeY and face.
   */
  private setDrawPlane(s: AppState) {
    this.face = null;
    this.planeY = this.drawPlaneY(s);
  }

  private drawPlaneY(s: AppState): number {
    const d = s.draft;
    if (d && (d.kind === 'rect' || d.kind === 'polyline' || d.kind === 'circle')) {
      this.face = d.face ?? null;
      return d.elevation ?? 0;
    }
    if ((s.tool === 'line' && s.wallMode) || (s.tool === 'rect' && s.roomMode) || s.tool === 'stair') return activeElevation(s); // walls and stairs always start on the storey floor
    if (s.sketchOn && !s.sketchOn.plane) {
      // sketch mode on a face of a body: every sketch goes there
      this.face = s.sketchOn.face ?? null;
      return s.sketchOn.y ?? 0;
    }
    if (s.workPlane !== 'auto') {
      // a fixed main plane like in SolidWorks: top = ground of the storey, front/right = vertical through the origin
      this.face = workPlaneFace(s.workPlane, s.planeOffset, s.planeAngle);
      return this.face ? 0 : activeElevation(s) + s.planeOffset;
    }
    const hit = this.pick();
    if (hit?.kind === 'solid' && hit.face === 'y+') return hit.point.y;
    if (hit?.kind === 'solid' && Math.abs(hit.normal.y) < 0.995) {
      // side or sloped face of a body (walls and roofs too): sketch on it, push into it to cut a pocket
      const f = findFeature(s.doc, hit.profileId);
      const face = faceAt(hit.point, hit.normal, hit.id);
      if (face && !(isSketch(f) && f.face && sameFace(f.face, face))) {
        this.face = face;
        return 0;
      }
    }
    if (hit?.kind === 'sketch') {
      const f = findFeature(s.doc, hit.profileId);
      if (isSketch(f) && f.face) {
        this.face = f.face;
        return 0;
      }
      if (isSketch(f)) return elevationOf(f);
    }
    return activeElevation(s);
  }

  private drawFrom(s: AppState): Vec2 | null {
    const d = s.draft;
    if (!d) return null;
    if (d.kind === 'polyline') return d.points[d.points.length - 1];
    if (d.kind === 'rect') return d.start;
    if (d.kind === 'circle') return d.center;
    return null;
  }

  private onPointerMove = (e: PointerEvent) => {
    if (this.longPress && this.downAt && Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y) > 8) {
      clearTimeout(this.longPress);
      this.longPress = 0;
    }
    this.setMouse(e);
    notePointer(e.clientX, e.clientY);
    const s = getState();
    if (s.photo) return; // only orbit/zoom while rendering
    if (s.tool === 'select' && !this.downAt) this.hoverRefPlane();
    if (s.edgePick) {
      const h = this.pickEdge(s);
      this.edgeHover.visible = !!h;
      if (h) this.edgeHover.geometry.setFromPoints(h.corner ? h.corner.flat() : [h.a, h.b]);
      this.renderer.domElement.style.cursor = h ? 'pointer' : 'default';
      return;
    }

    if (this.isDrawingTool(s.tool)) {
      this.setDrawPlane(s);
      const from = this.drawFrom(s);
      const p = this.snapPlan(e, from);
      if (!p) return;
      this.lastSnap = p;
      this.showSnap(p, from);
      const snap = { label: p.label };
      const d = s.draft;
      const pt = { x: p.x, y: p.y };
      if (d?.kind === 'rect') setState({ draft: { ...d, end: pt }, snap });
      else if (d?.kind === 'polyline') {
        setPolylineCursor(pt);
        setState({ snap });
      }
      else if (d?.kind === 'circle') setState({ draft: { ...d, edge: pt }, snap });
      else if (s.snap?.label !== p.label) setState({ snap });
      return;
    }

    if (s.tool === 'pushpull' && s.draft?.kind === 'pushpull' && this.pp) {
      const ray = this.raycaster.ray;
      const t = closestParamOnAxis(this.pp.anchor.toArray(), this.pp.axis.toArray(), ray.origin.toArray(), ray.direction.toArray());
      if (t === null) return;
      let delta = t;
      let label: MessageKey | null = null;
      if (!e.shiftKey) {
        const step = this.snapStep();
        delta = snapTo(t, step);
        label = 'snap.grid';
        const face = s.draft.face;
        if (!this.pp.onFace && (face === 'sketch' || face === 'y+' || face === 'y-')) {
          // Match the height of other solids (inference like in SketchUp)
          const sign = face === 'y-' ? -1 : 1;
          const newTop = this.pp.baseTop + sign * t;
          for (const o of rebuild(s.doc).solids) {
            if (o.profileId === s.draft.targetId) continue;
            if (Math.abs(o.y1 - newTop) < step * 1.5) {
              delta = sign * (o.y1 - this.pp.baseTop);
              label = 'snap.height';
              break;
            }
          }
        }
      }
      setState({ draft: { ...s.draft, delta }, snap: label ? { label } : null });
      return;
    }

    if (s.draft?.kind === 'offset') {
      const pt = new THREE.Vector3();
      this.ground.constant = -this.planeY;
      if (!this.raycaster.ray.intersectPlane(this.ground, pt)) return;
      const { anchor, normal } = s.draft;
      let distance = (pt.x - anchor.x) * normal.x + (pt.z - anchor.y) * normal.y;
      if (!e.shiftKey) distance = snapTo(distance, this.snapStep());
      setState({ draft: { ...s.draft, distance } });
      return;
    }

    if (s.draft?.kind === 'partMove') {
      const hit = new THREE.Vector3();
      if (!this.raycaster.ray.intersectPlane(this.partPlane, hit)) return;
      const step = this.snapStep();
      const d = hit.sub(this.partGrab);
      movePart([e.altKey ? d.x : snapTo(d.x, step), 0, e.altKey ? d.z : snapTo(d.z, step)]);
      return;
    }

    if (s.draft?.kind === 'cage') {
      // move in the plane facing the camera through the grabbed point
      const hit = new THREE.Vector3();
      if (!this.raycaster.ray.intersectPlane(this.cagePlane, hit)) return;
      const step = this.snapStep();
      const d = hit.sub(this.cageGrab).toArray().map((v) => (e.shiftKey ? v : snapTo(v, step))) as [number, number, number];
      moveCage(d);
      return;
    }

    if (s.draft?.kind === 'grip') {
      const p = this.snapPlan(e, s.draft.origin);
      if (!p) return;
      this.showSnap(p, s.draft.origin);
      moveGripTo({ x: p.x, y: p.y });
      setState({ snap: { label: p.label } });
      return;
    }

    if (s.draft) return;
    if (s.tool === 'select' && s.pickFilter !== 'body') {
      const h = this.pickSubAt(s);
      if (subKey(h) !== subKey(this.subHover)) {
        this.subHover = h;
        this.drawSub(s);
      }
      this.renderer.domElement.style.cursor = h ? 'pointer' : 'default';
      return;
    }
    if (s.tool === 'select' && this.cageGrips.length) {
      const c = this.cageGripAt(e);
      if (c !== this.hoverCage) {
        this.hoverCage = c;
        this.buildModel(s);
      }
      if (c >= 0) {
        this.renderer.domElement.style.cursor = 'move';
        return;
      }
    }
    if (s.tool === 'select') {
      const g = this.gripAt(e);
      if (g !== this.hoverGrip) {
        this.hoverGrip = g;
        this.buildModel(s);
      }
      if (g >= 0) {
        this.renderer.domElement.style.cursor = 'move';
        return;
      }
    }
    if (s.tool === 'dim') {
      this.dimMove(s);
      return;
    }
    if (s.tool === 'measure') {
      delete this.renderer.domElement.dataset.hoverSub;
      this.showMeasureHover(e, s);
      this.renderer.domElement.style.cursor = 'crosshair';
      return;
    }
    if (this.measureHover.visible) this.measureHover.visible = false;
    const smart = this.smartSubAt(s);
    if (subKey(smart) !== subKey(this.subHover)) {
      this.subHover = smart;
      this.drawSub(s);
    }
    if (smart) {
      // the body under it is not highlighted: the corner or edge is what a click takes
      if (this.hover) {
        this.hover = null;
        this.buildModel(s);
      }
      this.renderer.domElement.style.cursor = 'pointer';
      this.renderer.domElement.dataset.hoverSub = smart.kind;
      return;
    }
    delete this.renderer.domElement.dataset.hoverSub;
    const hit = this.pick();
    const prev = this.hover;
    const changed = hit?.id !== prev?.id || hit?.face !== prev?.face;
    this.hover = hit;
    if (changed) {
      // large models in select mode: only the highlight changes, the scene stays as it is
      const fast = this.solidCount >= LARGE_MODEL && s.tool === 'select' && (!hit || hit.kind === 'solid') && (!prev || prev.kind === 'solid');
      if (fast) this.syncHoverOverlay();
      else this.buildModel(s);
    }
    this.syncHoverTip(e);
    this.renderer.domElement.style.cursor = s.tool === 'select' ? (hit ? 'pointer' : 'default') : 'crosshair';
  };

  private onPointerLeave = () => {
    if (this.hover) {
      const large = this.solidCount >= LARGE_MODEL && this.hover.kind === 'solid';
      this.hover = null;
      if (large) this.syncHoverOverlay();
      else this.buildModel(getState());
    }
    this.syncHoverTip();
    this.snapMarker.visible = false;
    this.guide.visible = false;
  };

  private onPointerDown = (e: PointerEvent) => {
    this.fitUntil = 0;
    this.downAt = { x: e.clientX, y: e.clientY };
    // touch / pen: a long press opens the quick menu (like a right click)
    if (this.longPress) clearTimeout(this.longPress);
    if (e.pointerType !== 'mouse' && e.isPrimary && getState().tool === 'select' && !getState().draft) {
      const at = { x: e.clientX, y: e.clientY };
      this.longPress = window.setTimeout(() => {
        this.longPress = 0;
        if (!this.downAt || Math.hypot(this.downAt.x - at.x, this.downAt.y - at.y) > 1) return;
        this.downAt = null;
        this.setMouse(e);
        const hit = this.pick();
        if (hit && !getState().selection.includes(hit.id)) select(hit.id);
        openContextMenu(at.x, at.y);
      }, 550);
    }
    if (e.button !== 0) return;
    this.setMouse(e);
    const s = getState();
    if (s.photo) return;
    if (s.edgePick || s.mate) return; // edges / faces are picked on pointer up, so dragging still orbits

    if (s.tool === 'select' && !s.draft) {
      const c = this.cageGrips.length ? this.cageGripAt(e) : -1;
      if (c >= 0) {
        const grip = this.cageGrips[c];
        const n = this.camera.getWorldDirection(new THREE.Vector3());
        this.cagePlane.setFromNormalAndCoplanarPoint(n, grip.p);
        this.cageGrab.copy(grip.p);
        this.controls.enabled = false;
        this.renderer.domElement.setPointerCapture(e.pointerId);
        startCage(grip.featureId, grip.vertex);
        return;
      }
      const g = this.gripAt(e);
      if (g >= 0) {
        const grip = this.grips[g];
        this.planeY = grip.elevation;
        this.face = grip.face ?? null;
        this.controls.enabled = false;
        this.renderer.domElement.setPointerCapture(e.pointerId);
        startGrip(grip.featureId, grip.index, grip.p);
        return;
      }
      // a selected assembly part (or one of its copies) is dragged level with the left mouse
      if (s.pickFilter === 'body' && !e.shiftKey && !e.ctrlKey && !e.metaKey && s.doc.parts?.length) {
        const h = this.raycaster.intersectObjects(this.model.children, false).find((x) => x.object.userData.kind === 'solid');
        const ud = h?.object.userData as { id: string; instance?: string } | undefined;
        const info = ud ? partOfInstance(s.doc, ud.instance ?? ud.id) : null;
        // fixed parts and parts on a joint never move by dragging (only mates and the motion study move them)
        if (h && ud && info && s.selection.includes(ud.id) && !info.part.fixed && !info.part.joint) {
          this.partPlane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), h.point);
          this.partGrab.copy(h.point);
          this.controls.enabled = false;
          this.renderer.domElement.setPointerCapture(e.pointerId);
          startPartMove(info.part.id, info.copy);
          return;
        }
      }
    }

    if (this.isDrawingTool(s.tool)) {
      this.setDrawPlane(s);
      const face = this.face ?? undefined;
      const elevation = !face && (this.planeY > 1e-9 || this.planeY < -1e-9) ? this.planeY : undefined;
      const p = this.snapPlan(e, this.drawFrom(s)) ?? this.lastSnap;
      if (!p) return;
      const pt = { x: p.x, y: p.y };
      const d = s.draft;
      if (s.tool === 'stair') {
        addStair(pt);
      } else if (s.tool === 'line') {
        addPolylinePoint(pt, elevation ?? 0, face);
      } else if (s.tool === 'rect') {
        if (d?.kind === 'rect') {
          if (Math.abs(pt.x - d.start.x) >= MIN_SIZE && Math.abs(pt.y - d.start.y) >= MIN_SIZE) {
            setState({ draft: { ...d, end: pt } });
            finishDraft();
          }
        } else setState({ draft: { kind: 'rect', start: pt, end: pt, elevation, ...(face ? { face } : {}), ...(s.rectMode === 'center' && !s.roomMode ? { center: true } : {}) }, hint: 'hint.rect.end' });
      } else if (s.tool === 'circle') {
        if (d?.kind === 'circle') {
          if (dist(d.center, pt) >= MIN_SIZE) {
            setState({ draft: { ...d, edge: pt } });
            finishDraft();
          }
        } else {
          const shape = s.circleShape === 'polygon' ? { kind: 'polygon' as const, sides: s.polygonSides } : s.circleShape === 'slot' ? { kind: 'slot' as const, width: s.slotWidth } : s.circleShape === 'ellipse' ? { kind: 'ellipse' as const, ry: s.ellipseRy } : undefined;
          setState({ draft: { kind: 'circle', center: pt, edge: pt, elevation, ...(face ? { face } : {}), ...(shape ? { shape } : {}) }, hint: shape?.kind === 'slot' ? 'hint.slot.end' : shape ? 'hint.polygon.edge' : 'hint.circle.edge' });
        }
      }
      return;
    }

    if (s.tool === 'dim') {
      this.dimClick(s);
      return;
    }
    if (s.tool === 'measure') {
      const m = this.measurePick(e, s);
      if (m) addMeasurePick(m);
      return;
    }

    if (s.tool === 'hole') {
      const h = this.holeTarget(s);
      if (!h) {
        setState({ hint: 'hint.hole.noBody' });
        return;
      }
      // the open hole window: the click moves that hole; a new one only after OK / "another hole"
      if (s.quick?.kind === 'hole' && s.doc.features.some((x) => x.id === (s.quick as { featureId: string }).featureId)) moveHole(s.quick.featureId, h.body, h.point, h.normal);
      else addHole(h.body, h.point, h.normal);
      return;
    }

    if (s.tool === 'trim') {
      const hit = this.pick();
      if (!hit || hit.kind !== 'sketch') {
        setState({ hint: 'hint.trim.onlyLines' });
        return;
      }
      const tf = findFeature(s.doc, hit.id);
      trimSketchAt(hit.id, isSketch(tf) && tf.face ? worldToFace(tf.face, hit.point) : { x: hit.point.x, y: hit.point.z });
      return;
    }

    if (s.tool === 'door' || s.tool === 'window') {
      // walls only: ceilings and roofs above must not hide them in the plan view
      const hit = this.pick((id) => findFeature(s.doc, id)?.type === 'wall');
      const wall = hit ? findFeature(s.doc, hit.profileId) : undefined;
      if (!hit || wall?.type !== 'wall') {
        setState({ hint: 'hint.opening.noWall' });
        return;
      }
      addOpening(wall.id, s.tool, { x: hit.point.x, y: hit.point.z });
      return;
    }

    if (s.tool === 'offset') {
      if (s.draft?.kind === 'offset') {
        if (Math.abs(s.draft.distance) >= MIN_SIZE) finishDraft();
        return;
      }
      const hit = this.pick();
      if (!hit) return;
      const f = findFeature(s.doc, hit.profileId);
      if (!isSketch(f)) return;
      if (f.face) {
        setState({ hint: 'hint.face.noOffset' });
        return;
      }
      // on the top face of a solid the new contour lies on that face
      const onTop = hit.kind === 'solid' && hit.face === 'y+';
      this.planeY = onTop ? hit.point.y : elevationOf(f);
      this.ground.constant = -this.planeY;
      const pt = new THREE.Vector3();
      if (!this.raycaster.ray.intersectPlane(this.ground, pt)) return;
      const frame = offsetFrame(f, { x: pt.x, y: pt.z });
      this.hover = null;
      setState({ draft: { kind: 'offset', targetId: f.id, ...frame, distance: 0, ...(onTop ? { elevation: this.planeY } : {}) }, hint: 'hint.offset.drag', selection: [] });
      return;
    }

    if (s.tool === 'pushpull') {
      if (s.draft?.kind === 'pushpull') {
        if (Math.abs(s.draft.delta) < MIN_SIZE) return;
        finishDraft();
        this.pp = null;
        return;
      }
      const hit = this.pick();
      if (!hit) return;
      if (hit.kind === 'sketch' && !hit.fillable) {
        const f = findFeature(s.doc, hit.profileId);
        setState({ hint: f?.type === 'polyline' && !f.closed ? 'hint.pushpull.open' : 'hint.pushpull.selfIntersecting' });
        return;
      }
      const ft = findFeature(s.doc, hit.profileId)?.type;
      const ht = hit.kind === 'solid' ? findFeature(s.doc, hit.id)?.type : undefined;
      const ppHit = hit.kind === 'solid' ? findFeature(s.doc, hit.id) : undefined;
      const special = ppHit?.type === 'pushpull' && !!ppHit.frame;
      if (ft === 'wall' || ft === 'roof' || ft === 'dormer' || ft === 'stair' || ht === 'revolve' || ht === 'loft' || ht === 'sweep' || special) {
        setState({ hint: ft === 'wall' ? 'hint.pushpull.wall' : 'hint.pushpull.props', selection: [ht ? hit.id : hit.profileId] });
        return;
      }
      const pp = pushPullFor(s.doc, hit.profileId);
      const fsk = findFeature(s.doc, hit.profileId);
      if (isSketch(fsk) && fsk.face) {
        // sketch on a side face: pull along the face normal; the far cap of a pulled-out body can be pulled again
        const axis = v3(faceNormal3(fsk.face));
        const farCap = hit.kind === 'solid' && !!pp && pp.distance > 0 && hit.normal.dot(axis) > 0.9;
        if (hit.kind === 'solid' && !farCap) {
          setState({ hint: 'hint.pushpull.side' });
          return;
        }
        this.pp = { anchor: hit.point, axis, baseTop: 0, onFace: true };
        this.hover = null;
        setState({ draft: { kind: 'pushpull', targetId: hit.profileId, face: farCap ? 'y+' : 'sketch', delta: 0 }, hint: 'hint.pushpull.drag', selection: [] });
        return;
      }
      if (hit.kind === 'solid' && (hit.face === 'y+' || hit.face === 'y-') && pp && !isFarCap(hit.face, pp.distance)) {
        setState({ hint: 'hint.pushpull.baseFace' });
        return;
      }
      if (hit.face === 'side' && findFeature(s.doc, hit.profileId)?.type !== 'circle') {
        setState({ hint: 'hint.pushpull.side' });
        return;
      }
      const axis = hit.face === 'side' ? new THREE.Vector3(hit.normal.x, 0, hit.normal.z).normalize() : FACE_NORMAL[hit.face].clone();
      const prof = findFeature(s.doc, hit.profileId);
      const base = isSketch(prof) ? elevationOf(prof) : 0;
      this.pp = { anchor: hit.point, axis, baseTop: base + (pp ? pp.distance : 0) };
      this.hover = null;
      setState({ draft: { kind: 'pushpull', targetId: hit.profileId, face: hit.face, delta: 0 }, hint: 'hint.pushpull.drag', selection: [] });
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    if (this.longPress) {
      clearTimeout(this.longPress);
      this.longPress = 0;
    }
    const s = getState();
    if (s.photo) return;
    if (s.mate && e.button === 0 && this.downAt) {
      const moved = Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y);
      this.downAt = null;
      if (moved > 4) return; // that was orbiting
      this.setMouse(e);
      const hit = this.pick();
      const body = hit?.kind === 'solid' ? bodyIdOf(s.doc, hit.id) : undefined;
      if (hit && body) pickMateFace(body, hit.point.toArray() as [number, number, number], hit.normal.clone().normalize().toArray() as [number, number, number]);
      return;
    }
    if (s.edgePick) {
      if (e.button === 0 && this.downAt && Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y) < 5) {
        this.setMouse(e);
        const h = this.pickEdge(s);
        if (h?.corner) toggleFilletCorner(s.edgePick, h.corner.map(([u, w]) => ({ x: (u.x + w.x) / 2, y: (u.y + w.y) / 2, z: (u.z + w.z) / 2 })));
        else if (h) toggleFilletEdge(s.edgePick, { x: h.p.x, y: h.p.y, z: h.p.z }, [h.a, h.b]);
      }
      this.downAt = null;
      return;
    }
    if (s.draft?.kind === 'partMove' && e.button === 0) {
      this.controls.enabled = true;
      const moved = this.downAt ? Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y) : 99;
      if (moved > 4) {
        finishDraft();
        this.downAt = null;
        return;
      }
      cancelDraft(); // a plain click on the part: handled as a normal click below
    }
    if ((s.draft?.kind === 'grip' || s.draft?.kind === 'cage') && e.button === 0) {
      finishDraft();
      this.controls.enabled = true;
      this.guide.visible = false;
      this.snapMarker.visible = false;
      this.downAt = null;
      return;
    }
    if (e.button === 2 && this.downAt) {
      const moved = Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y);
      this.downAt = null;
      if (moved > 4) return; // that was a pan
      if (s.draft?.kind === 'polyline') return escapeDraft();
      if (s.draft) return cancelDraft();
      this.setMouse(e);
      const hit = this.pick();
      if (hit && !s.selection.includes(hit.id)) select(hit.id);
      openContextMenu(e.clientX, e.clientY);
      return;
    }
    if (e.button !== 0 || s.tool !== 'select' || !this.downAt) return;
    const moved = Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y);
    this.downAt = null;
    if (moved > 4) return;
    this.setMouse(e);
    if (s.pickFilter !== 'body') return pickSub(this.pickSubAt(s), e.shiftKey);
    const smart = this.smartSubAt(s);
    // a corner or edge: picked like with the filter; Shift adds a second one (distance), also to a picked face
    if (smart) return pickSub(smart, e.shiftKey && (s.subSel.length > 0 || s.selection.length === 0));
    const hit = this.pick();
    if (!hit && this.refPlanes.visible) {
      const p = this.pickRefPlane();
      // like SolidWorks: a click picks the plane and offers "Sketch"; nothing starts by accident
      if (p) return openContextMenu(e.clientX, e.clientY, p as 'top' | 'front' | 'right');
    }
    // remember where the body was clicked: "Sketch" then goes on that face
    setState({ lastFace: hit?.kind === 'solid' ? { body: hit.id, point: hit.point.toArray() as [number, number, number], normal: hit.normal.clone().normalize().toArray() as [number, number, number], pull: this.pullOf(hit) } : null });
    if (getState().sideOpen.left) openSide('left', false);
    select(hit ? hit.id : null, e.shiftKey);
  };

  /** The main plane under the mouse, if the planes are shown. */
  private pickRefPlane(): string | null {
    if (!this.refPlanes.visible) return null;
    const meshes: THREE.Object3D[] = [];
    this.refPlanes.traverse((o) => o instanceof THREE.Mesh && meshes.push(o));
    const hits = this.raycaster.intersectObjects(meshes, false);
    return (hits[0]?.object.userData as { refPlane?: string } | undefined)?.refPlane ?? null;
  }

  /** Shows, sizes and highlights the three main planes (Top, Front, Right) around the origin. */
  private navButtons: { LEFT: THREE.MOUSE; MIDDLE: THREE.MOUSE; RIGHT: THREE.MOUSE } = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
  private orbit: { pivot: THREE.Vector3; x: number; y: number; moved: boolean; id: number; t: number } | null = null;
  private glide: { yaw: number; pitch: number; pivot: THREE.Vector3; t: number } | null = null;

  /** Turns camera and target together about a pivot: yaw about world up, pitch about the camera's right axis. */
  private turnAbout(pivot: THREE.Vector3, yaw: number, pitch: number) {
    const cam = this.camera;
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0).normalize();
    const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    // keep away from straight up/down so "up" stays defined
    const dir = this.controls.target.clone().sub(cam.position).normalize();
    const polar = Math.acos(Math.max(-1, Math.min(1, -dir.y))); // 0 = looking straight down
    const lim = 0.004;
    const p = Math.max(lim - polar, Math.min(Math.PI - lim - polar, pitch));
    const qPitch = new THREE.Quaternion().setFromAxisAngle(right, p);
    const q = qYaw.multiply(qPitch);
    for (const v of [cam.position, this.controls.target]) v.sub(pivot).applyQuaternion(q).add(pivot);
    cam.up.set(0, 1, 0);
    cam.lookAt(this.controls.target);
    cam.updateMatrixWorld();
  }

  private onOrbitDown = (e: PointerEvent) => {
    // any new press stops the turn that is still gliding out, also when it starts a pan
    this.glide = null;
    if (e.pointerType === 'touch' || !this.controls.enabled) return;
    const key = (['LEFT', 'MIDDLE', 'RIGHT'] as const)[e.button];
    if (!key) return;
    const mod = e.shiftKey || e.ctrlKey || e.metaKey;
    // FORMA: Shift + right drag turns the view (touchpads have no middle button)
    if (key === 'RIGHT' && mod && this.navButtons.RIGHT === THREE.MOUSE.PAN && getState().navPreset === 'forma') {
      this.controls.mouseButtons = { ...this.controls.mouseButtons, RIGHT: null as unknown as THREE.MOUSE };
      const restore = () => {
        this.applyToolControls(getState());
        window.removeEventListener('pointerup', restore, true);
      };
      window.addEventListener('pointerup', restore, true);
    } else if (this.navButtons[key] !== THREE.MOUSE.ROTATE) return;
    else if (mod) {
      // with a modifier OrbitControls pans as before (it swaps rotate and pan)
      this.controls.mouseButtons = { ...this.controls.mouseButtons, [key]: THREE.MOUSE.ROTATE };
      const restore = () => {
        this.applyToolControls(getState());
        window.removeEventListener('pointerup', restore, true);
      };
      window.addEventListener('pointerup', restore, true);
      return;
    }
    this.anim = null;
    // pivot: the point of the model under the mouse, else the current centre of the view
    this.setMouse(e);
    const hit = this.raycaster.intersectObjects(this.model.children, false).find((h) => (h.object as THREE.Mesh).isMesh && h.object.visible);
    const pivot = hit ? hit.point.clone() : this.controls.target.clone();
    this.orbit = { pivot, x: e.clientX, y: e.clientY, moved: false, id: e.pointerId, t: performance.now() };
    window.addEventListener('pointermove', this.onOrbitMove, true);
    window.addEventListener('pointerup', this.onOrbitUp, true);
  };

  private onOrbitMove = (e: PointerEvent) => {
    const o = this.orbit;
    if (!o || e.pointerId !== o.id) return;
    if (!this.controls.enabled) return this.onOrbitUp(e);
    const dx = e.clientX - o.x;
    const dy = e.clientY - o.y;
    if (!o.moved && Math.hypot(dx, dy) < 3) return;
    o.moved = true;
    const h = this.renderer.domElement.clientHeight || 600;
    const yaw = (-2 * Math.PI * dx) / h;
    const pitch = (-2 * Math.PI * dy) / h;
    this.turnAbout(o.pivot, yaw, pitch);
    const now = performance.now();
    const dt = Math.max(8, now - o.t);
    this.glide = { yaw: (yaw * 16) / dt, pitch: (pitch * 16) / dt, pivot: o.pivot, t: now };
    o.t = now;
    o.x = e.clientX;
    o.y = e.clientY;
  };

  private onOrbitUp = (e: PointerEvent) => {
    if (!this.orbit || e.pointerId !== this.orbit.id) return;
    // a short glide only after a quick flick, never after holding still
    if (!this.orbit.moved || performance.now() - this.orbit.t > 60) this.glide = null;
    this.orbit = null;
    window.removeEventListener('pointermove', this.onOrbitMove, true);
    window.removeEventListener('pointerup', this.onOrbitUp, true);
  };

  private holeDecor = new THREE.Group();

  /** Cosmetic threads of tapped holes and the screw ghost of the hole being placed. */
  private syncHoleDecor(s: AppState) {
    if (!this.holeDecor.parent) this.scene.add(this.holeDecor);
    this.clearGroup(this.holeDecor);
    if (s.photo || (!s.doc.features.some((f) => f.type === 'hole') && !s.doc.threads?.length)) {
      this.renderer.domElement.setAttribute('data-ext-threads', '0');
      return;
    }
    const places = new Map<string, THREE.Matrix4>();
    for (const solid of rebuild(s.doc).solids) if (solid.place) places.set(solid.id, new THREE.Matrix4().fromArray(placementMatrix(solid.place)));
    const placeOf = (body: string) => places.get(body) ?? null;
    const boxOf = (body: string) => {
      const b = new THREE.Box3();
      this.model.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && o.userData.kind === 'solid' && o.userData.id === body) b.expandByObject(o);
      });
      if (b.isEmpty()) return null;
      // the hole is defined where the body was modelled, so measure it there
      const m = placeOf(body);
      return m ? b.applyMatrix4(m.clone().invert()) : b;
    };
    const ghost = s.quick?.kind === 'hole' ? s.quick.featureId : null;
    const g = buildHoleDecor(s.doc, boxOf, ghost, placeOf);
    if (g.children.length) this.holeDecor.add(...g.children);
    const ext = externalThreadDecor(threadsInWorld(s.doc, rebuild(s.doc).solids));
    if (ext.length) this.holeDecor.add(...ext);
    this.renderer.domElement.setAttribute('data-ext-threads', String(ext.length));
    this.renderer.domElement.setAttribute('data-hole-decor', `${this.holeDecor.children.filter((c) => c.userData.kind === 'cosmeticThread').length}/${this.holeDecor.children.some((c) => c.userData.kind === 'screwGhost') ? 1 : 0}`);
  }

  private syncLabels(s: AppState) {
    const targets = s.labels && !s.photo ? labelTargets(s.doc, rebuild(s.doc).solids) : [];
    this.partLabels.set(targets);
    this.renderer.domElement.setAttribute('data-labels', String(targets.length));
    this.measureLabels();
  }

  /** Tolerance notes on faces (hidden in the photo view and while parts are pulled apart). */
  private syncCheckMarker(s: AppState) {
    const f = s.check.open && s.check.focus ? s.check.findings?.find((x) => x.id === s.check.focus) : undefined;
    this.checkMarker.visible = !!f?.at && !s.photo;
    if (f?.at) this.checkMarker.position.set(...f.at);
    this.renderer.domElement.toggleAttribute('data-check-marker', this.checkMarker.visible);
  }

  /** Turns the view to a point (or the bounds of some bodies), keeping the direction of view. */
  focusOn(at: [number, number, number] | null, ids: string[]) {
    const box = new THREE.Box3();
    this.model.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && o.userData.kind === 'solid' && ids.includes(String(o.userData.id).split('~')[0])) box.expandByObject(o);
    });
    if (box.isEmpty() && !at) return;
    const center = at ? new THREE.Vector3(...at) : box.getCenter(new THREE.Vector3());
    const size = box.isEmpty() ? 0.05 : box.getSize(new THREE.Vector3()).length();
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    this.animateTo(center.clone().addScaledVector(dir, Math.max(size * 1.2, 0.04)), center);
  }

  private syncPmi(s: AppState) {
    const show = !s.photo && s.workspace === 'model' && !(s.explode > 0);
    const lang = s.lang === 'en' ? 'en' : 'de';
    const list = show ? pmiInWorld(s.doc, rebuild(s.doc).solids).map(({ note, p, n }) => ({ id: note.id, kind: note.kind, text: pmiText(note, lang), p, n })) : [];
    this.pmiLabels.set(list);
    this.renderer.domElement.setAttribute('data-pmi', String(list.length));
  }

  private measureLabels() {
    this.partLabels.measure((bodies) => {
      const b = new THREE.Box3();
      this.model.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && o.userData.kind === 'solid' && (bodies.includes(o.userData.id) || bodies.includes(String(o.userData.id).split('~')[0]))) b.expandByObject(o);
      });
      return b.isEmpty() ? null : b;
    });
  }

  private syncRefPlanes(s: AppState) {
    const hasBody = s.doc.features.some((f) => !isSketch(f));
    const show = s.workspace === 'model' && s.tool === 'select' && !s.photo && !s.draft && !s.mate && (s.showPlanes || !s.doc.features.length);
    this.refPlanes.visible = show;
    this.renderer.domElement.toggleAttribute('data-ref-planes', show);
    if (!show) {
      this.refHover = null;
      return;
    }
    const box = hasBody ? this.modelBounds() : null;
    const size = Math.max(sceneScale(s) * 4.5, box && !box.isEmpty() ? box.getSize(new THREE.Vector3()).length() * 0.6 : 0);
    if (this.refPlanes.userData.size !== size || this.refLang !== s.lang) {
      this.refPlanes.clear();
      this.refLang = s.lang;
      this.refPlanes.userData.size = size;
      const make = (id: 'top' | 'front' | 'right', label: string) => {
        const g = new THREE.Group();
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ color: 0x4f8cff, transparent: true, opacity: 0.06, side: THREE.DoubleSide, depthWrite: false }));
        mesh.userData = { refPlane: id };
        const h = size / 2;
        const edge = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([[-h, -h], [h, -h], [h, h], [-h, h]].map(([x, y]) => new THREE.Vector3(x, y, 0))), new THREE.LineBasicMaterial({ color: 0x4f8cff, transparent: true, opacity: 0.55 }));
        const c = document.createElement('canvas');
        c.width = 256;
        c.height = 64;
        const x = c.getContext('2d');
        if (x) {
          x.font = '600 34px system-ui, sans-serif';
          x.fillStyle = '#4f8cff';
          x.textBaseline = 'middle';
          x.fillText(label, 6, 32);
        }
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true, sizeAttenuation: false }));
        sprite.scale.set(0.12, 0.03, 1);
        sprite.center.set(0, 0);
        // labels apart from each other: front a bit to the right, right plane at its front corner
        sprite.position.set(id === 'front' ? h * 0.3 : -h, h, 0);
        sprite.raycast = () => {};
        edge.raycast = () => {};
        g.add(mesh, edge, sprite);
        // top: level through the origin; front and right stand on the ground
        if (id === 'top') g.rotation.x = -Math.PI / 2;
        else {
          g.position.y = h;
          if (id === 'right') g.rotation.y = Math.PI / 2;
        }
        this.refPlanes.add(g);
      };
      make('top', translateUi('plane.top'));
      make('front', translateUi('plane.front'));
      make('right', translateUi('plane.right'));
    }
  }

  /** Hover highlight of a main plane (Select tool). */
  private hoverRefPlane() {
    if (!this.refPlanes.visible) return;
    const p = this.pick() ? null : this.pickRefPlane();
    if (p === this.refHover) return;
    this.refHover = p;
    this.refPlanes.traverse((o) => {
      if (o instanceof THREE.Mesh) (o.material as THREE.MeshBasicMaterial).opacity = o.userData.refPlane === p ? 0.2 : 0.06;
    });
    this.renderer.domElement.style.cursor = p ? 'pointer' : '';
    this.renderer.domElement.setAttribute('data-ref-hover', p ?? '');
  }

  /** Looks straight at a face (like "Normal auf"), keeping the distance. */
  lookAtFace(point: [number, number, number], normal: [number, number, number]) {
    const target = new THREE.Vector3(...point);
    const n = new THREE.Vector3(...normal).normalize();
    // straight down or up: keep a hair of tilt so "up" stays defined
    if (Math.abs(n.y) > 0.999) n.set(0, Math.sign(n.y), 0.0001).normalize();
    this.animateTo(target.clone().addScaledVector(n, this.camDistance()), target);
  }

  // ---------- camera ----------

  private modelBounds(): THREE.Box3 {
    const box = new THREE.Box3().setFromObject(this.model);
    if (box.isEmpty()) {
      const h = 3 * sceneScale(getState());
      box.set(new THREE.Vector3(-h, 0, -h), new THREE.Vector3(h, h * 0.66, h));
    }
    return box;
  }

  /** Current camera as a saveable view. */
  cameraView(): { pos: [number, number, number]; target: [number, number, number] } {
    const r = (v: number) => Math.round(v * 1000) / 1000;
    const p = this.camera.position;
    const t = this.controls.target;
    return { pos: [r(p.x), r(p.y), r(p.z)], target: [r(t.x), r(t.y), r(t.z)] };
  }

  flyTo(v: { pos: [number, number, number]; target: [number, number, number] }) {
    this.animateTo(new THREE.Vector3(...v.pos), new THREE.Vector3(...v.target));
  }

  /** Smooth flight through the stations (Catmull-Rom through positions and targets). */
  playTour(views: { pos: [number, number, number]; target: [number, number, number] }[], secondsPerLeg = 3): Promise<void> {
    if (views.length < 2) return Promise.resolve();
    const pos = new THREE.CatmullRomCurve3(views.map((v) => new THREE.Vector3(...v.pos)), false, 'centripetal');
    const tgt = new THREE.CatmullRomCurve3(views.map((v) => new THREE.Vector3(...v.target)), false, 'centripetal');
    return new Promise((resolve) => {
      this.tour = { pos, tgt, start: performance.now(), ms: secondsPerLeg * 1000 * (views.length - 1), resolve };
      this.renderer.domElement.setAttribute('data-tour', 'playing');
    });
  }

  /** Records the tour as a WebM video of the canvas. */
  async recordTour(views: { pos: [number, number, number]; target: [number, number, number] }[], fileName: string, secondsPerLeg = 3): Promise<boolean> {
    const canvas = this.renderer.domElement;
    if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) return false;
    const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m));
    if (!type) return false;
    this.gripGroup.visible = false;
    this.dimLayer.style.visibility = 'hidden';
    const rec = new MediaRecorder(canvas.captureStream(30), { mimeType: type, videoBitsPerSecond: 8_000_000 });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const stopped = new Promise<void>((r) => (rec.onstop = () => r()));
    rec.start(250);
    await this.playTour(views, secondsPerLeg);
    rec.stop();
    await stopped;
    this.gripGroup.visible = true;
    this.dimLayer.style.visibility = '';
    saveFile(new Blob(chunks, { type: 'video/webm' }), fileName);
    return true;
  }

  setView(view: ViewName) {
    const box = this.modelBounds();
    const center = box.getCenter(new THREE.Vector3());
    const dir = {
      top: new THREE.Vector3(0, 1, 0.0001),
      front: new THREE.Vector3(0, 0.0001, 1),
      right: new THREE.Vector3(1, 0.0001, 0),
      back: new THREE.Vector3(0, 0.0001, -1),
      left: new THREE.Vector3(-1, 0.0001, 0),
      iso: new THREE.Vector3(1, 0.8, 1.2),
    }[view].normalize();
    this.animateTo(center.clone().addScaledVector(dir, this.frameDistance(box, dir)), center);
  }

  zoomToFit() {
    const box = this.modelBounds();
    const center = box.getCenter(new THREE.Vector3());
    const dir = this.viewDirection();
    this.animateTo(center.clone().addScaledVector(dir, this.frameDistance(box, dir)), center);
  }

  /** Direction the view looks from; while the view is still turning, the one it is turning to. */
  private viewDirection(): THREE.Vector3 {
    const [pos, target] = this.anim ? [this.anim.to, this.anim.tTo] : [this.camera.position, this.controls.target];
    return pos.clone().sub(target).normalize();
  }

  /** Distance from which the whole box shows in the free area between the panels and the toolbar. */
  private frameDistance(box: THREE.Box3, dir: THREE.Vector3): number {
    const min = minViewDistance(sceneScale(getState()));
    // nothing drawn yet: a fixed overview of the working area
    if (new THREE.Box3().setFromObject(this.model).isEmpty()) return Math.max(box.getSize(new THREE.Vector3()).length() * 1.4, min);
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    const side = getState().panelsHidden || !getState().pinned || w < 1000 ? 40 : 316;
    const freeX = Math.max(w * 0.22, w / 2 - side);
    const sheet = getState().sheetPx;
    const freeY = sheet ? Math.max(h * 0.12, (h - sheet - 210) / 2) : Math.max(h * 0.25, h / 2 - 124);
    const f = h / 2 / Math.tan((this.camera.fov * Math.PI) / 360);
    const center = box.getCenter(new THREE.Vector3());
    const right = new THREE.Vector3(0, 1, 0).cross(dir).normalize();
    const up = dir.clone().cross(right);
    let dist = 0;
    for (let i = 0; i < 8; i++) {
      const c = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(center);
      dist = Math.max(dist, c.dot(dir) + (Math.abs(c.dot(right)) * f) / freeX, c.dot(dir) + (Math.abs(c.dot(up)) * f) / freeY);
    }
    return Math.max(dist * 1.04, min);
  }

  /** Zooming out stops before the model gets lost in the distance. */
  private limitReach() {
    const b = this.modelBounds();
    const reach = b.getSize(new THREE.Vector3()).length() * 15 + b.getCenter(new THREE.Vector3()).length() * 2;
    this.controls.maxDistance = Math.max(sceneScale(getState()) * 400, reach);
  }

  private animateTo(pos: THREE.Vector3, target: THREE.Vector3) {
    this.limitReach(); // a house opened after a small part must not be held at the distance that suited the part
    this.anim = { from: this.camera.position.clone(), to: pos, tFrom: this.controls.target.clone(), tTo: target, start: performance.now() };
  }

  /** PNG of the current view at a multiple of the screen resolution (without grips and snap marks). */
  exportImage(fileName: string, scale = 2): Promise<void> {
    if (this.photo) return this.downloadCanvas(fileName, () => undefined);
    const size = this.renderer.getSize(new THREE.Vector2());
    const ratio = this.renderer.getPixelRatio();
    const hidden = [this.gripGroup, this.snapMarker, this.guide].map((o) => [o, o.visible] as const);
    for (const [o] of hidden) o.visible = false;
    this.renderer.setPixelRatio(scale);
    this.renderer.setSize(size.x, size.y, false);
    this.renderer.render(this.scene, this.camera);
    this.drawDepthShade(true);
    return this.downloadCanvas(fileName, () => {
      this.renderer.setPixelRatio(ratio);
      this.renderer.setSize(size.x, size.y, false);
      for (const [o, v] of hidden) o.visible = v;
    });
  }

  private downloadCanvas(fileName: string, restore: () => void): Promise<void> {
    return new Promise((resolve) => {
      this.renderer.domElement.toBlob((blob) => {
        restore();
        if (blob) saveFile(blob, fileName);
        resolve();
      }, 'image/png');
    });
  }

  exportGlb(fileName: string) {
    const exporter = new GLTFExporter();
    const solids = new THREE.Group();
    this.model.children.forEach((c) => {
      if (c.userData.kind !== 'solid') return;
      const copy = c.clone(false);
      copy.visible = true; // copies drawn instanced keep an invisible single mesh
      solids.add(copy);
    });
    exporter.parse(
      solids,
      (result) => {
        saveFile(new Blob([result as ArrayBuffer], { type: 'model/gltf-binary' }), fileName);
      },
      () => undefined,
      { binary: true },
    );
  }

  // ---------- loop ----------

  private resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.ao?.resize(w, h);
    for (const m of this.outlines.values()) m.resolution.set(w, h);
    this.camera.aspect = w / h;
    // with the strength-check panel open, the picture moves left so the body is not hidden under it
    const st = getState();
    const shift = (st.femOpen || st.camOpen || st.printOpen) && w > 900 ? Math.min(180, w * 0.12) : 0;
    // phone: the model stands in the middle of what the property sheet leaves free
    const lift = st.sheetPx ? Math.max(0, Math.round((st.sheetPx + 88 - 110) / 2)) : 0;
    if (shift || lift) this.camera.setViewOffset(w, h, shift, lift, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    this.lineMaterials.forEach((m) => m.resolution.set(w, h));
    this.subGroup.traverse((o) => {
      if (o instanceof LineSegments2) (o.material as LineMaterial).resolution.set(w, h);
    });
  }

  private femAnim: { mesh: THREE.Mesh; base: Float32Array; disp: Float32Array; k: number } | null = null;
  /** parts with a joint and their objects as built (motion study) */
  private moving: { part: Part; items: { o: THREE.Object3D; base: THREE.Matrix4 }[] }[] = [];
  private motionLast = 0;

  /**
   * Roof membrane (Roiguard): every upward face of the roofs gets a turquoise layer 1 cm above it, so it is
   * plain which surface the membrane covers (gable infills and soffits stay free).
   */
  private drawFoil(doc: FormaDocument) {
    const roofs = new Set(doc.features.filter((f) => f.type === 'roof' || f.type === 'dormer').map((f) => f.id));
    if (!roofs.size) return;
    const pos: number[] = [];
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const n = new THREE.Vector3();
    const meshes: THREE.Mesh[] = [];
    this.model.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o.userData.kind !== 'solid') return;
      const id = String(o.userData.id ?? '');
      if (id.includes(':fill') || id.includes(':part') || !roofs.has(id.split(':')[0])) return;
      meshes.push(o);
    });
    for (const o of meshes) {
      o.updateMatrixWorld();
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
      const p = g.getAttribute('position');
      // the slab's upper side: of the faces looking up and those looking down (winding decides), the higher set
      const up: number[][] = [];
      const down: number[][] = [];
      for (let i = 0; i + 2 < p.count; i += 3) {
        a.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
        b.fromBufferAttribute(p, i + 1).applyMatrix4(o.matrixWorld);
        c.fromBufferAttribute(p, i + 2).applyMatrix4(o.matrixWorld);
        n.subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
        const tri = [a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z];
        if (n.y > 0.35) up.push(tri);
        else if (n.y < -0.35) down.push(tri);
      }
      const meanY = (l: number[][]) => (l.length ? l.reduce((sum, q) => sum + q[1] + q[4] + q[7], 0) / (3 * l.length) : -Infinity);
      const top = meanY(up) >= meanY(down) ? up : down;
      for (const q of top) for (let v = 0; v < 9; v += 3) pos.push(q[v], q[v + 1] + 0.015, q[v + 2]);
    }
    if (!pos.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x19c3c3, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }));
    mesh.raycast = () => {};
    mesh.userData = { kind: 'foil' };
    this.model.add(mesh);
  }

  /** material flow animation: products as boxes moving between the stations (parts) and waiting in buffers */
  private flowView: { line: FlowLine; res: FlowResult; at: THREE.Vector3[]; size: number } | null = null;
  private flowMesh: THREE.InstancedMesh | null = null;
  private flowLast = 0;

  private stepFlow() {
    const now = performance.now();
    const dt = this.flowLast ? Math.min(0.1, (now - this.flowLast) / 1000) : 0;
    this.flowLast = now;
    const st = getState();
    const line = st.flowOpen ? st.doc.flow : undefined;
    if (!line) {
      if (this.flowMesh) {
        this.flowMesh.removeFromParent();
        this.flowMesh.dispose();
        this.flowMesh.geometry.dispose();
        (this.flowMesh.material as THREE.Material).dispose();
        this.flowMesh = null;
        this.flowView = null;
      }
      flowClock.t = 0;
      flowClock.playing = false;
      return;
    }
    if (!this.flowView || this.flowView.line !== line) {
      // where the stations stand: the middle of their part on top, else in a row along x
      const all = new THREE.Box3();
      this.model.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && (o.userData.kind === 'solid' || o.userData.kind === 'merged' || o.userData.kind === 'instanced')) all.expandByObject(o);
      });
      const diag = all.isEmpty() ? 5 : all.getSize(new THREE.Vector3()).length();
      const parts = st.doc.parts ?? [];
      const at = line.stations.map((sta, i) => {
        const part = sta.part ? (parts.find((p) => p.id === sta.part || p.name === sta.part) ?? parts.find((p) => p.name.startsWith(sta.part!))) : undefined;
        if (part) {
          const b = new THREE.Box3();
          this.model.traverse((o) => {
            if ((o as THREE.Mesh).isMesh && o.userData.kind === 'solid' && part.bodies.includes(o.userData.id)) b.expandByObject(o);
          });
          if (!b.isEmpty()) {
            const c = b.getCenter(new THREE.Vector3());
            return new THREE.Vector3(c.x, b.max.y, c.z);
          }
        }
        const x0 = all.isEmpty() ? 0 : all.min.x;
        return new THREE.Vector3(x0 + (i * diag) / Math.max(1, line.stations.length), all.isEmpty() ? 0 : all.max.y, all.isEmpty() ? 0 : all.max.z + diag * 0.05);
      });
      this.flowView = { line, res: simulateFlow(line), at, size: Math.min(0.4, Math.max(0.04, diag * 0.012)) };
      if (!this.flowMesh) {
        this.flowMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5 }), 600);
        this.flowMesh.raycast = () => {};
        this.flowMesh.userData = { kind: 'flow' };
        this.scene.add(this.flowMesh);
      }
    }
    const v = this.flowView;
    if (flowClock.playing) flowClock.t = (flowClock.t + dt * flowClock.speed) % 600;
    const t = flowClock.t;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3(v.size, v.size * 0.6, v.size);
    let n = 0;
    const p = new THREE.Vector3();
    // pieces on the way between stations
    for (const mv of v.res.moves) {
      if (mv.t > t) break;
      if (t > mv.t + mv.dur || n >= 500) continue;
      const a = v.at[mv.from];
      const b = v.at[mv.to];
      if (!a || !b) continue;
      const k = (t - mv.t) / mv.dur;
      p.lerpVectors(a, b, k);
      p.y += Math.sin(k * Math.PI) * v.size * 3 + v.size * 0.4;
      m.compose(p, q, sc);
      this.flowMesh!.setMatrixAt(n++, m);
    }
    // pieces waiting in the buffers (a stack next to the station, at most 12 shown)
    const inner = v.line.stations.map((s, i) => ({ s, i })).filter((x) => x.s.kind !== 'source' && x.s.kind !== 'sink');
    const lv = v.res.levels[Math.min(v.res.levels.length - 1, Math.floor(t / 10))] ?? [];
    lv.forEach((count, j) => {
      const at = v.at[inner[j + 1]?.i ?? -1];
      if (!at) return;
      for (let c = 0; c < Math.min(12, count) && n < 600; c++) {
        p.set(at.x - v.size * 2 + (c % 3) * v.size * 1.1, at.y + v.size * 0.4 + Math.floor(c / 3) * v.size * 0.7, at.z + v.size * 2);
        m.compose(p, q, sc);
        this.flowMesh!.setMatrixAt(n++, m);
      }
    });
    this.flowMesh!.count = n;
    this.flowMesh!.instanceMatrix.needsUpdate = true;
    this.renderer.domElement.dataset.flowPieces = String(n);
  }

  /** Motion study: moves the parts with joints to the pose at the current time. */
  private stepMotion() {
    const now = performance.now();
    // real time even when a big machine renders slowly (up to 2 frames per second); longer stalls do not jump
    const dt = this.motionLast ? Math.min(0.5, (now - this.motionLast) / 1000) : 0;
    this.motionLast = now;
    const st = getState();
    if (!st.motion.open || !this.moving.length) {
      if (!st.motion.open) motionClock.t = 0;
      return;
    }
    if (motionClock.reset) {
      motionClock.t = 0;
      motionClock.reset = false;
    }
    if (st.motion.playing) motionClock.t += dt * st.motion.speed;
    const m = new THREE.Matrix4();
    for (const { part, items } of this.moving) {
      m.fromArray(motionMatrix(st.doc, part, motionClock.t, { sequence: st.motion.sequence, maxRpm: 30 }));
      for (const { o, base } of items) {
        const w = m.clone().multiply(base);
        w.decompose(o.position, o.quaternion, o.scale);
      }
    }
  }

  /** Moves the camera to where the running view change (animateTo) should be at this moment. */
  private stepAnim() {
    if (!this.anim) return;
    const k = Math.min(1, (performance.now() - this.anim.start) / 350);
    const e = 1 - Math.pow(1 - k, 3);
    this.camera.position.lerpVectors(this.anim.from, this.anim.to, e);
    this.controls.target.lerpVectors(this.anim.tFrom, this.anim.tTo, e);
    if (k >= 1) this.anim = null;
  }

  private loop = () => {
    if (this.disposed) return;
    requestAnimationFrame(this.loop);
    if (this.femAnim) {
      const { mesh, base, disp, k } = this.femAnim;
      if (!mesh.parent) this.femAnim = null;
      else {
        const a = k * Math.sin((performance.now() / 1000) * Math.PI * 1.2);
        const attr = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
        const arr = attr.array as Float32Array;
        for (let i = 0; i < arr.length; i++) arr[i] = base[i] + disp[i] * a;
        attr.needsUpdate = true;
      }
    }
    this.stepMotion();
    this.stepFlow();
    this.stepAnim();
    if (this.tour) {
      const k = Math.min(1, (performance.now() - this.tour.start) / this.tour.ms);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; // ease in and out
      this.camera.position.copy(this.tour.pos.getPoint(e));
      this.controls.target.copy(this.tour.tgt.getPoint(e));
      if (k >= 1) {
        const done = this.tour.resolve;
        this.tour = null;
        this.renderer.domElement.setAttribute('data-tour', 'done');
        done();
      }
    }
    // zooming out stops before the model gets lost in the distance (a small part stays findable)
    if (this.frameNo++ % 30 === 0) {
      this.limitReach();
    }
    if (this.glide && !this.orbit) {
      // fades out by time, not by frames: a slow computer must not keep turning for seconds
      const now = performance.now();
      const left = 0.86 ** ((now - this.glide.t) / 16);
      const turn = (1 - left) / (1 - 0.86);
      this.turnAbout(this.glide.pivot, this.glide.yaw * turn, this.glide.pitch * turn);
      this.glide.yaw *= left;
      this.glide.pitch *= left;
      this.glide.t = now;
      if (Math.abs(this.glide.yaw) + Math.abs(this.glide.pitch) < 2e-4) this.glide = null;
    }
    this.controls.update();
    const camD = this.camDistance();
    if (this.yAxis) this.yAxis.scale.y = Math.max(0.01, camD * 0.12) / 1.5;
    if (this.gridMaterial) {
      // grid follows the zoom: the finest level is a little below one pixel, the shader fades it in
      const cell = Math.pow(10, Math.max(-4, Math.min(2, Math.floor(Math.log10(camD / 600)))));
      this.gridMaterial.uniforms.uCell.value = cell;
      this.gridMaterial.uniforms.uDist.value = camD;
      if (this.gridPlane) {
        this.gridPlane.position.set(this.controls.target.x, 0, this.controls.target.z);
        this.gridPlane.scale.setScalar(camD * 50);
      }
    }
    // near/far follow the zoom so tiny parts are not clipped and depth stays precise
    const near = Math.min(0.01, Math.max(0.0002, camD * 0.002));
    if (Math.abs(this.camera.near - near) > near * 0.2) {
      this.camera.near = near;
      this.camera.far = Math.max(200, camD * 400);
      this.camera.updateProjectionMatrix();
    }
    const scale = this.camera.position.distanceTo(this.snapMarker.position) * 0.0045;
    this.snapMarker.scale.setScalar(scale);
    for (const d of this.pxDots) d.scale.setScalar(this.pixelsToWorld(4.5, this.camera.position.distanceTo(d.position)));
    if (this.photo) {
      this.photo.render(this.camera);
      this.renderer.domElement.setAttribute('data-photo-samples', String(Math.floor(this.photo.samples)));
      return;
    }
    this.stage?.follow(this.camera);
    this.watchSpeed();
    this.renderer.render(this.scene, this.camera);
    this.lastCalls = this.renderer.info.render.calls;
    if (this.moving.length || this.femAnim) this.ao?.invalidate();
    this.drawDepthShade();
    if (this.dims.length || this.glyphs.length || this.dimTool.hover || this.dimTool.first) this.positionDims();
    if (this.partLabels.count) {
      // meshes from the CAD kernel arrive later, and the exploded view moves parts
      if (this.frameNo % 20 === 0) this.measureLabels();
      this.partLabels.position((v) => this.toScreen(v), this.container.clientWidth, this.container.clientHeight);
    }
    if (this.checkMarker.visible) {
      this.checkMarker.quaternion.copy(this.camera.quaternion);
      this.checkMarker.scale.setScalar(this.camera.position.distanceTo(this.checkMarker.position) * 0.03);
    }
    if (this.pmiLabels.count) this.pmiLabels.position((v) => this.toScreen(v), this.container.clientWidth, this.container.clientHeight, this.camera.position.length() * 0.02 + 0.01);
    this.drawGizmo();
    this.publishSelRect();
    this.publishFaceHandle();
  };

  // ---------- selection box for the action bar ----------

  private updateSelBox() {
    const box = new THREE.Box3();
    for (const o of this.model.children) if (o.userData.sel && o.visible) box.expandByObject(o);
    this.selBox = box.isEmpty() || !getState().selection.length ? null : box;
    if (!this.selBox) publishSelectionRect(null);
  }

  private publishSelRect() {
    if (!this.selBox) return;
    const b = this.selBox;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      const p = new THREE.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z);
      const q = this.toScreen(p);
      x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y);
    }
    publishSelectionRect({ x0, y0, x1, y1 });
  }

  /** The clicked face can be pulled the way the Pull tool does it: plain boxes and cylinders, and far ends. */
  private pullOf(hit: Hit): { targetId: string; face: Face } | undefined {
    const s = getState();
    const pp = findFeature(s.doc, hit.id);
    if (hit.kind !== 'solid' || pp?.type !== 'pushpull' || pp.frame || pp.sheet || pp.upTo || pp.target !== hit.profileId) return undefined;
    const sk = findFeature(s.doc, hit.profileId);
    if (!isSketch(sk)) return undefined;
    if (sk.face) return pp.distance > 0 && hit.normal.dot(v3(faceNormal3(sk.face))) > 0.9 ? { targetId: sk.id, face: 'y+' } : undefined;
    if (hit.face === 'y+' || hit.face === 'y-') return isFarCap(hit.face, pp.distance) ? { targetId: sk.id, face: hit.face } : undefined;
    if (hit.face === 'side') return sk.type === 'circle' ? { targetId: sk.id, face: 'side' } : undefined;
    return sk.type === 'rect' && hit.face !== 'sketch' ? { targetId: sk.id, face: hit.face } : undefined;
  }

  private publishFaceHandle() {
    const s = getState();
    const lf = s.lastFace;
    const dragging = s.draft?.kind === 'pushpull' && s.tool === 'select';
    if (!lf?.pull || s.tool !== 'select' || (s.draft && !dragging) || s.quick || s.photo || s.selection.length !== 1 || s.selection[0] !== lf.body) return publishHandle(null);
    const n = new THREE.Vector3(...lf.normal);
    const at = new THREE.Vector3(...lf.point).addScaledVector(n, dragging && s.draft?.kind === 'pushpull' ? s.draft.delta : 0);
    const toCam = this.camera.position.clone().sub(at);
    const step = toCam.length() * 0.01;
    const a = this.toScreen(at);
    const b = this.toScreen(at.clone().addScaledVector(n, step));
    const [dx, dy] = [(b.x - a.x) / step, (b.y - a.y) / step];
    // seen from behind, or looking straight at the face: there is no direction to pull
    if (!dragging && (toCam.normalize().dot(n) < 0.02 || Math.hypot(dx, dy) * step < 1.6)) return publishHandle(null);
    publishHandle({ x: a.x, y: a.y, dx, dy });
  }

  // ---------- axis triad ----------

  /**
   * View cube (like SolidWorks / Fusion): the six faces carry their names, and every face is split
   * 3 × 3 so its middle, edge strips and corners can be clicked – face → straight view, edge → view
   * between two faces, corner → three-quarter view. Short X/Y/Z arrows stick out of the cube.
   */
  private drawGizmo(force = false) {
    if (!force && this.gizmoQuat.equals(this.camera.quaternion)) return;
    this.gizmoQuat.copy(this.camera.quaternion);
    const c = this.gizmo;
    const size = c.clientWidth || 104;
    const dpr = window.devicePixelRatio || 1;
    if (c.width !== Math.round(size * dpr)) {
      c.width = Math.round(size * dpr);
      c.height = Math.round(size * dpr);
    }
    const g = c.getContext('2d');
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, size, size);
    const inv = this.camera.quaternion.clone().invert();
    const k = size / 4.1;
    const cx = size / 2;
    const S = (w: THREE.Vector3) => {
      const p = w.clone().applyQuaternion(inv);
      return { x: cx + p.x * k, y: cx - p.y * k, z: p.z };
    };
    const style = getComputedStyle(this.gizmo);
    const css = (n: string, d: string) => style.getPropertyValue(n).trim() || d;
    const col = { x: css('--axis-x', '#e5484d'), y: css('--axis-y', '#30a46c'), z: css('--axis-z', '#3e9bff') };
    const faceFill = css('--surface-solid', '#1e2128');
    const text = css('--text', '#e6e8ec');
    const line = css('--border-strong', css('--text-muted', '#8a8f98'));
    const accent = css('--accent', '#4f8cff');
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const faces = [
      { n: V(0, 1, 0), u: V(1, 0, 0), v: V(0, 0, -1), key: 'gizmo.top' },
      { n: V(0, -1, 0), u: V(1, 0, 0), v: V(0, 0, 1), key: 'gizmo.bottom' },
      { n: V(0, 0, 1), u: V(1, 0, 0), v: V(0, 1, 0), key: 'gizmo.front' },
      { n: V(0, 0, -1), u: V(-1, 0, 0), v: V(0, 1, 0), key: 'gizmo.back' },
      { n: V(1, 0, 0), u: V(0, 0, -1), v: V(0, 1, 0), key: 'gizmo.right' },
      { n: V(-1, 0, 0), u: V(0, 0, 1), v: V(0, 1, 0), key: 'gizmo.left' },
    ] as const;
    const axes = [
      { v: V(1, 0, 0), color: col.x, label: 'X' },
      { v: V(0, 1, 0), color: col.y, label: 'Y' },
      { v: V(0, 0, 1), color: col.z, label: 'Z' },
    ];
    const drawAxis = (a: (typeof axes)[number]) => {
      const p0 = S(a.v.clone().multiplyScalar(1));
      const p1 = S(a.v.clone().multiplyScalar(1.75));
      g.strokeStyle = a.color;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(p0.x, p0.y);
      g.lineTo(p1.x, p1.y);
      g.stroke();
      g.fillStyle = a.color;
      g.font = '700 10px ui-sans-serif, system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const p2 = S(a.v.clone().multiplyScalar(2.0));
      g.fillText(a.label, p2.x, p2.y);
    };
    // arrows behind the cube first
    for (const a of axes) if (S(a.v).z < 0) drawAxis(a);
    this.gizmoEnds = [];
    const cuts = [-1, -0.55, 0.55, 1];
    const hoverKey = this.gizmoHover;
    for (const f of faces) {
      if (f.n.clone().applyQuaternion(inv).z <= 0.02) continue;
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 3; j++) {
          const corner = (a: number, b: number) => f.n.clone().add(f.u.clone().multiplyScalar(a)).add(f.v.clone().multiplyScalar(b));
          const quad = [corner(cuts[i], cuts[j]), corner(cuts[i + 1], cuts[j]), corner(cuts[i + 1], cuts[j + 1]), corner(cuts[i], cuts[j + 1])].map(S);
          // direction of this cell: the face normal plus the neighbouring faces it touches
          const dir = f.n.clone();
          if (i !== 1) dir.add(f.u.clone().multiplyScalar(i === 0 ? -1 : 1));
          if (j !== 1) dir.add(f.v.clone().multiplyScalar(j === 0 ? -1 : 1));
          const key = `${Math.round(dir.x)},${Math.round(dir.y)},${Math.round(dir.z)}`;
          g.beginPath();
          quad.forEach((q, n) => (n ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)));
          g.closePath();
          g.globalAlpha = 1;
          g.fillStyle = hoverKey === key ? accent : faceFill;
          g.fill();
          this.gizmoEnds.push({ view: key, x: 0, y: 0, quad: quad.map((q) => [q.x, q.y] as [number, number]) });
        }
      // outline of the face
      const out = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => S(f.n.clone().add(f.u.clone().multiplyScalar(a)).add(f.v.clone().multiplyScalar(b))));
      g.strokeStyle = line;
      g.lineWidth = 1;
      g.beginPath();
      out.forEach((q, n) => (n ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)));
      g.closePath();
      g.stroke();
      // name on the face, drawn in the face's own plane
      const o = S(f.n);
      const ux = S(f.n.clone().add(f.u));
      const vy = S(f.n.clone().sub(f.v));
      const sc = 1 / k;
      g.save();
      g.setTransform(dpr * (ux.x - o.x) * sc, dpr * (ux.y - o.y) * sc, dpr * (vy.x - o.x) * sc, dpr * (vy.y - o.y) * sc, dpr * o.x, dpr * o.y);
      g.fillStyle = hoverKey === `${f.n.x},${f.n.y},${f.n.z}` ? '#fff' : text;
      g.font = `600 ${Math.round(k * 0.42)}px ui-sans-serif, system-ui, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(translateUi(f.key as MessageKey), 0, 0);
      g.restore();
    }
    for (const a of axes) if (S(a.v).z >= 0) drawAxis(a);
    g.globalAlpha = 1;
  }

  /** The cell of the view cube under the mouse, as a direction key "x,y,z". */
  private gizmoViewAt(e: MouseEvent): string | null {
    const rect = this.gizmo.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const inside = (q: [number, number][]) => {
      let c = false;
      for (let i = 0, j = q.length - 1; i < q.length; j = i++) if (q[i][1] > y !== q[j][1] > y && x < ((q[j][0] - q[i][0]) * (y - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) c = !c;
      return c;
    };
    for (const end of this.gizmoEnds) if (end.quad && inside(end.quad)) return end.view;
    return null;
  }

  /** Screen point (page) of a view-cube cell, for tests and the help. */
  gizmoPoint(key: string): { x: number; y: number } | null {
    this.drawGizmo(true);
    const cell = this.gizmoEnds.find((e) => e.view === key);
    if (!cell?.quad) return null;
    const r = this.gizmo.getBoundingClientRect();
    const m = cell.quad.reduce((a, q) => [a[0] + q[0] / 4, a[1] + q[1] / 4], [0, 0]);
    return { x: r.left + m[0], y: r.top + m[1] };
  }

  /** Looks at the model from a direction (any mix of the main axes). */
  setViewDir(d: THREE.Vector3) {
    const dir = d.clone().normalize();
    if (Math.abs(dir.y) > 0.999) dir.set(0, Math.sign(dir.y), 0.0001).normalize();
    const box = this.modelBounds();
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3()).length();
    const dist = Math.max(size * 1.4, minViewDistance(sceneScale(getState())));
    this.animateTo(center.clone().addScaledVector(dir, dist), center);
  }

  private onGizmoDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    this.gizmoDrag = { x: e.clientX, y: e.clientY, moved: false };
    this.gizmo.setPointerCapture(e.pointerId);
  };

  private onGizmoUp = (e: PointerEvent) => {
    if (this.gizmo.hasPointerCapture(e.pointerId)) this.gizmo.releasePointerCapture(e.pointerId);
    // a drag is not a click on an axis end
    if (this.gizmoDrag?.moved) setTimeout(() => (this.gizmoDrag = null), 0);
    else this.gizmoDrag = null;
  };

  /** Orbit around the target by a screen drag (dx, dy in pixels). */
  orbitBy(dx: number, dy: number) {
    const off = this.camera.position.clone().sub(this.controls.target);
    const sph = new THREE.Spherical().setFromVector3(off);
    sph.theta -= dx * 0.01;
    sph.phi = Math.min(this.controls.maxPolarAngle, Math.max(0.01, sph.phi - dy * 0.01));
    off.setFromSpherical(sph);
    this.camera.position.copy(this.controls.target).add(off);
    this.camera.lookAt(this.controls.target);
    this.controls.update();
  }

  private onGizmoMove = (e: PointerEvent) => {
    const g = this.gizmoDrag;
    if (g && e.buttons & 1) {
      const dx = e.clientX - g.x;
      const dy = e.clientY - g.y;
      if (!g.moved && Math.hypot(dx, dy) < 3) return;
      g.moved = true;
      this.gizmo.style.cursor = 'grabbing';
      this.orbitBy(dx * 1.5, dy * 1.5);
      g.x = e.clientX;
      g.y = e.clientY;
      return;
    }
    const v = this.gizmoViewAt(e);
    if (v === this.gizmoHover) return;
    this.gizmoHover = v;
    this.gizmo.style.cursor = v ? 'pointer' : 'grab';
    this.drawGizmo(true);
  };

  private onGizmoClick = (e: MouseEvent) => {
    if (this.gizmoDrag?.moved) return;
    const v = this.gizmoViewAt(e);
    if (v) this.setViewDir(new THREE.Vector3(...(v.split(',').map(Number) as [number, number, number])));
  };
}

/** Is this feature part of a body in a moved or turned assembly part? */
function inPlacedPart(doc: FormaDocument, id: string): boolean {
  const body = bodyIdOf(doc, id) ?? (isSketch(findFeature(doc, id)) ? bodyIdOf(doc, pushPullFor(doc, id)?.id ?? '') : undefined);
  const part = body ? doc.parts?.find((p) => p.bodies.includes(body)) : undefined;
  // a standard part picked as a whole changes size in its card, not by dragging single steps
  if (part?.std && part.bodies.includes(id)) return true;
  return !!part && isPlaced(part.move, part.turn);
}

/** Direction of a study load in world coordinates. */
function loadDirection(l: import('../core/model').StudyLoad): [number, number, number] {
  switch (l.dir) {
    case 'down':
      return [0, -1, 0];
    case 'up':
      return [0, 1, 0];
    case '+x':
      return [1, 0, 0];
    case '-x':
      return [-1, 0, 0];
    case '+z':
      return [0, 0, 1];
    case '-z':
      return [0, 0, -1];
    case 'normal': {
      const n = l.normal ?? [0, 1, 0];
      return [-n[0], -n[1], -n[2]];
    }
  }
}
