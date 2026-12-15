/**
 * Photorealistic mode: a progressive GPU path tracer (three-gpu-pathtracer) renders a copy of the
 * model with sky light, sun, a ground and real glass. Every frame adds one sample; the image gets
 * cleaner the longer the view stays still. Moving the camera restarts the accumulation.
 */
import * as THREE from 'three';
import { GradientEquirectTexture, WebGLPathTracer } from 'three-gpu-pathtracer';

type Listener = () => void;
const listeners = new Set<Listener>();
let samples = 0;
let compiling = false;
let snapshot = { samples, compiling };

/** Progress for the UI (samples so far, still compiling shaders). Snapshot is stable between changes. */
export const photoProgress = {
  get: () => snapshot,
  subscribe(l: Listener) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

let lastPublished = -1;
function publish(s: number, c: boolean) {
  const rounded = Math.floor(s);
  if (rounded === lastPublished && c === compiling) return;
  lastPublished = rounded;
  samples = rounded;
  compiling = c;
  snapshot = { samples, compiling };
  listeners.forEach((l) => l());
}

export class PhotoRenderer {
  private tracer: WebGLPathTracer;
  private scene = new THREE.Scene();
  private sky = new GradientEquirectTexture(256);
  private lastCam = new THREE.Matrix4();
  private lastProj = new THREE.Matrix4();

  constructor(renderer: THREE.WebGLRenderer) {
    this.tracer = new WebGLPathTracer(renderer);
    this.tracer.bounces = 5;
    this.tracer.transmissiveBounces = 6;
    this.tracer.minSamples = 1;
    this.tracer.renderDelay = 0;
    this.tracer.fadeDuration = 300;
    this.tracer.filterGlossyFactor = 0.5;
    this.tracer.tiles.set(2, 2);
    this.sky.topColor.set(0x6f9fd8);
    this.sky.bottomColor.set(0xf2efe8);
    this.sky.exponent = 1.6;
    this.sky.update();
  }

  /** Builds the traced scene from the solids of the viewport model. */
  setModel(model: THREE.Group, sunDir: THREE.Vector3, camera: THREE.Camera) {
    this.scene = new THREE.Scene();
    const copy = new THREE.Group();
    model.updateMatrixWorld(true);
    model.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const top = topLevel(o, model);
      if (top?.userData.kind !== 'solid' && o.userData.kind !== 'glass') return;
      const mats = (Array.isArray(o.material) ? o.material : [o.material]) as THREE.Material[];
      // preview ghosts (cuts while the kernel computes) are drawn without depth test: skip them
      if (mats.some((m) => m.depthTest === false)) return;
      const mesh = new THREE.Mesh(o.geometry, o.userData.kind === 'glass' ? photoGlass() : o.material);
      o.matrixWorld.decompose(mesh.position, mesh.quaternion, mesh.scale);
      copy.add(mesh);
    });
    const box = new THREE.Box3().setFromObject(copy);
    const size = box.isEmpty() ? 2000 : Math.max(2000, box.getSize(new THREE.Vector3()).length() * 40);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ color: 0xb9b5ab, roughness: 0.95 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = box.isEmpty() ? 0 : Math.min(0, box.min.y) - 0.002;
    const sun = new THREE.DirectionalLight(0xfff3e0, 3.2);
    sun.position.copy(sunDir).normalize().multiplyScalar(50);
    this.scene.add(copy, ground, sun);
    this.scene.environment = this.sky;
    this.scene.background = this.sky;
    this.scene.environmentIntensity = 0.9;
    this.tracer.setScene(this.scene, camera);
    this.lastCam.copy(camera.matrixWorld);
    publish(0, true);
  }

  /** One more sample; restarts when the camera moved. */
  render(camera: THREE.PerspectiveCamera) {
    camera.updateMatrixWorld();
    if (!camera.matrixWorld.equals(this.lastCam) || !camera.projectionMatrix.equals(this.lastProj)) {
      this.lastCam.copy(camera.matrixWorld);
      this.lastProj.copy(camera.projectionMatrix);
      this.tracer.setCamera(camera);
    }
    this.tracer.renderSample();
    publish(this.tracer.samples, (this.tracer as unknown as { isCompiling: boolean }).isCompiling);
  }

  get samples() {
    return this.tracer.samples;
  }

  dispose() {
    this.tracer.dispose();
    this.sky.dispose();
    publish(0, false);
  }
}

function topLevel(o: THREE.Object3D, root: THREE.Object3D): THREE.Object3D | null {
  let cur: THREE.Object3D | null = o;
  while (cur && cur.parent !== root) cur = cur.parent;
  return cur;
}

function photoGlass() {
  return new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.02, metalness: 0, transmission: 1, ior: 1.5, thickness: 0.01, side: THREE.DoubleSide });
}
