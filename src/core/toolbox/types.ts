import type { PartBuilder } from './build';

export type TbCat =
  | 'screws'
  | 'nuts'
  | 'washers'
  | 'pins'
  | 'rings'
  | 'keys'
  | 'bearings'
  | 'bushings'
  | 'seals'
  | 'gears'
  | 'pipes'
  | 'profiles'
  | 'pneumatics'
  | 'electrical'
  | 'handles';

export const TB_CATS: TbCat[] = ['screws', 'nuts', 'washers', 'pins', 'rings', 'keys', 'bearings', 'bushings', 'seals', 'gears', 'pipes', 'profiles', 'pneumatics', 'electrical', 'handles'];

/** A choice next to the size: length, number of teeth, width … (values in mm or pieces). */
export interface TbParam {
  key: string;
  de: string;
  en: string;
  unit?: string;
  values: (size: string) => number[];
  def: (size: string) => number;
}

export type Dims = [label: string, value: number | string][];

export interface TbItem {
  id: string;
  cat: TbCat;
  /** standard, e.g. "ISO 4762" */
  std: string;
  de: string;
  en: string;
  sizes: string[];
  def: string;
  params?: TbParam[];
  material: string;
  /** main dimensions (mm) with keys from DIM_LABELS */
  dims(size: string, p: Record<string, number>): Dims;
  build(b: PartBuilder, size: string, p: Record<string, number>): void;
  /** text after the size in the name, e.g. " × 30" (default: the length l) */
  suffix?(size: string, p: Record<string, number>): string;
  /** extra search words */
  tags?: string;
  /** shown under the dimensions (simplifications, ratings) */
  note?: { de: string; en: string };
}

/** Labels of the dimension keys (German, English). */
export const DIM_LABELS: Record<string, [string, string]> = {
  d: ['Nenn-⌀', 'nominal ⌀'],
  d1: ['Innen-⌀', 'inner ⌀'],
  d2: ['Außen-⌀', 'outer ⌀'],
  D: ['Außen-⌀', 'outer ⌀'],
  B: ['Breite', 'width'],
  T: ['Breite', 'width'],
  H: ['Höhe', 'height'],
  s: ['Schlüsselweite', 'across flats'],
  k: ['Kopfhöhe', 'head height'],
  dk: ['Kopf-⌀', 'head ⌀'],
  m: ['Höhe', 'height'],
  h: ['Dicke', 'thickness'],
  sk: ['Innensechskant SW', 'hex socket'],
  l: ['Länge', 'length'],
  b: ['Breite', 'width'],
  t1: ['Wellennut tief', 'shaft groove depth'],
  t2: ['Nabennut tief', 'hub groove depth'],
  shaft: ['für Welle', 'for shaft'],
  bore: ['für Bohrung', 'for bore'],
  groove: ['Nut-⌀', 'groove ⌀'],
  C: ['dyn. Tragzahl C kN', 'dyn. load rating C kN'],
  C0: ['stat. Tragzahl C0 kN', 'stat. load rating C0 kN'],
  mod: ['Modul', 'module'],
  z: ['Zähne', 'teeth'],
  dp: ['Teilkreis-⌀', 'pitch ⌀'],
  da: ['Kopfkreis-⌀', 'tip ⌀'],
  p: ['Teilung', 'pitch'],
  dw: ['Wirk-⌀', 'datum ⌀'],
  n: ['Anzahl', 'count'],
  OD: ['Außen-⌀', 'outside ⌀'],
  wall: ['Wand', 'wall'],
  K: ['Lochkreis-⌀', 'bolt circle ⌀'],
  holes: ['Schrauben', 'bolts'],
  R: ['Biegeradius', 'bend radius'],
  a: ['Kante', 'side'],
  slot: ['Nut', 'slot'],
  stroke: ['Hub', 'stroke'],
  rod: ['Kolbenstange ⌀', 'piston rod ⌀'],
  F6: ['Kraft bei 6 bar N', 'force at 6 bar N'],
  TE: ['Teilungseinheiten', 'module units'],
  P: ['Leistung 4-polig kW', 'power 4-pole kW'],
  E: ['Wellenlänge', 'shaft length'],
  WLL: ['Tragfähigkeit kg', 'working load kg'],
  cord: ['Schnur-⌀', 'cord ⌀'],
  thread: ['Gewinde', 'thread'],
  mm2: ['Querschnitt mm²', 'cross-section mm²'],
};
