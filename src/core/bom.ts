import type { FormaDocument, Part } from './model';
import { materialById } from './materials';
import type { SolidShape } from './rebuild';

/**
 * Bill of materials (Stückliste) and exploded view for assemblies.
 * Parts group bodies; bodies that belong to no part are listed on their own.
 */

export interface BomRow {
  pos: number;
  name: string;
  qty: number;
  /** material ids of the bodies (unique, in order) */
  materials: string[];
  /** volume of one piece in m³ (null while unknown) */
  volume: number | null;
  /** mass of one piece in kg (null when a body has no material with a density) */
  mass: number | null;
  bodies: string[];
}

/** Display name of a body: the feature name of the push/pull, wall, revolve … */
export function bodyName(doc: FormaDocument, id: string): string {
  return doc.features.find((f) => f.id === id)?.name ?? id;
}

/** Parts that still exist (bodies that vanished, e.g. merged by a boolean, are dropped). */
export function liveParts(doc: FormaDocument, solids: SolidShape[]): Part[] {
  const ids = new Set(solids.map((s) => s.id));
  return (doc.parts ?? []).map((p) => ({ ...p, bodies: p.bodies.filter((b) => ids.has(b)) })).filter((p) => p.bodies.length > 0);
}

export function partOfBody(doc: FormaDocument, bodyId: string): Part | undefined {
  return (doc.parts ?? []).find((p) => p.bodies.includes(bodyId));
}

export function bomRows(doc: FormaDocument, solids: SolidShape[], volumes: Map<string, number>): BomRow[] {
  const byId = new Map(solids.map((s) => [s.id, s]));
  const groups: { name: string; qty: number; bodies: string[] }[] = [];
  const parts = liveParts(doc, solids);
  const inPart = new Set(parts.flatMap((p) => p.bodies));
  // instances count as more pieces of their part
  for (const p of parts) groups.push({ name: p.name, qty: Math.max(1, Math.round(p.qty ?? 1)) * (1 + (p.copies?.length ?? 0)), bodies: p.bodies });
  for (const s of solids) if (!inPart.has(s.id) && !s.copyOf) groups.push({ name: bodyName(doc, s.id), qty: 1, bodies: [s.id] });
  return groups.map((g, i) => {
    let volume: number | null = 0;
    let mass: number | null = 0;
    const materials: string[] = [];
    for (const b of g.bodies) {
      const v = volumes.get(b);
      const mat = byId.get(b)?.material;
      if (mat && !materials.includes(mat)) materials.push(mat);
      if (v === undefined || volume === null) volume = null;
      else volume += v;
      const density = materialById(mat)?.density;
      if (v === undefined || !density || mass === null) mass = null;
      else mass += v * density;
    }
    return { pos: i + 1, name: g.name, qty: g.qty, materials, volume, mass, bodies: g.bodies };
  });
}

/** Bill of materials as CSV (semicolon separated, decimal comma for German Excel). */
export function bomCsv(rows: BomRow[], lang: 'de' | 'en', materialName: (id: string) => string): string {
  const sep = lang === 'de' ? ';' : ',';
  const num = (v: number | null, digits: number) => (v === null ? '' : lang === 'de' ? v.toFixed(digits).replace('.', ',') : v.toFixed(digits));
  const head = lang === 'de' ? ['Pos.', 'Menge', 'Benennung', 'Material', 'Volumen (m³)', 'Masse je Stück (kg)', 'Masse gesamt (kg)'] : ['Item', 'Qty', 'Name', 'Material', 'Volume (m³)', 'Mass each (kg)', 'Total mass (kg)'];
  const q = (s: string) => (/[;,"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lines = [head.join(sep)];
  for (const r of rows)
    lines.push([String(r.pos), String(r.qty), q(r.name), q(r.materials.map(materialName).join(' + ')), num(r.volume, 4), num(r.mass, 2), num(r.mass === null ? null : r.mass * r.qty, 2)].join(sep));
  return '﻿' + lines.join('\r\n') + '\r\n';
}

/** Box of a body in world coordinates (x, y up, z = plan y). */
export function solidBox(s: SolidShape) {
  const xs = s.outline.map((p) => p.x);
  const zs = s.outline.map((p) => p.y);
  return { min: [Math.min(...xs), s.y0, Math.min(...zs)], max: [Math.max(...xs), s.y1, Math.max(...zs)] };
}

/**
 * Exploded view: every part moves away from the assembly centre along the line through its own centre.
 * Returns the offset per body id (world coordinates) for factor 0…1.
 */
export function explodeOffsets(doc: FormaDocument, solids: SolidShape[], factor: number): Map<string, [number, number, number]> {
  const out = new Map<string, [number, number, number]>();
  const parts = liveParts(doc, solids);
  if (factor <= 0 || parts.length < 2) return out;
  const byId = new Map(solids.map((s) => [s.id, s]));
  const centre = (ids: string[]): [number, number, number] => {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (const id of ids) {
      const s = byId.get(id);
      if (!s) continue;
      const b = solidBox(s);
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], b.min[k]);
        max[k] = Math.max(max[k], b.max[k]);
      }
    }
    return [0, 1, 2].map((k) => (min[k] + max[k]) / 2) as [number, number, number];
  };
  const all = centre(parts.flatMap((p) => p.bodies));
  for (const p of parts) {
    const c = centre(p.bodies);
    const d: [number, number, number] = [(c[0] - all[0]) * factor, (c[1] - all[1]) * factor, (c[2] - all[2]) * factor];
    for (const b of p.bodies) out.set(b, d);
  }
  return out;
}
