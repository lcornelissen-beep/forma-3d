/**
 * Drive elements (gears, sprockets, pulleys), pipes and flanges, profiles, pneumatics,
 * electrical cabinet parts and operating elements. Main sizes from the standards and from
 * usual catalogue values where the standard leaves the shape free.
 */
import { htdPulleyOutline, ngon, rectPts, spurGearOutline, sprocketOutline, type PartBuilder } from './build';
import { SECTIONS, sectionLabel } from '../frames';
import type { TbItem } from './types';

const LEN = [100, 200, 250, 300, 400, 500, 600, 750, 800, 1000, 1200, 1500, 2000, 2500, 3000, 6000];

function boreCut(b: PartBuilder, d: number, h: number) {
  b.cylinder(d / 2, h + 2, -1, { cut: true, label: 'Bohrung' });
}

const BORES = [6, 8, 10, 12, 14, 15, 16, 19, 20, 24, 25, 28, 30, 35, 40, 45, 50];

// ISO 606 B-series simplex: pitch p, roller ⌀ d1, tooth width b1
const CHAIN: Record<string, [number, number, number]> = { '06B': [9.525, 6.35, 5.3], '08B': [12.7, 8.51, 7.2], '10B': [15.875, 10.16, 9.1], '12B': [19.05, 12.07, 11.1], '16B': [25.4, 15.88, 16.2] };
// HTD: pitch, u (pitch line offset), groove depth, groove radius, widths
const HTD: Record<string, [number, number, number, number, number[]]> = { '3M': [3, 0.381, 1.22, 0.9, [9, 15]], '5M': [5, 0.5715, 2.06, 1.6, [15, 25]], '8M': [8, 0.686, 3.36, 2.6, [20, 30, 50]] };
// DIN 2211 / ISO 4183 narrow V-belt grooves: datum width wd, b (above datum), h (below), e (spacing), f (edge), max datum ⌀ for 34°
const VB: Record<string, [number, number, number, number, number, number]> = { SPZ: [8.5, 2, 9, 12, 8, 80], SPA: [11, 2.75, 11, 15, 10, 118], SPB: [14, 3.5, 14, 19, 12.5, 190] };
const VB_DW: Record<string, number[]> = { SPZ: [63, 71, 80, 90, 100, 112, 125, 140, 160, 180, 200, 250], SPA: [90, 100, 112, 125, 140, 160, 180, 200, 250, 315], SPB: [140, 160, 180, 200, 250, 315, 400] };
// EN 10220 steel pipes: DN → OD, wall (series 1, medium)
const PIPE: Record<string, [number, number]> = { DN15: [21.3, 2], DN20: [26.9, 2.3], DN25: [33.7, 2.6], DN32: [42.4, 2.6], DN40: [48.3, 2.6], DN50: [60.3, 2.9], DN65: [76.1, 2.9], DN80: [88.9, 3.2], DN100: [114.3, 3.6], DN125: [139.7, 4], DN150: [168.3, 4.5], DN200: [219.1, 6.3] };
// EN 1092-1 PN16: flange ⌀ D, bolt circle K, bolts n, bolt size, hole ⌀, thickness (type 01 / 05)
const FL16: Record<string, [number, number, number, string, number, number]> = {
  DN15: [95, 65, 4, 'M12', 14, 14], DN20: [105, 75, 4, 'M12', 14, 16], DN25: [115, 85, 4, 'M12', 14, 16], DN32: [140, 100, 4, 'M16', 18, 18], DN40: [150, 110, 4, 'M16', 18, 18], DN50: [165, 125, 4, 'M16', 18, 18],
  DN65: [185, 145, 8, 'M16', 18, 18], DN80: [200, 160, 8, 'M16', 18, 20], DN100: [220, 180, 8, 'M16', 18, 20], DN125: [250, 210, 8, 'M16', 18, 22], DN150: [285, 240, 8, 'M20', 22, 22], DN200: [340, 295, 12, 'M20', 22, 24],
};
// EN 10253 elbows 90°, type 3 (about 1.5 × D): bend radius
const ELBOW_R: Record<string, number> = { DN15: 28.5, DN20: 28.5, DN25: 38, DN32: 47.5, DN40: 57, DN50: 76, DN65: 95, DN80: 114.5, DN100: 152.5, DN125: 190.5, DN150: 228.5, DN200: 305 };
// aluminium system profiles (square): side a, slot opening w
const ALU: Record<string, [number, number]> = { '20×20 Nut 5': [20, 5.2], '30×30 Nut 6': [30, 6.2], '40×40 Nut 8': [40, 8.2], '45×45 Nut 10': [45, 10.2] };
// ISO 15552 cylinders: bore → square ⌀ E, base length (without stroke), rod ⌀, rod sticking out
const CYL: Record<string, [number, number, number, number]> = { '32': [45, 94, 12, 48], '40': [54, 105, 16, 54], '50': [64, 106, 20, 69], '63': [75, 121, 20, 69], '80': [93, 128, 25, 86], '100': [110, 138, 25, 91] };
const STROKES = [25, 50, 80, 100, 125, 160, 200, 250, 320, 400, 500];
// IEC 60072 flange motors (B5): frame → shaft D, E, flange ⌀ P, housing ⌀, length, power 4-pole kW
const IEC: Record<string, [number, number, number, number, number, string]> = {
  '63': [11, 23, 140, 120, 210, '0,12–0,18'], '71': [14, 30, 160, 140, 240, '0,25–0,37'], '80': [19, 40, 200, 160, 280, '0,55–0,75'], '90S': [24, 50, 200, 180, 310, '1,1'], '90L': [24, 50, 200, 180, 335, '1,5'],
  '100L': [28, 60, 250, 200, 370, '2,2–3'], '112M': [28, 60, 250, 225, 390, '4'], '132S': [38, 80, 300, 265, 440, '5,5'], '132M': [38, 80, 300, 265, 480, '7,5'], '160M': [42, 110, 350, 315, 600, '11'],
};
// terminal blocks: cross-section → width
const TERM: Record<string, number> = { '2,5': 5.2, '4': 6.2, '6': 8.2, '10': 10.2, '16': 12.2 };
const DUCT = ['25×40', '40×40', '40×60', '60×60', '60×80', '80×80', '100×80'];
// DIN 319 ball knobs: ⌀ → thread
const KNOB: Record<string, string> = { '16': 'M4', '20': 'M5', '25': 'M6', '32': 'M8', '40': 'M10', '50': 'M12' };
// levelling feet: base ⌀ → thread
const FOOT: Record<string, string> = { '40': 'M10', '50': 'M12', '60': 'M12', '80': 'M16', '100': 'M20' };

export const DRIVES: TbItem[] = [
  {
    id: 'spur', cat: 'gears', std: 'DIN 867 / DIN 3960', de: 'Stirnrad, gerade verzahnt (Evolvente, 20°)', en: 'Spur gear (involute, 20°)', sizes: ['m0.5', 'm1', 'm1.5', 'm2', 'm2.5', 'm3', 'm4', 'm5', 'm6'], def: 'm2', material: 'steel', tags: 'Zahnrad gear Ritzel pinion Modul',
    params: [
      { key: 'z', de: 'Zähne', en: 'Teeth', values: () => [12, 14, 15, 16, 17, 18, 20, 22, 24, 25, 28, 30, 32, 35, 36, 40, 45, 48, 50, 56, 60, 64, 70, 72, 80, 90, 100], def: () => 30 },
      { key: 'b', de: 'Zahnbreite', en: 'Face width', unit: 'mm', values: (s) => { const m = Number(s.slice(1)); return [6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60].filter((x) => x >= 4 * m && x <= 15 * m); }, def: (s) => { const m = Number(s.slice(1)); return [6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60].find((x) => x >= 10 * m) ?? 20; } },
      { key: 'bore', de: 'Bohrung', en: 'Bore', unit: 'mm', values: (s) => BORES.filter((x) => x <= Number(s.slice(1)) * 30), def: (s) => BORES.find((x) => x >= Number(s.slice(1)) * 6) ?? 10 },
    ],
    suffix: (_s, p) => ` z${p.z} b${p.b}`,
    note: { de: 'Achsabstand zweier Räder a = m·(z1 + z2)/2. Bohrung größer als der Fußkreis wird weggelassen.', en: 'Centre distance a = m·(z1 + z2)/2. A bore larger than the root circle is left out.' },
    dims: (s, p) => { const m = Number(s.slice(1)); return [['mod', m], ['z', p.z], ['dp', m * p.z], ['da', m * (p.z + 2)], ['b', p.b]]; },
    build: (b, s, p) => {
      const m = Number(s.slice(1));
      b.prism(spurGearOutline(m, p.z), p.b, 0);
      if (p.bore < m * (p.z - 2.5) * 0.8) boreCut(b, p.bore, p.b);
    },
  },
  {
    id: 'sprocket', cat: 'gears', std: 'ISO 606 / DIN 8187', de: 'Kettenrad für Rollenkette (Einfach)', en: 'Sprocket for roller chain (simplex)', sizes: Object.keys(CHAIN), def: '08B', material: 'steel', tags: 'Kettenrad sprocket Kette chain',
    params: [
      { key: 'z', de: 'Zähne', en: 'Teeth', values: () => [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 23, 25, 27, 30, 38, 45, 57], def: () => 17 },
      { key: 'bore', de: 'Bohrung', en: 'Bore', unit: 'mm', values: () => BORES, def: () => 20 },
    ],
    suffix: (_s, p) => ` z${p.z}`,
    dims: (s, p) => { const [pp, d1, b1] = CHAIN[s]; return [['p', pp], ['z', p.z], ['dp', Math.round((pp / Math.sin(Math.PI / p.z)) * 100) / 100], ['b', b1], ['d', d1]]; },
    note: { de: 'Zahnform vereinfacht. Teilkreis d = p / sin(180°/z).', en: 'Tooth form simplified. Pitch circle d = p / sin(180°/z).' },
    build: (b, s, p) => {
      const [pp, d1, b1] = CHAIN[s];
      b.prism(sprocketOutline(pp, d1, p.z), b1, 0);
      const df = pp / Math.sin(Math.PI / p.z) - d1;
      if (p.bore < df * 0.75) boreCut(b, p.bore, b1);
    },
  },
  {
    id: 'htd', cat: 'gears', std: 'ISO 13050 (HTD)', de: 'Zahnriemenscheibe HTD', en: 'Timing belt pulley HTD', sizes: Object.keys(HTD), def: '5M', material: 'aluminium', tags: 'Zahnriemen timing pulley Riemenscheibe',
    params: [
      { key: 'z', de: 'Zähne', en: 'Teeth', values: () => [14, 15, 16, 18, 20, 22, 24, 25, 28, 30, 32, 36, 40, 44, 48, 56, 60, 72], def: () => 24 },
      { key: 'b', de: 'Riemenbreite', en: 'Belt width', unit: 'mm', values: (s) => HTD[s][4], def: (s) => HTD[s][4][0] },
    ],
    suffix: (_s, p) => ` z${p.z} für ${p.b} mm`,
    dims: (s, p) => { const [pp, u] = HTD[s]; return [['p', pp], ['z', p.z], ['dp', Math.round(((p.z * pp) / Math.PI) * 100) / 100], ['da', Math.round(((p.z * pp) / Math.PI - 2 * u) * 100) / 100], ['b', p.b]]; },
    build: (b, s, p) => {
      const [pp, u, hg, rg] = HTD[s];
      const w = p.b + 2;
      const ro = (p.z * pp) / Math.PI / 2 - u;
      b.revolve([[0, 0], [ro + pp * 0.5, 0], [ro + pp * 0.5, 1.5], [0, 1.5]], { label: 'Bordscheibe' });
      b.prism(htdPulleyOutline(p.z, pp, u, hg, rg), w, 1.5, { label: 'Zahnkranz' });
      b.revolve([[0, w + 1.5], [ro + pp * 0.5, w + 1.5], [ro + pp * 0.5, w + 3], [0, w + 3]], { label: 'Bordscheibe' });
      const bore = Math.min(ro * 0.6, Math.max(5, Math.round(ro * 0.35)));
      boreCut(b, bore * 2, w + 3);
    },
  },
  {
    id: 'vbelt', cat: 'gears', std: 'DIN 2211 / ISO 4183', de: 'Keilriemenscheibe (Schmalkeilriemen)', en: 'V-belt pulley (narrow section)', sizes: Object.keys(VB), def: 'SPA', material: 'ral7035', tags: 'Keilriemen V-belt pulley SPZ SPA SPB',
    params: [
      { key: 'dw', de: 'Wirkdurchmesser', en: 'Datum diameter', unit: 'mm', values: (s) => VB_DW[s], def: (s) => VB_DW[s][3] },
      { key: 'n', de: 'Rillen', en: 'Grooves', values: () => [1, 2, 3, 4, 5], def: () => 2 },
      { key: 'bore', de: 'Bohrung', en: 'Bore', unit: 'mm', values: () => BORES, def: () => 25 },
    ],
    suffix: (_s, p) => ` ${p.dw}-${p.n}`,
    dims: (s, p) => { const [, bb, , e, f] = VB[s]; return [['dw', p.dw], ['n', p.n], ['da', p.dw + 2 * bb], ['B', (p.n - 1) * e + 2 * f]]; },
    build: (b, s, p) => {
      const [wd, bb, h, e, f, small] = VB[s];
      const ang = ((p.dw <= small ? 34 : 38) / 2) * (Math.PI / 180);
      const ra = p.dw / 2 + bb;
      const rbot = ra - bb - h;
      const B = (p.n - 1) * e + 2 * f;
      const wtop = wd + 2 * bb * Math.tan(ang);
      const wbot = Math.max(1, wd - 2 * h * Math.tan(ang));
      const ri = Math.min(p.bore / 2, rbot * 0.7);
      const pts: [number, number][] = [[ri, 0], [ra, 0]];
      for (let i = 0; i < p.n; i++) {
        const hc = f + i * e;
        pts.push([ra, hc - wtop / 2], [rbot, hc - wbot / 2], [rbot, hc + wbot / 2], [ra, hc + wtop / 2]);
      }
      pts.push([ra, B], [ri, B]);
      b.revolve(pts);
    },
  },
  {
    id: 'pipe', cat: 'pipes', std: 'EN 10220', de: 'Stahlrohr, nahtlos/geschweißt', en: 'Steel pipe', sizes: Object.keys(PIPE), def: 'DN50', material: 'steel', tags: 'Rohr pipe tube Rohrleitung',
    params: [{ key: 'l', de: 'Länge', en: 'Length', unit: 'mm', values: () => LEN, def: () => 1000 }],
    suffix: (s, p) => ` ${PIPE[s][0]} × ${PIPE[s][1]} × ${p.l}`,
    dims: (s, p) => [['OD', PIPE[s][0]], ['wall', PIPE[s][1]], ['l', p.l]],
    build: (b, s, p) => { const [od, t] = PIPE[s]; b.revolve([[od / 2 - t, 0], [od / 2, 0], [od / 2, p.l], [od / 2 - t, p.l]]); },
  },
  {
    id: 'flange01', cat: 'pipes', std: 'EN 1092-1 Typ 01 PN16', de: 'Glatter Flansch zum Schweißen', en: 'Plate flange for welding', sizes: Object.keys(FL16), def: 'DN50', material: 'steel', tags: 'Flansch flange Vorschweißflansch PN16',
    dims: (s) => { const [D, K, n, bolt, , t] = FL16[s]; return [['D', D], ['K', K], ['holes', `${n} × ${bolt}`], ['h', t]]; },
    build: (b, s) => {
      const [D, K, n, , hole, t] = FL16[s];
      b.revolve([[PIPE[s][0] / 2 + 0.5, 0], [D / 2, 0], [D / 2, t], [PIPE[s][0] / 2 + 0.5, t]]);
      for (const [x, y] of ngon(n, K / 2, Math.PI / n)) b.cylinder(hole / 2, t + 2, -1, { cut: true, dx: x, dy: y, label: 'Loch' });
    },
  },
  {
    id: 'flange05', cat: 'pipes', std: 'EN 1092-1 Typ 05 PN16', de: 'Blindflansch', en: 'Blind flange', sizes: Object.keys(FL16), def: 'DN50', material: 'steel', tags: 'Blindflansch blind flange Deckel',
    dims: (s) => { const [D, K, n, bolt, , t] = FL16[s]; return [['D', D], ['K', K], ['holes', `${n} × ${bolt}`], ['h', t]]; },
    build: (b, s) => {
      const [D, K, n, , hole, t] = FL16[s];
      b.cylinder(D / 2, t, 0);
      for (const [x, y] of ngon(n, K / 2, Math.PI / n)) b.cylinder(hole / 2, t + 2, -1, { cut: true, dx: x, dy: y, label: 'Loch' });
    },
  },
  {
    id: 'elbow90', cat: 'pipes', std: 'EN 10253-2 Typ 3', de: 'Rohrbogen 90°', en: 'Pipe elbow 90°', sizes: Object.keys(ELBOW_R), def: 'DN50', material: 'steel', tags: 'Bogen elbow Rohrbogen',
    dims: (s) => [['OD', PIPE[s][0]], ['wall', PIPE[s][1]], ['R', ELBOW_R[s]]],
    note: { de: 'Der Bogen liegt waagerecht (Achse senkrecht durch den Biegemittelpunkt).', en: 'The elbow lies flat (axis vertical through the bend centre).' },
    build: (b, s) => {
      const [od, t] = PIPE[s];
      const R = ELBOW_R[s];
      b.torus(R, od / 2, od / 2, { angle: 90 });
      b.torus(R, od / 2 - t, od / 2, { angle: 90, cut: true, label: 'Innen' });
    },
  },
  {
    id: 'steelbar', cat: 'profiles', std: 'EN 10219 / 10056 / 10058 / 10365', de: 'Stahlprofil (Stab)', en: 'Steel section (bar)', sizes: SECTIONS.map((x) => x.id), def: 'shs-40x40x3', material: 'steel', tags: 'Profil IPE UPE Rohr Winkel Flachstahl section beam',
    params: [{ key: 'l', de: 'Länge', en: 'Length', unit: 'mm', values: () => LEN, def: () => 1000 }],
    suffix: (_s, p) => ` × ${p.l}`,
    dims: (s, p) => [['a', sectionLabel(SECTIONS.find((x) => x.id === s)!, 'de')], ['l', p.l]],
    build: (b, s, p) => { b.frameBar(s, p.l, 0); },
  },
  {
    id: 'alu', cat: 'profiles', std: 'Systemprofil', de: 'Aluminium-Systemprofil (Nutprofil)', en: 'Aluminium T-slot profile', sizes: Object.keys(ALU), def: '40×40 Nut 8', material: 'aluminium', tags: 'Item Bosch Rexroth Nutprofil T-slot extrusion',
    params: [{ key: 'l', de: 'Länge', en: 'Length', unit: 'mm', values: () => LEN, def: () => 500 }],
    suffix: (_s, p) => ` × ${p.l}`,
    note: { de: 'Querschnitt vereinfacht (vier Nuten, Kernbohrung).', en: 'Cross-section simplified (four slots, core hole).' },
    dims: (s, p) => [['a', ALU[s][0]], ['slot', ALU[s][1]], ['l', p.l]],
    build: (b, s, p) => {
      const [a, w] = ALU[s];
      const h = a / 2;
      const lip = a * 0.07;
      const depth = a * 0.3;
      const wu = w * 1.9;
      // one side of the outline with a T-slot, turned four times
      const side: [number, number][] = [
        [h - a * 0.04, -h],
        [w / 2, -h], [w / 2, -h + lip], [wu / 2, -h + lip], [wu / 2 * 0.6, -h + depth], [-wu / 2 * 0.6, -h + depth], [-wu / 2, -h + lip], [-w / 2, -h + lip], [-w / 2, -h],
        [-h + a * 0.04, -h],
      ];
      const pts: [number, number][] = [];
      for (let k = 0; k < 4; k++) {
        // the bottom side runs right to left, so the next side is the bottom one turned clockwise
        const c = Math.cos((-Math.PI / 2) * k);
        const sn = Math.sin((-Math.PI / 2) * k);
        for (const [x, y] of side) pts.push([x * c - y * sn, x * sn + y * c]);
      }
      b.prism(pts.reverse(), p.l, 0);
      b.cylinder(a * 0.085, p.l + 2, -1, { cut: true, label: 'Kernbohrung' });
    },
  },
  {
    id: 'iso15552', cat: 'pneumatics', std: 'ISO 15552', de: 'Pneumatikzylinder, doppeltwirkend', en: 'Pneumatic cylinder, double acting', sizes: Object.keys(CYL), def: '50', material: 'aluminium', tags: 'Zylinder cylinder Pneumatik DNC',
    params: [{ key: 'stroke', de: 'Hub', en: 'Stroke', unit: 'mm', values: () => STROKES, def: () => 100 }],
    suffix: (_s, p) => ` × ${p.stroke}`,
    note: { de: 'Außenmaße nach üblichen Herstellerangaben; Kolbenstange eingefahren.', en: 'Outer sizes after usual maker data; rod retracted.' },
    dims: (s, p) => [['d', Number(s)], ['stroke', p.stroke], ['rod', CYL[s][2]], ['F6', Math.round((Math.PI / 4) * Number(s) ** 2 * 0.6)]],
    build: (b, s, p) => {
      const [E, L0, rod, out] = CYL[s];
      const L = L0 + p.stroke;
      const c = E * 0.12;
      b.prism([[-E / 2 + c, -E / 2], [E / 2 - c, -E / 2], [E / 2, -E / 2 + c], [E / 2, E / 2 - c], [E / 2 - c, E / 2], [-E / 2 + c, E / 2], [-E / 2, E / 2 - c], [-E / 2, -E / 2 + c]], L, 0, { label: 'Rohr' });
      b.cylinder(rod / 2, out, L, { label: 'Kolbenstange', material: 'steel' });
    },
  },
  {
    id: 'ts35', cat: 'electrical', std: 'EN 60715', de: 'Hutschiene TS 35 × 7,5', en: 'Top-hat rail TS 35 × 7.5', sizes: ['35×7,5', '35×15'], def: '35×7,5', material: 'steel', tags: 'DIN-Schiene DIN rail Tragschiene Schaltschrank',
    params: [{ key: 'l', de: 'Länge', en: 'Length', unit: 'mm', values: () => [100, 200, 300, 400, 500, 600, 800, 1000, 2000], def: () => 500 }],
    suffix: (_s, p) => ` × ${p.l}`,
    note: { de: 'Steht senkrecht; mit Drehen in den Schaltschrank legen.', en: 'Stands upright; turn it into the cabinet.' },
    dims: (s, p) => [['b', 35], ['H', s === '35×15' ? 15 : 7.5], ['l', p.l]],
    build: (b, s, p) => {
      const H = s === '35×15' ? 15 : 7.5;
      const t = s === '35×15' ? 1.5 : 1;
      // hat profile in plan (x across, y = height), extruded along the rail length
      const pts: [number, number][] = [[-17.5, 0], [-12.5, 0], [-12.5, H - t], [12.5, H - t], [12.5, 0], [17.5, 0], [17.5, t], [12.5 + t, t], [12.5 + t, H], [-12.5 - t, H], [-12.5 - t, t], [-17.5, t]];
      b.prism(pts, p.l, 0);
    },
  },
  {
    id: 'duct', cat: 'electrical', std: 'DIN 43659', de: 'Verdrahtungskanal (geschlitzt)', en: 'Slotted wiring duct', sizes: DUCT, def: '60×60', material: 'ral7035', tags: 'Kabelkanal wiring duct Schaltschrank',
    params: [{ key: 'l', de: 'Länge', en: 'Length', unit: 'mm', values: () => [200, 300, 500, 1000, 2000], def: () => 500 }],
    suffix: (_s, p) => ` × ${p.l}`,
    dims: (s, p) => { const [w, h] = s.split('×').map(Number); return [['b', w], ['H', h], ['l', p.l]]; },
    build: (b, s, p) => {
      const [w, h] = s.split('×').map(Number);
      const t = 2;
      b.prism([[-w / 2, 0], [w / 2, 0], [w / 2, h], [w / 2 - t, h], [w / 2 - t, t], [-w / 2 + t, t], [-w / 2 + t, h], [-w / 2, h]], p.l, 0, { label: 'Unterteil' });
      b.prism(rectPts(w, t, 0, h + t / 2), p.l, 0, { label: 'Deckel', separate: true });
    },
  },
  {
    id: 'din43880', cat: 'electrical', std: 'DIN 43880', de: 'Reiheneinbaugerät (Leitungsschutz, Schütz …)', en: 'Modular DIN-rail device (breaker, contactor …)', sizes: ['1 TE', '2 TE', '3 TE', '4 TE', '6 TE'], def: '1 TE', material: 'ral7035', tags: 'Leitungsschutzschalter LS breaker MCB FI RCD TE Teilungseinheit',
    dims: (s) => [['TE', Number(s.split(' ')[0])], ['b', Number(s.split(' ')[0]) * 17.5], ['H', 90]],
    note: { de: '1 TE = 17,5 mm. Profil 45/90 mm nach DIN 43880, Bautiefe 70 mm.', en: '1 module = 17.5 mm. 45/90 mm profile after DIN 43880, depth 70 mm.' },
    build: (b, s) => {
      const w = Number(s.split(' ')[0]) * 17.5;
      // side profile in plan (x = depth from the rail, y = height), extruded by the width
      b.prism([[0, -45], [44, -45], [44, -22.5], [70, -22.5], [70, 22.5], [44, 22.5], [44, 45], [0, 45]], w - 0.5, 0);
    },
  },
  {
    id: 'terminal', cat: 'electrical', std: 'IEC 60947-7-1', de: 'Reihenklemme (Durchgangsklemme)', en: 'Feed-through terminal block', sizes: Object.keys(TERM), def: '2,5', material: 'ral7035', tags: 'Klemme terminal Reihenklemme Klemmleiste',
    suffix: (_s) => ' mm²',
    dims: (s) => [['mm2', s], ['b', TERM[s]]],
    build: (b, s) => {
      const w = TERM[s];
      b.prism([[0, -24], [30, -24], [42, -12], [42, 12], [30, 24], [0, 24]], w, 0);
    },
  },
  {
    id: 'iec-motor', cat: 'electrical', std: 'IEC 60072-1 (B5)', de: 'Drehstrommotor mit Flansch', en: 'Three-phase flange motor', sizes: Object.keys(IEC), def: '90L', material: 'machineBlue', tags: 'Motor Elektromotor IE3 Asynchronmotor motor',
    note: { de: 'Steht auf dem Flansch, Welle nach unten (Bauform V1). Leistung 4-polig IE3 als Richtwert.', en: 'Stands on the flange, shaft down (V1). Power 4-pole IE3 as a guide.' },
    dims: (s) => { const [D, E, P, , , kw] = IEC[s]; return [['d', D], ['E', E], ['D', P], ['P', kw]]; },
    build: (b, s) => {
      const [D, E, P, hd, L] = IEC[s];
      b.cylinder(D / 2, E, 0, { label: 'Welle', material: 'steel' });
      b.cylinder(P / 2, P * 0.06 + 6, E, { label: 'Flansch' });
      const z = E + P * 0.06 + 6;
      b.cylinder(hd / 2, L * 0.72, z, { label: 'Gehäuse' });
      b.cylinder(hd * 0.47, L * 0.25, z + L * 0.72, { label: 'Lüfterhaube', material: 'black' });
      b.prism(rectPts(hd * 0.45, hd * 0.45, 0, -hd * 0.42), hd * 0.25, z + L * 0.25, { label: 'Klemmenkasten' });
    },
  },
  {
    id: 'din319', cat: 'handles', std: 'DIN 319', de: 'Kugelknopf', en: 'Ball knob', sizes: Object.keys(KNOB), def: '32', material: 'black', tags: 'Kugelknopf knob Griff',
    dims: (s) => [['d', Number(s)], ['thread', KNOB[s]]],
    build: (b, s) => {
      const d = Number(s);
      const R = d / 2;
      const rn = d * 0.3;
      const hc = d * 0.1 + Math.sqrt(R * R - rn * rn);
      const a0 = Math.asin((d * 0.1 - hc) / R);
      const pts: [number, number][] = [[0, 0], [rn, 0]];
      for (let i = 0; i <= 10; i++) {
        const a = a0 + ((Math.PI / 2 - a0) * i) / 10;
        pts.push([Math.max(0, R * Math.cos(a)), hc + R * Math.sin(a)]);
      }
      pts[pts.length - 1][0] = 0;
      b.revolve(pts);
    },
  },
  {
    id: 'foot', cat: 'handles', std: 'Maschinenfuß', de: 'Stellfuß (Maschinenfuß, Gelenk)', en: 'Levelling foot', sizes: Object.keys(FOOT), def: '60', material: 'steel', tags: 'Stellfuß levelling foot Maschinenfuß Nivellierfuß',
    params: [{ key: 'l', de: 'Gewindelänge', en: 'Thread length', unit: 'mm', values: () => [50, 75, 100, 125, 150], def: () => 75 }],
    suffix: (s, p) => ` ${FOOT[s]} × ${p.l}`,
    dims: (s, p) => [['D', Number(s)], ['thread', FOOT[s]], ['l', p.l]],
    build: (b, s, p) => {
      const D = Number(s);
      const d = Number(FOOT[s].slice(1));
      b.revolve([[0, 0], [D / 2, 0], [D / 2, 4], [D * 0.3, D * 0.2], [0, D * 0.2]], { label: 'Teller' });
      b.revolve([[0, 3], [D / 2 - 1, 3], [D / 2 - 1, 0], [0, 0]].map(([r, h]) => [r, h - 3] as [number, number]), { label: 'Gummi', material: 'rubber', separate: true });
      b.cylinder(d / 2, p.l, D * 0.2, { label: 'Gewinde' });
      b.prism(ngon(6, (d * 1.6) / Math.sqrt(3)), d * 0.6, D * 0.2 + 2, { label: 'Sechskant' });
    },
  },
];
