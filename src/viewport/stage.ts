/**
 * Surroundings of the working view: parts stand on a studio floor, houses on a meadow under a sky, machines in a
 * bright hall with a 1 m floor raster. Everything here is painted behind the model without depth, so it can never
 * hide geometry (a cellar or a pocket below the ground stays visible) and is never picked.
 */
import * as THREE from 'three';
import type { FormaDocument } from '../core/model';

export type StageKind = 'studio' | 'meadow' | 'hall';

/** Which surroundings fit: architecture outdoors; machines, plants and anything as big as a machine in the hall. */
export function stageKind(doc: FormaDocument, workspace: 'model' | 'arch', size: number): StageKind {
  if (workspace === 'arch' || doc.features.some((f) => f.type === 'wall' || f.type === 'roof')) return 'meadow';
  if (doc.plant || (doc.parts ?? []).some((p) => p.joint) || size > 2.5) return 'hall';
  return 'studio';
}

const NOISE = `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; } return s; }`;

const WORLD_VERTEX = `
  varying vec3 vP;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vP = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const MEADOW_COLOURS = `
  uniform float uDark;
  uniform float uLow;
  uniform vec3 uSun;
  vec3 horizon() { return mix(mix(vec3(0.80, 0.89, 0.96), vec3(0.98, 0.78, 0.58), uLow), mix(vec3(0.36, 0.46, 0.57), vec3(0.50, 0.33, 0.28), uLow), uDark); }`;

/** Sky with a soft sun, drifting-looking clouds and hills on the horizon; drawn around the camera. */
const SKY = `
  varying vec3 vP;
  ${NOISE}
  ${MEADOW_COLOURS}
  void main() {
    vec3 d = normalize(vP - cameraPosition);
    vec3 top = mix(mix(vec3(0.33, 0.58, 0.87), vec3(0.42, 0.47, 0.72), uLow), mix(vec3(0.09, 0.19, 0.34), vec3(0.09, 0.11, 0.24), uLow), uDark);
    vec3 c = mix(horizon(), top, pow(clamp(d.y, 0.0, 1.0), 0.55));
    float s = max(dot(d, normalize(uSun)), 0.0);
    c += vec3(1.0, 0.86, 0.62) * (pow(s, 500.0) * 0.9 + pow(s, 24.0) * 0.16) * mix(1.0, 0.6, uDark);
    if (d.y > 0.01) {
      float f = fbm(d.xz / (d.y + 0.16) * 1.15 + 3.0);
      float cloud = smoothstep(0.5, 0.78, f) * smoothstep(0.02, 0.24, d.y);
      c = mix(c, mix(vec3(1.0), mix(vec3(0.44, 0.50, 0.60), vec3(0.62, 0.42, 0.36), uLow), uDark), cloud * mix(0.8, 0.45, uDark));
    }
    float a = atan(d.z, d.x);
    vec2 r = vec2(cos(a), sin(a));
    float far = 0.018 + 0.040 * fbm(r * 3.1 + 9.0);
    float near = 0.004 + 0.030 * fbm(r * 7.0 + 2.0) + 0.006 * noise(r * 90.0);
    vec3 hillFar = mix(horizon(), mix(vec3(0.42, 0.56, 0.56), vec3(0.13, 0.20, 0.25), uDark), 0.55);
    vec3 hillNear = mix(vec3(0.33, 0.47, 0.30), vec3(0.09, 0.15, 0.13), uDark);
    float px = fwidth(d.y) + 0.0004;
    c = mix(c, hillFar, 1.0 - smoothstep(far - px, far + px, d.y));
    c = mix(c, hillNear, 1.0 - smoothstep(near - px, near + px, d.y));
    gl_FragColor = vec4(c, 1.0);
  }`;

const GRASS = `
  varying vec3 vP;
  ${NOISE}
  ${MEADOW_COLOURS}
  void main() {
    float d = length(vP - cameraPosition);
    float px = max(fwidth(vP.x), fwidth(vP.z));
    vec2 p = vP.xz;
    float big = fbm(p * 0.06);
    float mid = noise(p * 0.9) * (1.0 - smoothstep(0.3, 1.2, px));
    float fine = noise(p * 14.0) * (1.0 - smoothstep(0.02, 0.09, px));
    vec3 c = mix(vec3(0.36, 0.52, 0.24), vec3(0.52, 0.65, 0.33), big);
    c *= 0.90 + 0.14 * mid + 0.18 * fine;
    c = mix(c, c * vec3(1.08, 0.86, 0.72), uLow * 0.7);
    c = mix(c, c * vec3(0.30, 0.38, 0.42), uDark);
    c = mix(c, mix(vec3(0.33, 0.47, 0.30), vec3(0.09, 0.15, 0.13), uDark), smoothstep(60.0, 420.0, d));
    gl_FragColor = vec4(c, 1.0);
  }`;

/** Floor of the photo studio: a pool of light that melts into the backdrop. */
const STUDIO = `
  varying vec3 vP;
  uniform vec3 uCenter;
  uniform float uSize;
  uniform float uDark;
  void main() {
    float r = length(vP.xz - uCenter.xz) / uSize;
    float pool = exp(-r * r * 0.55);
    float rim = 1.0 - smoothstep(1.2, 4.4, r);
    // bright floor under the part, darker towards the edge of the room
    vec3 lit = mix(vec3(0.985, 0.988, 0.995), vec3(0.36, 0.41, 0.50), uDark);
    vec3 dim = mix(vec3(0.89, 0.91, 0.94), vec3(0.085, 0.10, 0.13), uDark);
    gl_FragColor = vec4(mix(dim, lit, pool), rim);
  }`;

/** Walls, windows, ceiling lights and the concrete floor of the hall, in world metres. */
const HALL = `
  varying vec3 vP;
  varying vec3 vN;
  uniform vec3 uMin;
  uniform vec3 uMax;
  uniform float uDark;
  ${NOISE}
  float line(float v, float w) { float f = fwidth(v); float d = abs(fract(v - 0.5) - 0.5); return (1.0 - smoothstep(w, w + f * 1.5, d)) * (1.0 - smoothstep(0.15, 0.6, f)); }
  float bar(float v, float a, float b) { float f = fwidth(v) + 1e-5; return smoothstep(a - f, a + f, v) * (1.0 - smoothstep(b - f, b + f, v)); }
  void main() {
    vec3 c;
    float h = (vP.y - uMin.y) / (uMax.y - uMin.y);
    vec3 mid = (uMin + uMax) * 0.5;
    if (vN.y > 0.5) {
      float edge = max(abs(vP.x - mid.x) / (uMax.x - uMin.x), abs(vP.z - mid.z) / (uMax.z - uMin.z)) * 2.0;
      c = vec3(0.80, 0.82, 0.84) * (0.985 + 0.03 * fbm(vP.xz * 0.8));
      c = mix(c, vec3(0.70, 0.73, 0.76), 0.55 * max(line(vP.x, 0.006), line(vP.z, 0.006)));
      c = mix(c, vec3(0.55, 0.60, 0.66), 0.65 * max(line(vP.x / 5.0, 0.0025), line(vP.z / 5.0, 0.0025)));
      float mark = bar(edge, 0.80, 0.806);
      c = mix(c, vec3(0.93, 0.74, 0.16), mark * 0.85);
      c *= 1.0 - 0.10 * smoothstep(0.5, 1.0, edge);
    } else if (vN.y < -0.5) {
      float across = (vP.z - mid.z) / 5.0;
      float lamp = bar(abs(fract(across) - 0.5), -1.0, 0.05) * bar(abs(fract(vP.x / 7.0) - 0.5), -1.0, 0.40);
      c = mix(vec3(0.78, 0.80, 0.83), vec3(1.0), lamp);
      c = mix(c, vec3(0.66, 0.69, 0.73), 0.6 * line(vP.x / 7.0, 0.012));
    } else {
      float u = abs(vN.x) > 0.5 ? vP.z : vP.x;
      c = mix(vec3(0.86, 0.88, 0.90), vec3(0.93, 0.945, 0.96), h);
      c = mix(c, vec3(0.78, 0.81, 0.84), 0.5 * line(u, 0.012) * step(0.12, h));
      float window = bar(h, 0.62, 0.86) * bar(abs(fract(u / 7.0) - 0.5), -1.0, 0.44);
      vec3 sky = mix(vec3(0.80, 0.90, 0.99), vec3(0.66, 0.82, 0.97), (h - 0.62) / 0.24);
      sky = mix(sky, vec3(0.72, 0.76, 0.80), 0.8 * line(u / 1.4, 0.02));
      c = mix(c, sky, window);
      c = mix(c, vec3(0.62, 0.68, 0.75), bar(h, -1.0, 0.12) * 0.75);
      c = mix(c, vec3(0.70, 0.74, 0.79), bar(abs(fract(u / 7.0) - 0.5), 0.475, 1.0) * 0.8);
      c *= 0.96 + 0.04 * smoothstep(0.0, 0.2, h);
    }
    c = mix(c, c * vec3(0.27, 0.30, 0.355), uDark);
    gl_FragColor = vec4(c, 1.0);
  }`;

export interface StageState {
  kind: StageKind;
  theme: 'dark' | 'light';
  /** direction to the sun and how low it stands (0 noon … 1 dusk) */
  sun: THREE.Vector3;
  low: number;
}

const quiet = (m: THREE.Mesh, order: number) => {
  m.renderOrder = order;
  m.frustumCulled = false;
  m.raycast = () => {};
  m.userData = { kind: 'stage' };
  return m;
};

/** Painted into the opaque pass, before everything else, without touching depth. */
const behind = { depthTest: false, depthWrite: false, toneMapped: false };

export class Stage {
  readonly group = new THREE.Group();
  private uniforms = {
    uDark: { value: 0 },
    uLow: { value: 0 },
    uSun: { value: new THREE.Vector3(0.5, 0.6, 0.35) },
    uCenter: { value: new THREE.Vector3() },
    uSize: { value: 1 },
    uMin: { value: new THREE.Vector3(-20, 0, -20) },
    uMax: { value: new THREE.Vector3(20, 9, 20) },
  };
  private sky: THREE.Mesh;
  private grass: THREE.Mesh;
  private floor: THREE.Mesh;
  private hall: THREE.Mesh;
  private ground = 0;

  constructor() {
    const u = this.uniforms;
    const plane = () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.sky = quiet(new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({ ...behind, side: THREE.BackSide, uniforms: u, vertexShader: WORLD_VERTEX, fragmentShader: SKY })), -20);
    this.grass = quiet(new THREE.Mesh(plane(), new THREE.ShaderMaterial({ ...behind, uniforms: u, vertexShader: WORLD_VERTEX, fragmentShader: GRASS })), -19);
    // blended although it belongs to the opaque pass: the transparent pass would paint it over the bodies
    this.floor = quiet(new THREE.Mesh(plane(), new THREE.ShaderMaterial({ ...behind, uniforms: u, vertexShader: WORLD_VERTEX, fragmentShader: STUDIO, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor })), -19);
    this.hall = quiet(
      new THREE.Mesh(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.ShaderMaterial({
          ...behind,
          side: THREE.BackSide,
          uniforms: u,
          vertexShader: `varying vec3 vP; varying vec3 vN; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; vN = -normal; gl_Position = projectionMatrix * viewMatrix * w; }`,
          fragmentShader: HALL,
        }),
      ),
      -19,
    );
    this.group.add(this.sky, this.grass, this.floor, this.hall);
  }

  /** Look and place; `box` are the bounds of the model. */
  update(s: StageState, box: THREE.Box3) {
    const size = box.getSize(new THREE.Vector3());
    const c = box.getCenter(new THREE.Vector3());
    const u = this.uniforms;
    this.ground = Math.min(0, box.min.y);
    u.uDark.value = s.theme === 'dark' ? 1 : 0;
    u.uLow.value = s.low;
    u.uSun.value.copy(s.sun).normalize();
    u.uCenter.value.set(c.x, this.ground, c.z);
    u.uSize.value = Math.max(size.x, size.z, size.y * 0.6, 1e-3);
    this.sky.visible = this.grass.visible = s.kind === 'meadow';
    this.floor.visible = s.kind === 'studio';
    this.hall.visible = s.kind === 'hall';
    this.floor.scale.setScalar(u.uSize.value * 9);
    this.floor.position.copy(u.uCenter.value);
    // whole metres, so the raster of the floor lies on the raster of the drawing
    const half = Math.ceil(Math.max(14, Math.max(size.x, size.z) * 1.6));
    const high = Math.max(9, (box.max.y - this.ground) * 1.7);
    const cx = Math.round(c.x);
    const cz = Math.round(c.z);
    u.uMin.value.set(cx - half, this.ground, cz - half);
    u.uMax.value.set(cx + half, this.ground + high, cz + half);
    this.hall.position.set(cx, this.ground + high / 2, cz);
    this.hall.scale.set(half * 2, high, half * 2);
  }

  /** Sky and meadow travel with the camera; seen from below there is no ground. */
  follow(camera: THREE.PerspectiveCamera) {
    if (!this.sky.visible) return;
    const r = Math.min(camera.far * 0.5, 4000);
    this.sky.position.copy(camera.position);
    this.sky.scale.setScalar(r);
    this.grass.position.set(camera.position.x, this.ground, camera.position.z);
    this.grass.scale.setScalar(r * 1.9);
  }

  dispose() {
    for (const m of [this.sky, this.grass, this.floor, this.hall]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    this.group.removeFromParent();
  }
}
