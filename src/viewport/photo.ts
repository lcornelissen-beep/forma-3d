/**
 * Photorealistic mode: a progressive GPU path tracer (three-gpu-pathtracer) renders a copy of the
 * model with sky light, sun, a ground and real glass. Every frame adds one sample; the image gets
 * cleaner the longer the view stays still. Moving the camera restarts the accumulation.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { DenoiseMaterial, GradientEquirectTexture, WebGLPathTracer } from 'three-gpu-pathtracer';

import type { PhotoEnv } from '../core/store';

export const PHOTO_ENVS: PhotoEnv[] = ['sky', 'studio', 'sunset', 'overcast'];

/** top colour, bottom colour, gradient exponent, intensity, sun strength */
const PRESETS: Record<Exclude<PhotoEnv, 'custom'>, [number, number, number, number, number]> = {
  sky: [0x6f9fd8, 0xf2efe8, 1.6, 0.9, 3.2],
  studio: [0xf4f4f4, 0x8a8a8a, 0.8, 1.25, 1.2],
  sunset: [0x3a4f8f, 0xffb36b, 2.4, 0.8, 2.6],
  overcast: [0xc9ced6, 0xe6e6e3, 1.0, 1.1, 0.4],
};

let customEnv: THREE.Texture | null = null;

/** Reads an .hdr or .exr panorama (equirectangular) for the photo view. */
export async function loadEnvironmentFile(file: File): Promise<void> {
  const url = URL.createObjectURL(file);
  try {
    const exr = file.name.toLowerCase().endsWith('.exr');
    const { HDRLoader } = await import('three/examples/jsm/loaders/HDRLoader.js');
    const { EXRLoader } = await import('three/examples/jsm/loaders/EXRLoader.js');
    const loader = exr ? new EXRLoader() : new HDRLoader();
    const tex = await loader.loadAsync(url);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    customEnv?.dispose();
    customEnv = tex;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function hasCustomEnvironment() {
  return !!customEnv;
}

const DENOISE_UNTIL = 400;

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
  private env: PhotoEnv = 'sky';
  private sun: THREE.DirectionalLight | null = null;
  private denoise = true;
  private denoiseQuad = new FullScreenQuad(new DenoiseMaterial({ sigma: 4, threshold: 0.05, kSigma: 1 }));

  constructor(renderer: THREE.WebGLRenderer) {
    this.tracer = new WebGLPathTracer(renderer);
    this.tracer.bounces = 5;
    this.tracer.transmissiveBounces = 6;
    this.tracer.minSamples = 1;
    this.tracer.renderDelay = 0;
    this.tracer.fadeDuration = 300;
    this.tracer.filterGlossyFactor = 0.5;
    this.tracer.tiles.set(2, 2);
    // edge-preserving smoothing while only few samples exist; fades out as the image converges
    this.tracer.renderToCanvasCallback = (target, r, quad) => {
      const n = this.tracer.samples;
      const auto = r.autoClear;
      r.autoClear = false;
      if (this.denoise && n < DENOISE_UNTIL) {
        const m = this.denoiseQuad.material as DenoiseMaterial & { sigma: number; map: THREE.Texture | null };
        m.map = target.texture;
        m.sigma = 0.5 + 3.5 * (1 - n / DENOISE_UNTIL);
        m.blending = quad.material.blending;
        m.opacity = (quad.material as THREE.ShaderMaterial & { opacity: number }).opacity;
        m.premultipliedAlpha = quad.material.premultipliedAlpha;
        this.denoiseQuad.render(r);
      } else quad.render(r);
      r.autoClear = auto;
    };
    this.applyPreset('sky');
  }

  private applyPreset(env: Exclude<PhotoEnv, 'custom'>) {
    const [top, bottom, exp] = PRESETS[env];
    this.sky.topColor.set(top);
    this.sky.bottomColor.set(bottom);
    this.sky.exponent = exp;
    this.sky.update();
  }

  /** Environment for the next setModel. */
  useEnvironment(env: PhotoEnv) {
    this.env = env;
  }

  /** Switches the surrounding light (restarts the image). */
  setEnvironment(env: PhotoEnv) {
    this.env = env === 'custom' && !customEnv ? 'sky' : env;
    const tex = this.env === 'custom' ? customEnv! : this.sky;
    if (this.env !== 'custom') this.applyPreset(this.env);
    this.scene.environment = tex;
    this.scene.background = tex;
    this.scene.environmentIntensity = this.env === 'custom' ? 1 : PRESETS[this.env][3];
    if (this.sun) {
      this.sun.intensity = this.env === 'custom' ? 0 : PRESETS[this.env][4];
      this.tracer.updateLights();
    }
    this.tracer.updateEnvironment();
    publish(0, false);
  }

  setDenoise(on: boolean) {
    this.denoise = on;
  }

  /** Starts the image again (e.g. to see the effect of a setting from the first sample). */
  restart() {
    this.tracer.reset();
    publish(0, false);
  }

  /** Builds the traced scene from the solids of the viewport model. */
  setModel(model: THREE.Group, sunDir: THREE.Vector3, camera: THREE.Camera) {
    this.scene = new THREE.Scene();
    const copy = new THREE.Group();
    model.updateMatrixWorld(true);
    model.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o.userData.kind === 'outline') return;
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
    this.sun = sun;
    this.scene.add(copy, ground, sun);
    const env = this.env === 'custom' && !customEnv ? 'sky' : this.env;
    if (env !== 'custom') this.applyPreset(env);
    const tex = env === 'custom' ? customEnv! : this.sky;
    this.scene.environment = tex;
    this.scene.background = tex;
    this.scene.environmentIntensity = env === 'custom' ? 1 : PRESETS[env][3];
    sun.intensity = env === 'custom' ? 0 : PRESETS[env][4];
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
    this.denoiseQuad.dispose();
    this.denoiseQuad.material.dispose();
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
