/**
 * Roof surfaces as flat pieces for ordering pre-made roof membranes (Roiguard-Flächengenerator):
 * every top face of a roof, unfolded into its own plane, with eave, ridge and rafter length.
 */
import { roofProfile } from './arch';
import type { FormaDocument, RoofFeature, WallFeature } from './model';

export interface RoofFace {
  roofId: string;
  roofName: string;
  /** which way the face looks: front/back (ridge along x) or left/right (ridge along y), top for flat and shed roofs */
  side: 'front' | 'back' | 'left' | 'right' | 'top';
  /** all faces of the roofs FORMA builds are rectangles */
  form: 'rechteck';
  /** eave (Traufe), lower edge, in m */
  eave: number;
  /** ridge (First) or upper edge, in m */
  ridge: number;
  /** rafter length (Sparrenlänge) along the slope, in m */
  rafter: number;
  /** verge (Ortgang) on both ends, in m; same as the rafter length for rectangles */
  verge: number;
  pitch: number;
  area: number;
}

export function roofFaces(roof: RoofFeature, wall: WallFeature): RoofFace[] {
  const p = roofProfile(roof, wall);
  if (!p) return [];
  const xs = p.points.map((q) => q.x);
  const span = Math.max(...xs) - Math.min(...xs);
  const pitch = roof.kind === 'flat' ? 0 : roof.pitch;
  const cos = Math.cos((pitch * Math.PI) / 180);
  const along = p.length;
  const face = (side: RoofFace['side'], run: number): RoofFace => {
    const rafter = run / cos;
    return { roofId: roof.id, roofName: roof.name, side, form: 'rechteck', eave: along, ridge: along, rafter, verge: rafter, pitch, area: along * rafter };
  };
  if (roof.kind !== 'gable') return [face('top', span)];
  return roof.ridge === 'x' ? [face('front', span / 2), face('back', span / 2)] : [face('left', span / 2), face('right', span / 2)];
}

export function allRoofFaces(doc: FormaDocument): RoofFace[] {
  const out: RoofFace[] = [];
  for (const f of doc.features) {
    if (f.type !== 'roof') continue;
    const w = doc.features.find((x) => x.id === f.target);
    if (w?.type === 'wall') out.push(...roofFaces(f, w));
  }
  return out;
}

/** Plain text list (tab separated, German decimal comma) for pasting into the generator or a spreadsheet. */
export function roofFacesText(faces: RoofFace[], sideName: (s: RoofFace['side']) => string): string {
  const m = (v: number) => v.toFixed(3).replace('.', ',');
  const head = ['Fläche', 'Form', 'Traufe (m)', 'First (m)', 'Sparrenlänge (m)', 'Ortgang (m)', 'Neigung (°)', 'Fläche (m²)'].join('\t');
  return [head, ...faces.map((f) => [`${f.roofName} ${sideName(f.side)}`, 'Rechteck', m(f.eave), m(f.ridge), m(f.rafter), m(f.verge), String(Math.round(f.pitch * 10) / 10).replace('.', ','), f.area.toFixed(2).replace('.', ',')].join('\t'))].join('\n');
}
