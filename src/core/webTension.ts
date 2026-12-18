/**
 * Web tension simulation of a converting / film / coil line in steady state: the web runs from the
 * unwind over idlers, driven rollers, nips, dancers and process zones to the winder. Per span it gives
 * strain, tension, stress against yield, and per roller traction (slip), the air film at speed, the
 * deflection of the roller under the web load and the drive torque and power. Small-strain web
 * mechanics as in the web-handling literature (mass flow between driven rollers, capstan limit,
 * Knox–Sweeney air film, beam deflection of a tube roller).
 */

export type WebMaterialId =
  | 'pet' | 'bopp' | 'cpp' | 'ldpe' | 'hdpe' | 'pa' | 'pvc' | 'ps' | 'pc' | 'pla' | 'tpu' | 'nonwoven'
  | 'paper' | 'alu' | 'copper' | 'steel' | 'stainless' | 'tape';

export interface WebMaterial {
  id: WebMaterialId;
  de: string;
  en: string;
  /** Young's modulus in machine direction, MPa */
  E: number;
  /** yield (or 0.2 % proof) stress, MPa */
  yield: number;
  /** density, kg/m³ */
  rho: number;
  /** temperature where the web gets soft (glass transition / softening), °C */
  soft: number;
  /** usual running tension, N per m width per µm thickness (low, high) */
  typical: [number, number];
}

/** Typical values for webs (MD); a supplier's data sheet always wins. */
export const WEB_MATERIALS: WebMaterial[] = [
  { id: 'pet', de: 'PET-Folie', en: 'PET film', E: 4500, yield: 100, rho: 1390, soft: 75, typical: [2.5, 5] },
  { id: 'bopp', de: 'BOPP-Folie', en: 'BOPP film', E: 2500, yield: 40, rho: 905, soft: 100, typical: [1.5, 3] },
  { id: 'cpp', de: 'CPP-Folie', en: 'CPP film', E: 1000, yield: 20, rho: 900, soft: 90, typical: [0.8, 1.6] },
  { id: 'ldpe', de: 'LDPE-Folie', en: 'LDPE film', E: 200, yield: 10, rho: 920, soft: 70, typical: [0.4, 1] },
  { id: 'hdpe', de: 'HDPE-Folie', en: 'HDPE film', E: 1000, yield: 25, rho: 950, soft: 90, typical: [0.8, 1.8] },
  { id: 'pa', de: 'PA-Folie (BOPA)', en: 'PA film (BOPA)', E: 2000, yield: 50, rho: 1140, soft: 60, typical: [1.5, 3] },
  { id: 'pvc', de: 'PVC-Folie (hart)', en: 'PVC film (rigid)', E: 3000, yield: 45, rho: 1400, soft: 70, typical: [1.5, 3] },
  { id: 'ps', de: 'PS-Folie', en: 'PS film', E: 3200, yield: 40, rho: 1050, soft: 90, typical: [1.5, 3] },
  { id: 'pc', de: 'PC-Folie', en: 'PC film', E: 2300, yield: 60, rho: 1200, soft: 140, typical: [1.5, 3] },
  { id: 'pla', de: 'PLA-Folie', en: 'PLA film', E: 3500, yield: 55, rho: 1240, soft: 55, typical: [1.5, 3] },
  { id: 'tpu', de: 'TPU-Folie', en: 'TPU film', E: 30, yield: 8, rho: 1200, soft: 60, typical: [0.15, 0.5] },
  { id: 'nonwoven', de: 'Vlies (PP)', en: 'Nonwoven (PP)', E: 300, yield: 8, rho: 300, soft: 100, typical: [0.3, 0.8] },
  { id: 'paper', de: 'Papier', en: 'Paper', E: 5000, yield: 40, rho: 800, soft: 200, typical: [2, 4] },
  { id: 'alu', de: 'Aluminiumfolie (weich)', en: 'Aluminium foil (soft)', E: 70000, yield: 35, rho: 2700, soft: 300, typical: [2, 4] },
  { id: 'copper', de: 'Kupferfolie', en: 'Copper foil', E: 110000, yield: 70, rho: 8900, soft: 300, typical: [3, 6] },
  { id: 'steel', de: 'Stahlband (DC01)', en: 'Steel strip (DC01)', E: 210000, yield: 240, rho: 7850, soft: 500, typical: [12, 36] },
  { id: 'stainless', de: 'Edelstahlband 1.4301', en: 'Stainless strip 1.4301', E: 193000, yield: 230, rho: 7900, soft: 500, typical: [12, 35] },
  { id: 'tape', de: 'Klebeband (BOPP + Acrylat)', en: 'Adhesive tape (BOPP + acrylic)', E: 1500, yield: 30, rho: 1000, soft: 80, typical: [1, 2] },
];

export type WebElementKind = 'unwind' | 'idler' | 'driven' | 'nip' | 'dancer' | 'loadcell' | 'process' | 'winder';

export interface WebElement {
  id: string;
  kind: WebElementKind;
  name: string;
  /** part of the assembly this element belongs to (for highlighting) */
  part?: string;
  /** roller diameter, mm (unwind/winder: core diameter) */
  diameter?: number;
  /** full roll diameter for unwind / winder, mm */
  maxDiameter?: number;
  /** wrap angle of the web on the roller, degrees */
  wrap?: number;
  /** free span from this element to the next one, mm */
  span?: number;
  /** speed of a driven roller / nip relative to the line speed, % (e.g. 0.5 = 0.5 % faster) */
  draw?: number;
  /** friction web–roller (steel ~0.2–0.3, rubber ~0.5–0.8) */
  mu?: number;
  /** drag of an idler (bearings, seals, acceleration share), N */
  drag?: number;
  /** tension set by unwind brake, dancer, load-cell control or winder, N */
  tension?: number;
  /** winder taper: tension at full roll is this % lower than at the core */
  taper?: number;
  /** web temperature in this zone, °C (process: oven, chill roll, laminator) */
  temperature?: number;
  /** roller face length, mm (default: web width + 100) */
  face?: number;
  /** wall thickness of the roller tube, mm (default 10 % of the diameter) */
  wall?: number;
}

export interface WebLine {
  name?: string;
  material: WebMaterialId;
  /** override E (MPa), yield (MPa) for special or laminated webs */
  E?: number;
  yield?: number;
  /** thickness, µm */
  thickness: number;
  /** width, mm */
  width: number;
  /** line speed, m/min */
  speed: number;
  elements: WebElement[];
}

export type WebIssue =
  | 'over' | 'low' | 'yield' | 'slip' | 'air' | 'deflect' | 'soft' | 'sag' | 'compress';

export interface WebSpanResult {
  from: string;
  to: string;
  /** tension at the end of the span (just before the next roller), N */
  tension: number;
  /** tension per width, N/m */
  perWidth: number;
  /** stress, MPa */
  stress: number;
  /** strain, % */
  strain: number;
  /** stress / yield, % */
  ofYield: number;
  /** time the web needs for this span, s (time constant of the tension in it) */
  tau: number;
  /** sag of a horizontal free span under its own weight, mm */
  sag: number;
  issues: WebIssue[];
}

export interface WebRollerResult {
  id: string;
  name: string;
  kind: WebElementKind;
  /** surface speed, m/min */
  speed: number;
  tensionIn: number;
  tensionOut: number;
  /** resultant web load on the roller, N */
  load: number;
  /** max tension difference the wrap can carry without slip, N */
  traction: number;
  /** air film thickness at speed, µm */
  airFilm: number;
  /** deflection of the roller in the middle, mm */
  deflection: number;
  /** drive torque, N·m (driven, nip, winder, unwind brake) */
  torque: number;
  /** drive power, kW (negative = braking) */
  power: number;
  /** speed (draw) the controller must trim to for a dancer / load-cell set-point, % */
  trim?: number;
  issues: WebIssue[];
}

export interface WebResult {
  material: WebMaterial;
  E: number;
  yieldStress: number;
  /** cross-section, mm² */
  area: number;
  spans: WebSpanResult[];
  rollers: WebRollerResult[];
  /** recommended tension range for this web, N */
  recommended: [number, number];
  /** total web length in the line, m, and the time a point of the web needs through it, s */
  length: number;
  dwell: number;
  /** sum of drive powers, kW (net: motors minus brakes) */
  power: number;
  /** power the motors put in, kW, and the power the brakes/regenerative drives take out, kW (both ≥ 0) */
  drive: number;
  braking: number;
  /** winder: tension at core and full roll, torque at full roll */
  winder?: { atCore: number; atFull: number; torqueFull: number };
  issues: number;
}

const AIR_VISCOSITY = 1.8e-5; // Pa·s
const ROUGHNESS = 1.5; // µm, combined surface roughness web + roller (polished roller, smooth film)

export function webMaterial(id: WebMaterialId): WebMaterial {
  return WEB_MATERIALS.find((m) => m.id === id) ?? WEB_MATERIALS[0];
}

/** E at temperature: drops towards 10 % when the web gets near its softening temperature. */
function modulusAt(E: number, soft: number, temp?: number) {
  if (temp === undefined || temp <= 25) return E;
  const f = 1 - (0.9 * (temp - 25)) / Math.max(1, soft - 25);
  return E * Math.min(1, Math.max(0.1, f));
}

const isTensionSource = (k: WebElementKind) => k === 'unwind' || k === 'dancer' || k === 'loadcell';
const isDriven = (k: WebElementKind) => k === 'driven' || k === 'nip';

/** Steady-state tension, strain and drive data along the web path. */
export function simulateWeb(line: WebLine): WebResult {
  const mat = webMaterial(line.material);
  const E0 = line.E ?? mat.E;
  const yieldStress = line.yield ?? mat.yield;
  const t = line.thickness / 1000; // mm
  const w = line.width; // mm
  const A = t * w; // mm²
  const v0 = line.speed / 60; // m/s
  const els = line.elements;
  const recommended: [number, number] = [(mat.typical[0] * line.thickness * w) / 1000, (mat.typical[1] * line.thickness * w) / 1000];

  // tension right after each element (N)
  const tensionAfter: number[] = new Array(els.length).fill(0);
  const speedOf: number[] = els.map((e) => v0 * (1 + (isDriven(e.kind) ? (e.draw ?? 0) / 100 : 0)));
  const trims: (number | undefined)[] = new Array(els.length).fill(undefined);
  const EA = (i: number) => modulusAt(E0, mat.soft, els[Math.max(0, i)].temperature) * A; // N per unit strain in the span after element i
  const setPoint = (e: WebElement) => e.tension ?? recommended[0] * 1.2;
  const anchors = els.map((e, i) => (isDriven(e.kind) || isTensionSource(e.kind) || e.kind === 'winder' ? i : -1)).filter((i) => i >= 0);
  if (anchors[0] !== 0) anchors.unshift(0);
  // mass flow (unstrained speed) of the last driven roller, and whether a controlled set-point lies after it
  let massFlow: number | null = null;
  let controlled = false;
  for (let n = 0; n < anchors.length; n++) {
    const a = anchors[n];
    const b = n + 1 < anchors.length ? anchors[n + 1] : els.length;
    let drags = 0;
    for (let k = a + 1; k < b; k++) drags += els[k].drag ?? (els[k].kind === 'idler' ? 1 : 0);
    const ea = els[a];
    let start: number;
    if (isDriven(ea.kind)) {
      const arriving = a > 0 ? tensionAfter[a - 1] : 0;
      if (controlled && massFlow !== null) trims[a] = ((massFlow * (1 + arriving / EA(a - 1))) / v0 - 1) * 100;
      massFlow = speedOf[a] / (1 + arriving / EA(a - 1));
      controlled = false;
      const eb = b < els.length ? els[b] : null;
      if (eb && isDriven(eb.kind)) start = (speedOf[b] / massFlow - 1) * EA(b - 1) - drags;
      else if (eb && (isTensionSource(eb.kind) || eb.kind === 'winder')) start = setPoint(eb) - drags;
      else start = arriving;
    } else if (ea.kind === 'winder') start = setPoint(ea);
    else {
      start = isTensionSource(ea.kind) ? setPoint(ea) : recommended[0];
      if (ea.kind !== 'unwind') controlled = true;
    }
    let T = Math.max(0, start);
    tensionAfter[a] = T;
    for (let k = a + 1; k < b; k++) {
      T += els[k].drag ?? (els[k].kind === 'idler' ? 1 : 0);
      tensionAfter[k] = T;
    }
  }

  // per roller results
  const rollers: WebRollerResult[] = [];
  let power = 0;
  let drive = 0;
  let braking = 0;
  for (let i = 0; i < els.length; i++) {
    const e = els[i];
    const tin = i > 0 ? tensionAfter[i - 1] : tensionAfter[i];
    const tout = tensionAfter[i];
    const wrap = ((e.wrap ?? (e.kind === 'unwind' || e.kind === 'winder' ? 0 : 90)) * Math.PI) / 180;
    const mu = e.mu ?? (e.kind === 'nip' ? 0.8 : 0.25);
    const D = (e.kind === 'unwind' || e.kind === 'winder' ? e.maxDiameter ?? e.diameter : e.diameter) ?? 100; // mm
    const R = D / 2000; // m
    const v = isDriven(e.kind) ? speedOf[i] : v0;
    const low = Math.min(tin, tout);
    // capstan: the difference a wrapped roller can transmit; a nip transmits through its pressure
    const traction = e.kind === 'nip' ? Infinity : low * (Math.exp(mu * wrap) - 1);
    const perWidthN = Math.max(1e-6, (low / w) * 1000); // N/m
    const airFilm = wrap > 0 && e.kind !== 'nip' ? 0.643 * R * Math.pow((6 * AIR_VISCOSITY * v) / perWidthN, 2 / 3) * 1e6 : 0;
    const load = 2 * Math.max(tin, tout) * Math.sin(wrap / 2);
    // simply supported steel tube, face = web width + 100 mm
    const L = (e.face ?? w + 100) / 1000;
    const Do = D / 1000;
    const wall = (e.wall ?? D * 0.1) / 1000;
    const Di = Math.max(0, Do - 2 * wall);
    const I = (Math.PI * (Do ** 4 - Di ** 4)) / 64;
    const deflection = e.kind === 'unwind' || e.kind === 'winder' || I <= 0 ? 0 : ((5 * (load / L) * L ** 4) / (384 * 210e9 * I)) * 1000;
    const diff = tout - tin;
    let torque = 0;
    let pw = 0;
    if (isDriven(e.kind)) {
      torque = diff * R;
      pw = (diff * v) / 1000;
    } else if (e.kind === 'unwind') {
      torque = -tout * R;
      pw = (-tout * v) / 1000;
    } else if (e.kind === 'winder') {
      torque = tin * R;
      pw = (tin * v) / 1000;
    }
    power += pw;
    if (pw > 0) drive += pw;
    else braking -= pw;
    const issues: WebIssue[] = [];
    if (Math.abs(diff) > traction && e.kind !== 'unwind' && e.kind !== 'winder' && (isDriven(e.kind) || e.kind === 'idler')) issues.push('slip');
    if (airFilm > ROUGHNESS && e.kind !== 'unwind' && e.kind !== 'winder') issues.push('air');
    if (deflection > 0.05) issues.push('deflect');
    rollers.push({ id: e.id, name: e.name, kind: e.kind, speed: v * 60, tensionIn: tin, tensionOut: tout, load, traction: Number.isFinite(traction) ? traction : 0, airFilm, deflection, torque, power: pw, ...(trims[i] !== undefined ? { trim: trims[i] } : {}), issues });
  }

  // per span results
  const spans: WebSpanResult[] = [];
  let length = 0;
  for (let i = 0; i < els.length - 1; i++) {
    const e = els[i];
    const Ten = tensionAfter[i];
    const Ei = modulusAt(E0, mat.soft, e.temperature);
    const stress = Ten / A;
    const strain = (stress / Ei) * 100;
    const ofYield = (stress / yieldStress) * 100;
    const L = (e.span ?? 500) / 1000;
    length += L;
    const tau = L / v0;
    const sag = stress > 0 ? ((mat.rho * 9.81 * L ** 2) / (8 * stress * 1e6)) * 1000 : Infinity;
    const issues: WebIssue[] = [];
    if (Ten <= 0.01) issues.push('compress');
    else if (Ten < recommended[0] * 0.5) issues.push('low');
    if (ofYield > 100) issues.push('yield');
    else if (ofYield > 30 || Ten > recommended[1] * 1.5) issues.push('over');
    if (e.temperature !== undefined && e.temperature > mat.soft - 10 && ofYield > 10) issues.push('soft');
    if (sag > 10) issues.push('sag');
    spans.push({ from: e.name, to: els[i + 1].name, tension: Ten, perWidth: (Ten / w) * 1000, stress, strain, ofYield, tau, sag, issues });
  }

  const wind = els.find((e) => e.kind === 'winder');
  let winder: WebResult['winder'];
  if (wind) {
    const T0 = wind.tension ?? tensionAfter[els.indexOf(wind)];
    const r0 = (wind.diameter ?? 76) / 2000;
    const r1 = (wind.maxDiameter ?? 600) / 2000;
    const atFull = T0 * (1 - ((wind.taper ?? 0) / 100) * (1 - r0 / r1));
    winder = { atCore: T0, atFull, torqueFull: atFull * r1 };
  }
  const issues = spans.reduce((n, s) => n + s.issues.length, 0) + rollers.reduce((n, r) => n + r.issues.length, 0);
  return { material: mat, E: E0, yieldStress, area: A, spans, rollers, recommended, length, dwell: length / v0, power, drive, braking, ...(winder ? { winder } : {}), issues };
}

/** Accepts a web line from a file or the AI: drops what does not fit. */
export function sanitizeWebLine(o: unknown): WebLine | null {
  if (!o || typeof o !== 'object') return null;
  const r = o as Record<string, unknown>;
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  if (!WEB_MATERIALS.some((m) => m.id === r.material) || !num(r.thickness) || !num(r.width) || !num(r.speed) || !Array.isArray(r.elements)) return null;
  if ((r.thickness as number) <= 0 || (r.width as number) <= 0 || (r.speed as number) < 0) return null;
  const kinds: WebElementKind[] = ['unwind', 'idler', 'driven', 'nip', 'dancer', 'loadcell', 'process', 'winder'];
  const fields = ['diameter', 'maxDiameter', 'wrap', 'span', 'draw', 'mu', 'drag', 'tension', 'taper', 'temperature', 'face', 'wall'] as const;
  const elements: WebElement[] = [];
  for (const [i, x] of (r.elements as unknown[]).entries()) {
    if (!x || typeof x !== 'object') continue;
    const e = x as Record<string, unknown>;
    if (!kinds.includes(e.kind as WebElementKind)) continue;
    const out: WebElement = { id: typeof e.id === 'string' ? e.id : `w${i + 1}`, kind: e.kind as WebElementKind, name: typeof e.name === 'string' ? e.name.slice(0, 80) : String(e.kind) };
    if (typeof e.part === 'string') out.part = e.part;
    for (const k of fields) if (num(e[k])) (out as unknown as Record<string, number>)[k] = e[k] as number;
    elements.push(out);
  }
  if (elements.length < 2) return null;
  return {
    ...(typeof r.name === 'string' ? { name: r.name.slice(0, 80) } : {}),
    material: r.material as WebMaterialId,
    ...(num(r.E) && (r.E as number) > 0 ? { E: r.E as number } : {}),
    ...(num(r.yield) && (r.yield as number) > 0 ? { yield: r.yield as number } : {}),
    thickness: r.thickness as number,
    width: r.width as number,
    speed: r.speed as number,
    elements: elements.slice(0, 200),
  };
}

/** Plain-text table for the AI (and for copying into a report). */
export function webReport(line: WebLine, res: WebResult): string {
  const f = (v: number, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '∞');
  const lines = [
    `Web: ${res.material.en}, ${line.thickness} µm × ${line.width} mm, E ${res.E} MPa, yield ${res.yieldStress} MPa, ${line.speed} m/min. Recommended tension ${f(res.recommended[0], 0)}–${f(res.recommended[1], 0)} N (${res.material.typical[0]}–${res.material.typical[1]} N/m per µm).`,
    'Spans (tension at the end, N | N/m | MPa | strain % | % of yield | issues):',
    ...res.spans.map((s) => `- ${s.from} → ${s.to}: ${f(s.tension)} N | ${f(s.perWidth, 0)} N/m | ${f(s.stress, 2)} MPa | ${f(s.strain, 3)} % | ${f(s.ofYield, 0)} %${s.issues.length ? ` | ${s.issues.join(', ')}` : ''}`),
    'Rollers (speed m/min | in→out N | load N | traction N | air film µm | deflection mm | torque N·m | power kW | issues):',
    ...res.rollers.map((r) => `- ${r.name} (${r.kind}): ${f(r.speed, 1)} | ${f(r.tensionIn)}→${f(r.tensionOut)} | ${f(r.load, 0)} | ${r.kind === 'nip' ? 'nip' : f(r.traction, 0)} | ${f(r.airFilm, 2)} | ${f(r.deflection, 3)} | ${f(r.torque, 2)} | ${f(r.power, 3)}${r.trim !== undefined ? ` | trim ${f(r.trim, 2)} %` : ''}${r.issues.length ? ` | ${r.issues.join(', ')}` : ''}`),
    `Web in the line ${f(res.length, 1)} m, dwell ${f(res.dwell, 1)} s, motors ${f(res.drive, 2)} kW, brakes/regenerative ${f(res.braking, 2)} kW (net ${f(res.power, 2)} kW; process drag and bearing losses add to the motors).${res.winder ? ` Winder ${f(res.winder.atCore, 0)} N at the core, ${f(res.winder.atFull, 0)} N at full roll, torque ${f(res.winder.torqueFull, 1)} N·m.` : ''}`,
    'Issue codes: over = tension high (>30 % of yield or >1.5× recommended), low = too slack (flutter, tracking), yield = plastic stretch, slip = roller cannot carry the tension difference (more wrap, rubber, nip), air = air film thicker than the roughness at this speed (grooved/spread roller, more tension, smaller diameter), deflect = roller bends > 0.05 mm (wrinkles: larger diameter or wall), soft = hot zone near softening with tension, sag = free span sags > 10 mm, compress = web slack.',
  ];
  return lines.join('\n');
}
