/**
 * Material library (physically based parameters). Colors are linear-ish sRGB hex values chosen to read
 * well in the viewport; `pattern` adds a procedural texture (bricks, wood grain, tiles).
 */
export interface MaterialDef {
  id: string;
  color: number;
  roughness: number;
  metalness: number;
  /** < 1 = transparent (glass) */
  opacity?: number;
  pattern?: 'brick' | 'wood' | 'tiles' | 'concrete';
  /** pattern repeat size in meters */
  scale?: number;
  /** density in kg/m³ (bill of materials) */
  density?: number;
  /** engineering materials: standard designation with material number (EN 10027), shown in parts lists */
  grade?: string;
  /** library group (picker, manufacturing rules, which finishes fit) */
  group?: MaterialGroup;
  /** typical mechanical values: Young's modulus, Poisson's ratio, yield (Re / Rp0.2) and tensile strength, Pa */
  E?: number;
  nu?: number;
  yield?: number;
  rm?: number;
}

export type MaterialGroup = 'structural' | 'qt' | 'case' | 'tool' | 'sheet' | 'stainless' | 'cast' | 'aluminium' | 'copper' | 'titanium' | 'zinc' | 'plastic' | 'elastomer' | 'wood' | 'building' | 'paint' | 'other';

/** Groups in picker order; metals take metal finishes (ground, blasted, galvanised, anodised …). */
export const MATERIAL_GROUPS: MaterialGroup[] = ['structural', 'qt', 'case', 'tool', 'sheet', 'stainless', 'cast', 'aluminium', 'copper', 'titanium', 'zinc', 'plastic', 'elastomer', 'wood', 'building', 'paint', 'other'];
const METALS: MaterialGroup[] = ['structural', 'qt', 'case', 'tool', 'sheet', 'stainless', 'cast', 'aluminium', 'copper', 'titanium', 'zinc'];

const MPa = 1e6;
const GPa = 1e9;
/** Steel grade: E 210 GPa, ν 0.3, 7850 kg/m³ unless given. */
const st = (id: string, grade: string, group: MaterialGroup, re: number, rm: number, o: Partial<MaterialDef> = {}): MaterialDef => ({ id, grade, group, color: 0xb4b8be, roughness: 0.38, metalness: 1, density: 7850, E: 210 * GPa, nu: 0.3, yield: re * MPa, rm: rm * MPa, ...o });
const al = (id: string, grade: string, re: number, rm: number, o: Partial<MaterialDef> = {}): MaterialDef => ({ id, grade, group: 'aluminium', color: 0xd5d8dc, roughness: 0.3, metalness: 1, density: 2700, E: 70 * GPa, nu: 0.33, yield: re * MPa, rm: rm * MPa, ...o });
const pl = (id: string, grade: string, color: number, density: number, e: number, re: number, o: Partial<MaterialDef> = {}): MaterialDef => ({ id, grade, group: 'plastic', color, roughness: 0.45, metalness: 0, density, E: e * GPa, nu: 0.38, yield: re * MPa, rm: re * MPa, ...o });

/**
 * Engineering materials with typical values (datasheet minimums for common product forms, first checks only):
 * steels after EN 10025 / 10083 / 10084 / 10277 / ISO 4957 / EN 10130 / 10346, stainless EN 10088, cast iron
 * EN 1561 / 1563, aluminium EN 573 / 485 / 755 / 1706, copper alloys EN 12163–12167, titanium, zinc EN 12844,
 * plastics from maker datasheets (conditioned values for polyamides).
 */
export const ENGINEERING: MaterialDef[] = [
  st('s235', 'S235JR · 1.0038', 'structural', 235, 360),
  st('s355', 'S355J2 · 1.0577', 'structural', 355, 470),
  st('s690', 'S690QL · 1.8928', 'structural', 690, 770),
  st('c45', 'C45E · 1.1191', 'qt', 340, 620),
  st('42crmo4', '42CrMo4+QT · 1.7225', 'qt', 650, 900),
  st('34crnimo6', '34CrNiMo6+QT · 1.6582', 'qt', 800, 1000),
  st('11smnpb30', '11SMnPb30+C · 1.0718', 'qt', 375, 500),
  st('16mncr5', '16MnCr5 · 1.7131', 'case', 590, 880),
  st('20mncr5', '20MnCr5 · 1.7147', 'case', 685, 980),
  st('100cr6', '100Cr6 · 1.3505', 'case', 1650, 2000, { roughness: 0.25 }),
  st('1.2312', '40CrMnMoS8-6 · 1.2312', 'tool', 850, 1000),
  st('1.2379', 'X153CrMoV12 · 1.2379', 'tool', 1800, 2100, { roughness: 0.28 }),
  st('1.2842', '90MnCrV8 · 1.2842', 'tool', 1600, 1900, { roughness: 0.28 }),
  st('dc01', 'DC01 · 1.0330', 'sheet', 210, 300),
  st('dx51d', 'DX51D+Z275 · 1.0226', 'sheet', 220, 320, { color: 0xb2b8bb, roughness: 0.5, metalness: 0.85 }),
  st('1.4301', 'X5CrNi18-10 · 1.4301', 'stainless', 210, 520, { color: 0xc7cace, roughness: 0.22, density: 7900, E: 200 * GPa }),
  st('1.4307', 'X2CrNi18-9 · 1.4307', 'stainless', 200, 500, { color: 0xc7cace, roughness: 0.22, density: 7900, E: 200 * GPa }),
  st('1.4404', 'X2CrNiMo17-12-2 · 1.4404', 'stainless', 220, 520, { color: 0xc5c9cd, roughness: 0.22, density: 8000, E: 200 * GPa }),
  st('1.4305', 'X8CrNiS18-9 · 1.4305', 'stainless', 190, 500, { color: 0xc5c9cd, roughness: 0.24, density: 7900, E: 200 * GPa }),
  st('1.4057', 'X17CrNi16-2 · 1.4057', 'stainless', 600, 800, { color: 0xc0c4c8, roughness: 0.25, density: 7700, E: 215 * GPa }),
  st('1.4571', 'X6CrNiMoTi17-12-2 · 1.4571', 'stainless', 220, 520, { color: 0xc5c9cd, roughness: 0.22, density: 8000, E: 200 * GPa }),
  st('gjl250', 'EN-GJL-250 · 5.1301', 'cast', 165, 250, { color: 0x6f7378, roughness: 0.7, metalness: 0.7, density: 7200, E: 110 * GPa, nu: 0.26 }),
  st('gjs400', 'EN-GJS-400-15 · 5.3106', 'cast', 250, 400, { color: 0x73777c, roughness: 0.68, metalness: 0.7, density: 7100, E: 169 * GPa, nu: 0.275 }),
  st('gjs600', 'EN-GJS-600-3 · 5.3201', 'cast', 370, 600, { color: 0x73777c, roughness: 0.68, metalness: 0.7, density: 7200, E: 174 * GPa, nu: 0.275 }),
  st('gs-c25', 'GE240 · 1.0446', 'cast', 240, 450, { color: 0x7a7e83, roughness: 0.65, metalness: 0.75 }),
  al('6060', 'EN AW-6060 T66', 150, 195),
  al('6082', 'EN AW-6082 T6', 260, 310),
  al('5083', 'EN AW-5083 H111', 125, 275, { density: 2660, E: 71 * GPa }),
  al('5754', 'EN AW-5754 H22', 130, 220, { density: 2670 }),
  al('7075', 'EN AW-7075 T651', 460, 540, { density: 2810, E: 72 * GPa }),
  al('2007', 'EN AW-2007 T4', 220, 340, { density: 2850, E: 72 * GPa }),
  al('ac46000', 'EN AC-46000', 140, 240, { density: 2750, E: 75 * GPa, roughness: 0.5 }),
  al('ac42100', 'EN AC-42100 T6', 210, 290, { density: 2680, E: 72 * GPa, roughness: 0.5 }),
  { id: 'cu', grade: 'Cu-ETP · CW004A', group: 'copper', color: 0xc77b4e, roughness: 0.28, metalness: 1, density: 8930, E: 125 * GPa, nu: 0.34, yield: 180 * MPa, rm: 240 * MPa },
  { id: 'cw614n', grade: 'CuZn39Pb3 · CW614N', group: 'copper', color: 0xc9a650, roughness: 0.3, metalness: 1, density: 8470, E: 96 * GPa, nu: 0.37, yield: 250 * MPa, rm: 430 * MPa },
  { id: 'cusn8', grade: 'CuSn8 · CW453K', group: 'copper', color: 0xb98a4e, roughness: 0.32, metalness: 1, density: 8800, E: 115 * GPa, nu: 0.34, yield: 250 * MPa, rm: 390 * MPa },
  { id: 'cusn12', grade: 'CuSn12-C · CC483K', group: 'copper', color: 0xae7d45, roughness: 0.4, metalness: 1, density: 8700, E: 100 * GPa, nu: 0.34, yield: 140 * MPa, rm: 260 * MPa },
  { id: 'cual10ni', grade: 'CuAl10Ni5Fe4 · CW307G', group: 'copper', color: 0xb49052, roughness: 0.32, metalness: 1, density: 7600, E: 120 * GPa, nu: 0.33, yield: 400 * MPa, rm: 680 * MPa },
  { id: 'ti6al4v', grade: 'TiAl6V4 · 3.7165', group: 'titanium', color: 0x9b9ea3, roughness: 0.35, metalness: 1, density: 4430, E: 114 * GPa, nu: 0.34, yield: 880 * MPa, rm: 950 * MPa },
  { id: 'ti-gr2', grade: 'Ti Grade 2 · 3.7035', group: 'titanium', color: 0xa0a3a8, roughness: 0.35, metalness: 1, density: 4510, E: 105 * GPa, nu: 0.34, yield: 275 * MPa, rm: 345 * MPa },
  { id: 'zamak5', grade: 'ZP0410 · ZnAl4Cu1', group: 'zinc', color: 0xa9adb1, roughness: 0.4, metalness: 1, density: 6700, E: 85 * GPa, nu: 0.3, yield: 250 * MPa, rm: 330 * MPa },
  pl('pa6', 'PA 6', 0xefe9dc, 1140, 1.4, 45),
  pl('pa66gf30', 'PA 66-GF30', 0x2f3134, 1360, 7, 130, { roughness: 0.5 }),
  pl('pom-c', 'POM-C', 0xf2f0ea, 1410, 2.8, 65),
  pl('pe-uhmw', 'PE-UHMW (PE 1000)', 0xf4f4f0, 930, 0.7, 20, { roughness: 0.55 }),
  pl('pe-hd', 'PE-HD (PE 300)', 0xf1f1ec, 950, 1, 25, { roughness: 0.55 }),
  pl('pp', 'PP-H', 0xecebe6, 905, 1.4, 33),
  pl('pvc', 'PVC-U', 0x8d9196, 1400, 3, 50),
  pl('pmma', 'PMMA', 0xd8e8ee, 1190, 3.2, 70, { roughness: 0.08, opacity: 0.35 }),
  pl('pc', 'PC', 0xd6e6ee, 1200, 2.4, 60, { roughness: 0.1, opacity: 0.3 }),
  pl('abs', 'ABS', 0xe9e6de, 1050, 2.3, 45),
  pl('pet', 'PET', 0xf0f0ec, 1390, 2.8, 80),
  pl('peek', 'PEEK', 0xc9b99a, 1300, 3.6, 100),
  pl('ptfe', 'PTFE', 0xf7f7f5, 2170, 0.5, 12, { roughness: 0.6 }),
  pl('pa12-sls', 'PA 12 (SLS)', 0xe6e3dc, 1010, 1.7, 48, { roughness: 0.8 }),
  pl('pla', 'PLA (FDM)', 0xe8e4da, 1240, 3.5, 50, { roughness: 0.55 }),
  pl('fr4', 'FR4', 0x9fae6a, 1850, 20, 300, { roughness: 0.4 }),
  { id: 'nbr', grade: 'NBR 70 Shore A', group: 'elastomer', color: 0x232528, roughness: 0.85, metalness: 0, density: 1300, E: 0.006 * GPa, nu: 0.49, yield: 10 * MPa, rm: 10 * MPa },
  { id: 'pu-90', grade: 'PUR 90 Shore A', group: 'elastomer', color: 0xd9a33a, roughness: 0.6, metalness: 0, density: 1200, E: 0.05 * GPa, nu: 0.48, yield: 30 * MPa, rm: 40 * MPa },
  { id: 'epdm', grade: 'EPDM 70 Shore A', group: 'elastomer', color: 0x1f2023, roughness: 0.9, metalness: 0, density: 1150, E: 0.006 * GPa, nu: 0.49, yield: 8 * MPa, rm: 8 * MPa },
];

/**
 * Surface finishes (appearance, like SolidWorks' appearances): written after the material id with a "+",
 * e.g. "s355+ral5010" (powder coated S355) or "6082+anodized-black". Metal treatments only on metals.
 */
export interface FinishDef {
  id: string;
  /** colour of the surface; none = the material's own colour */
  color?: number;
  roughness: number;
  metalness?: number;
  /** only for metals */
  metal?: boolean;
  /** RAL number of a paint or powder coating */
  ral?: string;
}

const ral = (n: string, color: number, roughness = 0.42, metalness = 0): FinishDef => ({ id: `ral${n}`, color, roughness, metalness, ral: n });
export const FINISHES: FinishDef[] = [
  { id: 'ground', roughness: 0.28, metal: true },
  { id: 'brushed', roughness: 0.36, metal: true },
  { id: 'polished', roughness: 0.06, metal: true },
  { id: 'bead-blasted', roughness: 0.58, metal: true },
  { id: 'sand-blasted', roughness: 0.75, metal: true },
  { id: 'milled', roughness: 0.32, metal: true },
  { id: 'hot-dip-galvanized', color: 0xa6abaf, roughness: 0.55, metalness: 0.8, metal: true },
  { id: 'zinc-blue', color: 0xc6ccd6, roughness: 0.3, metalness: 0.95, metal: true },
  { id: 'zinc-yellow', color: 0xc8b26a, roughness: 0.3, metalness: 0.9, metal: true },
  { id: 'zinc-flake', color: 0x9da2a6, roughness: 0.5, metalness: 0.7, metal: true },
  { id: 'black-oxide', color: 0x2a2b2e, roughness: 0.4, metalness: 0.75, metal: true },
  { id: 'phosphated', color: 0x46484b, roughness: 0.7, metalness: 0.4, metal: true },
  { id: 'nitrided', color: 0x5c5f63, roughness: 0.42, metalness: 0.85, metal: true },
  { id: 'nickel', color: 0xc9c7c0, roughness: 0.14, metalness: 1, metal: true },
  { id: 'hard-chrome', color: 0xdfe3e8, roughness: 0.05, metalness: 1, metal: true },
  { id: 'anodized', color: 0xc6c9cc, roughness: 0.45, metalness: 0.8, metal: true },
  { id: 'anodized-black', color: 0x232427, roughness: 0.4, metalness: 0.6, metal: true },
  { id: 'anodized-red', color: 0x9b1f24, roughness: 0.38, metalness: 0.7, metal: true },
  { id: 'anodized-blue', color: 0x24508f, roughness: 0.38, metalness: 0.7, metal: true },
  { id: 'anodized-gold', color: 0xc49a3e, roughness: 0.36, metalness: 0.8, metal: true },
  { id: 'hard-anodized', color: 0x4a4a47, roughness: 0.5, metalness: 0.5, metal: true },
  { id: 'cathodic-dip', color: 0x2c2e31, roughness: 0.5, metalness: 0.05, metal: true },
  ral('9005', 0x0e0e10),
  ral('9010', 0xf1ede1),
  ral('9006', 0xa5a8a6, 0.38, 0.6),
  ral('9007', 0x8f8b84, 0.38, 0.6),
  ral('7016', 0x383e42),
  ral('7035', 0xc5c7c4),
  ral('7038', 0xb0b3af),
  ral('5010', 0x0e4c92),
  ral('5015', 0x2874b2),
  ral('3020', 0xbb1e10),
  ral('1023', 0xf0b400),
  ral('2004', 0xe75b12),
  ral('6011', 0x587f40),
  ral('6018', 0x48a43f),
  ral('1015', 0xe6d2b5),
];

/** Material id and finish id of a stored material ("s355+ral5010" → s355, ral5010). */
export function splitMaterial(id: string | undefined): { base?: string; finish?: string } {
  if (!id) return {};
  const i = id.indexOf('+');
  return i < 0 ? { base: id } : { base: id.slice(0, i), finish: id.slice(i + 1) };
}

export function finishById(id: string | undefined): FinishDef | undefined {
  return id ? FINISHES.find((f) => f.id === id) : undefined;
}

export function isMetal(m: MaterialDef | undefined): boolean {
  return !!m && (m.group ? METALS.includes(m.group) : m.metalness > 0.5);
}

/** Finishes that fit a material: metal treatments only on metals (anodising on aluminium and titanium, zinc, oxide and
 * coatings on steel and cast iron); paints and powder coatings on everything but glass, wood and masonry. */
export function finishesFor(m: MaterialDef | undefined): FinishDef[] {
  if (!m || m.opacity !== undefined || m.pattern || m.group === 'paint' || m.group === 'building') return [];
  const metal = isMetal(m);
  const steel = !!m.group && ['structural', 'qt', 'case', 'tool', 'sheet', 'cast'].includes(m.group);
  const light = m.group === 'aluminium' || m.group === 'titanium';
  return FINISHES.filter((f) => {
    if (!f.metal) return true;
    if (!metal) return false;
    if (f.id.startsWith('anodized') || f.id === 'hard-anodized') return light;
    if (/^(zinc|hot-dip|black-oxide|phosphated|nitrided|cathodic)/.test(f.id)) return steel;
    return true;
  });
}

export const MATERIALS: MaterialDef[] = [
  { id: 'plaster', color: 0xf1efe9, roughness: 0.9, metalness: 0, density: 1200 },
  { id: 'concrete', color: 0xa9a8a3, roughness: 0.85, metalness: 0, pattern: 'concrete', scale: 2, density: 2400 },
  { id: 'brick', color: 0xa4553b, roughness: 0.85, metalness: 0, pattern: 'brick', scale: 0.5, density: 1800 },
  { id: 'oak', color: 0xc49a6c, roughness: 0.6, metalness: 0, pattern: 'wood', scale: 1, density: 700 },
  { id: 'spruce', color: 0xdcbf8f, roughness: 0.65, metalness: 0, pattern: 'wood', scale: 1, density: 450 },
  { id: 'glulam', color: 0xd2ab74, roughness: 0.6, metalness: 0, pattern: 'wood', scale: 1, density: 430 },
  { id: 'walnut', color: 0x6b4a33, roughness: 0.55, metalness: 0, pattern: 'wood', scale: 1, density: 650 },
  { id: 'tiles', color: 0xe8e8e4, roughness: 0.3, metalness: 0, pattern: 'tiles', scale: 0.6, density: 2000 },
  { id: 'stone', color: 0x8c8f93, roughness: 0.7, metalness: 0, pattern: 'concrete', scale: 1.2, density: 2600 },
  { id: 'steel', color: 0xb8bcc2, roughness: 0.35, metalness: 1, density: 7850 },
  { id: 'aluminium', color: 0xd9dcdf, roughness: 0.25, metalness: 1, density: 2700 },
  { id: 'stainless', color: 0xc9ccd0, roughness: 0.18, metalness: 1, density: 7900 },
  { id: 'brass', color: 0xc8a54a, roughness: 0.3, metalness: 1, density: 8500 },
  { id: 'bronze', color: 0xb07a3c, roughness: 0.35, metalness: 1, density: 8800 },
  { id: 'pom', color: 0xf2f0ea, roughness: 0.45, metalness: 0, density: 1410 },
  { id: 'glazeBlue', color: 0x1f5f8b, roughness: 0.16, metalness: 0, density: 2400 },
  { id: 'black', color: 0x2b2d31, roughness: 0.5, metalness: 0, density: 1050 },
  { id: 'glass', color: 0xbfd9e6, roughness: 0.05, metalness: 0, opacity: 0.35, density: 2500 },
  { id: 'grass', color: 0x5f8f3e, roughness: 0.95, metalness: 0, pattern: 'concrete', scale: 0.6, density: 1500 },
  { id: 'roofTiles', color: 0x6b3a2e, roughness: 0.75, metalness: 0, pattern: 'tiles', scale: 0.33, density: 2000 },
  // machine building: paints (RAL), plastics, tape and markings
  { id: 'machineBlue', color: 0x2a5d9f, roughness: 0.45, metalness: 0.2, density: 7850 },
  { id: 'ral7035', color: 0xc9ccc8, roughness: 0.55, metalness: 0.1, density: 7850 },
  { id: 'safetyYellow', color: 0xf0b400, roughness: 0.5, metalness: 0.05, density: 7850 },
  { id: 'signalRed', color: 0xc0201a, roughness: 0.45, metalness: 0.05, density: 1200 },
  { id: 'rubber', color: 0x26282b, roughness: 0.9, metalness: 0, density: 1200 },
  { id: 'polycarbonate', color: 0xd6e6ee, roughness: 0.1, metalness: 0, opacity: 0.28, density: 1200 },
  { id: 'mesh', color: 0x3a3e44, roughness: 0.6, metalness: 0.3, opacity: 0.3, density: 900 },
  { id: 'tape', color: 0xc9944a, roughness: 0.3, metalness: 0, density: 1100 },
  { id: 'film', color: 0xe6eef2, roughness: 0.15, metalness: 0, density: 910 },
  { id: 'cardboard', color: 0xa77d53, roughness: 0.85, metalness: 0, density: 700 },
  { id: 'flowBlue', color: 0x2f7fd8, roughness: 0.6, metalness: 0, density: 1000 },
  { id: 'flowGreen', color: 0x2ea860, roughness: 0.6, metalness: 0, density: 1000 },
  { id: 'flowOrange', color: 0xe8812a, roughness: 0.6, metalness: 0, density: 1000 },
  ...ENGINEERING,
];

// the first library entries: groups and typical values (steel = S235, aluminium = AlMgSi, brass = CW614N …)
const LEGACY: Record<string, Partial<MaterialDef>> = {
  steel: { group: 'structural', grade: 'S235JR · 1.0038', E: 210 * GPa, nu: 0.3, yield: 235 * MPa, rm: 360 * MPa },
  stainless: { group: 'stainless', grade: 'X5CrNi18-10 · 1.4301', E: 200 * GPa, nu: 0.3, yield: 210 * MPa, rm: 520 * MPa },
  aluminium: { group: 'aluminium', grade: 'EN AW-6082 T6', E: 70 * GPa, nu: 0.33, yield: 160 * MPa, rm: 310 * MPa },
  brass: { group: 'copper', grade: 'CuZn39Pb3 · CW614N', E: 96 * GPa, nu: 0.37, yield: 250 * MPa, rm: 430 * MPa },
  bronze: { group: 'copper', grade: 'CuSn8 · CW453K', E: 115 * GPa, nu: 0.34, yield: 250 * MPa, rm: 390 * MPa },
  pom: { group: 'plastic', grade: 'POM-C', E: 2.8 * GPa, nu: 0.38, yield: 65 * MPa },
  black: { group: 'plastic', grade: 'ABS', E: 2.3 * GPa, nu: 0.38, yield: 40 * MPa },
  polycarbonate: { group: 'plastic', grade: 'PC', E: 2.4 * GPa, nu: 0.38, yield: 60 * MPa },
  signalRed: { group: 'plastic' },
  rubber: { group: 'elastomer' },
  tape: { group: 'other' },
  film: { group: 'other' },
  cardboard: { group: 'other' },
  mesh: { group: 'other' },
  machineBlue: { group: 'paint' },
  ral7035: { group: 'paint' },
  safetyYellow: { group: 'paint' },
  oak: { group: 'wood' },
  spruce: { group: 'wood' },
  glulam: { group: 'wood' },
  walnut: { group: 'wood' },
};
for (const m of MATERIALS) Object.assign(m, LEGACY[m.id] ?? (m.group ? {} : { group: 'building' }));


export function materialById(id: string | undefined): MaterialDef | undefined {
  const { base, finish } = splitMaterial(id);
  if (!base) return undefined;
  const m = MATERIALS.find((x) => x.id === base);
  const f = finishById(finish);
  if (!m || !f) return m;
  return { ...m, id: id!, color: f.color ?? m.color, roughness: f.roughness, metalness: f.metalness ?? m.metalness };
}

/** Sun direction for an hour of the day (simple model: rises in the east at 6, sets in the west at 20, highest at 13). */
export function sunDirection(hour: number, north = 0): { x: number; y: number; z: number } {
  const t = Math.max(0, Math.min(1, (hour - 6) / 14));
  const elevation = Math.max(0.05, Math.sin(t * Math.PI)) * ((62 * Math.PI) / 180);
  // azimuth: east (90°) → south (180°) → west (270°), measured from north, clockwise seen from above
  const azimuth = ((90 + t * 180 + north) * Math.PI) / 180;
  // world: −Z is north (plan y up = −Z), +X is east
  const h = Math.cos(elevation);
  return { x: Math.sin(azimuth) * h, y: Math.sin(elevation), z: -Math.cos(azimuth) * h };
}
