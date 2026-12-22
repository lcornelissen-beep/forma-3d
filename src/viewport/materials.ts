import * as THREE from 'three';
import { isMetal, materialById, splitMaterial, type MaterialDef } from '../core/materials';

const textures = new Map<string, THREE.Texture>();

/** Small procedural textures (no image files needed); grey-scale so the material color tints them. */
function patternTexture(def: MaterialDef): THREE.Texture | null {
  if (!def.pattern) return null;
  const key = def.pattern;
  let tex = textures.get(key);
  if (tex) return tex;
  if (typeof document === 'undefined') return null;
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  if (!g) return null;
  const rnd = mulberry(7);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, size, size);
  if (key === 'brick') {
    const rows = 8;
    const h = size / rows;
    g.fillStyle = '#cfcfcf';
    g.fillRect(0, 0, size, size);
    for (let r = 0; r < rows; r++) {
      const off = r % 2 ? size / 4 : 0;
      for (let k = -1; k < 3; k++) {
        const shade = 215 + Math.floor(rnd() * 40);
        g.fillStyle = `rgb(${shade},${shade},${shade})`;
        g.fillRect(off + k * (size / 2) + 3, r * h + 3, size / 2 - 6, h - 6);
      }
    }
  } else if (key === 'tiles') {
    g.fillStyle = '#bdbdbd';
    g.fillRect(0, 0, size, size);
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        const shade = 238 + Math.floor(rnd() * 17);
        g.fillStyle = `rgb(${shade},${shade},${shade})`;
        g.fillRect(i * 64 + 2, j * 64 + 2, 60, 60);
      }
  } else if (key === 'wood') {
    for (let y = 0; y < size; y++) {
      const v = 200 + Math.sin(y * 0.35 + Math.sin(y * 0.05) * 4) * 25 + rnd() * 18;
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(0, y, size, 1);
    }
  } else {
    // concrete / stone / grass: speckles
    for (let i = 0; i < 5000; i++) {
      const v = 200 + Math.floor(rnd() * 55);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(rnd() * size, rnd() * size, 2, 2);
    }
  }
  tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  textures.set(key, tex);
  return tex;
}

/** Real size of one repeat of a machining pattern in metres. */
const MACHINED = { brushed: 0.08, milled: 0.05, blasted: 0.02 } as const;
type Machined = keyof typeof MACHINED;

/** Traces of the machining on a metal: grinding lines along the length, arcs of the milling cutter, a blasted grain. */
export function machinedLook(materialId: string | undefined): Machined | null {
  if (!isMetal(materialById(materialId))) return null;
  switch (splitMaterial(materialId).finish) {
    case undefined:
    case 'ground':
    case 'brushed':
      return 'brushed';
    case 'milled':
      return 'milled';
    case 'bead-blasted':
    case 'sand-blasted':
      return 'blasted';
    default:
      return null; // polished, plated, painted: the coat covers the traces
  }
}

/** Grey map for roughness and relief, tiles without a seam; far away the mipmaps melt it into an even sheen. */
function machinedTexture(kind: Machined): THREE.Texture | null {
  const key = `machined-${kind}`;
  const have = textures.get(key);
  if (have) return have;
  if (typeof document === 'undefined') return null;
  const n = 512;
  const rnd = mulberry(kind.length);
  const data = new Uint8Array(n * n * 4);
  const put = (x: number, y: number, v: number) => {
    const i = (y * n + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = Math.max(0, Math.min(255, v));
    data[i + 3] = 255;
  };
  if (kind === 'brushed') {
    for (let y = 0; y < n; y++) {
      const line = 190 + (rnd() - 0.5) * 70;
      const phase = rnd() * Math.PI * 2;
      const phase2 = rnd() * Math.PI * 2;
      for (let x = 0; x < n; x++) {
        const a = (x / n) * Math.PI * 2;
        put(x, y, line + 18 * Math.sin(a + phase) + 12 * Math.sin(a * 3 + phase2) + (rnd() - 0.5) * 10);
      }
    }
  } else if (kind === 'milled') {
    // four overlapping passes of the cutter per repeat, each leaving arcs one feed apart
    const lane = n / 4;
    const radius = lane * 0.72;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const across = (y % lane) - lane / 2;
        const arc = x + Math.sqrt(Math.max(0, radius * radius - across * across));
        const groove = Math.cos((arc / (n / 32)) * Math.PI * 2);
        const seam = Math.abs(across) > lane / 2 - 2 ? -26 : 0;
        put(x, y, 192 + groove * 34 + seam + (rnd() - 0.5) * 10);
      }
  } else for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) put(x, y, 160 + rnd() * 90);
  const tex = new THREE.DataTexture(data, n, n);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.repeat.setScalar(1 / MACHINED[kind]);
  tex.needsUpdate = true;
  textures.set(key, tex);
  return tex;
}

function mulberry(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface MaterialLook {
  base: number;
  accent: number;
  hover: number;
}

/**
 * Standard material for a body. Without a library material the theme color is used and selection
 * replaces the color; with a material the selection is shown as a tint, so the material stays visible.
 */
export function bodyMaterial(materialId: string | undefined, look: MaterialLook, state: 'normal' | 'selected' | 'hover'): THREE.MeshStandardMaterial {
  const def = materialById(materialId);
  const common = { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 };
  if (!def)
    // selected and hovered bodies are tinted, not painted over: the shape stays readable
    return new THREE.MeshStandardMaterial({
      color: new THREE.Color(look.base).lerp(new THREE.Color(state === 'selected' ? look.accent : look.hover), state === 'selected' ? 0.3 : state === 'hover' ? 0.2 : 0),
      roughness: 0.42,
      metalness: 0,
      ...common,
    });
  const tex = patternTexture(def);
  const m = new THREE.MeshStandardMaterial({
    color: def.color,
    roughness: def.roughness,
    metalness: def.metalness,
    transparent: def.opacity !== undefined && def.opacity < 1,
    opacity: def.opacity ?? 1,
    depthWrite: !(def.opacity !== undefined && def.opacity < 1),
    ...common,
  });
  if (def.metalness > 0.5) m.envMapIntensity = 1;
  const machined = machinedLook(materialId);
  const traces = machined && machinedTexture(machined);
  if (traces) {
    m.roughnessMap = m.bumpMap = traces;
    m.roughness = Math.min(1, def.roughness / 0.74); // the map takes a quarter off on average
    m.bumpScale = machined === 'milled' ? 0.6 : 0.35;
  }
  if (tex) {
    const t = tex.clone();
    t.needsUpdate = true;
    const k = 1 / (def.scale ?? 1);
    t.repeat.set(k, k);
    m.map = t;
  }
  if (state !== 'normal') {
    m.emissive = new THREE.Color(state === 'selected' ? look.accent : look.hover);
    m.emissiveIntensity = state === 'selected' ? 0.22 : 0.12;
  }
  return m;
}

/** World-scale box-projected UVs (1 unit = 1 m) for geometries without useful UVs. */
export function boxProjectUVs(geo: THREE.BufferGeometry, offset = new THREE.Vector3()) {
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  if (!pos || !nor) return;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + offset.x;
    const y = pos.getY(i) + offset.y;
    const z = pos.getZ(i) + offset.z;
    const nx = Math.abs(nor.getX(i));
    const ny = Math.abs(nor.getY(i));
    const nz = Math.abs(nor.getZ(i));
    if (ny >= nx && ny >= nz) {
      uv[i * 2] = x;
      uv[i * 2 + 1] = z;
    } else if (nx >= nz) {
      uv[i * 2] = z;
      uv[i * 2 + 1] = y;
    } else {
      uv[i * 2] = x;
      uv[i * 2 + 1] = y;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

export function glassMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: 0xbfd9e6, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide });
}

let zebra: THREE.ShaderMaterial | null = null;

/**
 * Zebra stripes: a striped environment reflected in the surface. Kinks in the stripes show
 * tangent breaks (G0/G1), smooth flowing stripes show curvature-continuous surfaces.
 */
export function zebraMaterial(): THREE.ShaderMaterial {
  zebra ??= new THREE.ShaderMaterial({
    uniforms: { stripes: { value: 14 } },
    clipping: true,
    vertexShader: `
      #include <clipping_planes_pars_vertex>
      varying vec3 vN;
      varying vec3 vP;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vP = wp.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <clipping_planes_vertex>
      }`,
    fragmentShader: `
      #include <clipping_planes_pars_fragment>
      uniform float stripes;
      varying vec3 vN;
      varying vec3 vP;
      void main() {
        #include <clipping_planes_fragment>
        vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
        vec3 v = normalize(vP - cameraPosition);
        vec3 r = reflect(v, n);
        float s = smoothstep(0.42, 0.58, abs(fract(r.y * stripes * 0.5) * 2.0 - 1.0));
        float shade = 0.55 + 0.45 * max(dot(n, -v), 0.0);
        gl_FragColor = vec4(vec3(mix(0.08, 0.96, s) * shade), 1.0);
      }`,
  });
  return zebra;
}

/** World direction of a pull direction name (mould opening). */
export function pullVector(p: string): THREE.Vector3 {
  switch (p) {
    case 'down':
      return new THREE.Vector3(0, -1, 0);
    case '+x':
      return new THREE.Vector3(1, 0, 0);
    case '-x':
      return new THREE.Vector3(-1, 0, 0);
    case '+z':
      return new THREE.Vector3(0, 0, 1);
    case '-z':
      return new THREE.Vector3(0, 0, -1);
    default:
      return new THREE.Vector3(0, 1, 0);
  }
}

const analysisVertex = `
  #include <clipping_planes_pars_vertex>
  varying vec3 vN;
  varying vec3 vP;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vP = wp.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    vec4 mvPosition = viewMatrix * wp;
    gl_Position = projectionMatrix * mvPosition;
    #include <clipping_planes_vertex>
  }`;

let draft: THREE.ShaderMaterial | null = null;

/**
 * Draft analysis for moulds: green where a face leans away from the pull direction by at least the
 * minimum angle (it releases), red where it leans against it (undercut on this side), yellow in between
 * (vertical walls that need draft). Light shading keeps the shape readable.
 */
export function draftMaterial(pull: THREE.Vector3, minAngleDeg: number): THREE.ShaderMaterial {
  draft ??= new THREE.ShaderMaterial({
    uniforms: { pull: { value: new THREE.Vector3(0, 1, 0) }, minSin: { value: Math.sin(Math.PI / 180) } },
    clipping: true,
    vertexShader: analysisVertex,
    fragmentShader: `
      #include <clipping_planes_pars_fragment>
      uniform vec3 pull;
      uniform float minSin;
      varying vec3 vN;
      varying vec3 vP;
      void main() {
        #include <clipping_planes_fragment>
        vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
        vec3 v = normalize(vP - cameraPosition);
        float d = dot(n, pull);
        vec3 c = d >= minSin - 1e-4 ? vec3(0.16, 0.66, 0.33) : d <= -minSin + 1e-4 ? vec3(0.86, 0.2, 0.18) : vec3(0.96, 0.78, 0.12);
        float shade = 0.55 + 0.45 * max(dot(n, -v), 0.0);
        gl_FragColor = vec4(pow(c * shade, vec3(1.0 / 2.2)), 1.0);
      }`,
  });
  draft.uniforms.pull.value.copy(pull).normalize();
  draft.uniforms.minSin.value = Math.sin((Math.max(0, minAngleDeg) * Math.PI) / 180);
  return draft;
}

const curvCache = new Map<number, THREE.ShaderMaterial>();

/**
 * Curvature: how fast the normal turns per length (1 / radius), from screen-space derivatives, coloured
 * on a log scale from blue (flat) to red (tight radius) relative to the size of the scene.
 */
export function curvatureMaterial(size: number): THREE.ShaderMaterial {
  // one material per body size (rounded), so every body is judged against its own size
  const key = Number(size.toPrecision(2));
  const hit = curvCache.get(key);
  if (hit) return hit;
  if (curvCache.size > 64) curvCache.clear();
  const curv = new THREE.ShaderMaterial({
    uniforms: { size: { value: key } },
    clipping: true,
    vertexShader: analysisVertex,
    fragmentShader: `
      #include <clipping_planes_pars_fragment>
      uniform float size;
      varying vec3 vN;
      varying vec3 vP;
      vec3 ramp(float t) {
        vec3 a = vec3(0.16, 0.32, 0.86), b = vec3(0.05, 0.7, 0.85), c = vec3(0.22, 0.72, 0.29), d = vec3(0.96, 0.8, 0.1), e = vec3(0.86, 0.14, 0.12);
        float f = clamp(t, 0.0, 1.0) * 4.0;
        if (f < 1.0) return mix(a, b, f);
        if (f < 2.0) return mix(b, c, f - 1.0);
        if (f < 3.0) return mix(c, d, f - 2.0);
        return mix(d, e, f - 3.0);
      }
      void main() {
        #include <clipping_planes_fragment>
        vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
        vec3 v = normalize(vP - cameraPosition);
        float dn = length(dFdx(vN)) + length(dFdy(vN));
        float dp = length(dFdx(vP)) + length(dFdy(vP));
        float k = dp > 0.0 ? dn / dp : 0.0;
        // 1/k = size → 0, 1/k = size / 300 → 1
        float t = k * size > 1.0 ? log(k * size) / log(300.0) : 0.0;
        float shade = 0.6 + 0.4 * max(dot(n, -v), 0.0);
        gl_FragColor = vec4(pow(ramp(t) * shade, vec3(1.0 / 2.2)), 1.0);
      }`,
  });
  curvCache.set(key, curv);
  return curv;
}

let overhang: THREE.ShaderMaterial | null = null;

/**
 * 3D-print overhangs: red where a face points down steeper than the limit (it needs supports), unless it
 * lies on the bed; everything else in a calm grey-green.
 */
export function overhangMaterial(bedY: number, limitDeg = 45): THREE.ShaderMaterial {
  overhang ??= new THREE.ShaderMaterial({
    uniforms: { bedY: { value: 0 }, cosLimit: { value: Math.cos(Math.PI / 4) }, eps: { value: 1e-4 } },
    clipping: true,
    vertexShader: analysisVertex,
    fragmentShader: `
      #include <clipping_planes_pars_fragment>
      uniform float bedY;
      uniform float cosLimit;
      uniform float eps;
      varying vec3 vN;
      varying vec3 vP;
      void main() {
        #include <clipping_planes_fragment>
        vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
        vec3 v = normalize(vP - cameraPosition);
        bool hangs = -n.y > cosLimit && vP.y > bedY + eps;
        vec3 c = hangs ? vec3(0.86, 0.2, 0.18) : vec3(0.55, 0.68, 0.6);
        float shade = 0.55 + 0.45 * max(dot(n, -v), 0.0);
        gl_FragColor = vec4(pow(c * shade, vec3(1.0 / 2.2)), 1.0);
      }`,
  });
  overhang.uniforms.bedY.value = bedY;
  overhang.uniforms.cosLimit.value = Math.cos((limitDeg * Math.PI) / 180);
  return overhang;
}
