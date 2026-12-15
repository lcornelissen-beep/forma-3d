import * as THREE from 'three';
import { materialById, type MaterialDef } from '../core/materials';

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
    return new THREE.MeshStandardMaterial({ color: state === 'selected' ? look.accent : state === 'hover' ? look.hover : look.base, roughness: 0.55, metalness: 0, ...common });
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
