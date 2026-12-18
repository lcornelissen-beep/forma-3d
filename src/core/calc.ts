/**
 * Engineering calculators for product development (all inputs and outputs in mm, N, Nm, MPa, min⁻¹):
 * tolerance stack (worst case and statistical), bolted joint (simplified after VDI 2230),
 * rolling bearing life (ISO 281), shaft strength and twist. Formulas follow the usual machine element
 * textbooks; results are estimates for the design stage, not a replacement for a full verification.
 */
import { METRIC_COARSE, nominalOf } from './threads';
import { DG } from './toolbox/elements';

// ---------- tolerance stack ----------

export interface StackLink {
  name: string;
  /** +1 adds to the closing dimension, −1 subtracts */
  dir: 1 | -1;
  nominal: number;
  /** upper and lower deviation (mm) */
  upper: number;
  lower: number;
}

export interface StackResult {
  nominal: number;
  /** worst case */
  max: number;
  min: number;
  tolWorst: number;
  /** statistical (root sum square, each link normal with ±3σ = its tolerance) */
  mean: number;
  tolRss: number;
  maxRss: number;
  minRss: number;
}

export function toleranceStack(links: StackLink[]): StackResult {
  let nominal = 0;
  let max = 0;
  let min = 0;
  let mean = 0;
  let sq = 0;
  for (const l of links) {
    nominal += l.dir * l.nominal;
    // a subtracted link makes the closing dimension largest at its own lower limit
    max += l.dir > 0 ? l.nominal + l.upper : -(l.nominal + l.lower);
    min += l.dir > 0 ? l.nominal + l.lower : -(l.nominal + l.upper);
    mean += l.dir * (l.nominal + (l.upper + l.lower) / 2);
    sq += (l.upper - l.lower) ** 2;
  }
  const tolRss = Math.sqrt(sq);
  return { nominal, max, min, tolWorst: max - min, mean, tolRss, maxRss: mean + tolRss / 2, minRss: mean - tolRss / 2 };
}

// ---------- bolted joint ----------

export const BOLT_CLASSES = ['8.8', '10.9', '12.9'] as const;
export type BoltClass = (typeof BOLT_CLASSES)[number];

/** Minimum 0.2 % proof stress Rp0.2 (MPa) after ISO 898-1. */
export function proofStress(cls: BoltClass, d: number): number {
  if (cls === '8.8') return d <= 16 ? 640 : 660;
  return cls === '10.9' ? 940 : 1100;
}

export interface BoltInput {
  size: string;
  cls: BoltClass;
  /** friction in the thread and under the head */
  muG: number;
  muK: number;
  /** axial working load and transverse load per bolt (N) */
  FA: number;
  FQ: number;
  /** friction between the clamped parts and number of joint faces that carry FQ */
  muT: number;
  q: number;
  /** tightening factor: torque wrench 1.6, angle or yield controlled 1.2, impact driver 2.5 */
  alphaA: number;
}

export interface BoltResult {
  d: number;
  P: number;
  d2: number;
  d3: number;
  As: number;
  Rp: number;
  /** permissible assembly preload (90 % of the yield under tightening, N) and its torque (Nm) */
  FMzul: number;
  MA: number;
  /** smallest preload after scatter (αA) and settling (10 %) */
  FMmin: number;
  /** clamp load the joint needs (N) */
  FKerf: number;
  safety: number;
  /** stress in the bolt under preload plus its share of FA, against Rp0.2 */
  boltOk: boolean;
}

/** Load factor Φ: share of the axial load that goes into the bolt (typical value for a stiff steel joint). */
export const LOAD_FACTOR = 0.15;

export function boltJoint(i: BoltInput): BoltResult | null {
  const P = METRIC_COARSE[i.size];
  if (!P) return null;
  const d = nominalOf(i.size);
  const d2 = d - 0.6495 * P;
  const d3 = d - 1.2269 * P;
  const dS = (d2 + d3) / 2;
  const As = (Math.PI / 4) * dS * dS;
  const Rp = proofStress(i.cls, d);
  const nu = 0.9;
  const k = 1.5 * (d2 / dS) * (P / (Math.PI * d2) + 1.155 * i.muG);
  const FMzul = (As * nu * Rp) / Math.sqrt(1 + 3 * k * k);
  // mean friction diameter under the head: between the head bearing face (≈ 1.5·d) and the clearance hole (≈ 1.1·d)
  const DKm = 1.3 * d;
  const MA = (FMzul * (0.16 * P + 0.58 * d2 * i.muG + (DKm / 2) * i.muK)) / 1000;
  const FMmin = (FMzul / Math.max(1, i.alphaA)) * 0.9;
  const FKerf = i.FQ / Math.max(1e-9, i.q * i.muT) + i.FA * (1 - LOAD_FACTOR);
  const safety = FKerf > 0 ? FMmin / FKerf : Infinity;
  const boltOk = FMzul + LOAD_FACTOR * i.FA <= As * Rp;
  return { d, P, d2, d3, As, Rp, FMzul, MA, FMmin, FKerf, safety, boltOk };
}

// ---------- rolling bearing life ----------

/** Deep groove ball bearings with load ratings from the parts library. */
export const BEARINGS = Object.entries(DG)
  .filter(([, v]) => v[3] !== undefined && v[4] !== undefined)
  .map(([code, v]) => ({ code, d: v[0], D: v[1], B: v[2], C: v[3]! * 1000, C0: v[4]! * 1000 }));

/** ISO 281 radial deep groove ball bearings: f0·Fa/C0 → e, Y (X = 0.56 when Fa/Fr > e). */
const EY: [number, number, number][] = [
  [0.172, 0.19, 2.3], [0.345, 0.22, 1.99], [0.689, 0.26, 1.71], [1.03, 0.28, 1.55], [1.38, 0.3, 1.45],
  [2.07, 0.34, 1.31], [3.45, 0.38, 1.15], [5.17, 0.42, 1.04], [6.89, 0.44, 1],
];

export interface BearingResult {
  C: number;
  C0: number;
  e: number;
  X: number;
  Y: number;
  /** equivalent dynamic and static load (N) */
  P: number;
  P0: number;
  /** basic rating life in million revolutions and hours */
  L10: number;
  L10h: number;
  /** static safety C0/P0 */
  s0: number;
}

export function bearingLife(code: string, Fr: number, Fa: number, n: number, f0 = 13): BearingResult | null {
  const b = BEARINGS.find((x) => x.code === code);
  if (!b || !(Fr >= 0) || !(Fa >= 0) || Fr + Fa <= 0) return null;
  const r = (f0 * Fa) / b.C0;
  let e = EY[0][1];
  let Y = EY[0][2];
  if (r >= EY[EY.length - 1][0]) [e, Y] = [EY[EY.length - 1][1], EY[EY.length - 1][2]];
  else if (r > EY[0][0]) {
    const j = EY.findIndex((row) => row[0] >= r);
    const [a, c] = [EY[j - 1], EY[j]];
    const t = (r - a[0]) / (c[0] - a[0]);
    e = a[1] + t * (c[1] - a[1]);
    Y = a[2] + t * (c[2] - a[2]);
  }
  const axialCounts = Fr === 0 || Fa / Fr > e;
  const X = axialCounts ? 0.56 : 1;
  const Yu = axialCounts ? Y : 0;
  const P = X * Fr + Yu * Fa;
  const P0 = Math.max(Fr, 0.6 * Fr + 0.5 * Fa);
  const L10 = (b.C / P) ** 3;
  const L10h = n > 0 ? (L10 * 1e6) / (60 * n) : Infinity;
  return { C: b.C, C0: b.C0, e, X, Y: Yu, P, P0, L10, L10h, s0: b.C0 / P0 };
}

// ---------- shaft ----------

/** Guide values (MPa): yield Re, fatigue strength under reversed bending σbW, shear modulus G. */
export const SHAFT_MATERIALS = {
  S235JR: { Re: 235, sbw: 180, G: 81000 },
  E295: { Re: 295, sbw: 245, G: 81000 },
  C45E: { Re: 490, sbw: 350, G: 81000 },
  '42CrMo4': { Re: 900, sbw: 550, G: 81000 },
  '1.4301': { Re: 210, sbw: 210, G: 77000 },
} as const;
export type ShaftMaterial = keyof typeof SHAFT_MATERIALS;

export interface ShaftResult {
  /** torsion and bending stress, equivalent stress (MPa) */
  tau: number;
  sigma: number;
  sigmaV: number;
  /** safety against yield (static) and against fatigue (reversed bending, steady torque, no notch factors) */
  safetyYield: number;
  safetyFatigue: number;
  /** angle of twist over the length (degrees) */
  twist: number;
  /** smallest diameter for a fatigue safety of 2 (mm) */
  dMin: number;
}

/** Ratio of the bending fatigue to the torsion strength for reversed bending and steady torque (Bach). */
const ALPHA0 = 0.7;

export function shaftCheck(dMm: number, T: number, M: number, mat: ShaftMaterial, L: number): ShaftResult | null {
  const m = SHAFT_MATERIALS[mat];
  if (!m || !(dMm > 0)) return null;
  const Tn = Math.abs(T) * 1000;
  const Mn = Math.abs(M) * 1000;
  const Wt = (Math.PI * dMm ** 3) / 16;
  const Wb = (Math.PI * dMm ** 3) / 32;
  const tau = Tn / Wt;
  const sigma = Mn / Wb;
  const sigmaV = Math.sqrt(sigma ** 2 + 3 * (ALPHA0 * tau) ** 2);
  const sigmaStatic = Math.sqrt(sigma ** 2 + 3 * tau ** 2);
  const Ip = (Math.PI * dMm ** 4) / 32;
  const twist = ((Tn * L) / (m.G * Ip)) * (180 / Math.PI);
  const Mv = Math.sqrt(Mn ** 2 + 0.75 * (ALPHA0 * Tn) ** 2);
  const dMin = Math.cbrt((32 * Mv) / (Math.PI * (m.sbw / 2)));
  return {
    tau,
    sigma,
    sigmaV,
    safetyYield: sigmaStatic > 0 ? m.Re / sigmaStatic : Infinity,
    safetyFatigue: sigmaV > 0 ? m.sbw / sigmaV : Infinity,
    twist,
    dMin,
  };
}
