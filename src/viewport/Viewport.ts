import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { closestParamOnAxis, snapTo } from '../core/geometry';
import { isFarCap, type Face } from '../core/draft';
import { MIN_SIZE, pushPullFor } from '../core/model';
import { rebuild } from '../core/rebuild';
import {
  type AppState,
  finishDraft,
  getState,
  previewDoc,
  select,
  setState,
  subscribe,
} from '../core/store';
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
};

export type ViewName = 'top' | 'front' | 'right' | 'iso';

interface Hit {
  kind: 'sketch' | 'solid';
  /** feature id to select (rect for sketches, push/pull for solids) */
  id: string;
  rectId: string;
  face: Face;
  point: THREE.Vector3;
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
}

const PALETTES: Record<'dark' | 'light', Palette> = {
  dark: { bg: 0x15171c, gridMajor: 0x3a3f4b, gridMinor: 0x23262e, solid: 0xd5d9e0, edge: 0x0e1014, accent: 0x4f8cff, hover: 0x8db4ff, sketch: 0x4f8cff },
  light: { bg: 0xeef0f4, gridMajor: 0xc2c7d0, gridMinor: 0xdde0e6, solid: 0xf4f5f7, edge: 0x2a2e36, accent: 0x2f6fed, hover: 0x6c9bf5, sketch: 0x2f6fed },
};

/** Adaptive snapping step based on how far the camera is away. */
export function snapStepFor(distance: number): number {
  if (distance < 3) return 0.01;
  if (distance < 12) return 0.05;
  if (distance < 40) return 0.1;
  return 0.5;
}

export class Viewport {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private model = new THREE.Group();
  private grid = new THREE.Group();
  private snapMarker: THREE.Mesh;
  private raycaster = new THREE.Raycaster();
  private mouse = new THREE.Vector2();
  private ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private hover: Hit | null = null;
  private downAt: { x: number; y: number } | null = null;
  private pp: { anchor: THREE.Vector3; axis: THREE.Vector3; baseTop: number } | null = null;
  private last: Partial<AppState> = {};
  private anim: { from: THREE.Vector3; to: THREE.Vector3; tFrom: THREE.Vector3; tTo: THREE.Vector3; start: number } | null = null;
  private disposed = false;
  private unsubscribe: () => void;
  private ro: ResizeObserver;

  constructor(private container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.domElement.setAttribute('data-testid', 'viewport-canvas');
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.01, 2000);
    this.camera.position.set(9, 7, 11);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.15;
    this.controls.screenSpacePanning = true;
    this.controls.zoomToCursor = true;
    this.controls.maxPolarAngle = Math.PI * 0.499;

    const hemi = new THREE.HemisphereLight(0xffffff, 0x8a8f99, 1.6);
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(12, 22, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera as THREE.OrthographicCamera;
    sc.left = sc.bottom = -30;
    sc.right = sc.top = 30;
    sun.shadow.bias = -0.0005;
    const shadowCatcher = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ opacity: 0.18 }));
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.receiveShadow = true;
    shadowCatcher.position.y = -0.001;
    this.scene.add(hemi, sun, shadowCatcher, this.grid, this.model);

    this.snapMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.6, 1, 24),
      new THREE.MeshBasicMaterial({ color: 0xffb020, depthTest: false, side: THREE.DoubleSide }),
    );
    this.snapMarker.rotation.x = -Math.PI / 2;
    this.snapMarker.renderOrder = 10;
    this.snapMarker.visible = false;
    this.scene.add(this.snapMarker);

    const el = this.renderer.domElement;
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('pointerleave', this.onPointerLeave);
    el.addEventListener('contextmenu', (e) => e.preventDefault());

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    this.resize();

    this.unsubscribe = subscribe(() => this.sync());
    this.sync(true);
    this.loop();
  }

  dispose() {
    this.disposed = true;
    this.unsubscribe();
    this.ro.disconnect();
    this.controls.dispose();
    this.clearGroup(this.model);
    this.clearGroup(this.grid);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  // ---------- state → scene ----------

  private sync(force = false) {
    const s = getState();
    if (force || s.theme !== this.last.theme) this.buildGrid(s.theme);
    if (force || s.tool !== this.last.tool) this.applyToolControls(s);
    if (force || s.doc !== this.last.doc || s.draft !== this.last.draft || s.selection !== this.last.selection || s.theme !== this.last.theme) {
      this.buildModel(s);
    }
    if (s.tool !== 'rect') this.snapMarker.visible = false;
    this.last = { theme: s.theme, tool: s.tool, doc: s.doc, draft: s.draft, selection: s.selection };
  }

  private applyToolControls(s: AppState) {
    this.controls.mouseButtons = {
      LEFT: s.tool === 'select' ? THREE.MOUSE.ROTATE : (null as unknown as THREE.MOUSE),
      MIDDLE: THREE.MOUSE.ROTATE,
      RIGHT: THREE.MOUSE.PAN,
    };
    this.renderer.domElement.style.cursor = s.tool === 'select' ? 'default' : 'crosshair';
    if (!s.draft) this.pp = null;
    this.hover = null;
  }

  private clearGroup(g: THREE.Group) {
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
    g.clear();
  }

  private gridMaterial: THREE.ShaderMaterial | null = null;

  /** Infinite, anti-aliased shader grid (0.1 m / 1 m / 10 m) with colored X/Z axes and distance fade. */
  private buildGrid(theme: 'dark' | 'light') {
    const p = PALETTES[theme];
    this.scene.background = new THREE.Color(p.bg);
    this.clearGroup(this.grid);
    this.gridMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uColor: { value: new THREE.Color(p.gridMajor) },
        uFade: { value: 60 },
      },
      vertexShader: `
        varying vec3 vPos;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vPos = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uFade;
        varying vec3 vPos;
        float line(vec2 p, float size) {
          vec2 c = p / size;
          vec2 g = abs(fract(c - 0.5) - 0.5) / fwidth(c);
          return 1.0 - min(min(g.x, g.y), 1.0);
        }
        void main() {
          float d = length(vPos.xz - cameraPosition.xz);
          float fade = 1.0 - smoothstep(uFade * 0.45, uFade, d);
          float minor = line(vPos.xz, 0.1) * (1.0 - smoothstep(uFade * 0.06, uFade * 0.18, d));
          float major = line(vPos.xz, 1.0) * (1.0 - smoothstep(uFade * 0.3, uFade * 0.7, d));
          float ten = line(vPos.xz, 10.0);
          float a = max(max(minor * 0.18, major * 0.55), ten * 0.85) * fade;
          vec4 col = vec4(uColor, a);
          vec2 fw = fwidth(vPos.xz);
          float ax = 1.0 - min(abs(vPos.z) / (fw.y * 1.2), 1.0);
          float az = 1.0 - min(abs(vPos.x) / (fw.x * 1.2), 1.0);
          col = mix(col, vec4(0.90, 0.28, 0.30, fade), ax);
          col = mix(col, vec4(0.24, 0.61, 1.00, fade), az);
          if (col.a < 0.005) discard;
          gl_FragColor = col;
        }`,
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), this.gridMaterial);
    plane.rotation.x = -Math.PI / 2;
    plane.renderOrder = -1;
    const yAxis = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1.5, 0)]),
      new THREE.LineBasicMaterial({ color: 0x30a46c }),
    );
    this.grid.add(plane, yAxis);
  }

  private buildModel(s: AppState) {
    const p = PALETTES[s.theme];
    this.clearGroup(this.model);
    const doc = previewDoc(s);
    const res = rebuild(doc);
    const selected = new Set(s.selection);
    const hover = this.hover;

    for (const solid of res.solids) {
      const isSel = selected.has(solid.id) || selected.has(solid.rectId);
      const base = new THREE.MeshStandardMaterial({
        color: isSel ? p.accent : p.solid,
        roughness: 0.55,
        metalness: 0.0,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      });
      const materials = BOX_FACES.map((face) => {
        if (hover && hover.kind === 'solid' && hover.id === solid.id && (s.tool === 'select' || hover.face === face)) {
          const m = base.clone();
          m.color.set(p.hover);
          return m;
        }
        return base;
      });
      const h = solid.y1 - solid.y0;
      const geo = new THREE.BoxGeometry(solid.w, h, solid.d);
      const mesh = new THREE.Mesh(geo, materials);
      mesh.position.set(solid.x + solid.w / 2, solid.y0 + h / 2, solid.z + solid.d / 2);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData = { kind: 'solid', id: solid.id, rectId: solid.rectId, y1: solid.y1 };
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: p.edge }));
      mesh.add(edges);
      this.model.add(mesh);
    }

    for (const sk of res.sketches) {
      const isSel = selected.has(sk.id);
      const isHover = hover?.kind === 'sketch' && hover.id === sk.id;
      const geo = new THREE.PlaneGeometry(sk.w, sk.d);
      const mat = new THREE.MeshBasicMaterial({
        color: isHover ? p.hover : p.sketch,
        transparent: true,
        opacity: isSel ? 0.55 : isHover ? 0.45 : 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(sk.x + sk.w / 2, 0.002, sk.z + sk.d / 2);
      mesh.userData = { kind: 'sketch', id: sk.id, rectId: sk.id };
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: isSel ? p.accent : p.sketch }));
      mesh.add(edges);
      this.model.add(mesh);
    }
  }

  // ---------- picking & snapping ----------

  private setMouse(e: PointerEvent) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.mouse, this.camera);
  }

  private pick(): Hit | null {
    const hits = this.raycaster.intersectObjects(this.model.children, false);
    for (const h of hits) {
      const ud = h.object.userData as { kind?: 'sketch' | 'solid'; id: string; rectId: string };
      if (!ud.kind) continue;
      const face = ud.kind === 'sketch' ? 'sketch' : BOX_FACES[h.face?.materialIndex ?? 2];
      return { kind: ud.kind, id: ud.id, rectId: ud.rectId, face, point: h.point.clone() };
    }
    return null;
  }

  private toScreen(v: THREE.Vector3) {
    const p = v.clone().project(this.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: ((p.x + 1) / 2) * r.width, y: ((1 - p.y) / 2) * r.height };
  }

  private camDistance() {
    return this.camera.position.distanceTo(this.controls.target);
  }

  /** Snapped point on the ground plane: corners > origin > grid. */
  private snapGround(e: PointerEvent): { x: number; y: number; label: MessageKey } | null {
    const pt = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.ground, pt)) return null;
    const r = this.renderer.domElement.getBoundingClientRect();
    const mouse = { x: e.clientX - r.left, y: e.clientY - r.top };
    const near = (v: THREE.Vector3) => {
      const s = this.toScreen(v);
      return Math.hypot(s.x - mouse.x, s.y - mouse.y) < 12;
    };
    if (!e.shiftKey) {
      for (const f of getState().doc.features) {
        if (f.type !== 'rect') continue;
        for (const [cx, cz] of [[f.x, f.y], [f.x + f.w, f.y], [f.x, f.y + f.h], [f.x + f.w, f.y + f.h]]) {
          if (near(new THREE.Vector3(cx, 0, cz))) return { x: cx, y: cz, label: 'snap.corner' };
        }
      }
      if (near(new THREE.Vector3(0, 0, 0))) return { x: 0, y: 0, label: 'snap.origin' };
      const step = snapStepFor(this.camDistance());
      return { x: snapTo(pt.x, step), y: snapTo(pt.z, step), label: 'snap.grid' };
    }
    return { x: pt.x, y: pt.z, label: 'snap.grid' };
  }

  // ---------- pointer handlers ----------

  private onPointerMove = (e: PointerEvent) => {
    this.setMouse(e);
    const s = getState();

    if (s.tool === 'rect') {
      const p = this.snapGround(e);
      if (!p) return;
      this.snapMarker.visible = true;
      this.snapMarker.position.set(p.x, 0.003, p.y);
      const snap = { label: p.label };
      if (s.draft?.kind === 'rect') setState({ draft: { ...s.draft, end: { x: p.x, y: p.y } }, snap });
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
        delta = snapTo(t, snapStepFor(this.camDistance()));
        label = 'snap.grid';
        const face = s.draft.face;
        if (face === 'sketch' || face === 'y+' || face === 'y-') {
          // Match the height of other solids (inference like in SketchUp)
          const sign = face === 'y-' ? -1 : 1;
          const newTop = this.pp.baseTop + sign * t;
          const tol = snapStepFor(this.camDistance()) * 1.5;
          for (const o of rebuild(s.doc).solids) {
            if (o.rectId === s.draft.rectId) continue;
            if (Math.abs(o.y1 - newTop) < tol) {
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

    if (s.draft) return;
    const hit = this.pick();
    const changed = hit?.id !== this.hover?.id || hit?.face !== this.hover?.face;
    this.hover = hit;
    if (changed) this.buildModel(s);
    this.renderer.domElement.style.cursor = s.tool === 'select' ? (hit ? 'pointer' : 'default') : 'crosshair';
  };

  private onPointerLeave = () => {
    if (this.hover) {
      this.hover = null;
      this.buildModel(getState());
    }
    this.snapMarker.visible = false;
  };

  private onPointerDown = (e: PointerEvent) => {
    this.downAt = { x: e.clientX, y: e.clientY };
    if (e.button !== 0) return;
    this.setMouse(e);
    const s = getState();

    if (s.tool === 'rect') {
      if (s.draft?.kind === 'rect') {
        const { start, end } = s.draft;
        if (Math.abs(end.x - start.x) < MIN_SIZE || Math.abs(end.y - start.y) < MIN_SIZE) return;
        finishDraft();
        return;
      }
      const p = this.snapGround(e);
      if (!p) return;
      setState({ draft: { kind: 'rect', start: { x: p.x, y: p.y }, end: { x: p.x, y: p.y } }, hint: 'hint.rect.end' });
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
      if (hit.kind === 'solid' && (hit.face === 'y+' || hit.face === 'y-')) {
        const pp = pushPullFor(s.doc, hit.rectId);
        if (pp && !isFarCap(hit.face, pp.distance)) {
          setState({ hint: 'hint.pushpull.baseFace' });
          return;
        }
      }
      const pp = pushPullFor(s.doc, hit.rectId);
      const baseTop = pp ? pp.distance : 0;
      this.pp = { anchor: hit.point, axis: FACE_NORMAL[hit.face].clone(), baseTop };
      this.hover = null;
      setState({ draft: { kind: 'pushpull', rectId: hit.rectId, face: hit.face, delta: 0 }, hint: 'hint.pushpull.drag', selection: [] });
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    const s = getState();
    if (e.button !== 0 || s.tool !== 'select' || !this.downAt) return;
    const moved = Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y);
    this.downAt = null;
    if (moved > 4) return;
    this.setMouse(e);
    const hit = this.pick();
    select(hit ? hit.id : null, e.shiftKey);
  };

  // ---------- camera ----------

  private modelBounds(): THREE.Box3 {
    const box = new THREE.Box3().setFromObject(this.model);
    if (box.isEmpty()) box.set(new THREE.Vector3(-3, 0, -3), new THREE.Vector3(3, 2, 3));
    return box;
  }

  setView(view: ViewName) {
    const box = this.modelBounds();
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3()).length();
    const dist = Math.max(size * 1.4, 4);
    const dir = {
      top: new THREE.Vector3(0, 1, 0.0001),
      front: new THREE.Vector3(0, 0.0001, 1),
      right: new THREE.Vector3(1, 0.0001, 0),
      iso: new THREE.Vector3(1, 0.8, 1.2),
    }[view].normalize();
    this.animateTo(center.clone().addScaledVector(dir, dist), center);
  }

  zoomToFit() {
    const box = this.modelBounds();
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3()).length();
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    this.animateTo(center.clone().addScaledVector(dir, Math.max(size * 1.4, 4)), center);
  }

  private animateTo(pos: THREE.Vector3, target: THREE.Vector3) {
    this.anim = { from: this.camera.position.clone(), to: pos, tFrom: this.controls.target.clone(), tTo: target, start: performance.now() };
  }

  exportGlb(fileName: string) {
    const exporter = new GLTFExporter();
    const solids = new THREE.Group();
    this.model.children.forEach((c) => {
      if (c.userData.kind === 'solid') solids.add(c.clone(false));
    });
    exporter.parse(
      solids,
      (result) => {
        const blob = new Blob([result as ArrayBuffer], { type: 'model/gltf-binary' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(a.href);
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
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private loop = () => {
    if (this.disposed) return;
    requestAnimationFrame(this.loop);
    if (this.anim) {
      const k = Math.min(1, (performance.now() - this.anim.start) / 350);
      const e = 1 - Math.pow(1 - k, 3);
      this.camera.position.lerpVectors(this.anim.from, this.anim.to, e);
      this.controls.target.lerpVectors(this.anim.tFrom, this.anim.tTo, e);
      if (k >= 1) this.anim = null;
    }
    this.controls.update();
    if (this.gridMaterial) this.gridMaterial.uniforms.uFade.value = Math.max(40, this.camDistance() * 5);
    const scale = this.camera.position.distanceTo(this.snapMarker.position) * 0.008;
    this.snapMarker.scale.setScalar(scale);
    this.renderer.render(this.scene, this.camera);
  };
}
