/**
 * Machine elements: pins, retaining rings, keys, rolling bearings, plain bearings and seals.
 * Main dimensions from the standards' tables; load ratings are typical catalogue values
 * (check the maker's catalogue for the final design).
 */
import { rectPts, type PartBuilder } from './build';
import type { TbItem, TbParam } from './types';

const num = (s: string) => Number(s.replace(/[^0-9.]/g, ''));
const LEN = [4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 90, 100, 110, 120, 140, 160, 180, 200];
const lengthParam = (min: (d: number) => number, max: (d: number) => number, def: (d: number) => number, d: (s: string) => number = num): TbParam => ({
  key: 'l',
  de: 'Länge',
  en: 'Length',
  unit: 'mm',
  values: (s) => LEN.filter((l) => l >= min(d(s)) && l <= max(d(s))),
  def: (s) => {
    const ls = LEN.filter((l) => l >= min(d(s)) && l <= max(d(s)));
    return ls.find((l) => l >= def(d(s))) ?? ls[ls.length - 1];
  },
});

/** Ring between two radii from h0 to h1, with optional edge chamfer c. */
function ring(b: PartBuilder, ri: number, ro: number, h0: number, h1: number, c = 0, o: { label?: string; material?: string; separate?: boolean } = {}) {
  if (c > 0)
    b.revolve([[ri + c, h0], [ro - c, h0], [ro, h0 + c], [ro, h1 - c], [ro - c, h1], [ri + c, h1], [ri, h1 - c], [ri, h0 + c]], o);
  else b.revolve([[ri, h0], [ro, h0], [ro, h1], [ri, h1]], o);
}

/**
 * Simplified deep groove ball bearing: inner and outer ring with a running groove and a ring of balls
 * shown as a torus (separate body, so the part keeps rings + balls).
 */
function ballBearing(b: PartBuilder, d: number, D: number, B: number) {
  const t = (D - d) / 2;
  const dw = 0.3 * t; // ball diameter about 30 % … 33 % of the section
  const pm = (d + D) / 4; // pitch radius
  const c = Math.min(0.6, B * 0.05);
  const ri1 = pm - dw * 0.36; // inner ring outer radius (shoulder)
  const ro0 = pm + dw * 0.36; // outer ring inner radius (shoulder)
  ring(b, d / 2, ri1, 0, B, c, { label: 'Innenring' });
  ring(b, ro0, D / 2, 0, B, c, { label: 'Außenring', separate: false });
  b.torus(pm, dw / 2, B / 2, { label: 'Kugeln', separate: true, material: 'steel' });
}

// deep groove ball bearings ISO 15: d, D, B, C kN, C0 kN (C/C0 typical catalogue values, series 62 and 63)
export const DG: Record<string, [number, number, number, number?, number?]> = {
  '6000': [10, 26, 8], '6001': [12, 28, 8], '6002': [15, 32, 9], '6003': [17, 35, 10], '6004': [20, 42, 12], '6005': [25, 47, 12], '6006': [30, 55, 13], '6007': [35, 62, 14], '6008': [40, 68, 15], '6009': [45, 75, 16], '6010': [50, 80, 16],
  '6200': [10, 30, 9, 5.4, 2.36], '6201': [12, 32, 10, 7.28, 3.1], '6202': [15, 35, 11, 8.06, 3.75], '6203': [17, 40, 12, 9.95, 4.75], '6204': [20, 47, 14, 13.5, 6.55], '6205': [25, 52, 15, 14.8, 7.8], '6206': [30, 62, 16, 20.3, 11.2], '6207': [35, 72, 17, 27, 15.3], '6208': [40, 80, 18, 32.5, 19], '6209': [45, 85, 19, 35.1, 21.6], '6210': [50, 90, 20, 37.1, 23.2], '6211': [55, 100, 21], '6212': [60, 110, 22],
  '6300': [10, 35, 11], '6301': [12, 37, 12], '6302': [15, 42, 13], '6303': [17, 47, 14], '6304': [20, 52, 15], '6305': [25, 62, 17], '6306': [30, 72, 19], '6307': [35, 80, 21], '6308': [40, 90, 23], '6309': [45, 100, 25], '6310': [50, 110, 27],
};
// tapered roller bearings ISO 355 series 302: d, D, T
const TR: Record<string, [number, number, number]> = { '30203': [17, 40, 13.25], '30204': [20, 47, 15.25], '30205': [25, 52, 16.25], '30206': [30, 62, 17.25], '30207': [35, 72, 18.25], '30208': [40, 80, 19.75], '30209': [45, 85, 20.75], '30210': [50, 90, 21.75] };
// thrust ball bearings ISO 104 series 511: d, D, H
const TH: Record<string, [number, number, number]> = { '51100': [10, 24, 9], '51101': [12, 26, 9], '51102': [15, 28, 9], '51103': [17, 30, 9], '51104': [20, 35, 10], '51105': [25, 42, 11], '51106': [30, 47, 11], '51107': [35, 52, 12], '51108': [40, 60, 13], '51110': [50, 70, 14] };
// pillow block units UCP: shaft d, centre height H, length L, bolt spacing J, base width A (typical maker values)
const UCP: Record<string, [number, number, number, number, number]> = { UCP204: [20, 33.3, 127, 95, 38], UCP205: [25, 36.5, 140, 105, 38], UCP206: [30, 42.9, 165, 121, 48], UCP207: [35, 47.6, 167, 127, 48], UCP208: [40, 49.2, 184, 137, 54], UCP209: [45, 54, 190, 146, 54], UCP210: [50, 57.2, 206, 159, 60] };
// DIN 471 (shaft) / 472 (bore): nominal d, thickness s, groove ⌀
const R471: Record<string, [number, number, number]> = { '10': [10, 1, 9.6], '12': [12, 1, 11.5], '15': [15, 1, 14.3], '17': [17, 1, 16.2], '20': [20, 1.2, 19], '25': [25, 1.2, 23.9], '30': [30, 1.5, 28.6], '35': [35, 1.5, 33], '40': [40, 1.75, 37.5], '45': [45, 1.75, 42.5], '50': [50, 2, 47] };
const R472: Record<string, [number, number, number]> = { '20': [20, 1, 21], '25': [25, 1.2, 26.2], '30': [30, 1.2, 31.4], '35': [35, 1.5, 37], '40': [40, 1.75, 42.5], '47': [47, 1.75, 50], '52': [52, 2, 55], '62': [62, 2, 65.5], '72': [72, 2.5, 76], '80': [80, 2.5, 85] };
// DIN 6885-1 form A: shaft range → b × h, t1, t2
const KEYS: [number, number, number, number, number, number][] = [
  [6, 8, 2, 2, 1.2, 1], [8, 10, 3, 3, 1.8, 1.4], [10, 12, 4, 4, 2.5, 1.8], [12, 17, 5, 5, 3, 2.3], [17, 22, 6, 6, 3.5, 2.8], [22, 30, 8, 7, 4, 3.3], [30, 38, 10, 8, 5, 3.3], [38, 44, 12, 8, 5, 3.3], [44, 50, 14, 9, 5.5, 3.8], [50, 58, 16, 10, 6, 4.3], [58, 65, 18, 11, 7, 4.4], [65, 75, 20, 12, 7.5, 4.9], [75, 85, 22, 14, 9, 5.4],
];
const keyOf = (s: string) => KEYS.find((k) => `${k[2]}×${k[3]}` === s) ?? KEYS[5];
// ISO 3547 wrapped bushes: d, D
const WRAP: Record<string, [number, number]> = { '8': [8, 10], '10': [10, 12], '12': [12, 14], '15': [15, 17], '16': [16, 18], '20': [20, 23], '25': [25, 28], '30': [30, 34], '35': [35, 39], '40': [40, 44], '50': [50, 55] };
// ISO 4379 solid bushes form C: d, D
const SOLID: Record<string, [number, number]> = { '10': [10, 16], '12': [12, 18], '15': [15, 21], '16': [16, 22], '20': [20, 26], '25': [25, 32], '30': [30, 38], '35': [35, 45], '40': [40, 50], '50': [50, 60] };
// DIN 3760 form A: d1 × d2 × b
const RWDR = ['10×22×7', '12×22×7', '15×30×7', '17×30×7', '20×35×7', '20×40×7', '25×40×7', '25×47×7', '30×47×7', '30×52×7', '35×52×7', '40×62×8', '45×62×8', '50×72×8'];
// O-rings ISO 3601-1 (class A, inch series): cord ⌀ → inner diameters
const OR: Record<string, number[]> = {
  '1.78': [4.47, 5.28, 6.07, 7.65, 9.25, 10.82, 12.42, 14],
  '2.62': [10.77, 12.37, 14, 15.6, 17.17, 18.77, 20.35, 21.95, 23.52, 25.12, 28.3, 31.47, 34.65, 37.82, 41, 44.17, 47.35, 50.52],
  '3.53': [18.64, 21.82, 24.99, 28.17, 31.34, 34.52, 37.69, 40.87, 44.04, 47.22, 50.39, 53.57, 56.74, 59.92, 63.09, 69.44, 75.79, 82.14, 88.49, 94.84, 101.19],
  '5.33': [40.65, 46.99, 53.34, 59.69, 66.04, 72.39, 78.74, 85.09, 91.44, 97.79, 104.14, 110.49],
};
const ORS = Object.entries(OR).flatMap(([c, ids]) => ids.map((i) => `${i}×${c}`));
const PIN_D = ['2', '3', '4', '5', '6', '8', '10', '12', '16', '20'];
const SPRING_S: Record<string, number> = { '2': 0.4, '3': 0.6, '4': 0.8, '5': 1, '6': 1.2, '8': 1.5, '10': 2, '12': 2.5, '16': 3, '20': 4 };
// ISO 2341 B: d → head dk, k
const CLEVIS: Record<string, [number, number]> = { '4': [6, 1], '5': [8, 1.6], '6': [10, 2], '8': [14, 3], '10': [18, 4], '12': [20, 4], '16': [25, 4.5], '20': [30, 5] };

const bearingNote = { de: 'Vereinfachte Darstellung (Ringe und Kugelkranz). Tragzahlen sind übliche Katalogwerte, für die Auslegung den Herstellerkatalog nehmen.', en: 'Simplified (rings and ball set). Load ratings are typical catalogue values; use the maker\'s catalogue for the design.' };

export const ELEMENTS: TbItem[] = [
  {
    id: 'iso8734', cat: 'pins', std: 'ISO 8734', de: 'Zylinderstift, gehärtet', en: 'Dowel pin, hardened', sizes: PIN_D, def: '6', material: 'steel', tags: 'DIN 6325 Passstift dowel pin Zylinderstift',
    params: [lengthParam((d) => 2 * d, (d) => 10 * d, (d) => 3 * d)],
    suffix: (_s, p) => ` m6 × ${p.l}`,
    dims: (s, p) => [['d', num(s)], ['l', p.l]],
    build: (b, s, p) => {
      const d = num(s);
      const c = d * 0.1;
      b.revolve([[0, 0], [d / 2 - c, 0], [d / 2, c], [d / 2, p.l - c], [d / 2 - c, p.l], [0, p.l]]);
    },
  },
  {
    id: 'iso2338', cat: 'pins', std: 'ISO 2338', de: 'Zylinderstift, ungehärtet', en: 'Parallel pin, unhardened', sizes: PIN_D, def: '6', material: 'steel', tags: 'DIN 7 Zylinderstift parallel pin',
    params: [lengthParam((d) => 2 * d, (d) => 10 * d, (d) => 3 * d)],
    suffix: (_s, p) => ` m6 × ${p.l}`,
    dims: (s, p) => [['d', num(s)], ['l', p.l]],
    build: (b, s, p) => {
      const d = num(s);
      const c = d * 0.12;
      b.revolve([[0, 0], [d / 2 - c, 0], [d / 2, c], [d / 2, p.l - c], [d / 2 - c, p.l], [0, p.l]]);
    },
  },
  {
    id: 'iso2339', cat: 'pins', std: 'ISO 2339', de: 'Kegelstift 1:50', en: 'Taper pin 1:50', sizes: PIN_D.slice(0, 8), def: '6', material: 'steel', tags: 'DIN 1 Kegelstift taper pin',
    params: [lengthParam((d) => 3 * d, (d) => 10 * d, (d) => 5 * d)],
    dims: (s, p) => [['d', num(s)], ['l', p.l]],
    build: (b, s, p) => {
      const d = num(s);
      const d2 = d + p.l / 50;
      b.revolve([[0, 0], [d / 2, 0], [d2 / 2, p.l], [0, p.l]]);
    },
  },
  {
    id: 'iso8752', cat: 'pins', std: 'ISO 8752', de: 'Spannstift, geschlitzt, schwere Ausführung', en: 'Spring pin, slotted, heavy duty', sizes: PIN_D, def: '6', material: 'black', tags: 'DIN 1481 Spannhülse spring pin roll pin',
    params: [lengthParam((d) => 2 * d, (d) => 10 * d, (d) => 4 * d)],
    dims: (s, p) => [['d', num(s)], ['wall', SPRING_S[s]], ['l', p.l]],
    build: (b, s, p) => {
      const d = num(s);
      const t = SPRING_S[s];
      ring(b, d / 2 - t, d / 2, 0, p.l, Math.min(t * 0.4, 0.5));
      const w = Math.max(0.3, d * 0.08);
      b.prism(rectPts(d, w, d / 2, 0), p.l + 2, -1, { cut: true, label: 'Schlitz' });
    },
  },
  {
    id: 'iso2341', cat: 'pins', std: 'ISO 2341 B', de: 'Bolzen mit Kopf (für Splint)', en: 'Clevis pin with head', sizes: Object.keys(CLEVIS), def: '8', material: 'steel', tags: 'DIN 1444 Bolzen clevis pin Gelenkbolzen',
    params: [lengthParam((d) => 2 * d, (d) => 8 * d, (d) => 3 * d)],
    note: { de: 'Splintloch nicht modelliert.', en: 'Split pin hole not modelled.' },
    dims: (s, p) => [['d', num(s)], ['dk', CLEVIS[s][0]], ['k', CLEVIS[s][1]], ['l', p.l]],
    build: (b, s, p) => {
      const d = num(s);
      const [dk, k] = CLEVIS[s];
      const c = d * 0.1;
      b.revolve([[0, 0], [d / 2 - c, 0], [d / 2, c], [d / 2, p.l], [dk / 2, p.l], [dk / 2, p.l + k], [0, p.l + k]]);
    },
  },
  {
    id: 'din471', cat: 'rings', std: 'DIN 471', de: 'Sicherungsring für Wellen', en: 'Retaining ring for shafts', sizes: Object.keys(R471), def: '20', material: 'black', tags: 'Seegerring circlip external Wellensicherungsring',
    note: { de: 'Ring vereinfacht (ohne Lappen).', en: 'Ring simplified (no lugs).' },
    dims: (s) => [['shaft', R471[s][0]], ['h', R471[s][1]], ['groove', R471[s][2]]],
    build: (b, s) => {
      const [d, t, g] = R471[s];
      const w = 0.09 * d + 1.4;
      ring(b, g / 2 - 0.1, g / 2 + w, 0, t);
      b.prism(rectPts(w + 2, Math.max(1.5, d * 0.15), g / 2 + w / 2, 0), t + 1, -0.5, { cut: true, label: 'Spalt' });
    },
  },
  {
    id: 'din472', cat: 'rings', std: 'DIN 472', de: 'Sicherungsring für Bohrungen', en: 'Retaining ring for bores', sizes: Object.keys(R472), def: '47', material: 'black', tags: 'Seegerring circlip internal Bohrungssicherungsring',
    note: { de: 'Ring vereinfacht (ohne Lappen).', en: 'Ring simplified (no lugs).' },
    dims: (s) => [['bore', R472[s][0]], ['h', R472[s][1]], ['groove', R472[s][2]]],
    build: (b, s) => {
      const [d, t, g] = R472[s];
      const w = 0.07 * d + 1.5;
      ring(b, g / 2 - w, g / 2 + 0.1, 0, t);
      b.prism(rectPts(w + 2, Math.max(1.5, d * 0.12), g / 2 - w / 2, 0), t + 1, -0.5, { cut: true, label: 'Spalt' });
    },
  },
  {
    id: 'din6885', cat: 'keys', std: 'DIN 6885-1 A', de: 'Passfeder, rundstirnig', en: 'Parallel key, round ends', sizes: KEYS.map((k) => `${k[2]}×${k[3]}`), def: '8×7', material: 'steel', tags: 'Passfeder parallel key Feder Nut',
    params: [{ key: 'l', de: 'Länge', en: 'Length', unit: 'mm', values: (s) => LEN.filter((l) => l >= keyOf(s)[2] * 2 && l <= keyOf(s)[2] * 12), def: (s) => LEN.find((l) => l >= keyOf(s)[2] * 4) ?? 40 }],
    dims: (s, p) => {
      const k = keyOf(s);
      return [['shaft', `${k[0]}–${k[1]}`], ['b', k[2]], ['h', k[3]], ['l', p.l], ['t1', k[4]], ['t2', k[5]]];
    },
    build: (b, s, p) => {
      const [, , w, h] = keyOf(s);
      const r = w / 2;
      const L = Math.max(p.l, w + 0.1);
      // stadium (slot shape): two straight sides and two half circles
      b.prism([[-L / 2 + r, -r], [L / 2 - r, -r], [L / 2 - r, r], [-L / 2 + r, r]], h, 0, { bulges: [1, 0, 1, 0] });
    },
  },
  {
    id: 'iso15-60', cat: 'bearings', std: 'ISO 15 / DIN 625', de: 'Rillenkugellager Reihe 60', en: 'Deep groove ball bearing series 60', sizes: Object.keys(DG).filter((k) => k.startsWith('60')), def: '6004', material: 'steel', tags: 'Kugellager ball bearing 60',
    note: bearingNote,
    dims: (s) => [['d1', DG[s][0]], ['D', DG[s][1]], ['B', DG[s][2]]],
    build: (b, s) => ballBearing(b, DG[s][0], DG[s][1], DG[s][2]),
  },
  {
    id: 'iso15-62', cat: 'bearings', std: 'ISO 15 / DIN 625', de: 'Rillenkugellager Reihe 62', en: 'Deep groove ball bearing series 62', sizes: Object.keys(DG).filter((k) => k.startsWith('62')), def: '6204', material: 'steel', tags: 'Kugellager ball bearing 62 2RS ZZ',
    note: bearingNote,
    dims: (s) => [['d1', DG[s][0]], ['D', DG[s][1]], ['B', DG[s][2]], ...(DG[s][3] ? ([['C', DG[s][3]!], ['C0', DG[s][4]!]] as [string, number][]) : [])],
    build: (b, s) => ballBearing(b, DG[s][0], DG[s][1], DG[s][2]),
  },
  {
    id: 'iso15-63', cat: 'bearings', std: 'ISO 15 / DIN 625', de: 'Rillenkugellager Reihe 63', en: 'Deep groove ball bearing series 63', sizes: Object.keys(DG).filter((k) => k.startsWith('63')), def: '6305', material: 'steel', tags: 'Kugellager ball bearing 63',
    note: bearingNote,
    dims: (s) => [['d1', DG[s][0]], ['D', DG[s][1]], ['B', DG[s][2]]],
    build: (b, s) => ballBearing(b, DG[s][0], DG[s][1], DG[s][2]),
  },
  {
    id: 'iso355', cat: 'bearings', std: 'ISO 355 / DIN 720', de: 'Kegelrollenlager Reihe 302', en: 'Tapered roller bearing series 302', sizes: Object.keys(TR), def: '30206', material: 'steel', tags: 'Kegelrollenlager tapered roller',
    note: { de: 'Vereinfacht: Innenring mit Rollenkranz als Kegel, Außenring getrennt.', en: 'Simplified: cone with rollers as a taper, cup separate.' },
    dims: (s) => [['d1', TR[s][0]], ['D', TR[s][1]], ['T', TR[s][2]]],
    build: (b, s) => {
      const [d, D, T] = TR[s];
      const t = (D - d) / 2;
      const cupI0 = D / 2 - t * 0.28;
      const cupI1 = D / 2 - t * 0.42;
      // cone (inner ring + rollers): taper rising to the narrow side
      b.revolve([[d / 2, 0], [cupI0 - 0.4, 0], [cupI1 - 0.4, T * 0.92], [d / 2 + t * 0.35, T * 0.92], [d / 2 + t * 0.35, T], [d / 2, T]], { label: 'Innenring' });
      b.revolve([[cupI0, 0], [D / 2, 0], [D / 2, T * 0.85], [cupI1, T * 0.85]], { label: 'Außenring', separate: true });
    },
  },
  {
    id: 'iso104', cat: 'bearings', std: 'ISO 104 / DIN 711', de: 'Axial-Rillenkugellager Reihe 511', en: 'Thrust ball bearing series 511', sizes: Object.keys(TH), def: '51104', material: 'steel', tags: 'Axiallager thrust bearing',
    note: bearingNote,
    dims: (s) => [['d1', TH[s][0]], ['D', TH[s][1]], ['H', TH[s][2]]],
    build: (b, s) => {
      const [d, D, H] = TH[s];
      const wt = H * 0.28;
      const pm = (d + D) / 4;
      ring(b, d / 2, D / 2 - 0.5, 0, wt, 0.3, { label: 'Wellenscheibe' });
      ring(b, d / 2 + 0.5, D / 2, H - wt, H, 0.3, { label: 'Gehäusescheibe', separate: true });
      b.torus(pm, (H - 2 * wt) / 2 + 0.2, H / 2, { label: 'Kugeln', separate: true });
    },
  },
  {
    id: 'ucp', cat: 'bearings', std: 'ISO 3228', de: 'Stehlagereinheit UCP (Grauguss)', en: 'Pillow block unit UCP (cast iron)', sizes: Object.keys(UCP), def: 'UCP205', material: 'machineBlue', tags: 'Stehlager pillow block plummer block UC',
    note: { de: 'Gehäuse vereinfacht, Maße nach üblichen Herstellerangaben. Die Welle steht senkrecht zur Grundfläche; mit Drehen auslegen.', en: 'Housing simplified, sizes after usual maker data. The bore axis points up; turn the part to use it.' },
    dims: (s) => [['shaft', UCP[s][0]], ['H', UCP[s][1]], ['l', UCP[s][2]], ['K', UCP[s][3]]],
    build: (b, s) => {
      const [d, H, L, J, A] = UCP[s];
      const R = H * 0.9;
      // lying on its back: base plate in plan (L × A), boss as a cylinder around the shaft axis (vertical)
      b.prism(rectPts(L, A * 0.6, 0, 0), A * 0.45, 0, { label: 'Fuß' });
      b.cylinder(R, A * 0.9, 0, { label: 'Gehäuse' });
      b.cylinder(d / 2, A + 2, -1, { cut: true, label: 'Bohrung' });
      for (const x of [-J / 2, J / 2]) b.cylinder(d > 30 ? 8 : 6.5, A, -1, { cut: true, dx: x, label: 'Befestigungsloch' });
    },
  },
  {
    id: 'iso3547', cat: 'bushings', std: 'ISO 3547', de: 'Gerollte Gleitlagerbuchse (PTFE-Gleitschicht)', en: 'Wrapped plain bush (PTFE lined)', sizes: Object.keys(WRAP), def: '20', material: 'bronze', tags: 'Gleitlager Buchse DU bush plain bearing',
    params: [{ key: 'l', de: 'Länge', en: 'Length', unit: 'mm', values: (s) => [10, 12, 15, 20, 25, 30, 40, 50].filter((l) => l <= WRAP[s][0] * 1.6 && l >= WRAP[s][0] * 0.5), def: (s) => [10, 12, 15, 20, 25, 30, 40, 50].find((l) => l >= WRAP[s][0]) ?? 20 }],
    dims: (s, p) => [['d1', WRAP[s][0]], ['D', WRAP[s][1]], ['l', p.l]],
    suffix: (s, p) => ` × ${WRAP[s][1]} × ${p.l}`,
    build: (b, s, p) => ring(b, WRAP[s][0] / 2, WRAP[s][1] / 2, 0, p.l, 0.3),
  },
  {
    id: 'iso4379', cat: 'bushings', std: 'ISO 4379 C', de: 'Gleitlagerbuchse aus Bronze', en: 'Bronze plain bush', sizes: Object.keys(SOLID), def: '20', material: 'bronze', tags: 'DIN 1850 Bronzebuchse Gleitlager bush',
    params: [{ key: 'l', de: 'Länge', en: 'Length', unit: 'mm', values: (s) => [10, 12, 15, 16, 20, 25, 30, 35, 40, 50, 60].filter((l) => l <= SOLID[s][0] * 1.5 && l >= SOLID[s][0] * 0.5), def: (s) => [10, 12, 15, 16, 20, 25, 30, 35, 40, 50, 60].find((l) => l >= SOLID[s][0]) ?? 20 }],
    dims: (s, p) => [['d1', SOLID[s][0]], ['D', SOLID[s][1]], ['l', p.l]],
    build: (b, s, p) => ring(b, SOLID[s][0] / 2, SOLID[s][1] / 2, 0, p.l, 0.5),
  },
  {
    id: 'din3760', cat: 'seals', std: 'DIN 3760 A', de: 'Radial-Wellendichtring', en: 'Radial shaft seal', sizes: RWDR, def: '30×47×7', material: 'rubber', tags: 'Simmerring shaft seal RWDR oil seal',
    dims: (s) => {
      const [d1, d2, bb] = s.split('×').map(Number);
      return [['d1', d1], ['D', d2], ['B', bb]];
    },
    build: (b, s) => {
      const [d1, d2, w] = s.split('×').map(Number);
      // outer metal-cased body with the sealing lip towards the shaft
      b.revolve([[d2 / 2 - 2.2, 0], [d2 / 2, 0], [d2 / 2, w], [d1 / 2 + 2.5, w], [d1 / 2 + 2.5, w - 1.2], [d2 / 2 - 2.2, w - 1.2]], { label: 'Gehäuse' });
      b.revolve([[d1 / 2 - 0.3, 0.8], [d1 / 2 + 1.5, 0.4], [d1 / 2 + 2.6, w - 1.1], [d1 / 2 + 2.6, w - 0.6], [d1 / 2 + 0.8, w - 0.6], [d1 / 2 - 0.3, 2]], { label: 'Dichtlippe' });
    },
  },
  {
    id: 'iso3601', cat: 'seals', std: 'ISO 3601-1', de: 'O-Ring', en: 'O-ring', sizes: ORS, def: '25.12×2.62', material: 'rubber', tags: 'O-Ring Dichtring NBR FKM',
    dims: (s) => {
      const [d1, c] = s.split('×').map(Number);
      return [['d1', d1], ['cord', c]];
    },
    build: (b, s) => {
      const [d1, c] = s.split('×').map(Number);
      b.torus(d1 / 2 + c / 2, c / 2, c / 2);
    },
  },
];
