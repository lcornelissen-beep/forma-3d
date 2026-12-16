/**
 * Roof surfaces as flat pieces for ordering pre-made roof membranes (Roiguard-Flächengenerator):
 * every top face of a roof, unfolded into its own plane, with eave, ridge and rafter length.
 */
import { roofPieces } from './arch';
import type { FormaDocument, RoofFeature, WallFeature } from './model';

export interface RoofFace {
  roofId: string;
  roofName: string;
  /** which way the face looks: front/back (ridge along x) or left/right (ridge along y), top for flat and shed roofs */
  side: 'front' | 'back' | 'left' | 'right' | 'top';
  /** rectangle; trapezoid (wing of an L roof, ends in a valley); rectangle with a triangular valley cut-out (main roof where a wing joins) */
  form: 'rechteck' | 'trapez' | 'kehle';
  /** wing number (1, 2 …) of an L, T or U shaped roof; missing for the main roof */
  wing?: number;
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
  const pieces = roofPieces(roof, wall);
  if (!pieces?.length) return [];
  const pitch = roof.kind === 'flat' ? 0 : roof.pitch;
  const cos = Math.cos((pitch * Math.PI) / 180);
  const spanOf = (i: number) => {
    const xs = pieces[i].profile.points.map((q) => q.x);
    return Math.max(...xs) - Math.min(...xs);
  };
  const main = pieces[0].profile;
  const span = spanOf(0);
  const rect = (side: RoofFace['side'], run: number, along: number): RoofFace => {
    const rafter = run / cos;
    return { roofId: roof.id, roofName: roof.name, side, form: 'rechteck', eave: along, ridge: along, rafter, verge: rafter, pitch, area: along * rafter };
  };
  if (roof.kind !== 'gable') {
    // flat roofs over an L: one face per piece (wings without the part under the main roof)
    return pieces.map((p, i) => {
      const f = rect('top', spanOf(i), i === 0 ? p.profile.length : p.profile.length - spanOf(0) / 2);
      return i === 0 ? f : { ...f, wing: i };
    });
  }
  const mainSides: [RoofFace['side'], RoofFace['side']] = roof.ridge === 'x' ? ['front', 'back'] : ['left', 'right'];
  // which side of the main roof a wing joins: front = larger plan y, back = smaller, left = smaller x, right = larger x
  const sideOfWing = (w: string): RoofFace['side'] => ({ y1: 'front', y0: 'back', x0: 'left', x1: 'right' })[w] as RoofFace['side'];
  const faces = mainSides.map((side) => {
    const f = rect(side, span / 2, main.length);
    const cut = pieces.slice(1).filter((p) => p.wing && sideOfWing(p.wing) === side);
    if (!cut.length) return f;
    // each wing covers a triangle of this face: its outer width on the eave, apex where its ridge meets the face
    const lost = cut.reduce((sum, p) => {
      const ww = Math.max(...p.profile.points.map((q) => q.x)) - Math.min(...p.profile.points.map((q) => q.x));
      return sum + (ww * (ww / 2 / cos)) / 2;
    }, 0);
    return { ...f, form: 'kehle' as const, area: f.area - lost };
  });
  pieces.slice(1).forEach((p, i) => {
    const ww = spanOf(i + 1);
    // eave from the outer gable to the valley at the main eave, ridge on into the main roof (equal pitch: + half the width)
    const depth = p.wing === 'x0' || p.wing === 'x1' ? p.rect.maxX - p.rect.minX : p.rect.maxY - p.rect.minY;
    const eave = depth - span / 2 + roof.overhang;
    const ridge = eave + ww / 2;
    const rafter = ww / 2 / cos;
    const sides: [RoofFace['side'], RoofFace['side']] = p.wing === 'x0' || p.wing === 'x1' ? ['front', 'back'] : ['left', 'right'];
    for (const side of sides) faces.push({ roofId: roof.id, roofName: roof.name, side, form: 'trapez', wing: i + 1, eave, ridge, rafter, verge: rafter, pitch, area: ((eave + ridge) / 2) * rafter });
  });
  return faces;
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
const FORM_TEXT: Record<RoofFace['form'], string> = { rechteck: 'Rechteck', trapez: 'Trapez', kehle: 'Rechteck mit Kehle' };

/** Name of a face, e.g. "Dach 1 vorne" or "Dach 1 Anbau 1 links". */
export function roofFaceName(f: RoofFace, sideName: (s: RoofFace['side']) => string, wingWord = 'Anbau'): string {
  return [f.roofName, f.wing ? `${wingWord} ${f.wing}` : '', sideName(f.side)].filter(Boolean).join(' ');
}

export function roofFacesText(faces: RoofFace[], sideName: (s: RoofFace['side']) => string): string {
  const m = (v: number) => v.toFixed(3).replace('.', ',');
  const head = ['Fläche', 'Form', 'Traufe (m)', 'First (m)', 'Sparrenlänge (m)', 'Ortgang (m)', 'Neigung (°)', 'Fläche (m²)'].join('\t');
  return [head, ...faces.map((f) => [roofFaceName(f, sideName), FORM_TEXT[f.form], m(f.eave), m(f.ridge), m(f.rafter), m(f.verge), String(Math.round(f.pitch * 10) / 10).replace('.', ','), f.area.toFixed(2).replace('.', ',')].join('\t'))].join('\n');
}
