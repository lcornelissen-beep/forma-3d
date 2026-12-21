/**
 * Electrics of a machine from its motion study: devices with reference designations after
 * IEC 81346-2 (‑SF push button, ‑MA motor, ‑QA contactor, ‑MM cylinder, ‑QM valve, ‑BG sensor,
 * ‑PF lamp), PLC addresses, the signal states at any time of the cycle, the step sequence as a
 * GRAFCET (IEC 60848) and the signal list as CSV. Derived from the parts with joints and the
 * sequence steps, so it always matches the 3D model.
 */
import { cycleTime, jointValue } from './motion';
import type { FormaDocument, Part } from './model';

export type DeviceKind = 'button' | 'estop' | 'lamp' | 'contactor' | 'motor' | 'valve' | 'cylinder' | 'sensor';

export interface ElDevice {
  id: string;
  /** reference designation, e.g. -QM1 */
  bmk: string;
  kind: DeviceKind;
  /** what it does, in the document language */
  name: string;
  /** PLC address (%I0.0 / %Q0.0); field devices without a PLC signal have none */
  addr?: string;
  io?: 'I' | 'Q';
  /** the 3D part it belongs to */
  part?: string;
  /** sensors: which end position they report */
  end?: 'retracted' | 'extended';
}

const L = (lang: 'de' | 'en', de: string, en: string) => (lang === 'de' ? de : en);
const addr = (io: 'I' | 'Q', n: number) => `%${io}${Math.floor(n / 8)}.${n % 8}`;

/** Parts that move by themselves (a drive), in model order. */
function driven(doc: FormaDocument): Part[] {
  // taught robot/servo paths run in their own controller, not on contactors and valves
  return (doc.parts ?? []).filter((p) => p.joint?.drive && !p.joint.follows && p.joint.drive.mode !== 'path');
}

export function devicesOf(doc: FormaDocument, lang: 'de' | 'en'): ElDevice[] {
  const out: ElDevice[] = [];
  let i = 0;
  let q = 0;
  const input = (d: Omit<ElDevice, 'io' | 'addr'>) => out.push({ ...d, io: 'I', addr: addr('I', i++) });
  const output = (d: Omit<ElDevice, 'io' | 'addr'>) => out.push({ ...d, io: 'Q', addr: addr('Q', q++) });
  input({ id: 'sf1', bmk: '-SF1', kind: 'button', name: L(lang, 'Start (Taster, Schließer)', 'Start (push button, NO)') });
  input({ id: 'sf2', bmk: '-SF2', kind: 'button', name: L(lang, 'Stopp (Taster, Öffner)', 'Stop (push button, NC)') });
  input({ id: 'sf0', bmk: '-SF0', kind: 'estop', name: L(lang, 'Not-Halt (Öffner, Sicherheitskreis)', 'Emergency stop (NC, safety circuit)') });
  output({ id: 'pf1', bmk: '-PF1', kind: 'lamp', name: L(lang, 'Meldeleuchte Betrieb', 'Indicator lamp running') });
  let m = 0;
  let c = 0;
  for (const p of driven(doc)) {
    const d = p.joint!.drive!;
    if (d.mode === 'turn') {
      m++;
      const r = Math.abs(d.rpm);
      const rpm = r >= 10 ? String(Math.round(r)) : (Math.round(r * 10) / 10).toString().replace('.', lang === 'de' ? ',' : '.');
      output({ id: `qa${m}`, bmk: `-QA${m}`, kind: 'contactor', name: L(lang, `Schütz Motor ${p.name}`, `Contactor motor ${p.name}`), part: p.id });
      out.push({ id: `ma${m}`, bmk: `-MA${m}`, kind: 'motor', name: L(lang, `Motor ${p.name} (${rpm} min⁻¹)`, `Motor ${p.name} (${rpm} rpm)`), part: p.id });
    } else {
      c++;
      output({ id: `qm${c}`, bmk: `-QM${c}`, kind: 'valve', name: L(lang, `5/2-Wegeventil ${p.name} (Spule ausfahren)`, `5/2-way valve ${p.name} (coil extend)`), part: p.id });
      out.push({ id: `mm${c}`, bmk: `-MM${c}`, kind: 'cylinder', name: L(lang, `${p.joint!.kind === 'slider' ? 'Zylinder' : 'Schwenkantrieb'} ${p.name}`, `${p.joint!.kind === 'slider' ? 'Cylinder' : 'Rotary actuator'} ${p.name}`), part: p.id });
      input({ id: `bg${c}1`, bmk: `-BG${c}1`, kind: 'sensor', name: L(lang, `${p.name} eingefahren`, `${p.name} retracted`), part: p.id, end: 'retracted' });
      input({ id: `bg${c}2`, bmk: `-BG${c}2`, kind: 'sensor', name: L(lang, `${p.name} ausgefahren`, `${p.name} extended`), part: p.id, end: 'extended' });
    }
  }
  return out;
}

/** Signal states at time t (s) of the running machine: device id → on. */
export function signalsAt(doc: FormaDocument, devices: ElDevice[], t: number, running = true): Record<string, boolean> {
  const steps = doc.motionSteps ?? [];
  const cyc = cycleTime(doc);
  const tc = cyc > 0 ? t - Math.floor(t / cyc) * cyc : t;
  const parts = new Map((doc.parts ?? []).map((p) => [p.id, p]));
  const activeFor = (partId: string) => {
    const own = steps.filter((s) => s.parts.includes(partId));
    if (!own.length) return running ? 'always' : null;
    return own.find((s) => tc >= s.start && tc < s.start + s.duration) ?? null;
  };
  const out: Record<string, boolean> = {};
  for (const d of devices) {
    const p = d.part ? parts.get(d.part) : undefined;
    switch (d.kind) {
      case 'button':
        // start pressed for a moment at the beginning, stop (NC) closed while nobody presses it
        out[d.id] = d.id === 'sf1' ? running && t < 0.3 : true;
        break;
      case 'estop':
        out[d.id] = true;
        break;
      case 'lamp':
        out[d.id] = running;
        break;
      case 'contactor':
      case 'motor':
        out[d.id] = running && !!(p && activeFor(p.id));
        break;
      case 'valve':
      case 'cylinder': {
        const s = p ? activeFor(p.id) : null;
        // out and back inside its step: the coil is on for the first half
        if (!running || !s) out[d.id] = false;
        else if (s === 'always') out[d.id] = jointPhase(p!, t) < 0.5;
        else out[d.id] = tc - s.start < s.duration / 2;
        break;
      }
      case 'sensor': {
        const dr = p?.joint?.drive;
        const amp = dr && (dr.mode === 'swing' || dr.mode === 'stroke') ? Math.abs(dr.amp) : 0;
        const v = p && running ? Math.abs(jointValue(doc, p, t, { sequence: steps.length > 0 })) : 0;
        const unitV = p?.joint?.kind === 'revolute' ? (amp * Math.PI) / 180 : amp;
        const share = unitV > 0 ? v / unitV : 0;
        out[d.id] = d.end === 'retracted' ? share < 0.05 : share > 0.95;
        break;
      }
    }
  }
  return out;
}

/** Phase 0…1 of a free-running stroke (no sequence steps). */
function jointPhase(p: Part, t: number): number {
  const d = p.joint?.drive;
  if (!d || d.mode === 'turn' || d.mode === 'path') return 0;
  const ph = t / Math.max(0.05, d.period) + (d.phase ?? 0) / (2 * Math.PI);
  return ph - Math.floor(ph);
}

export interface GrafStep {
  n: number;
  name: string;
  /** outputs set in this step (BMK + text) */
  actions: string[];
  /** condition to go on to the next step */
  transition: string;
  start: number;
  end: number;
}

/** Step sequence as GRAFCET: step 0 waits for start, then one step per motion step. */
export function grafcet(doc: FormaDocument, devices: ElDevice[], lang: 'de' | 'en'): GrafStep[] {
  const steps = [...(doc.motionSteps ?? [])].sort((a, b) => a.start - b.start);
  const byPart = (id: string, kind: DeviceKind) => devices.find((d) => d.part === id && d.kind === kind);
  const out: GrafStep[] = [{ n: 0, name: L(lang, 'Grundstellung, bereit', 'Initial position, ready'), actions: [], transition: L(lang, '-SF1 Start · -SF0 Not-Halt frei · -SF2 Stopp nicht betätigt', '-SF1 start · -SF0 e-stop released · -SF2 stop not pressed'), start: -1, end: 0 }];
  steps.forEach((s, i) => {
    const actions: string[] = [];
    let trans = L(lang, `Zeit ${fmt(s.duration, lang)} s abgelaufen`, `time ${fmt(s.duration, lang)} s elapsed`);
    for (const pid of s.parts) {
      const qa = byPart(pid, 'contactor');
      const qm = byPart(pid, 'valve');
      if (qa) actions.push(`${qa.bmk} ${L(lang, 'ein', 'on')}`);
      if (qm) {
        actions.push(`${qm.bmk} ${L(lang, 'ausfahren, dann zurück', 'extend, then back')}`);
        const back = devices.find((d) => d.part === pid && d.end === 'retracted');
        if (back) trans = `${back.bmk} ${L(lang, 'eingefahren', 'retracted')}`;
      }
    }
    out.push({ n: i + 1, name: s.name, actions, transition: i === steps.length - 1 ? `${trans} → ${L(lang, 'Schritt 1 (nächster Takt)', 'step 1 (next cycle)')}` : trans, start: s.start, end: s.start + s.duration });
  });
  return out;
}

const fmt = (v: number, lang: 'de' | 'en') => (lang === 'de' ? String(Math.round(v * 100) / 100).replace('.', ',') : String(Math.round(v * 100) / 100));

/** Signal list (assignment list) as CSV, semicolons, for Excel and EPLAN imports. */
export function signalCsv(devices: ElDevice[], lang: 'de' | 'en'): string {
  const head = lang === 'de' ? ['BMK', 'Betriebsmittel', 'Funktion', 'Adresse', 'Richtung'] : ['Ref. designation', 'Device', 'Function', 'Address', 'Direction'];
  const kind: Record<DeviceKind, [string, string]> = {
    button: ['Taster', 'Push button'], estop: ['Not-Halt', 'Emergency stop'], lamp: ['Meldeleuchte', 'Indicator lamp'], contactor: ['Schütz', 'Contactor'], motor: ['Motor', 'Motor'], valve: ['Magnetventil', 'Solenoid valve'], cylinder: ['Antrieb', 'Actuator'], sensor: ['Näherungsschalter', 'Proximity switch'],
  };
  const rows = devices.map((d) => [d.bmk, kind[d.kind][lang === 'de' ? 0 : 1], d.name, d.addr ?? '', d.io === 'I' ? L(lang, 'Eingang', 'Input') : d.io === 'Q' ? L(lang, 'Ausgang', 'Output') : '']);
  return [head, ...rows].map((r) => r.map((c) => (/[;"\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(';')).join('\n') + '\n';
}
