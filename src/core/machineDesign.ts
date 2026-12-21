/**
 * Machine design the way an engineer sizes a drive, from the load to the parts: load torque and power →
 * IEC motor and gear ratio → service factor → shaft ⌀ (fatigue, C45E) → parallel key (DIN 6885, surface
 * pressure) → bearing units (ISO 281 life) → coupling. Also pneumatic cylinders (ISO 15552: force,
 * air, buckling) and ball screw axes (speed, acceleration, torque, rail life). Textbook formulas
 * (Roloff/Matek, Decker, Haberhauer) for the design stage; values are rounded the way catalogues are.
 */
import { shaftCheck } from './calc';
import { iecFor, gearShaftFor, keyFor, ISO15552, boreFor, UCP_UNITS, UCF_UNITS, unitFor, RAILS } from './machineElements';

type Lang = 'de' | 'en';
const G = 9.81;
const STD_D = [20, 25, 30, 35, 40, 45, 50, 55, 60];
const f = (v: number, lang: Lang, d = 1) => {
  const p = 10 ** d;
  return String(Math.round(v * p) / p).replace('.', lang === 'de' ? ',' : '.');
};
const L = (lang: Lang, de: string, en: string) => (lang === 'de' ? de : en);

export interface DriveInput {
  /** what is driven */
  kind: 'conveyor' | 'roller' | 'lift' | 'turntable';
  /** moved mass (kg): goods + belt/carriage; for a roller the radial load mass */
  mass?: number;
  /** speed: conveyor/lift m/s */
  speed?: number;
  /** drum / roller / rope drum ⌀ (m) */
  drum?: number;
  /** known output torque (Nm) and speed (min⁻¹) instead of the above */
  torque?: number;
  rpm?: number;
  /** friction coefficient belt on slide bed (0.3) or rolling (0.03) */
  mu?: number;
  /** incline of a conveyor (degrees) */
  incline?: number;
  /** time to reach speed (s) */
  accel?: number;
  /** radial load on the shaft from belt pull / weights (N); default from the drive */
  radial?: number;
  /** bearing span (m) */
  span?: number;
  /** hours per day (service factor) */
  hours?: number;
  /** coupling: foot gear motor + coupling + pillow blocks; hollow: shaft-mounted gear unit, flange bearings */
  mount?: 'coupling' | 'hollow';
}

export interface DriveDesign {
  T: number;
  Tpeak: number;
  n2: number;
  P: number;
  motor: ReturnType<typeof iecFor>;
  i: number;
  fB: number;
  d2: number;
  shaft: number;
  shaftSafety: number;
  key: { b: number; h: number; l: number; p: number };
  bearing: { code: string; L10h: number; C: number };
  notes: string[];
}

/** Sizes a geared drive for a conveyor, roller, hoist or turntable. */
export function designDrive(i: DriveInput, lang: Lang = 'de'): DriveDesign {
  const notes: string[] = [];
  const m = i.mass ?? 0;
  const D = i.drum ?? 0.1;
  let F = 0;
  let T: number;
  let n2: number;
  if (i.torque && i.rpm) {
    T = i.torque;
    n2 = i.rpm;
    notes.push(L(lang, `Vorgabe: Abtriebsmoment ${f(T, lang)} Nm bei ${f(n2, lang)} min⁻¹.`, `Given: output torque ${f(T, lang)} Nm at ${f(n2, lang)} rpm.`));
  } else {
    const v = i.speed ?? 0.2;
    const a = (i.incline ?? 0) * (Math.PI / 180);
    const mu = i.mu ?? (i.kind === 'conveyor' ? 0.3 : 0.03);
    F = i.kind === 'lift' ? m * G : m * G * (mu * Math.cos(a) + Math.sin(a));
    T = (F * D) / 2;
    n2 = (v * 60) / (Math.PI * D);
    notes.push(
      i.kind === 'lift'
        ? L(lang, `Hubkraft F = m·g = ${f(m, lang, 0)} kg · 9,81 = ${f(F, lang, 0)} N.`, `Lifting force F = m·g = ${f(m, lang, 0)} kg · 9.81 = ${f(F, lang, 0)} N.`)
        : L(lang, `Zugkraft F = m·g·(µ·cos α + sin α) = ${f(m, lang, 0)} kg · 9,81 · (${f(mu, lang, 2)}·cos ${f(i.incline ?? 0, lang, 0)}° + sin ${f(i.incline ?? 0, lang, 0)}°) = ${f(F, lang, 0)} N.`, `Pull F = m·g·(µ·cos α + sin α) = ${f(m, lang, 0)} kg · 9.81 · (${f(mu, lang, 2)}·cos ${f(i.incline ?? 0, lang, 0)}° + sin ${f(i.incline ?? 0, lang, 0)}°) = ${f(F, lang, 0)} N.`),
      L(lang, `Lastmoment T = F·D/2 = ${f(T, lang)} Nm, Drehzahl n₂ = v/(π·D) = ${f(n2, lang)} min⁻¹ (v = ${f(v, lang, 2)} m/s, D = ${f(D * 1000, lang, 0)} mm).`, `Load torque T = F·D/2 = ${f(T, lang)} Nm, speed n₂ = v/(π·D) = ${f(n2, lang)} rpm (v = ${f(v, lang, 2)} m/s, D = ${f(D * 1000, lang, 0)} mm).`),
    );
  }
  // acceleration: rotating + linear inertia over the start time
  const ta = i.accel ?? 1;
  const w2 = (2 * Math.PI * n2) / 60;
  const Ta = m > 0 ? (m * (D / 2) ** 2 * w2) / ta : 0.2 * T;
  const Tpeak = T + Ta;
  const eta = 0.94 * 0.99; // two-stage helical gear unit, coupling
  const P = (Tpeak * w2) / eta / 1000;
  const motor = iecFor(P * 1.1);
  const ratio = motor.n / n2;
  const T2n = (9550 * motor.kw * eta) / n2;
  const fB = T2n / Math.max(T, 1e-6);
  const hours = i.hours ?? 16;
  const fBreq = hours > 16 ? 1.5 : hours > 8 ? 1.3 : 1.1;
  notes.push(
    L(lang, `Beschleunigen in ${f(ta, lang)} s: +${f(Ta, lang)} Nm, Spitze ${f(Tpeak, lang)} Nm. Leistung P = T·ω/η = ${f(P, lang, 2)} kW (η = ${f(eta, lang, 2)}) → Motor IEC ${motor.frame}, ${f(motor.kw, lang, 2)} kW, ${motor.n} min⁻¹ (4-polig, IE3).`, `Accelerating in ${f(ta, lang)} s: +${f(Ta, lang)} Nm, peak ${f(Tpeak, lang)} Nm. Power P = T·ω/η = ${f(P, lang, 2)} kW (η = ${f(eta, lang, 2)}) → motor IEC ${motor.frame}, ${f(motor.kw, lang, 2)} kW, ${motor.n} rpm (4-pole, IE3).`),
    L(lang, `Getriebe i = ${f(ratio, lang)} (zweistufig Stirnrad), Nennmoment ${f(T2n, lang, 0)} Nm, Betriebsfaktor f_B = ${f(fB, lang, 2)} (nötig ≥ ${f(fBreq, lang, 1)} bei ${hours} h/Tag) ${fB >= fBreq ? '✓' : L(lang, '→ größere Getriebebaugröße wählen', '→ choose a larger gear unit')}.`, `Gear unit i = ${f(ratio, lang)} (two-stage helical), rated torque ${f(T2n, lang, 0)} Nm, service factor f_B = ${f(fB, lang, 2)} (needs ≥ ${f(fBreq, lang, 1)} at ${hours} h/day) ${fB >= fBreq ? '✓' : '→ choose a larger gear unit'}.`),
  );
  // shaft: torque from the motor (stall ≈ 2.2 × rated at the shaft as the worst case is left to the clutch)
  const span = i.span ?? 0.5;
  const Fr = i.radial ?? Math.max(2 * F, m * G * 0.5, (2 * Tpeak) / D);
  const M = (Fr * span) / 4;
  let d = Math.max(STD_D[0], gearShaftFor(T2n * 1.0));
  let sc = shaftCheck(d, Tpeak, M, 'C45E', span * 1000);
  for (const dd of STD_D) {
    if (dd < d) continue;
    const r = shaftCheck(dd, Tpeak, M, 'C45E', span * 1000);
    if (r && r.safetyFatigue >= 2) {
      d = dd;
      sc = r;
      break;
    }
  }
  notes.push(L(lang, `Welle C45E: T = ${f(Tpeak, lang)} Nm, Biegung M = F_r·l/4 = ${f(M, lang)} Nm (F_r = ${f(Fr, lang, 0)} N, l = ${f(span * 1000, lang, 0)} mm) → d_min = ${f(sc?.dMin ?? 0, lang)} mm, gewählt Ø${d} k6, Sicherheit Dauerfestigkeit ${f(sc?.safetyFatigue ?? 0, lang, 1)} (≥ 2).`, `Shaft C45E: T = ${f(Tpeak, lang)} Nm, bending M = F_r·l/4 = ${f(M, lang)} Nm (F_r = ${f(Fr, lang, 0)} N, l = ${f(span * 1000, lang, 0)} mm) → d_min = ${f(sc?.dMin ?? 0, lang)} mm, chosen Ø${d} k6, fatigue safety ${f(sc?.safetyFatigue ?? 0, lang, 1)} (≥ 2).`));
  // key: surface pressure on the hub, p_zul 90 MPa (steel hub), length rounded up to standard steps
  // key on the coupling seat (one step smaller than the bearing seats), or in the hollow shaft of the gear unit
  const hollow = i.mount === 'hollow';
  const dk = hollow ? d : d - 5;
  const kk = keyFor(dk);
  const pAllow = 90;
  const lMin = (2 * Tpeak * 1000) / (dk * (kk.h - kk.t1) * pAllow) + kk.b;
  const KEY_L = [14, 16, 18, 20, 22, 25, 28, 32, 36, 40, 45, 50, 56, 63, 70, 80, 90, 100];
  const l = KEY_L.find((x) => x >= Math.max(lMin, dk * 0.8)) ?? 100;
  const p = (2 * Tpeak * 1000) / (dk * (kk.h - kk.t1) * (l - kk.b));
  notes.push(L(lang, `Passfeder DIN 6885 A ${kk.b}×${kk.h}×${l} ${hollow ? L(lang, 'in der Hohlwelle des Aufsteckgetriebes', 'in the hollow shaft of the gear unit') : L(lang, 'auf dem Kupplungssitz', 'on the coupling seat')} Ø${dk}: Flächenpressung p = 2T/(d·(h−t₁)·l_tr) = ${f(p, lang, 0)} MPa ≤ ${pAllow} MPa (Stahlnabe) ✓.`, `Key DIN 6885 A ${kk.b}×${kk.h}×${l} ${hollow ? 'in the hollow shaft of the gear unit' : 'on the coupling seat'} Ø${dk}: surface pressure p = 2T/(d·(h−t₁)·l_eff) = ${f(p, lang, 0)} MPa ≤ ${pAllow} MPa (steel hub) ✓.`));
  // bearings: each takes half the radial load, ISO 281 life ≥ 20 000 h
  const table: Record<string, (number | string)[]> = hollow ? UCF_UNITS : UCP_UNITS;
  const cIdx = hollow ? 6 : 9;
  let code = unitFor(table, d);
  let C = table[code][cIdx] as number;
  const Pb = Fr / 2;
  const life = (c: number) => ((c * 1000) / Math.max(Pb, 1)) ** 3 * (1e6 / (60 * Math.max(n2, 1)));
  for (const key of Object.keys(table)) {
    if ((table[key][0] as number) < d) continue;
    code = key;
    C = table[key][cIdx] as number;
    if (life(C) >= 20000) break;
  }
  const L10h = life(C);
  const kind = hollow ? L(lang, 'Flanschlager', 'flange bearing') : L(lang, 'Stehlager', 'pillow block');
  notes.push(L(lang, `Lager: 2 × ${kind} ${code} (C = ${f(C, lang)} kN), P = ${f(Pb, lang, 0)} N je Lager → L₁₀h = (C/P)³·10⁶/(60·n) = ${L10h > 1e6 ? '> 1 Mio.' : f(L10h, lang, 0)} h (Ziel ≥ 20 000 h) ${L10h >= 20000 ? '✓' : '✗'}.`, `Bearings: 2 × ${kind} ${code} (C = ${f(C, lang)} kN), P = ${f(Pb, lang, 0)} N each → L₁₀h = (C/P)³·10⁶/(60·n) = ${L10h > 1e6 ? '> 1 million' : f(L10h, lang, 0)} h (target ≥ 20,000 h) ${L10h >= 20000 ? '✓' : '✗'}.`));
  notes.push(
    hollow
      ? L(lang, `Antrieb: Aufsteckgetriebemotor direkt auf der Trommelwelle Ø${d}, Drehmomentstütze mit Gummipuffer nimmt das Reaktionsmoment auf (keine Kupplung, keine Fluchtfehler).`, `Drive: shaft-mounted gear motor directly on the drum shaft Ø${d}, a torque arm with rubber buffer takes the reaction torque (no coupling, no misalignment).`)
      : L(lang, `Kupplung: elastische Klauenkupplung (Zahnkranz 92 Shore A) zwischen Getriebe Ø${gearShaftFor(T2n)} und Welle Ø${dk}, gleicht Fluchtfehler aus und dämpft Stöße.`, `Coupling: elastic jaw coupling (spider 92 Shore A) between gear shaft Ø${gearShaftFor(T2n)} and shaft Ø${dk}, takes misalignment and damps shocks.`),
  );
  return { T, Tpeak, n2, P, motor, i: ratio, fB, d2: gearShaftFor(T2n), shaft: d, shaftSafety: sc?.safetyFatigue ?? 0, key: { b: kk.b, h: kk.h, l, p }, bearing: { code, L10h, C }, notes };
}

export interface CylinderInput {
  /** force needed at the rod (N) */
  force: number;
  stroke: number; // mm
  /** time per stroke (s) */
  time?: number;
  pressure?: number; // bar
  /** load moved horizontally or lifted */
  lift?: boolean;
  /** cycles per minute */
  cycles?: number;
}

export interface CylinderDesign {
  bore: number;
  rod: number;
  extend: number;
  retract: number;
  air: number;
  buckling: number;
  notes: string[];
}

/** Sizes an ISO 15552 cylinder: load ratio 0.7 (dynamic) or 0.5 (lifting), air consumption, rod buckling (Euler). */
export function designCylinder(i: CylinderInput, lang: Lang = 'de'): CylinderDesign {
  const p = i.pressure ?? 6;
  const ratio = i.lift ? 0.5 : 0.7;
  const A = i.force / (p * 0.1 * ratio); // mm²
  const dNeed = Math.sqrt((4 * A) / Math.PI);
  const bore = boreFor(dNeed);
  const [, , rod] = ISO15552[bore];
  const Ap = (Math.PI * bore ** 2) / 4;
  const Ar = Ap - (Math.PI * rod ** 2) / 4;
  const ext = Ap * p * 0.1 * 0.9;
  const ret = Ar * p * 0.1 * 0.9;
  const air = ((Ap + Ar) * i.stroke * (p + 1)) / 1e6; // NL per double stroke
  const lk = 2 * (i.stroke + 50); // one end free (worst case)
  const I = (Math.PI * rod ** 4) / 64;
  const Fk = (Math.PI ** 2 * 210000 * I) / lk ** 2;
  const buckling = Fk / Math.max(i.force, 1);
  const notes = [
    L(lang, `Zylinder: F = ${f(i.force, lang, 0)} N bei ${p} bar, Lastverhältnis ${f(ratio, lang)} (${i.lift ? 'Heben' : 'dynamisch'}) → nötig Ø${f(dNeed, lang, 0)} mm, gewählt ISO 15552 Ø${bore}×${i.stroke}, Kolbenstange Ø${rod}.`, `Cylinder: F = ${f(i.force, lang, 0)} N at ${p} bar, load ratio ${ratio} (${i.lift ? 'lifting' : 'dynamic'}) → needs Ø${f(dNeed, lang, 0)} mm, chosen ISO 15552 Ø${bore}×${i.stroke}, piston rod Ø${rod}.`),
    L(lang, `Kräfte bei ${p} bar (η 0,9): Ausfahren ${f(ext, lang, 0)} N, Einfahren ${f(ret, lang, 0)} N. Luftverbrauch ${f(air, lang, 2)} NL je Doppelhub${i.cycles ? `, ${f(air * i.cycles, lang, 1)} NL/min bei ${i.cycles} Takten/min` : ''}.`, `Forces at ${p} bar (η 0.9): extend ${f(ext, lang, 0)} N, retract ${f(ret, lang, 0)} N. Air ${f(air, lang, 2)} NL per double stroke${i.cycles ? `, ${f(air * i.cycles, lang, 1)} NL/min at ${i.cycles} cycles/min` : ''}.`),
    L(lang, `Knickung (Euler, ein Ende frei, l_k = ${f(lk, lang, 0)} mm): F_K = ${f(Fk, lang, 0)} N, Sicherheit ${f(buckling, lang, 1)} ${buckling >= 3 ? '✓ (≥ 3)' : '✗ → Führungseinheit oder dickere Stange'}. Endlagendämpfung einstellen, Drosselrückschlagventile für die Geschwindigkeit${i.time ? ` (${f(i.stroke / i.time / 1000, lang, 2)} m/s)` : ''}.`, `Buckling (Euler, one end free, l_k = ${f(lk, lang, 0)} mm): F_K = ${f(Fk, lang, 0)} N, safety ${f(buckling, lang, 1)} ${buckling >= 3 ? '✓ (≥ 3)' : '✗ → guide unit or thicker rod'}. Set the end cushioning, one-way flow controls for the speed${i.time ? ` (${f(i.stroke / i.time / 1000, lang, 2)} m/s)` : ''}.`),
  ];
  return { bore, rod, extend: ext, retract: ret, air, buckling, notes };
}

export interface AxisInput {
  mass: number; // kg on the carriage
  stroke: number; // mm
  time: number; // s per stroke
  lead?: number; // mm
  vertical?: boolean;
}

export interface AxisDesign {
  vmax: number;
  acc: number;
  rpm: number;
  torque: number;
  rail: 15 | 20 | 25 | 30;
  screw: number;
  lead: number;
  notes: string[];
}

/** Ball screw axis with a trapezoid profile (⅓ accelerate, ⅓ constant, ⅓ brake). */
export function designAxis(i: AxisInput, lang: Lang = 'de'): AxisDesign {
  const s = i.stroke / 1000;
  const v = (1.5 * s) / i.time;
  const a = v / (i.time / 3);
  // rails by load: static safety 5 on four blocks
  const need = (i.mass * G * 5) / 4 / 1000; // kN per block
  const railByLoad = ([15, 20, 25, 30] as const).find((r) => RAILS[r][5] >= need) ?? 30;
  // screw: smallest ⌀ whose lead keeps the speed ≤ 3 000 min⁻¹ and below 80 % of the critical speed
  const SCREWS: [number, number[]][] = [[16, [5, 10, 16]], [20, [5, 10, 20]], [25, [5, 10, 25]], [32, [10, 20, 32]]];
  const crit = (d: number) => (0.8 * 1.2e8 * (d * 0.8)) / Math.max(i.stroke + 200, 300) ** 2; // fixed–floating, root ⌀ ≈ 0.8 d
  let screw = 32;
  let lead = i.lead ?? 32;
  let ok = false;
  for (const [d, leads] of SCREWS) {
    if (d < (railByLoad <= 15 ? 16 : railByLoad <= 20 ? 20 : railByLoad <= 25 ? 25 : 32)) continue;
    for (const pl of i.lead ? [i.lead] : leads) {
      const n = (v * 60) / (pl / 1000);
      if (n <= 3000 && n < crit(d)) {
        screw = d;
        lead = pl;
        ok = true;
        break;
      }
    }
    if (ok) break;
  }
  const rail = (railByLoad >= (screw >= 32 ? 30 : screw >= 25 ? 25 : screw >= 20 ? 20 : 15) ? railByLoad : screw >= 32 ? 30 : screw >= 25 ? 25 : screw >= 20 ? 20 : 15) as 15 | 20 | 25 | 30;
  const rpm = (v * 60) / (lead / 1000);
  const ncrit = crit(screw);
  const F = i.mass * (a + (i.vertical ? G : 0.01 * G));
  const eta = 0.9;
  const T = (F * (lead / 1000)) / (2 * Math.PI * eta) + 0.1; // + bearing/seal drag
  const P = (T * rpm * 2 * Math.PI) / 60 / 1000;
  const notes = [
    L(lang, `Achse: Hub ${i.stroke} mm in ${f(i.time, lang, 2)} s (Trapezprofil ⅓-⅓-⅓) → v_max = ${f(v, lang, 2)} m/s, a = ${f(a, lang, 1)} m/s².`, `Axis: stroke ${i.stroke} mm in ${f(i.time, lang, 2)} s (trapezoid ⅓-⅓-⅓) → v_max = ${f(v, lang, 2)} m/s, a = ${f(a, lang, 1)} m/s².`),
    L(lang, `Kugelgewindetrieb Ø${screw}×${lead}: n = ${f(rpm, lang, 0)} min⁻¹ (kritisch ca. ${f(ncrit, lang, 0)} min⁻¹ ${rpm < ncrit ? '✓' : '✗ → größere Steigung oder Zahnriemenachse'}), Kraft F = m·(a${i.vertical ? ' + g' : ' + µ·g'}) = ${f(F, lang, 0)} N, Moment T = F·p/(2π·η) = ${f(T, lang, 2)} Nm, Leistung ${f(P, lang, 2)} kW → Servomotor ${P < 0.3 ? '0,4' : P < 0.6 ? '0,75' : '1,5'} kW mit Bremse${i.vertical ? ' (vertikal: Haltebremse Pflicht)' : ''}.`, `Ball screw Ø${screw}×${lead}: n = ${f(rpm, lang, 0)} rpm (critical about ${f(ncrit, lang, 0)} rpm ${rpm < ncrit ? '✓' : '✗ → larger lead or belt axis'}), force F = m·(a${i.vertical ? ' + g' : ' + µ·g'}) = ${f(F, lang, 0)} N, torque T = F·p/(2π·η) = ${f(T, lang, 2)} Nm, power ${f(P, lang, 2)} kW → servo motor ${P < 0.3 ? '0.4' : P < 0.6 ? '0.75' : '1.5'} kW with brake${i.vertical ? ' (vertical: holding brake required)' : ''}.`),
    L(lang, `Profilschienen ISO 12090 Größe ${rail}, 4 Wagen (C = ${f(RAILS[rail][5], lang)} kN je Wagen, statische Sicherheit ≥ 5 bei ${i.mass} kg).`, `Profile rails ISO 12090 size ${rail}, 4 blocks (C = ${f(RAILS[rail][5], lang)} kN each, static safety ≥ 5 at ${i.mass} kg).`),
  ];
  return { vmax: v, acc: a, rpm, torque: T, rail, screw, lead, notes };
}
