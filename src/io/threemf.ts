/**
 * 3MF (3D Manufacturing Format) and print checks. A 3MF file is a ZIP with the model as XML in
 * millimetres; FORMA writes one object per body with its name and colour, the vertices welded so
 * slicers see closed, manifold meshes. Viewport coordinates (metres, Y up) → mm, Z up: (x, −z, y).
 */

export interface PrintObject {
  name: string;
  positions: ArrayLike<number>;
  indices: ArrayLike<number>;
  /** sRGB 0xRRGGBB */
  color?: number;
}

/** Welded mesh in mm, Z up: shared corners merged (0,001 mm grid). */
export function weldMm(o: { positions: ArrayLike<number>; indices: ArrayLike<number> }): { v: number[]; t: number[] } {
  const map = new Map<string, number>();
  const v: number[] = [];
  const remap: number[] = [];
  const n = o.positions.length / 3;
  for (let i = 0; i < n; i++) {
    const x = o.positions[i * 3] * 1000, y = -o.positions[i * 3 + 2] * 1000, z = o.positions[i * 3 + 1] * 1000;
    const key = `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`;
    let k = map.get(key);
    if (k === undefined) {
      k = v.length / 3;
      map.set(key, k);
      v.push(x, y, z);
    }
    remap.push(k);
  }
  const t: number[] = [];
  for (let i = 0; i + 2 < o.indices.length; i += 3) {
    const a = remap[o.indices[i]], b = remap[o.indices[i + 1]], c = remap[o.indices[i + 2]];
    if (a !== b && b !== c && a !== c) t.push(a, b, c);
  }
  return { v, t };
}

const num = (x: number) => String(Math.round(x * 10000) / 10000);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The 3D/3dmodel.model XML. */
export function modelXml(objects: PrintObject[], title = 'FORMA'): string {
  const out: string[] = [];
  out.push('<?xml version="1.0" encoding="UTF-8"?>');
  out.push('<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">');
  out.push(`<metadata name="Title">${esc(title)}</metadata>`);
  out.push('<metadata name="Application">FORMA</metadata>');
  out.push('<resources>');
  out.push('<basematerials id="1">');
  objects.forEach((o) => out.push(`<base name="${esc(o.name)}" displaycolor="#${(o.color ?? 0xb0b4ba).toString(16).padStart(6, '0').toUpperCase()}" />`));
  out.push('</basematerials>');
  objects.forEach((o, i) => {
    const { v, t } = weldMm(o);
    out.push(`<object id="${i + 2}" type="model" name="${esc(o.name)}" pid="1" pindex="${i}"><mesh><vertices>`);
    for (let k = 0; k < v.length; k += 3) out.push(`<vertex x="${num(v[k])}" y="${num(v[k + 1])}" z="${num(v[k + 2])}" />`);
    out.push('</vertices><triangles>');
    for (let k = 0; k < t.length; k += 3) out.push(`<triangle v1="${t[k]}" v2="${t[k + 1]}" v3="${t[k + 2]}" />`);
    out.push('</triangles></mesh></object>');
  });
  out.push('</resources>');
  out.push('<build>');
  objects.forEach((_, i) => out.push(`<item objectid="${i + 2}" />`));
  out.push('</build>');
  out.push('</model>');
  return out.join('\n');
}

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml" /><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml" /></Types>`;
const RELS = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" /></Relationships>`;

/** Complete .3mf file. */
export function meshesTo3mf(objects: PrintObject[], title?: string): Uint8Array {
  const enc = new TextEncoder();
  return zipStore([
    { name: '[Content_Types].xml', data: enc.encode(CONTENT_TYPES) },
    { name: '_rels/.rels', data: enc.encode(RELS) },
    { name: '3D/3dmodel.model', data: enc.encode(modelXml(objects, title)) },
  ]);
}

let crcTable: Uint32Array | null = null;
export function crc32(d: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < d.length; i++) c = crcTable[(c ^ d[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** ZIP archive without compression (method 0 "stored"): readable by every slicer and unzip tool. */
export function zipStore(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.data);
    const local = new Uint8Array(30 + name.length);
    const dv = new DataView(local.buffer);
    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 0x0800, true); // UTF-8 names
    dv.setUint16(8, 0, true);
    dv.setUint32(14, crc, true);
    dv.setUint32(18, f.data.length, true);
    dv.setUint32(22, f.data.length, true);
    dv.setUint16(26, name.length, true);
    local.set(name, 30);
    const cen = new Uint8Array(46 + name.length);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, f.data.length, true);
    cv.setUint32(24, f.data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    cen.set(name, 46);
    parts.push(local, f.data);
    central.push(cen);
    offset += local.length + f.data.length;
  }
  const cenSize = central.reduce((a, c) => a + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cenSize, true);
  ev.setUint32(16, offset, true);
  const total = offset + cenSize + 22;
  const out = new Uint8Array(total);
  let p = 0;
  for (const a of [...parts, ...central, end]) {
    out.set(a, p);
    p += a.length;
  }
  return out;
}

export interface PrintCheck {
  /** bounding box size (mm) */
  size: [number, number, number];
  /** mm³ */
  volume: number;
  /** mm² */
  area: number;
  /** edges not shared by exactly two triangles (0 = closed, printable) */
  openEdges: number;
  /** mm² of faces pointing down steeper than the overhang limit, not lying on the bed */
  overhang: number;
}

/** Size, volume, closed-ness and overhangs of the objects as they would lie on the bed (Z up). */
export function printCheck(objects: { positions: ArrayLike<number>; indices: ArrayLike<number> }[], overhangDeg = 45): PrintCheck {
  const welded = objects.map(weldMm);
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const { v } of welded)
    for (let i = 0; i < v.length; i++) {
      lo[i % 3] = Math.min(lo[i % 3], v[i]);
      hi[i % 3] = Math.max(hi[i % 3], v[i]);
    }
  let volume = 0, area = 0, overhang = 0, openEdges = 0;
  const limit = Math.cos((overhangDeg * Math.PI) / 180);
  for (const { v, t } of welded) {
    const edges = new Map<string, number>();
    for (let k = 0; k < t.length; k += 3) {
      const [a, b, c] = [t[k] * 3, t[k + 1] * 3, t[k + 2] * 3];
      const u = [v[b] - v[a], v[b + 1] - v[a + 1], v[b + 2] - v[a + 2]];
      const w = [v[c] - v[a], v[c + 1] - v[a + 1], v[c + 2] - v[a + 2]];
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const len = Math.hypot(n[0], n[1], n[2]);
      area += len / 2;
      volume += (v[a] * (v[b + 1] * v[c + 2] - v[b + 2] * v[c + 1]) - v[a + 1] * (v[b] * v[c + 2] - v[b + 2] * v[c]) + v[a + 2] * (v[b] * v[c + 1] - v[b + 1] * v[c])) / 6;
      const onBed = Math.max(v[a + 2], v[b + 2], v[c + 2]) < lo[2] + 0.05;
      if (len > 0 && -n[2] / len > limit && !onBed) overhang += len / 2;
      for (const [p, q] of [[t[k], t[k + 1]], [t[k + 1], t[k + 2]], [t[k + 2], t[k]]]) {
        const key = p < q ? `${p},${q}` : `${q},${p}`;
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    }
    for (const c of edges.values()) if (c !== 2) openEdges++;
  }
  return { size: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]].map((x) => (Number.isFinite(x) ? x : 0)) as [number, number, number], volume: Math.abs(volume), area, openEdges, overhang };
}

export interface Filament {
  id: string;
  /** g/cm³ */
  density: number;
}
export const FILAMENTS: Filament[] = [
  { id: 'PLA', density: 1.24 },
  { id: 'PETG', density: 1.27 },
  { id: 'ABS', density: 1.04 },
  { id: 'ASA', density: 1.07 },
  { id: 'TPU', density: 1.21 },
];

export interface Printer {
  id: string;
  name: string;
  /** build volume (mm) */
  bed: [number, number, number];
}
export const PRINTERS: Printer[] = [
  { id: 'mk4', name: 'Prusa MK4', bed: [250, 210, 220] },
  { id: 'mini', name: 'Prusa MINI', bed: [180, 180, 180] },
  { id: 'x1', name: 'Bambu Lab X1 / P1', bed: [256, 256, 256] },
  { id: 'a1mini', name: 'Bambu Lab A1 mini', bed: [180, 180, 180] },
  { id: 'ender3', name: 'Creality Ender-3', bed: [220, 220, 250] },
  { id: 'k1max', name: 'Creality K1 Max', bed: [300, 300, 300] },
];

/**
 * Rough material use: walls and top/bottom (area × shell thickness) full, the rest at the infill share.
 * Returns grams and metres of 1,75 mm filament.
 */
export function filamentUse(check: PrintCheck, density: number, infill = 0.15, shell = 1.2): { grams: number; metres: number } {
  const shellVol = Math.min(check.volume, check.area * shell);
  const mm3 = shellVol + (check.volume - shellVol) * infill;
  const grams = (mm3 / 1000) * density;
  const metres = mm3 / (Math.PI * 0.875 ** 2) / 1000;
  return { grams, metres };
}

/** Does the box fit the build volume (turned on the bed by 90° if that helps)? */
export function fitsBed(size: [number, number, number], bed: [number, number, number]): boolean {
  const fits = (a: number, b: number) => size[2] <= bed[2] + 1e-6 && a <= bed[0] + 1e-6 && b <= bed[1] + 1e-6;
  return fits(size[0], size[1]) || fits(size[1], size[0]);
}
