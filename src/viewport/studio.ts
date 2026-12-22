/**
 * The look of the working view: studio light (soft boxes that metals reflect), a calm gradient behind the
 * model and ambient occlusion (soft shade in corners, slots and where bodies touch).
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

/** Photo studio around the model: dim walls, a big soft box above, two strip lights and a warm floor bounce. */
export function studioScene(): THREE.Scene {
  const scene = new THREE.Scene();
  const room = new THREE.Mesh(
    new THREE.SphereGeometry(20, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 vP; void main() { vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      // brighter above, a dark horizon band (gives metals their contrast), light floor
      fragmentShader: `
        varying vec3 vP;
        void main() {
          float y = normalize(vP).y;
          vec3 c = mix(vec3(0.42, 0.44, 0.47), vec3(1.10, 1.13, 1.20), smoothstep(-0.05, 0.9, y));
          c = mix(c, vec3(0.52, 0.52, 0.53), smoothstep(0.0, -0.6, y));
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  );
  scene.add(room);
  const box = (w: number, h: number, power: number, at: [number, number, number]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(power, power, power), side: THREE.DoubleSide }));
    m.position.set(...at);
    m.lookAt(0, 0, 0);
    scene.add(m);
  };
  box(12, 9, 5, [3, 14, 5]);
  box(3, 14, 6, [-14, 5, 5]);
  box(3, 12, 4, [13, 5, -8]);
  box(10, 2, 3, [2, 5, 15]);
  return scene;
}

export interface Backdrop {
  top: string;
  middle: string;
  bottom: string;
}

export const BACKDROPS: Record<'dark' | 'light', Backdrop> = {
  dark: { top: '#14171d', middle: '#2b313c', bottom: '#1b1f27' },
  light: { top: '#dbe3ee', middle: '#f6f8fb', bottom: '#e6eaf0' },
};

/** Sky for the sun study: blue at noon, warm near the horizon in the morning and evening. */
export function skyBackdrop(hour: number, theme: 'dark' | 'light'): Backdrop {
  const low = Math.min(1, Math.abs(hour - 13) / 7) ** 3;
  const mix = (a: string, b: string, k: number) => `#${new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString()}`;
  const day = theme === 'dark' ? { top: '#1f4470', middle: '#6d93b8', bottom: '#4a5a68' } : { top: '#6fa6dd', middle: '#dfeefa', bottom: '#d5dbdf' };
  const dusk = theme === 'dark' ? { top: '#1c2444', middle: '#a8694a', bottom: '#3a3436' } : { top: '#7d8fc4', middle: '#ffd9b0', bottom: '#d8cdc6' };
  return { top: mix(day.top, dusk.top, low), middle: mix(day.middle, dusk.middle, low), bottom: mix(day.bottom, dusk.bottom, low) };
}

/** Vertical gradient with a little noise, so dark tones show no banding. */
export function backdropTexture(b: Backdrop): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 1024;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, c.height);
  grad.addColorStop(0, b.top);
  grad.addColorStop(0.55, b.middle);
  grad.addColorStop(1, b.bottom);
  g.fillStyle = grad;
  g.fillRect(0, 0, c.width, c.height);
  const img = g.getImageData(0, 0, c.width, c.height);
  let seed = 1;
  for (let i = 0; i < img.data.length; i += 4) {
    seed = (seed * 16807) % 2147483647;
    const n = (seed / 2147483647 - 0.5) * 2.4;
    for (let k = 0; k < 3; k++) img.data[i + k] = img.data[i + k] + n;
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** True for a graphics card; false when the browser draws in software (no spare time for extra passes). */
export function hasGpu(renderer: THREE.WebGLRenderer): boolean {
  const gl = renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  return !/swiftshader|llvmpipe|software|basic render/i.test(name);
}

const quadVertex = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** View-space position from the depth buffer. */
const depthCode = `
  uniform sampler2D tDepth;
  uniform mat4 uInvProj;
  varying vec2 vUv;
  vec3 viewPos(vec2 uv) {
    vec4 p = uInvProj * vec4(vec3(uv, texture2D(tDepth, uv).x) * 2.0 - 1.0, 1.0);
    return p.xyz / p.w;
  }`;

/**
 * Ambient occlusion as a layer of its own: the depth of the bodies is drawn once, the shade is computed from
 * it and multiplied over the finished picture. The picture keeps its normal anti-aliasing, and a still view
 * costs only one full-screen copy per frame.
 */
export class AmbientOcclusion {
  private depth: THREE.WebGLRenderTarget;
  private shade: THREE.WebGLRenderTarget;
  private blurred: THREE.WebGLRenderTarget;
  private scene = new THREE.Scene();
  private floor: THREE.Mesh;
  private lastView = new THREE.Matrix4();
  private lastProj = new THREE.Matrix4();
  private stale = true;
  private strength = 0;
  private movedAt = 0;
  /** running mean of the frame time while the view moves (ms) */
  private frameMs = 16;
  private lastFrame = 0;

  private aoQuad = new FullScreenQuad(
    new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: { tDepth: { value: null }, uInvProj: { value: new THREE.Matrix4() }, uProjY: { value: 1 }, uSize: { value: new THREE.Vector2() }, uRadiusPx: { value: 70 }, uFar: { value: 1 } },
      vertexShader: quadVertex,
      fragmentShader: `
        ${depthCode}
        uniform vec2 uSize;
        uniform float uProjY;
        uniform float uRadiusPx;
        uniform float uFar;
        // normal from the closer neighbour on each side, so silhouettes stay sharp
        vec3 normalAt(vec2 uv, vec3 p) {
          vec2 d = 1.0 / uSize;
          vec3 r = viewPos(uv + vec2(d.x, 0.0)) - p, l = p - viewPos(uv - vec2(d.x, 0.0));
          vec3 t = viewPos(uv + vec2(0.0, d.y)) - p, b = p - viewPos(uv - vec2(0.0, d.y));
          return normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(b.z) ? t : b));
        }
        void main() {
          if (texture2D(tDepth, vUv).x >= 1.0) { gl_FragColor = vec4(1.0); return; }
          vec2 uv = (floor(gl_FragCoord.xy) + 0.5) / uSize;
          vec3 p = viewPos(uv);
          vec3 n = normalAt(uv, p);
          // the radius follows the zoom: about uRadiusPx pixels wide at every distance
          float radius = uRadiusPx * 2.0 * -p.z / (uProjY * uSize.y);
          // 4 × 4 pattern of turned directions; the 4 × 4 blur afterwards averages it out completely
          vec2 cell = mod(floor(gl_FragCoord.xy), 4.0);
          float noise = (mod(cell.x * 4.0 + cell.y * 9.0 + cell.x * cell.y * 2.0, 16.0) + 0.5) / 16.0;
          float shift = (mod(cell.x + cell.y * 4.0, 16.0) + 0.5) / 16.0;
          float occ = 0.0;
          for (int i = 0; i < 6; i++) {
            float a = (float(i) + noise) * 1.0471976;
            vec2 dir = vec2(cos(a), sin(a));
            float horizon = 0.0;
            for (int k = 0; k < 4; k++) {
              float t = (float(k) + 0.35 + 0.65 * shift) / 4.0;
              // the middle of a depth pixel: between two of them a flat floor would shade itself in stripes
              vec2 px = floor(gl_FragCoord.xy + dir * uRadiusPx * t * t);
              if (px == floor(gl_FragCoord.xy)) continue;
              vec3 v = viewPos((px + 0.5) / uSize) - p;
              float len = length(v);
              float s = dot(n, v) / max(len, 1e-9) - 0.08;
              horizon = max(horizon, s * (1.0 - smoothstep(0.6, 1.4, len / radius)));
            }
            occ += horizon;
          }
          // far behind the model the depth steps are coarser than the shade itself: no stripes on the floor there
          float far = 1.0 - smoothstep(uFar * 0.35, uFar, -p.z);
          gl_FragColor = vec4(vec3(clamp(1.0 - occ * far / 6.0, 0.0, 1.0)), 1.0);
        }`,
    }),
  );

  private blurQuad = new FullScreenQuad(
    new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: { tDepth: { value: null }, tShade: { value: null }, uInvProj: { value: new THREE.Matrix4() }, uSize: { value: new THREE.Vector2() } },
      vertexShader: quadVertex,
      // 4 × 4 blur that stops at depth jumps
      fragmentShader: `
        ${depthCode}
        uniform sampler2D tShade;
        uniform vec2 uSize;
        void main() {
          float z = viewPos(vUv).z;
          float sum = 0.0, w = 0.0;
          for (int x = -2; x < 2; x++) for (int y = -2; y < 2; y++) {
            vec2 uv = vUv + vec2(float(x), float(y)) / uSize;
            float k = exp(-abs(viewPos(uv).z - z) / (abs(z) * 0.004));
            sum += texture2D(tShade, uv).x * k;
            w += k;
          }
          gl_FragColor = vec4(vec3(sum / w), 1.0);
        }`,
    }),
  );

  private mixQuad = new FullScreenQuad(
    new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: THREE.MultiplyBlending,
      premultipliedAlpha: true,
      uniforms: { tShade: { value: null }, uStrength: { value: 0 } },
      vertexShader: quadVertex,
      fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D tShade;
        uniform float uStrength;
        void main() { gl_FragColor = vec4(vec3(mix(1.0, pow(texture2D(tShade, vUv).x, 1.5), uStrength)), 1.0); }`,
    }),
  );

  constructor(private renderer: THREE.WebGLRenderer) {
    const opts = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.depth = new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.depth.depthTexture = new THREE.DepthTexture(1, 1, THREE.FloatType);
    this.shade = new THREE.WebGLRenderTarget(1, 1, { ...opts, depthBuffer: false });
    this.blurred = new THREE.WebGLRenderTarget(1, 1, { ...opts, depthBuffer: false });
    this.scene.overrideMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1));
    this.floor.rotation.x = -Math.PI / 2;
    this.scene.add(this.floor);
    this.scene.matrixWorldAutoUpdate = true;
  }

  resize(w: number, h: number) {
    for (const t of [this.depth, this.shade, this.blurred]) t.setSize(w, h);
    this.stale = true;
  }

  /** The bodies changed: compute the shade again with the next frame. */
  invalidate() {
    this.stale = true;
  }

  /** Draws the shade over the finished frame. `bodies` are only borrowed for the depth picture. */
  render(model: THREE.Group, bodies: THREE.Object3D[], camera: THREE.PerspectiveCamera, floorSize: number, force = false) {
    const now = performance.now();
    const moved = !camera.matrixWorld.equals(this.lastView) || !camera.projectionMatrix.equals(this.lastProj);
    if (moved) {
      if (now - this.lastFrame < 250) this.frameMs += (now - this.lastFrame - this.frameMs) * 0.1;
      this.lastView.copy(camera.matrixWorld);
      this.lastProj.copy(camera.projectionMatrix);
      this.movedAt = now;
      this.stale = true;
      // slow graphics: turn freely without the shade, it fades in when the view rests
      if (this.frameMs > 28) this.strength = 0;
    }
    this.lastFrame = now;
    const resting = now - this.movedAt > 140;
    if (this.stale && (force || resting || this.frameMs <= 28)) this.compute(model, bodies, camera, floorSize);
    else if (this.stale) return;
    this.strength = force ? 1 : Math.min(1, this.strength + 0.12);
    const mix = this.mixQuad.material as THREE.ShaderMaterial;
    mix.uniforms.tShade.value = this.blurred.texture;
    mix.uniforms.uStrength.value = this.strength;
    const auto = this.renderer.autoClear;
    this.renderer.autoClear = false;
    this.mixQuad.render(this.renderer);
    this.renderer.autoClear = auto;
  }

  private compute(model: THREE.Group, bodies: THREE.Object3D[], camera: THREE.PerspectiveCamera, floorSize: number) {
    const r = this.renderer;
    const size = new THREE.Vector2(this.depth.width, this.depth.height);
    // only bodies count: sketches, marks and wide lines are left out of the depth picture
    const keep = new Set(bodies);
    const hidden: THREE.Object3D[] = [];
    model.traverse((o) => {
      const isBody = keep.has(o) || (o.parent && keep.has(o.parent) && o instanceof THREE.LineSegments);
      if (o !== model && o.visible && !isBody) {
        o.visible = false;
        hidden.push(o);
      }
    });
    const shadows = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    this.floor.visible = camera.position.y > 0;
    this.floor.position.set(0, -floorSize * 1e-4, 0);
    this.floor.scale.setScalar(floorSize * 40);
    // borrowed as a child for one render call; the model keeps its real parent
    this.scene.children = [this.floor, model];
    r.setRenderTarget(this.depth);
    r.clear();
    r.render(this.scene, camera);
    this.scene.children = [this.floor];
    for (const o of hidden) o.visible = true;
    const clip = r.clippingPlanes;
    r.clippingPlanes = [];
    const ao = (this.aoQuad.material as THREE.ShaderMaterial).uniforms;
    ao.tDepth.value = this.depth.depthTexture;
    ao.uInvProj.value.copy(camera.projectionMatrixInverse);
    ao.uFar.value = camera.position.length() + floorSize * 4;
    ao.uProjY.value = camera.projectionMatrix.elements[5];
    ao.uSize.value.copy(size);
    ao.uRadiusPx.value = Math.max(30, size.y * 0.085);
    r.setRenderTarget(this.shade);
    this.aoQuad.render(r);
    const bl = (this.blurQuad.material as THREE.ShaderMaterial).uniforms;
    bl.tDepth.value = this.depth.depthTexture;
    bl.tShade.value = this.shade.texture;
    bl.uInvProj.value.copy(camera.projectionMatrixInverse);
    bl.uSize.value.copy(size);
    r.setRenderTarget(this.blurred);
    this.blurQuad.render(r);
    r.setRenderTarget(null);
    r.clippingPlanes = clip;
    r.shadowMap.autoUpdate = shadows;
    this.stale = false;
  }

  dispose() {
    for (const t of [this.depth, this.shade, this.blurred]) t.dispose();
    this.depth.depthTexture?.dispose();
    for (const q of [this.aoQuad, this.blurQuad, this.mixQuad]) {
      (q.material as THREE.Material).dispose();
      q.dispose();
    }
    this.floor.geometry.dispose();
    (this.scene.overrideMaterial as THREE.Material).dispose();
  }
}
