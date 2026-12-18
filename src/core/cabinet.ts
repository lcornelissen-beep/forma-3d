/**
 * Control cabinet of a machine, laid out from its circuit diagram: the devices on DIN rails TH35
 * (IEC 60715) with wire ducts between the rows, the terminal strip at the bottom, an enclosure from the
 * usual standard sizes with about 20 % spare space, and the heat balance after IEC/TR 60890
 * (P = k · A · ΔT). The cabinet is built as normal FORMA parts next to the machine, every device a part
 * named with its reference designation, so it shows up in the bill of materials.
 */
import { devicesOf } from './electric';
import { Kit, type KitResult } from './machineKit';
import type { FormaDocument } from './model';

type Lang = 'de' | 'en';

export interface CabDevice {
  bmk: string;
  name: string;
  /** width on the rail and height, mm */
  w: number;
  h: number;
  /** depth from the mounting plate, mm */
  d: number;
  /** power loss, W */
  loss: number;
  material: string;
  qty?: number;
}

export interface CabinetPlan {
  /** devices per rail, top to bottom; the last row is the terminal strip */
  rows: CabDevice[][];
  /** enclosure W × H × D, mm */
  size: [number, number, number];
  /** spare space on the rails, 0…1 */
  spare: number;
  /** heat: losses inside, what the walls give off at ΔT, and the verdict */
  heat: { loss: number; dissipate: number; dT: number; area: number; cooling: 'none' | 'filterFan' | 'coolingUnit' };
  terminals: number;
  notes: string[];
}

const L = (lang: Lang, de: string, en: string) => (lang === 'de' ? de : en);
const WIDTHS = [600, 800, 1000, 1200];
const HEIGHTS = [1200, 1400, 1600, 1800, 2000];
const DUCT = 60; // wire duct 60 × 60 mm, beside and between the rails
const SIDE = DUCT + 30;
const ROW_PITCH = 230; // device height up to ~130 mm plus a duct and space for wiring
const TERM = 5.2; // feed-through terminal 2.5 mm², width mm

export function cabinetPlan(doc: FormaDocument, lang: Lang): CabinetPlan {
  const dev = devicesOf(doc, lang);
  const motors = dev.filter((d) => d.kind === 'contactor');
  const valves = dev.filter((d) => d.kind === 'valve');
  const inputs = dev.filter((d) => d.io === 'I');
  const outputs = dev.filter((d) => d.io === 'Q');
  const di = Math.max(1, Math.ceil(inputs.length / 16));
  const dq = Math.max(1, Math.ceil(outputs.length / 16));
  const psuA = Math.max(5, Math.ceil((outputs.length * 0.25 + inputs.length * 0.03 + 1.5) / 5) * 5);
  const grey = 'ral7035';

  const power: CabDevice[] = [
    { bmk: '-QB0', name: L(lang, 'Lasttrennschalter 3-polig (Hauptschalter, Antrieb an der Tür)', 'Switch disconnector 3-pole (main switch, handle on the door)'), w: 90, h: 110, d: 100, loss: 3, material: grey },
    { bmk: '-FC0', name: L(lang, 'Leitungsschutzschalter C6 1-polig (Netzteil)', 'Circuit breaker C6 1-pole (power supply)'), w: 18, h: 90, d: 70, loss: 2, material: grey },
    { bmk: '-TB1', name: L(lang, `Netzteil AC 230 V / DC 24 V ${psuA} A`, `Power supply AC 230 V / DC 24 V ${psuA} A`), w: psuA > 10 ? 65 : 40, h: 125, d: 125, loss: Math.round(24 * psuA * 0.6 * 0.08), material: 'aluminium' },
    { bmk: '-KF0', name: L(lang, 'Sicherheitsschaltgerät Not-Halt, 2-kanalig', 'Safety relay emergency stop, 2 channels'), w: 22.5, h: 100, d: 115, loss: 3, material: 'safetyYellow' },
    ...motors.map((_, i) => ({ bmk: `-FC${i + 1}`, name: L(lang, `Motorschutzschalter -MA${i + 1} (Einstellstrom nach Typenschild)`, `Motor protection breaker -MA${i + 1} (set to nameplate current)`), w: 45, h: 90, d: 80, loss: 5, material: grey })),
  ];
  const contactors: CabDevice[] = motors.map((d) => ({ bmk: d.bmk, name: L(lang, `Schütz AC-3 24 V DC, ${d.name.replace(/^Schütz /, '')}`, `Contactor AC-3 24 V DC, ${d.name.replace(/^Contactor /, '')}`), w: 45, h: 85, d: 95, loss: 2.5, material: grey }));
  const plc: CabDevice[] = [
    { bmk: '-KF1', name: L(lang, 'SPS-CPU DC 24 V', 'PLC CPU DC 24 V'), w: 100, h: 125, d: 75, loss: 8, material: 'black' },
    ...Array.from({ length: di }, (_, i) => ({ bmk: `-KF1.${i + 1}`, name: L(lang, 'Eingangsmodul DI 16 × DC 24 V', 'Input module DI 16 × DC 24 V'), w: 35, h: 125, d: 75, loss: 3, material: 'black' })),
    ...Array.from({ length: dq }, (_, i) => ({ bmk: `-KF1.${di + i + 1}`, name: L(lang, 'Ausgangsmodul DQ 16 × DC 24 V 0,5 A', 'Output module DQ 16 × DC 24 V 0.5 A'), w: 35, h: 125, d: 75, loss: 4, material: 'black' })),
  ];
  // terminals: feed L1 L2 L3 N PE (16 mm²), per motor U V W PE, per sensor +, signal, −, per valve/lamp 2, buttons 2
  const sensors = inputs.filter((d) => d.kind === 'sensor').length;
  const buttons = inputs.length - sensors;
  const twoWire = valves.length + outputs.filter((d) => d.kind === 'lamp').length + buttons;
  const terminals = 5 + motors.length * 4 + sensors * 3 + twoWire * 2;
  const termRow: CabDevice[] = [
    { bmk: '-XD0', name: L(lang, 'Einspeiseklemmen 16 mm² L1 L2 L3 N PE', 'Supply terminals 16 mm² L1 L2 L3 N PE'), w: 5 * 12.2, h: 60, d: 50, loss: 0, material: grey },
    ...(motors.length ? [{ bmk: '-XD1', name: L(lang, `Motorklemmen 2,5 mm² U V W PE (${motors.length} × 4)`, `Motor terminals 2.5 mm² U V W PE (${motors.length} × 4)`), w: motors.length * 4 * TERM, h: 50, d: 45, loss: 0, material: grey, qty: motors.length * 4 }] : []),
    { bmk: '-XD2', name: L(lang, `Klemmen Feldgeräte DC 24 V (${sensors * 3 + twoWire * 2})`, `Terminals field devices DC 24 V (${sensors * 3 + twoWire * 2})`), w: (sensors * 3 + twoWire * 2) * TERM, h: 50, d: 45, loss: 0, material: grey, qty: sensors * 3 + twoWire * 2 },
  ];

  // size: the widest row + ducts + 20 % spare, the rows in height
  const rowsRaw = [power, contactors.length ? contactors : [], plc].filter((r) => r.length);
  const rowLen = (r: CabDevice[]) => r.reduce((s, d) => s + d.w, 0) + (r.length - 1) * 2;
  const need = Math.max(...rowsRaw.map(rowLen), rowLen(termRow));
  let width = WIDTHS.find((w) => (w - 2 * SIDE) * 0.8 >= need) ?? 0;
  const rows: CabDevice[][] = [];
  if (!width) {
    // too much for one rail: split long rows over two
    width = WIDTHS[WIDTHS.length - 1];
    const max = (width - 2 * SIDE) * 0.8;
    for (const r of [...rowsRaw, termRow]) {
      let cur: CabDevice[] = [];
      for (const d of r) {
        if (cur.length && rowLen([...cur, d]) > max) {
          rows.push(cur);
          cur = [];
        }
        cur.push(d);
      }
      if (cur.length) rows.push(cur);
    }
  } else rows.push(...rowsRaw, termRow);
  const height = HEIGHTS.find((h) => h - 2 * 100 >= rows.length * ROW_PITCH) ?? HEIGHTS[HEIGHTS.length - 1];
  const depth = 400;
  const usable = (width - 2 * SIDE) * rows.length;
  const spare = 1 - rows.reduce((s, r) => s + rowLen(r), 0) / usable;

  // heat after IEC/TR 60890: free-standing, sides free: A = 1.8·H·(W + D) + 1.4·W·D (m²)
  const loss = [...power, ...contactors, ...plc].reduce((s, d) => s + d.loss, 0);
  const [W, H, D] = [width / 1000, height / 1000, depth / 1000];
  const area = 1.8 * H * (W + D) + 1.4 * W * D;
  const dT = 10; // inside 35 °C at 25 °C hall temperature
  const dissipate = 5.5 * area * dT;
  const cooling = loss <= dissipate ? 'none' : loss <= dissipate * 3 ? 'filterFan' : 'coolingUnit';
  const fmt = (v: number, d = 1) => (lang === 'de' ? v.toFixed(d).replace('.', ',') : v.toFixed(d));
  const notes = [
    L(lang, `Schaltschrank ${width} × ${height} × ${depth} mm (B × H × T), Stahlblech RAL 7035, IP 54, auf Sockel 100 mm.`, `Control cabinet ${width} × ${height} × ${depth} mm (W × H × D), sheet steel RAL 7035, IP 54, on a 100 mm plinth.`),
    L(lang, `${rows.length} Hutschienen TH35 (IEC 60715) mit Kabelkanälen 60 × 60 mm; Platzreserve ${Math.round(spare * 100)} % (empfohlen ≥ 20 %).`, `${rows.length} DIN rails TH35 (IEC 60715) with 60 × 60 mm wire ducts; spare space ${Math.round(spare * 100)} % (recommended ≥ 20 %).`),
    L(lang, `${terminals} Klemmen: Einspeisung -XD0, Motoren -XD1, Feldgeräte -XD2.`, `${terminals} terminals: supply -XD0, motors -XD1, field devices -XD2.`),
    L(lang, `Wärme (IEC/TR 60890): Verlustleistung ≈ ${Math.round(loss)} W, die Wände geben bei ΔT ${dT} K (innen 35 °C, Halle 25 °C) ≈ ${Math.round(dissipate)} W ab (A = ${fmt(area, 2)} m², k = 5,5 W/m²K) → ${cooling === 'none' ? 'keine Kühlung nötig' : cooling === 'filterFan' ? 'Filterlüfter nötig' : 'Kühlgerät nötig'}.`, `Heat (IEC/TR 60890): losses ≈ ${Math.round(loss)} W, the walls give off ≈ ${Math.round(dissipate)} W at ΔT ${dT} K (inside 35 °C, hall 25 °C) (A = ${fmt(area, 2)} m², k = 5.5 W/m²K) → ${cooling === 'none' ? 'no cooling needed' : cooling === 'filterFan' ? 'filter fan needed' : 'cooling unit needed'}.`),
    L(lang, 'Bauart nach EN 61439-1/-2 (Schaltgerätekombination) und EN 60204-1: Hauptschalter abschließbar, Schutzleiter an jeder Tür, Schaltplantasche innen.', 'Built to EN 61439-1/-2 (switchgear assembly) and EN 60204-1: main switch lockable, protective conductor to each door, document pocket inside.'),
  ];
  return { rows, size: [width, height, depth], spare, heat: { loss, dissipate, dT, area, cooling }, terminals, notes };
}

/** Plan extent of the model (min/max x and plan y = world z) from its sketches. */
function extent(doc: FormaDocument) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  const add = (x: number, z: number) => {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  };
  for (const f of doc.features as { type: string; face?: unknown; x?: number; y?: number; w?: number; h?: number; cx?: number; cy?: number; r?: number; points?: { x: number; y: number }[] }[]) {
    if (f.face) continue;
    if (f.type === 'rect' && f.x !== undefined) {
      add(f.x, f.y!);
      add(f.x + f.w!, f.y! + f.h!);
    } else if (f.type === 'circle' && f.cx !== undefined) {
      add(f.cx - f.r!, f.cy! - f.r!);
      add(f.cx + f.r!, f.cy! + f.r!);
    } else if (f.type === 'polyline' && f.points) for (const p of f.points) add(p.x, p.y);
  }
  return Number.isFinite(x0) ? { x0, x1, z0, z1 } : { x0: 0, x1: 0, z0: 0, z1: 0 };
}

/** Parts of an earlier cabinet (a placeholder box of a machine template or one built here). */
const CABINET_PART = /^(Schaltschrank|control cabinet|Schaltschranktür|Cabinet door|Montageplatte|Mounting plate|Kabelkanäle|Wire ducts|Hutschienen|DIN rails)|^-(QB0|FC\d+|TB1|KF\d+(\.\d+)?|QA\d+|XD\d+) /i;

/**
 * Takes out an existing cabinet: returns the document without its parts and features, and where it
 * stood (left back corner) so the new one goes to the same place.
 */
export function withoutCabinet(doc: FormaDocument): { doc: FormaDocument; at?: { x: number; z: number }; removed: number } {
  const old = (doc.parts ?? []).filter((p) => CABINET_PART.test(p.name));
  if (!old.length) return { doc, removed: 0 };
  const bodies = new Set(old.flatMap((p) => p.bodies));
  const drop = new Set<string>();
  for (const f of doc.features as { id: string; type: string; target?: string }[]) {
    if (bodies.has(f.id)) {
      drop.add(f.id);
      if (f.target) drop.add(f.target);
    }
  }
  const enclosure = old.find((p) => /^(Schaltschrank|control cabinet)/i.test(p.name)) ?? old[0];
  const encSketches = new Set((doc.features as { id: string; target?: string }[]).filter((f) => enclosure.bodies.includes(f.id)).map((f) => f.target));
  const at = extent({ ...doc, features: doc.features.filter((f) => encSketches.has(f.id)) });
  const ids = new Set(old.map((p) => p.id));
  return {
    doc: { ...doc, features: doc.features.filter((f) => !drop.has(f.id)), parts: (doc.parts ?? []).filter((p) => !ids.has(p.id)) },
    at: Number.isFinite(at.x0) && at.x1 > at.x0 ? { x: at.x0, z: at.z0 } : undefined,
    removed: old.length,
  };
}

/**
 * The cabinet as parts: enclosure with the door open, mounting plate, rails, ducts, devices, terminals.
 * An earlier cabinet (also the placeholder of a machine template) is replaced in its place.
 */
export function buildCabinet(input: FormaDocument, lang: Lang): { result: KitResult; plan: CabinetPlan; doc: FormaDocument } {
  const { doc, at } = withoutCabinet(input);
  const plan = cabinetPlan(doc, lang);
  const k = new Kit(lang);
  const ext = extent(doc);
  const [W, H, D] = plan.size.map((v) => v / 1000);
  const t = 0.002;
  const plinth = 0.1;
  const x0 = at ? at.x : ext.x1 + 0.8;
  const z0 = at ? at.z : ext.z1 - D; // else: front flush with the operator side of the machine
  const y0 = plinth;
  const zf = z0 + D;
  const enc = 'ral7035';
  const bodies = [
    k.box(k.L('Sockel', 'plinth'), [x0, 0, z0], [W, plinth, D], 'black'),
    k.box(k.L('Rückwand', 'back wall'), [x0, y0, z0], [W, H, t], enc),
    k.box(k.L('Seitenwand links', 'side wall left'), [x0, y0, z0], [t, H, D], enc),
    k.box(k.L('Seitenwand rechts', 'side wall right'), [x0 + W - t, y0, z0], [t, H, D], enc),
    k.box(k.L('Dach', 'roof'), [x0, y0 + H - t, z0], [W, t, D], enc),
    k.box(k.L('Boden mit Kabeleinführung', 'gland plate'), [x0, y0, z0], [W, t, D], enc),
  ];
  k.part(k.L(`Schaltschrank ${plan.size.join(' × ')} mm`, `Control cabinet ${plan.size.join(' × ')} mm`), bodies, { material: enc });
  // door open by 90° on the left hinge, standing out to the front
  const door = k.box(k.L('Tür', 'door'), [x0 - 0.02, y0, zf], [0.02, H, W], enc);
  const handle = k.box(k.L('Hauptschalter-Antrieb', 'main switch handle'), [x0 - 0.06, y0 + H * 0.55, zf + W - 0.18], [0.04, 0.09, 0.09], 'signalRed');
  k.part(k.L('Schaltschranktür (offen)', 'Cabinet door (open)'), [door, handle], { material: enc });
  const mp = k.box(k.L('Montageplatte', 'mounting plate'), [x0 + 0.025, y0 + 0.05, z0 + 0.02], [W - 0.05, H - 0.1, 0.003], 'stainless');
  k.part(k.L('Montageplatte verzinkt 3 mm', 'Mounting plate galvanised 3 mm'), [mp], { material: 'stainless' });
  const zp = z0 + 0.023; // front of the plate
  // vertical ducts at both sides
  const dw = DUCT / 1000;
  const ducts: string[] = [];
  const left = x0 + 0.04;
  const right = x0 + W - 0.04 - dw;
  ducts.push(k.box(k.L('Kabelkanal senkrecht', 'wire duct vertical'), [left, y0 + 0.08, zp], [dw, H - 0.16, dw], enc));
  ducts.push(k.box(k.L('Kabelkanal senkrecht', 'wire duct vertical'), [right, y0 + 0.08, zp], [dw, H - 0.16, dw], enc));
  const rails: string[] = [];
  const pitch = (H - 0.2) / plan.rows.length;
  plan.rows.forEach((row, ri) => {
    const top = y0 + H - 0.1 - ri * pitch; // top of this row's band
    // duct above the row
    ducts.push(k.box(k.L('Kabelkanal waagerecht', 'wire duct horizontal'), [left + dw, top - dw, zp], [right - left - dw, dw, dw], enc));
    const railY = top - dw - 0.03 - 0.0675; // rail centre ≈ device centre
    rails.push(k.box(k.L('Hutschiene TH35', 'DIN rail TH35'), [left + dw + 0.01, railY - 0.0175, zp], [right - left - dw - 0.02, 0.035, 0.0075], 'steel'));
    let x = left + dw + 0.02;
    for (const d of row) {
      const w = d.w / 1000;
      const h = d.h / 1000;
      const body = k.box(d.bmk, [x, railY - h / 2, zp + 0.0075], [w, h, d.d / 1000], d.material);
      k.part(`${d.bmk} ${d.name}`, [body], { material: d.material, ...(d.qty ? { qty: d.qty } : {}) });
      x += w + 0.002;
    }
  });
  // bottom duct above the gland plate
  ducts.push(k.box(k.L('Kabelkanal waagerecht', 'wire duct horizontal'), [left + dw, y0 + 0.08, zp], [right - left - dw, dw, dw], enc));
  k.part(k.L('Kabelkanäle 60 × 60', 'Wire ducts 60 × 60'), ducts, { material: enc });
  k.part(k.L('Hutschienen TH35', 'DIN rails TH35'), rails, { material: 'steel', qty: rails.length });
  k.notes.push(...plan.notes);
  return { result: k.result(), plan, doc };
}
