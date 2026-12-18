/**
 * Process plant with piping, designed like a plant engineer would: nominal sizes (DN) from the flow
 * velocity, pressure drop (Darcy–Weisbach, λ after Swamee–Jain, loss coefficients ζ of fittings), pump
 * head, shaft power and NPSH available, wall thickness against the pressure stage (EN 13480-3, simplified),
 * flanges after EN 1092-1, pipe supports. Built as normal FORMA parts (tanks, pump, valves, instruments,
 * pipes) and drawn as a P&ID after ISO 10628-2 with a line list.
 *
 * World: x along the plant, height up, z = plan y. Sizes in m unless named …Mm.
 */
import { Kit, type KitResult, type V3 } from './machineKit';
import type { FormaDocument } from './model';

type Lang = 'de' | 'en';

export type PlantKind = 'transfer' | 'circuit';
export type Medium = 'water' | 'glycol';
export type PipeMaterial = 'stainless' | 'carbon';

export interface PlantSpec {
  /** transfer: tank → pump → tank; circuit: tank → pump → heat exchanger → back */
  kind: PlantKind;
  medium: Medium;
  /** m³/h */
  flow: number;
  /** pressure stage, bar */
  pn: 10 | 16;
  material: PipeMaterial;
}

export const PLANT_DEFAULTS: PlantSpec = { kind: 'circuit', medium: 'water', flow: 10, pn: 16, material: 'stainless' };
export const PLANT_FLOWS = [2, 5, 10, 20, 50];

/** Pipes after EN ISO 1127 (stainless, welded) and EN 10220 (steel): outer diameter and wall, mm. */
export const PIPES = [
  { dn: 15, od: 21.3, st: 1.6, cs: 2.0 },
  { dn: 20, od: 26.9, st: 1.6, cs: 2.3 },
  { dn: 25, od: 33.7, st: 2.0, cs: 2.6 },
  { dn: 32, od: 42.4, st: 2.0, cs: 2.6 },
  { dn: 40, od: 48.3, st: 2.0, cs: 2.6 },
  { dn: 50, od: 60.3, st: 2.0, cs: 2.9 },
  { dn: 65, od: 76.1, st: 2.0, cs: 2.9 },
  { dn: 80, od: 88.9, st: 2.3, cs: 3.2 },
  { dn: 100, od: 114.3, st: 2.3, cs: 3.6 },
  { dn: 125, od: 139.7, st: 2.6, cs: 4.0 },
  { dn: 150, od: 168.3, st: 2.6, cs: 4.5 },
  { dn: 200, od: 219.1, st: 2.9, cs: 6.3 },
];

/** Weld-neck/plate flanges EN 1092-1 PN 16 (PN 10 is the same up to DN 150): outer Ø, bolt circle, bolts, thickness, mm. */
export const FLANGES: Record<number, { D: number; K: number; n: number; M: string; b: number }> = {
  15: { D: 95, K: 65, n: 4, M: 'M12', b: 16 },
  20: { D: 105, K: 75, n: 4, M: 'M12', b: 18 },
  25: { D: 115, K: 85, n: 4, M: 'M12', b: 18 },
  32: { D: 140, K: 100, n: 4, M: 'M16', b: 18 },
  40: { D: 150, K: 110, n: 4, M: 'M16', b: 18 },
  50: { D: 165, K: 125, n: 4, M: 'M16', b: 18 },
  65: { D: 185, K: 145, n: 8, M: 'M16', b: 18 },
  80: { D: 200, K: 160, n: 8, M: 'M16', b: 20 },
  100: { D: 220, K: 180, n: 8, M: 'M16', b: 20 },
  125: { D: 250, K: 210, n: 8, M: 'M16', b: 22 },
  150: { D: 285, K: 240, n: 8, M: 'M20', b: 22 },
  200: { D: 340, K: 295, n: 12, M: 'M20', b: 24 },
};

const MEDIA: Record<Medium, { rho: number; nu: number; pv: number; code: string }> = {
  water: { rho: 998, nu: 1.0e-6, pv: 2340, code: 'W' },
  glycol: { rho: 1040, nu: 2.5e-6, pv: 2000, code: 'WG' },
};
const MATS: Record<PipeMaterial, { name: string; kit: string; k: number; f: number; c: number }> = {
  // roughness k (m), design stress f = Rp/1.5 (MPa), corrosion allowance c (mm)
  stainless: { name: '1.4404', kit: 'stainless', k: 0.015e-3, f: 147, c: 0 },
  carbon: { name: 'P235GH', kit: 'steel', k: 0.05e-3, f: 150, c: 1 },
};
const MOTORS = [0.37, 0.55, 0.75, 1.1, 1.5, 2.2, 3, 4, 5.5, 7.5, 11, 15, 18.5, 22, 30, 37, 45];
const G = 9.81;
const ZETA = { elbow: 0.2, ball: 0.1, check: 1.5, strainer: 2.0, outlet: 0.5, inlet: 1.0, flowmeter: 0 };

/** Smallest pipe whose velocity stays at or below vmax. */
export function pickPipe(q: number, vmax: number, mat: PipeMaterial) {
  for (const p of PIPES) {
    const t = mat === 'stainless' ? p.st : p.cs;
    const di = (p.od - 2 * t) / 1000;
    if (q / ((Math.PI * di * di) / 4) <= vmax) return { ...p, t, di };
  }
  const p = PIPES[PIPES.length - 1];
  const t = mat === 'stainless' ? p.st : p.cs;
  return { ...p, t, di: (p.od - 2 * t) / 1000 };
}

/** Darcy friction factor: laminar 64/Re, turbulent after Swamee–Jain. */
export function friction(re: number, k: number, d: number): number {
  if (re < 2300) return 64 / Math.max(re, 1);
  return 0.25 / Math.log10(k / (3.7 * d) + 5.74 / re ** 0.9) ** 2;
}

export interface PipeLine {
  /** line number, e.g. 102-DN50-W-1.4404 */
  no: string;
  n: number;
  name: string;
  from: string;
  to: string;
  dn: number;
  od: number;
  t: number;
  di: number;
  pts: V3[];
  length: number;
  elbows: number;
  fittings: { tag: string; kind: keyof typeof ZETA }[];
  v: number;
  re: number;
  lambda: number;
  /** pressure drop, Pa */
  dp: number;
}

export interface PlantDesign {
  spec: PlantSpec;
  lines: PipeLine[];
  /** tank size: volume m³, Ø, height m */
  tank: { v: number; d: number; h: number };
  pump: { q: number; head: number; geo: number; power: number; motor: number; npsha: number };
  hxDp: number;
  wall: { dn: number; need: number; have: number; ok: boolean }[];
  equipment: { tag: string; name: string }[];
  instruments: { tag: string; name: string }[];
  notes: string[];
  /** places of the 3D items */
  at: Record<string, V3>;
  rack: number;
}

const L = (lang: Lang, de: string, en: string) => (lang === 'de' ? de : en);
const r2 = (v: number) => Math.round(v * 100) / 100;
const segLen = (pts: V3[]) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1], p[2] - pts[i][2]), 0);

export function designPlant(spec: PlantSpec, origin: V3, lang: Lang): PlantDesign {
  const med = MEDIA[spec.medium];
  const mat = MATS[spec.material];
  const q = spec.flow / 3600;
  const ps = pickPipe(q, 1.2, spec.material); // suction ≤ 1.2 m/s
  const pd = pickPipe(q, 2.5, spec.material); // pressure ≤ 2.5 m/s
  const [ox, , oz] = origin;
  // tank: transfer 15 min of flow, circuit buffer 6 min
  const vol = Math.min(30, Math.max(spec.kind === 'transfer' ? 0.5 : 0.3, spec.flow * (spec.kind === 'transfer' ? 0.25 : 0.1)));
  const D = Math.round(Math.cbrt((4 * vol) / (Math.PI * 1.5)) * 20) / 20;
  const H = Math.round(1.5 * D * 20) / 20;
  const yb = 0.4; // tank bottom on legs
  const xt1 = ox + D / 2;
  const ys = yb + 0.2; // suction nozzle and pump centre line
  const rc = Math.max(0.12, (pd.od / 1000) * 2);
  const lc = 0.25 + (pd.od / 1000) * 1.5;
  const xp = xt1 + D / 2 + Math.max(1.5, 10 * (ps.od / 1000)); // straight inlet ≥ 10 D
  const xd = xp + lc / 2;
  const rack = r2(Math.max(2.6, yb + H + 0.6, ys + rc + 1.9));
  const ytop = yb + H;
  const at: Record<string, V3> = {};
  at['T-101'] = [xt1, yb, oz];
  at['P-101'] = [xp, ys, oz];
  const suction: V3[] = [[xt1 + D / 2, ys, oz], [xp, ys, oz]];
  at['V-101'] = [xt1 + D / 2 + 0.35, ys, oz];
  at['F-101'] = [xt1 + D / 2 + 0.8, ys, oz];
  at['PI-101'] = [xp - 0.3, ys, oz];
  const y0 = ys + rc;
  at['V-102'] = [xd, y0 + 0.35, oz];
  at['V-103'] = [xd, y0 + 0.75, oz];
  at['PI-102'] = [xd, y0 + 1.05, oz];
  at['FI-101'] = [xd, y0 + 1.4, oz];
  const lines: Omit<PipeLine, 'v' | 're' | 'lambda' | 'dp' | 'length' | 'no'>[] = [];
  lines.push({ n: 101, name: L(lang, 'Saugleitung', 'Suction line'), from: 'T-101', to: 'P-101', dn: ps.dn, od: ps.od, t: ps.t, di: ps.di, pts: suction, elbows: 0, fittings: [{ tag: 'T-101', kind: 'outlet' }, { tag: 'V-101', kind: 'ball' }, { tag: 'F-101', kind: 'strainer' }] });
  let geoTop = ytop;
  let hxDp = 0;
  const equipment = [
    { tag: 'T-101', name: L(lang, `Vorlagebehälter ${String(r2(vol)).replace('.', lang === 'de' ? ',' : '.')} m³`, `Feed tank ${r2(vol)} m³`) },
    { tag: 'P-101', name: L(lang, 'Kreiselpumpe EN 733', 'Centrifugal pump EN 733') },
  ];
  const instruments = [
    { tag: 'PI-101', name: L(lang, 'Manometer Saugseite', 'Pressure gauge suction') },
    { tag: 'PI-102', name: L(lang, 'Manometer Druckseite', 'Pressure gauge discharge') },
    { tag: 'FI-101', name: L(lang, 'Durchflussmesser (magnetisch-induktiv, senkrecht steigend)', 'Flow meter (magnetic, vertical upward)') },
    { tag: 'LSL-101', name: L(lang, 'Grenzschalter Niveau tief: Trockenlaufschutz P-101', 'Level switch low: dry-run protection P-101') },
  ];
  at['LSL-101'] = [xt1 - D / 2, yb + 0.3, oz];
  if (spec.kind === 'transfer') {
    const xt2 = xd + 3 + D / 2;
    at['T-102'] = [xt2, yb, oz];
    lines.push({ n: 102, name: L(lang, 'Druckleitung', 'Discharge line'), from: 'P-101', to: 'T-102', dn: pd.dn, od: pd.od, t: pd.t, di: pd.di, pts: [[xd, y0, oz], [xd, rack, oz], [xt2, rack, oz], [xt2, ytop, oz]], elbows: 2, fittings: [{ tag: 'V-102', kind: 'check' }, { tag: 'V-103', kind: 'ball' }, { tag: 'FI-101', kind: 'flowmeter' }, { tag: 'T-102', kind: 'inlet' }] });
    equipment.push({ tag: 'T-102', name: L(lang, `Zielbehälter ${String(r2(vol)).replace('.', lang === 'de' ? ',' : '.')} m³`, `Receiving tank ${r2(vol)} m³`) });
  } else {
    const xw = xd + 2.5;
    const hw = 1.0;
    at['W-101'] = [xw, 0, oz];
    const xi = xw + 0.1;
    const xo = xw + 0.3;
    const dz = Math.max(0.2, Math.min(0.3, (D / 2) * 0.6));
    const rack2 = r2(rack + 0.45);
    lines.push({ n: 102, name: L(lang, 'Vorlauf', 'Supply line'), from: 'P-101', to: 'W-101', dn: pd.dn, od: pd.od, t: pd.t, di: pd.di, pts: [[xd, y0, oz], [xd, rack, oz], [xi, rack, oz], [xi, hw, oz]], elbows: 2, fittings: [{ tag: 'V-102', kind: 'check' }, { tag: 'V-103', kind: 'ball' }, { tag: 'FI-101', kind: 'flowmeter' }] });
    lines.push({ n: 103, name: L(lang, 'Rücklauf', 'Return line'), from: 'W-101', to: 'T-101', dn: pd.dn, od: pd.od, t: pd.t, di: pd.di, pts: [[xo, hw, oz], [xo, rack2, oz], [xo, rack2, oz + dz], [xt1, rack2, oz + dz], [xt1, ytop, oz + dz]], elbows: 3, fittings: [{ tag: 'V-104', kind: 'ball' }, { tag: 'T-101', kind: 'inlet' }] });
    at['V-104'] = [xo, hw + 0.4, oz];
    at['TI-101'] = [xo, hw + 0.8, oz];
    hxDp = 0.5e5;
    geoTop = ytop;
    equipment.push({ tag: 'W-101', name: L(lang, 'Plattenwärmeübertrager (Δp 0,5 bar)', 'Plate heat exchanger (Δp 0.5 bar)') });
    instruments.push({ tag: 'TI-101', name: L(lang, 'Thermometer Rücklauf', 'Thermometer return') });
  }
  // hydraulics per line
  const done: PipeLine[] = lines.map((l) => {
    const v = q / ((Math.PI * l.di * l.di) / 4);
    const re = (v * l.di) / med.nu;
    const lam = friction(re, mat.k, l.di);
    const length = segLen(l.pts);
    const zeta = l.elbows * ZETA.elbow + l.fittings.reduce((s, f) => s + ZETA[f.kind], 0);
    const dyn = (med.rho * v * v) / 2;
    const dp = ((lam * length) / l.di) * dyn + zeta * dyn;
    return { ...l, no: `${l.n}-DN${l.dn}-${med.code}-${mat.name}`, v, re, lambda: lam, length, dp };
  });
  const dpTotal = done.reduce((s, l) => s + l.dp, 0) + hxDp;
  const level = yb + 0.3; // lowest working level in T-101
  const geo = geoTop - level;
  const head = (geo + dpTotal / (med.rho * G)) * 1.1;
  const power = (med.rho * G * q * head) / 0.65 / 1000; // kW at the shaft, η ≈ 0.65
  const motor = MOTORS.find((m) => m >= power * 1.15) ?? MOTORS[MOTORS.length - 1];
  const npsha = (101325 - med.pv) / (med.rho * G) + (level - ys) - done[0].dp / (med.rho * G);
  // wall thickness: e = p·Do / (2·f·z + p) + c, z = 0.85 (welded), 10 % under-tolerance
  const p = spec.pn / 10;
  const wall = [...new Set(done.map((l) => l.dn))].map((dn) => {
    const l = done.find((x) => x.dn === dn)!;
    const need = (p * l.od) / (2 * mat.f * 0.85 + p) + mat.c;
    const have = l.t * 0.9;
    return { dn, need, have, ok: have >= need };
  });
  const fmt = (v: number, d = 1) => (lang === 'de' ? v.toFixed(d).replace('.', ',') : v.toFixed(d));
  const bar = (pa: number) => fmt(pa / 1e5, 2);
  const fl = FLANGES[pd.dn];
  const notes = [
    L(lang, `${spec.kind === 'transfer' ? 'Umfüllanlage' : 'Kreislauf mit Wärmeübertrager'}, ${spec.flow} m³/h ${spec.medium === 'water' ? 'Wasser' : 'Wasser-Glykol 30 %'}, PN ${spec.pn}, Rohre ${mat.name} (${spec.material === 'stainless' ? 'EN ISO 1127' : 'EN 10220'}).`, `${spec.kind === 'transfer' ? 'Transfer plant' : 'Circuit with heat exchanger'}, ${spec.flow} m³/h ${spec.medium === 'water' ? 'water' : 'water-glycol 30 %'}, PN ${spec.pn}, pipes ${mat.name} (${spec.material === 'stainless' ? 'EN ISO 1127' : 'EN 10220'}).`),
    ...done.map((l) => L(lang, `${l.no} ${l.name}: ${fmt(l.od)} × ${fmt(l.t)} mm, ${fmt(l.length)} m, v = ${fmt(l.v, 2)} m/s, Re = ${Math.round(l.re)}, λ = ${fmt(l.lambda, 4)}, Δp = ${bar(l.dp)} bar.`, `${l.no} ${l.name}: ${fmt(l.od)} × ${fmt(l.t)} mm, ${fmt(l.length)} m, v = ${fmt(l.v, 2)} m/s, Re = ${Math.round(l.re)}, λ = ${fmt(l.lambda, 4)}, Δp = ${bar(l.dp)} bar.`)),
    L(lang, `Pumpe P-101: Q = ${spec.flow} m³/h, Förderhöhe H ≈ ${fmt(head)} m (geodätisch ${fmt(geo)} m + Verluste ${bar(dpTotal)} bar, +10 %), Wellenleistung ≈ ${fmt(power, 2)} kW bei η 0,65 → Motor ${fmt(motor, motor < 1 ? 2 : 1)} kW (IEC).`, `Pump P-101: Q = ${spec.flow} m³/h, head H ≈ ${fmt(head)} m (static ${fmt(geo)} m + losses ${bar(dpTotal)} bar, +10 %), shaft power ≈ ${fmt(power, 2)} kW at η 0.65 → motor ${fmt(motor, motor < 1 ? 2 : 1)} kW (IEC).`),
    L(lang, `NPSH vorhanden ≈ ${fmt(npsha)} m: muss mindestens 0,5 m über dem NPSH-Wert der Pumpe (Datenblatt) liegen. Saugleitung kurz, ohne Hochpunkt, Nennweite ≥ Druckseite.`, `NPSH available ≈ ${fmt(npsha)} m: must be at least 0.5 m above the pump's NPSH required (data sheet). Keep the suction line short, without high points, size ≥ discharge.`),
    ...wall.map((w) => L(lang, `Wanddicke DN ${w.dn} bei PN ${spec.pn}: nötig ${fmt(w.need, 2)} mm, vorhanden ${fmt(w.have, 2)} mm (−10 %) → ${w.ok ? 'ausreichend' : 'zu dünn, dickere Reihe wählen'} (EN 13480-3 vereinfacht, z = 0,85).`, `Wall DN ${w.dn} at PN ${spec.pn}: needed ${fmt(w.need, 2)} mm, available ${fmt(w.have, 2)} mm (−10 %) → ${w.ok ? 'sufficient' : 'too thin, pick a heavier series'} (EN 13480-3 simplified, z = 0.85).`)),
    L(lang, `Flansche EN 1092-1 PN ${spec.pn} DN ${pd.dn}: Ø ${fl.D} mm, Lochkreis ${fl.K} mm, ${fl.n} × ${fl.M}. Rohrhalter höchstens alle 3 m, Festpunkt an der Pumpe nicht über die Pumpenstutzen abstützen.`, `Flanges EN 1092-1 PN ${spec.pn} DN ${pd.dn}: Ø ${fl.D} mm, bolt circle ${fl.K} mm, ${fl.n} × ${fl.M}. Pipe supports at most every 3 m; do not carry the pipe on the pump nozzles.`),
    L(lang, 'Entwurf: Druckgeräterichtlinie 2014/68/EU (Einstufung nach Art. 4/Anhang II) und Pumpendatenblatt prüfen, bevor gebaut wird.', 'Draft: check the Pressure Equipment Directive 2014/68/EU (category after Art. 4/Annex II) and the pump data sheet before building.'),
  ];
  return { spec, lines: done, tank: { v: vol, d: D, h: H }, pump: { q: spec.flow, head, geo, power, motor, npsha }, hxDp, wall, equipment, instruments, notes, at, rack };
}

/* ---------------------------------------------------------------- 3D */

const PLANT_PART = /^(T|P|V|F|W|PI|FI|TI|LSL)-1\d\d |^1\d\d-DN\d+|^(Rohrhalter|Pipe supports)/;

/** Plan extent of the model from its sketches (to place the plant in front of what is there). */
function extent(doc: FormaDocument) {
  let x0 = Infinity, z1 = -Infinity;
  for (const f of doc.features as { type: string; face?: unknown; x?: number; y?: number; h?: number; cx?: number; cy?: number; r?: number; points?: { x: number; y: number }[] }[]) {
    if (f.face) continue;
    if (f.type === 'rect' && f.x !== undefined) {
      x0 = Math.min(x0, f.x);
      z1 = Math.max(z1, f.y! + f.h!);
    } else if (f.type === 'circle' && f.cx !== undefined) {
      x0 = Math.min(x0, f.cx - f.r!);
      z1 = Math.max(z1, f.cy! + f.r!);
    } else if (f.type === 'polyline' && f.points) for (const p of f.points) {
      x0 = Math.min(x0, p.x);
      z1 = Math.max(z1, p.y);
    }
  }
  return Number.isFinite(x0) ? { x0, z1 } : null;
}

/** Takes out an earlier plant (its parts and their features). */
export function withoutPlant(doc: FormaDocument): FormaDocument {
  const old = (doc.parts ?? []).filter((p) => PLANT_PART.test(p.name));
  if (!old.length) return doc;
  const bodies = new Set(old.flatMap((p) => p.bodies));
  const drop = new Set<string>();
  for (const f of doc.features as { id: string; target?: string }[]) if (bodies.has(f.id)) {
    drop.add(f.id);
    if (f.target) drop.add(f.target);
  }
  const ids = new Set(old.map((p) => p.id));
  return { ...doc, features: doc.features.filter((f) => !drop.has(f.id)), parts: (doc.parts ?? []).filter((p) => !ids.has(p.id)) };
}

/** Cylinder between two points on one axis. */
function cylAlong(k: Kit, name: string, a: V3, b: V3, r: number, material: string): string {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const ax = Math.abs(d[0]) > 1e-9 ? 0 : Math.abs(d[1]) > 1e-9 ? 1 : 2;
  const lo = d[ax] >= 0 ? a : b;
  const len = Math.abs(d[ax]);
  if (ax === 0) return k.cylX(name, lo, r, len, material);
  if (ax === 1) return k.cylY(name, lo, r, len, material);
  return k.cylZ(name, lo, r, len, material);
}

/** Builds the plant; an earlier one is replaced. Placed in front of the existing model (or at the origin). */
export function buildPlant(input: FormaDocument, spec: PlantSpec, lang: Lang): { result: KitResult; design: PlantDesign; doc: FormaDocument } {
  const doc = withoutPlant(input);
  const ext = extent(doc);
  const origin: V3 = ext ? [ext.x0, 0, ext.z1 + 3] : [0, 0, 0];
  const d = designPlant(spec, origin, lang);
  const k = new Kit(lang);
  const pm = MATS[spec.material].kit;
  const tankMat = spec.material === 'stainless' ? 'stainless' : 'ral7035';
  const { d: D, h: H } = d.tank;
  const tank = (tag: string, name: string) => {
    const [x, yb, z] = d.at[tag];
    const ids = [k.cylY(`${tag} ${L(lang, 'Mantel', 'shell')}`, [x, yb, z], D / 2, H, tankMat), k.cylY(`${tag} ${L(lang, 'Mannloch', 'manhole')}`, [x - D * 0.2, yb + H, z], Math.min(0.25, D * 0.2), 0.08, tankMat)];
    for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) ids.push(k.cylY(L(lang, 'Standfuß', 'leg'), [x + sx * D * 0.38, 0, z + sz * D * 0.38], 0.03, yb, 'steel'));
    k.part(`${tag} ${name} (Ø ${Math.round(D * 1000)} × ${Math.round(H * 1000)} mm)`, ids, { material: tankMat });
  };
  const eq = new Map(d.equipment.map((e) => [e.tag, e.name]));
  tank('T-101', eq.get('T-101')!);
  if (d.at['T-102']) tank('T-102', eq.get('T-102')!);
  // pump with motor on a base frame
  {
    const [x, y, z] = d.at['P-101'];
    const pd = d.lines[1];
    const rc = Math.max(0.12, (pd.od / 1000) * 2);
    const lc = 0.25 + (pd.od / 1000) * 1.5;
    const ids = [k.cylX(L(lang, 'Pumpengehäuse', 'pump casing'), [x, y, z], rc, lc, 'machineBlue'), k.cylX(L(lang, 'Motor', 'motor'), [x + lc + 0.05, y, z], rc * 0.8, 0.3 + d.pump.motor * 0.02, 'machineBlue'), k.box(L(lang, 'Grundrahmen', 'base frame'), [x - 0.05, 0, z - rc - 0.05], [lc + 0.45 + d.pump.motor * 0.02, Math.max(0.05, y - rc), 2 * rc + 0.1], 'steel')];
    ids.push(k.cylY(L(lang, 'Druckstutzen', 'discharge nozzle'), [x + lc / 2, y, z], (pd.od / 1000) / 2, rc, 'machineBlue'));
    k.part(`P-101 ${eq.get('P-101')} ${String(d.pump.motor).replace('.', lang === 'de' ? ',' : '.')} kW, H ${Math.round(d.pump.head)} m`, ids, { material: 'machineBlue' });
  }
  if (d.at['W-101']) {
    const [x, , z] = d.at['W-101'];
    const ids = [k.box(L(lang, 'Plattenpaket', 'plate pack'), [x, 0.05, z - 0.15], [0.4, 0.95, 0.3], 'stainless'), k.box(L(lang, 'Gestellplatte', 'frame plate'), [x - 0.03, 0, z - 0.2], [0.03, 1.1, 0.4], 'ral7035')];
    for (const sx of [0.1, 0.3]) ids.push(k.cylY(L(lang, 'Stutzen', 'nozzle'), [x + sx, 0.95, z], (d.lines[1].od / 1000) / 2, 0.05, 'stainless'));
    k.part(`W-101 ${eq.get('W-101')}`, ids, { material: 'stainless' });
  }
  // pipes, flanges, fittings
  for (const l of d.lines) {
    const r = l.od / 2000;
    const ids: string[] = [];
    l.pts.slice(1).forEach((b, i) => {
      const a = l.pts[i];
      // run the pipe through the bends so corners close
      const dir = [b[0] - a[0], b[1] - a[1], b[2] - a[2]].map((v) => Math.sign(v));
      const a2: V3 = i > 0 ? [a[0] - dir[0] * r, a[1] - dir[1] * r, a[2] - dir[2] * r] : a;
      const b2: V3 = i < l.pts.length - 2 ? [b[0] + dir[0] * r, b[1] + dir[1] * r, b[2] + dir[2] * r] : b;
      ids.push(cylAlong(k, `${l.n} ${L(lang, 'Rohr', 'pipe')}`, a2, b2, r, pm));
    });
    k.part(`${l.no} ${l.name} (${l.od} × ${l.t} mm, ${l.length.toFixed(2)} m)`, ids, { material: pm });
  }
  const valve = (tag: string, kind: 'ball' | 'check' | 'strainer' | 'flowmeter', line: PipeLine) => {
    const at = d.at[tag];
    if (!at) return;
    const fl = FLANGES[line.dn];
    const ftf = (kind === 'flowmeter' ? 0.2 : 0.1) + 2 * (line.od / 1000);
    // direction of the line at that point
    let dir: V3 = [1, 0, 0];
    for (let i = 1; i < line.pts.length; i++) {
      const a = line.pts[i - 1], b = line.pts[i];
      const inside = [0, 1, 2].every((j) => at[j] >= Math.min(a[j], b[j]) - 1e-6 && at[j] <= Math.max(a[j], b[j]) + 1e-6);
      if (inside) {
        const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        dir = [(b[0] - a[0]) / len, (b[1] - a[1]) / len, (b[2] - a[2]) / len];
        break;
      }
    }
    const p0: V3 = [at[0] - (dir[0] * ftf) / 2, at[1] - (dir[1] * ftf) / 2, at[2] - (dir[2] * ftf) / 2];
    const p1: V3 = [at[0] + (dir[0] * ftf) / 2, at[1] + (dir[1] * ftf) / 2, at[2] + (dir[2] * ftf) / 2];
    const b = fl.b / 1000;
    const ids = [
      cylAlong(k, L(lang, 'Flansch', 'flange'), p0, [p0[0] + dir[0] * b, p0[1] + dir[1] * b, p0[2] + dir[2] * b], fl.D / 2000, pm),
      cylAlong(k, L(lang, 'Gehäuse', 'body'), p0, p1, (line.od / 1000) * (kind === 'flowmeter' ? 0.75 : 0.85), kind === 'flowmeter' ? 'machineBlue' : kind === 'check' ? 'black' : pm),
      cylAlong(k, L(lang, 'Flansch', 'flange'), [p1[0] - dir[0] * b, p1[1] - dir[1] * b, p1[2] - dir[2] * b], p1, fl.D / 2000, pm),
    ];
    if (kind === 'ball') ids.push(k.box(L(lang, 'Handhebel', 'lever'), [at[0] - 0.01, at[1] + (dir[1] ? -0.01 : line.od / 1000), at[2] + (dir[1] ? line.od / 1000 : -0.01)], [0.02, dir[1] ? 0.02 : 0.03, dir[1] ? 0.2 : 0.02], 'signalRed'));
    if (kind === 'ball' && !dir[1]) ids.push(k.box(L(lang, 'Handhebel', 'lever'), [at[0] - 0.01, at[1] + line.od / 1000 + 0.03, at[2] - 0.01], [0.2, 0.02, 0.02], 'signalRed'));
    if (kind === 'strainer') ids.push(k.cylY(L(lang, 'Siebtopf', 'screen pot'), [at[0], at[1] - line.od / 1000 - 0.12, at[2]], (line.od / 1000) * 0.5, 0.12, pm));
    if (kind === 'flowmeter') ids.push(k.box(L(lang, 'Messumformer', 'transmitter'), [at[0] + line.od / 1000, at[1] - 0.06, at[2] - 0.06], [0.12, 0.12, 0.12], 'ral7035'));
    const name = kind === 'ball' ? L(lang, 'Kugelhahn', 'Ball valve') : kind === 'check' ? L(lang, 'Rückschlagklappe', 'Swing check valve') : kind === 'strainer' ? L(lang, 'Schmutzfänger (Y-Form)', 'Y-strainer') : L(lang, 'Durchflussmesser magnetisch-induktiv', 'Magnetic flow meter');
    k.part(`${tag} ${name} DN ${line.dn} PN ${spec.pn}`, ids, { material: pm });
  };
  const [suction, discharge, ret] = d.lines;
  valve('V-101', 'ball', suction);
  valve('F-101', 'strainer', suction);
  valve('V-102', 'check', discharge);
  valve('V-103', 'ball', discharge);
  valve('FI-101', 'flowmeter', discharge);
  if (ret) valve('V-104', 'ball', ret);
  // gauges and thermometer on a stub to the front (+z), level switch on the tank
  const gauge = (tag: string, line: PipeLine, thermo = false) => {
    const at = d.at[tag];
    if (!at) return;
    const r = line.od / 2000;
    const ids = [k.cylZ(L(lang, 'Stutzen', 'stub'), [at[0], at[1], at[2] + r - 0.01], 0.01, 0.1, pm), thermo ? k.cylZ(L(lang, 'Zeiger', 'dial'), [at[0], at[1], at[2] + r + 0.09], 0.04, 0.03, 'stainless') : k.cylZ(L(lang, 'Zifferblatt', 'dial'), [at[0], at[1], at[2] + r + 0.09], 0.05, 0.035, 'stainless')];
    k.part(`${tag} ${d.instruments.find((i) => i.tag === tag)?.name ?? ''}`, ids, { material: 'stainless' });
  };
  gauge('PI-101', suction);
  gauge('PI-102', discharge);
  if (ret) gauge('TI-101', ret, true);
  {
    const [x, y, z] = d.at['LSL-101'];
    k.part(`LSL-101 ${d.instruments.find((i) => i.tag === 'LSL-101')?.name}`, [k.cylX(L(lang, 'Schwinggabel', 'vibrating fork'), [x - 0.15, y, z], 0.02, 0.15, 'stainless'), k.box(L(lang, 'Kopf', 'head'), [x - 0.22, y - 0.04, z - 0.04], [0.07, 0.08, 0.08], 'ral7035')], { material: 'stainless' });
  }
  // pipe supports (posts) under the horizontal runs, at most every 3 m, clear of pump and tank
  const posts: string[] = [];
  const pump = d.at['P-101'][0];
  const pumpEnd = pump + 0.25 + (d.lines[1].od / 1000) * 1.5 + 0.9 + d.pump.motor * 0.02;
  for (const l of d.lines.slice(1)) {
    for (let i = 1; i < l.pts.length; i++) {
      const a = l.pts[i - 1], b = l.pts[i];
      if (Math.abs(a[1] - b[1]) > 1e-6 || Math.abs(a[0] - b[0]) < 1.2) continue;
      const xs: number[] = [];
      const lo = l.n === 103 ? pumpEnd + 0.3 : Math.min(a[0], b[0]) + 1.2;
      const hi = Math.max(a[0], b[0]) - 0.5;
      if (l.n === 103) xs.push(d.at['T-101'][0] + d.tank.d / 2 + 0.6);
      if (hi > lo) {
        const n = Math.ceil((hi - lo) / 3);
        for (let j = 0; j <= n; j++) xs.push(n ? lo + ((hi - lo) * j) / n : lo);
      } else if (l.n !== 103) xs.push((Math.min(a[0], b[0]) + Math.max(a[0], b[0])) / 2);
      const h = a[1] - l.od / 2000;
      for (const x of xs) posts.push(k.box(L(lang, 'Rohrhalter', 'pipe support'), [x - 0.03, 0, a[2] - 0.03], [0.06, h, 0.06], 'safetyYellow'));
    }
  }
  if (posts.length) k.part(L(lang, `Rohrhalter (${posts.length} Stück, Stütze 60 × 60)`, `Pipe supports (${posts.length} pcs, post 60 × 60)`), posts, { material: 'safetyYellow', qty: posts.length });
  k.notes.push(...d.notes);
  return { result: k.result(), design: d, doc: { ...doc, plant: spec } };
}

/* ---------------------------------------------------------------- P&ID (ISO 10628-2) */

const W = 420;
const Hs = 297;
const FR = { x0: 20, y0: 10, x1: 410, y1: 287 };
const f = (n: number) => (Math.round(n * 100) / 100).toString();
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ln = (x1: number, y1: number, x2: number, y2: number, cls = '') => `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}"${cls ? ` class="${cls}"` : ''}/>`;
const tx = (x: number, y: number, s: string, cls = 't', anchor: 'start' | 'middle' | 'end' = 'start') => `<text x="${f(x)}" y="${f(y)}" class="${cls}"${anchor !== 'start' ? ` text-anchor="${anchor}"` : ''}>${esc(s)}</text>`;
const poly = (pts: [number, number][], cls = 'pipe') => `<polyline points="${pts.map((p) => `${f(p[0])},${f(p[1])}`).join(' ')}" class="${cls}"/>`;

function sheet(n: number, total: number, title: string, project: string, date: string, lang: Lang, body: string) {
  const T = { x: FR.x1 - 190, y: FR.y1 - 26 };
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${Hs}mm" viewBox="0 0 ${W} ${Hs}" data-sheet="${n}">` +
    `<style>text{font-family:"Helvetica Neue",Arial,sans-serif;fill:#000;stroke:none}.t{font-size:2.8px}.s{font-size:2.3px}.xs{font-size:1.9px}.m{font-size:3.4px;font-weight:600}.b{font-size:4.2px;font-weight:700}.tag{font-size:2.8px;font-weight:700}.inst{font-size:2.4px;font-weight:600}` +
    `line,path,rect,circle,polyline{stroke:#000;stroke-width:0.35;fill:none}.pipe{stroke-width:0.7}.sig{stroke-dasharray:1.5 1;stroke-width:0.3}.frame{stroke-width:0.5}.fill{fill:#000}.open{fill:#fff}.grid{stroke-width:0.2}</style>` +
    `<rect width="${W}" height="${Hs}" fill="#fff" stroke="none"/>` +
    `<rect x="${FR.x0}" y="${FR.y0}" width="${FR.x1 - FR.x0}" height="${FR.y1 - FR.y0}" class="frame"/>` +
    `<rect x="${T.x}" y="${T.y}" width="190" height="26" class="frame"/>` + ln(T.x, T.y + 9, FR.x1, T.y + 9) + ln(T.x + 120, T.y, T.x + 120, T.y + 26) + ln(T.x + 120, T.y + 17, FR.x1, T.y + 17) +
    tx(T.x + 2, T.y + 6.5, project, 'b') + tx(T.x + 2, T.y + 15, title, 'm') + tx(T.x + 2, T.y + 22.5, L(lang, 'R&I-Fließschema · ISO 10628-2 · Kennzeichnung nach IEC 62424', 'P&ID · ISO 10628-2 · tagging after IEC 62424'), 's') +
    tx(T.x + 122, T.y + 6.5, date, 's') + tx(T.x + 122, T.y + 14.5, L(lang, `Blatt ${n} von ${total}`, `Sheet ${n} of ${total}`), 't') + tx(T.x + 122, T.y + 22.5, L(lang, 'aus dem 3D-Modell, FORMA', 'from the 3D model, FORMA'), 's') +
    tx(FR.x0 + 2, FR.y1 - 2.5, L(lang, 'Automatisch erzeugt: Auslegung vor dem Bau durch Fachplaner prüfen (Druckgeräterichtlinie 2014/68/EU, EN 13480, Pumpendatenblatt).', 'Generated automatically: to be checked by a qualified engineer before building (PED 2014/68/EU, EN 13480, pump data sheet).'), 'xs') +
    body +
    `</svg>`
  );
}

/** Flow arrow on a line from a to b at its middle. */
function arrow(a: [number, number], b: [number, number]) {
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
  const s = 2;
  return `<path d="M${f(mx + ux * s)} ${f(my + uy * s)} L${f(mx - ux * s - uy * s * 0.6)} ${f(my - uy * s + ux * s * 0.6)} L${f(mx - ux * s + uy * s * 0.6)} ${f(my - uy * s - ux * s * 0.6)} Z" class="fill"/>`;
}

/** Valve (bow tie), on a horizontal or vertical line; ball valve with a dot, check valve with a bar. */
function valveSym(x: number, y: number, vertical: boolean, kind: 'ball' | 'check' | 'gate') {
  const a = 3, h = 2;
  const p = vertical ? `M${f(x - h)} ${f(y - a)} L${f(x + h)} ${f(y - a)} L${f(x - h)} ${f(y + a)} L${f(x + h)} ${f(y + a)} Z` : `M${f(x - a)} ${f(y - h)} L${f(x - a)} ${f(y + h)} L${f(x + a)} ${f(y - h)} L${f(x + a)} ${f(y + h)} Z`;
  let s = `<path d="${p}" class="open"/>`;
  if (kind === 'ball') s += `<circle cx="${f(x)}" cy="${f(y)}" r="0.9" class="fill"/>`;
  if (kind === 'check') s += vertical ? ln(x - h - 1, y - a, x + h + 1, y - a) : ln(x + a, y - h - 1, x + a, y + h + 1);
  return s;
}

function bubble(x: number, y: number, tag: string, toX: number, toY: number) {
  const [letters, num] = tag.split('-');
  return ln(x, y, toX, toY, 'grid') + `<circle cx="${f(x)}" cy="${f(y)}" r="5" class="open"/>` + tx(x, y - 0.4, letters, 'inst', 'middle') + tx(x, y + 2.6, num, 'xs', 'middle');
}

function vessel(x: number, yTop: number, w: number, h: number) {
  const r = w / 2;
  return `<path d="M${f(x - r)} ${f(yTop + 4)} Q${f(x - r)} ${f(yTop)} ${f(x)} ${f(yTop)} Q${f(x + r)} ${f(yTop)} ${f(x + r)} ${f(yTop + 4)} L${f(x + r)} ${f(yTop + h - 4)} Q${f(x + r)} ${f(yTop + h)} ${f(x)} ${f(yTop + h)} Q${f(x - r)} ${f(yTop + h)} ${f(x - r)} ${f(yTop + h - 4)} Z" class="open"/>`;
}

export function pidSheets(design: PlantDesign, project: string, lang: Lang, date = new Date().toISOString().slice(0, 10)): { title: string; svg: string }[] {
  const d = design;
  const circuit = d.spec.kind === 'circuit';
  const [suction, discharge, ret] = d.lines;
  const fmt = (v: number, n = 1) => (lang === 'de' ? v.toFixed(n).replace('.', ',') : v.toFixed(n));
  let b = '';
  // positions on the sheet
  const T1 = { x: 70, top: 120, w: 32, h: 50 };
  const yS = 162;
  const P = { x: 170, y: yS, r: 7 };
  const yR = 70;
  const xEnd = circuit ? 300 : 330;
  // T-101
  b += vessel(T1.x, T1.top, T1.w, T1.h) + tx(T1.x, T1.top + T1.h + 6, 'T-101', 'tag', 'middle') + tx(T1.x, T1.top + T1.h + 9.5, d.equipment[0].name, 's', 'middle') + tx(T1.x, T1.top + T1.h + 12.5, `Ø ${Math.round(d.tank.d * 1000)} × ${Math.round(d.tank.h * 1000)} mm`, 'xs', 'middle');
  // suction line
  const s0: [number, number] = [T1.x + T1.w / 2, yS];
  const s1: [number, number] = [P.x - P.r, yS];
  b += poly([s0, s1]) + arrow([s0[0] + 2, yS], [s0[0] + 20, yS]);
  b += valveSym(110, yS, false, 'ball') + tx(110, yS - 5, 'V-101', 'xs', 'middle');
  b += `<rect x="126" y="${yS - 3}" width="7" height="6" class="open"/>` + ln(126, yS + 3, 133, yS - 3, 'sig') + tx(129.5, yS - 5, 'F-101', 'xs', 'middle');
  b += bubble(150, yS - 16, 'PI-101', 150, yS);
  b += tx(T1.x + T1.w / 2 + 4, yS + 5, suction.no, 'xs');
  // pump
  b += `<circle cx="${P.x}" cy="${P.y}" r="${P.r}" class="open"/>` + ln(P.x - P.r * 0.6, P.y + P.r * 0.8, P.x, P.y - P.r) + ln(P.x + P.r * 0.6, P.y + P.r * 0.8, P.x, P.y - P.r);
  b += tx(P.x, P.y + P.r + 6, 'P-101', 'tag', 'middle') + tx(P.x, P.y + P.r + 9.5, `${fmt(d.pump.q, 0)} m³/h · H ${fmt(d.pump.head)} m · ${fmt(d.pump.motor, d.pump.motor < 1 ? 2 : 1)} kW`, 'xs', 'middle');
  // discharge up and along the rack
  const xd = P.x;
  const d0: [number, number] = [xd, P.y - P.r];
  b += poly([d0, [xd, yR], [xEnd, yR], [xEnd, circuit ? 130 : 120]]);
  b += arrow([xd, 140], [xd, 125]) + arrow([220, yR], [260, yR]);
  b += valveSym(xd, 140, true, 'check') + tx(xd + 4, 141, 'V-102', 'xs');
  b += valveSym(xd, 120, true, 'ball') + tx(xd + 4, 121, 'V-103', 'xs');
  b += bubble(xd - 16, 105, 'PI-102', xd, 105);
  b += `<rect x="${xd - 2.5}" y="86" width="5" height="8" class="open"/>` + bubble(xd + 16, 90, 'FI-101', xd + 2.5, 90);
  b += tx(200, yR - 2, discharge.no, 'xs');
  // signal line: dry-run protection LSL-101 → P-101 (dashed)
  b += bubble(T1.x - T1.w / 2 - 12, T1.top + T1.h - 8, 'LSL-101', T1.x - T1.w / 2, T1.top + T1.h - 8);
  b += poly([[T1.x - T1.w / 2 - 12, T1.top + T1.h - 3], [T1.x - T1.w / 2 - 12, 205], [P.x, 205], [P.x, P.y + P.r + 10]], 'sig');
  b += tx(P.x - 40, 203, L(lang, 'Trockenlaufschutz: Pumpe aus', 'dry-run protection: pump off'), 'xs');
  if (circuit) {
    // heat exchanger
    const Wx = xEnd + 8, Wy = 145;
    b += `<circle cx="${Wx}" cy="${Wy}" r="12" class="open"/>` + poly([[Wx - 12, Wy], [Wx - 7, Wy - 5], [Wx - 2, Wy + 5], [Wx + 3, Wy - 5], [Wx + 8, Wy + 5], [Wx + 12, Wy]], '');
    b += poly([[xEnd, 130], [xEnd, Wy - 9]]);
    b += tx(Wx, Wy + 18, 'W-101', 'tag', 'middle') + tx(Wx, Wy + 21.5, d.equipment.find((e) => e.tag === 'W-101')!.name, 's', 'middle');
    b += tx(Wx + 16, Wy - 2, L(lang, '← Kühlmedium / Verbraucher', '← cooling medium / consumer'), 'xs');
    // return to T-101 top
    const xo = Wx + 8;
    const yR2 = 50;
    b += poly([[xo, Wy - 9.5], [xo, yR2], [T1.x, yR2], [T1.x, T1.top]]);
    b += arrow([250, yR2], [210, yR2]) + arrow([T1.x, 80], [T1.x, 100]);
    b += valveSym(xo, 115, true, 'ball') + tx(xo + 4, 116, 'V-104', 'xs');
    b += bubble(xo + 16, 95, 'TI-101', xo, 95);
    b += tx(200, yR2 - 2, ret.no, 'xs');
  } else {
    const T2 = { x: xEnd, top: 120, w: 32, h: 50 };
    b += vessel(T2.x, T2.top, T2.w, T2.h) + tx(T2.x, T2.top + T2.h + 6, 'T-102', 'tag', 'middle') + tx(T2.x, T2.top + T2.h + 9.5, d.equipment.find((e) => e.tag === 'T-102')!.name, 's', 'middle');
    b += arrow([xEnd, 90], [xEnd, 110]);
  }
  // design box
  const by = 225;
  b += tx(FR.x0 + 6, by, L(lang, 'Auslegung', 'Design'), 'm');
  const lines = [
    `${d.spec.flow} m³/h · ${d.spec.medium === 'water' ? L(lang, 'Wasser', 'water') : L(lang, 'Wasser-Glykol 30 %', 'water-glycol 30 %')} · PN ${d.spec.pn} · ${MATS[d.spec.material].name}`,
    L(lang, `Pumpe: H ≈ ${fmt(d.pump.head)} m, Wellenleistung ≈ ${fmt(d.pump.power, 2)} kW, Motor ${fmt(d.pump.motor, d.pump.motor < 1 ? 2 : 1)} kW, NPSH vorhanden ≈ ${fmt(d.pump.npsha)} m`, `Pump: H ≈ ${fmt(d.pump.head)} m, shaft power ≈ ${fmt(d.pump.power, 2)} kW, motor ${fmt(d.pump.motor, d.pump.motor < 1 ? 2 : 1)} kW, NPSH available ≈ ${fmt(d.pump.npsha)} m`),
    ...d.lines.map((l) => `${l.no}: v = ${fmt(l.v, 2)} m/s, Δp = ${fmt(l.dp / 1e5, 2)} bar`),
  ];
  lines.forEach((s, i) => (b += tx(FR.x0 + 6, by + 5 + i * 3.6, s, 's')));
  const sheets = [{ title: L(lang, 'R&I-Fließschema', 'P&ID'), body: b }];

  // line list and equipment list
  let t = '';
  const cols = [0, 52, 92, 112, 132, 152, 170, 188, 206];
  const head = [L(lang, 'Leitung', 'Line'), L(lang, 'von → nach', 'from → to'), 'DN', 'Ø × s mm', L(lang, 'Länge m', 'Length m'), 'v m/s', 'Re', 'λ', 'Δp bar'];
  const y0 = 26;
  t += tx(FR.x0 + 6, y0 - 6, L(lang, 'Rohrleitungsliste', 'Line list'), 'm');
  head.forEach((h, i) => (t += tx(FR.x0 + 6 + cols[i], y0, h, 'tag')));
  t += ln(FR.x0 + 6, y0 + 1.5, FR.x0 + 6 + 222, y0 + 1.5);
  d.lines.forEach((l, r) => {
    const y = y0 + 6 + r * 5;
    [l.no, `${l.from} → ${l.to}`, String(l.dn), `${fmt(l.od)} × ${fmt(l.t)}`, fmt(l.length, 2), fmt(l.v, 2), String(Math.round(l.re)), fmt(l.lambda, 4), fmt(l.dp / 1e5, 3)].forEach((v, i) => (t += tx(FR.x0 + 6 + cols[i], y, v, 's')));
  });
  let y = y0 + 12 + d.lines.length * 5;
  t += tx(FR.x0 + 6, y, L(lang, 'Ausrüstung, Armaturen und Messstellen', 'Equipment, valves and instruments'), 'm');
  y += 6;
  const items: [string, string][] = [
    ...d.equipment.map((e) => [e.tag, e.name] as [string, string]),
    ['V-101', L(lang, `Kugelhahn DN ${suction.dn} PN ${d.spec.pn}`, `Ball valve DN ${suction.dn} PN ${d.spec.pn}`)],
    ['F-101', L(lang, `Schmutzfänger Y-Form DN ${suction.dn}`, `Y-strainer DN ${suction.dn}`)],
    ['V-102', L(lang, `Rückschlagklappe DN ${discharge.dn}`, `Swing check valve DN ${discharge.dn}`)],
    ['V-103', L(lang, `Kugelhahn DN ${discharge.dn} PN ${d.spec.pn}`, `Ball valve DN ${discharge.dn} PN ${d.spec.pn}`)],
    ...(ret ? [['V-104', L(lang, `Kugelhahn DN ${ret.dn} PN ${d.spec.pn}`, `Ball valve DN ${ret.dn} PN ${d.spec.pn}`)] as [string, string]] : []),
    ...d.instruments.map((i) => [i.tag, i.name] as [string, string]),
  ];
  for (const [tag, name] of items) {
    t += tx(FR.x0 + 6, y, tag, 'tag') + tx(FR.x0 + 30, y, name, 's');
    y += 4.4;
  }
  y += 4;
  t += tx(FR.x0 + 6, y, L(lang, 'Hinweise', 'Notes'), 'm');
  y += 5;
  for (const n of d.notes.slice(-4)) {
    t += tx(FR.x0 + 6, y, n.length > 190 ? n.slice(0, 189) + '…' : n, 'xs');
    y += 3.6;
  }
  sheets.push({ title: L(lang, 'Rohrleitungs- und Ausrüstungsliste', 'Line and equipment list'), body: t });
  return sheets.map((s, i) => ({ title: s.title, svg: sheet(i + 1, sheets.length, s.title, project, date, lang, s.body) }));
}

export function lineListCsv(design: PlantDesign, lang: Lang): string {
  const head = lang === 'de' ? 'Leitung;von;nach;DN;Außen-Ø mm;Wand mm;Länge m;v m/s;Re;Lambda;Druckverlust bar' : 'line;from;to;DN;OD mm;wall mm;length m;v m/s;Re;lambda;pressure drop bar';
  const n = (v: number, d: number) => (lang === 'de' ? v.toFixed(d).replace('.', ',') : v.toFixed(d));
  return [head, ...design.lines.map((l) => [l.no, l.from, l.to, l.dn, n(l.od, 1), n(l.t, 1), n(l.length, 2), n(l.v, 2), Math.round(l.re), n(l.lambda, 4), n(l.dp / 1e5, 3)].join(';'))].join('\n');
}
