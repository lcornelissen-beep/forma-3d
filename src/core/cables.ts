/**
 * Cables and terminals of a machine: one cable per field device from the control cabinet (reference
 * designations -WD power, -WG signal after IEC 81346-2), its type, cores and length along the floor
 * from the cabinet to the device in the 3D model, and the terminal strips -XD0 (supply), -XD1 (motors)
 * and -XD2 (24 V field devices) with what is wired inside and outside each terminal.
 */
import { devicesOf, type ElDevice } from './electric';
import type { FormaDocument, Part } from './model';

type Lang = 'de' | 'en';
type P3 = [number, number, number];

export interface Cable {
  bmk: string;
  /** device at the far end */
  to: string;
  toName: string;
  type: string;
  cores: string;
  /** m, rounded up to 0.5 m */
  length: number;
  /** terminal strip it lands on in the cabinet */
  strip: string;
}

export interface Terminal {
  strip: string;
  n: string;
  /** inside the cabinet: device:connection */
  inside: string;
  cable: string;
  core: string;
  /** field side: device:connection */
  outside: string;
}

export interface CablePlan {
  cables: Cable[];
  terminals: Terminal[];
  /** where the cabinet stands (or would stand) */
  cabinet: P3;
  notes: string[];
}

const L = (lang: Lang, de: string, en: string) => (lang === 'de' ? de : en);

/** Centre of a body built from a plan sketch (rect / circle) and its push/pull. */
function bodyCentre(doc: FormaDocument, body: string): P3 | undefined {
  const pp = doc.features.find((f) => f.id === body) as { target?: string; distance?: number } | undefined;
  const sk = pp?.target ? (doc.features.find((f) => f.id === pp.target) as { type: string; face?: unknown; x?: number; y?: number; w?: number; h?: number; cx?: number; cy?: number; elevation?: number } | undefined) : undefined;
  if (!sk || sk.face) return undefined;
  const y = (sk.elevation ?? 0) + (pp!.distance ?? 0) / 2;
  if (sk.type === 'rect' && sk.x !== undefined) return [sk.x + sk.w! / 2, y, sk.y! + sk.h! / 2];
  if (sk.type === 'circle' && sk.cx !== undefined) return [sk.cx, y, sk.cy!];
  return undefined;
}

function partCentre(doc: FormaDocument, p: Part | undefined): P3 | undefined {
  if (!p) return undefined;
  if (p.joint) return p.joint.origin as P3;
  for (const b of p.bodies) {
    const c = bodyCentre(doc, b);
    if (c) return c;
  }
  return undefined;
}

/** Where the cabinet is: the gland plate (bottom centre) of a cabinet part, else right of the machine. */
function cabinetAt(doc: FormaDocument): P3 {
  const cab = (doc.parts ?? []).find((p) => /^(Schaltschrank|control cabinet)/i.test(p.name));
  const c = cab ? partCentre(doc, cab) : undefined;
  if (c) return [c[0], 0.1, c[2]];
  let x1 = 0, z = 0;
  for (const f of doc.features as { type: string; face?: unknown; x?: number; w?: number; y?: number }[]) {
    if (f.type === 'rect' && !f.face && f.x !== undefined) {
      x1 = Math.max(x1, f.x + f.w!);
      z = f.y!;
    }
  }
  return [x1 + 1.4, 0.1, z];
}

/** Cable length: down into the floor duct, along x and z, up to the device, plus 1 m in the cabinet, 0.5 m at the device, +10 %. */
function route(a: P3, b: P3): number {
  const len = (a[1] + Math.abs(b[0] - a[0]) + Math.abs(b[2] - a[2]) + Math.max(0, b[1]) + 1.5) * 1.1;
  return Math.ceil(len * 2) / 2;
}

export function cablePlan(doc: FormaDocument, lang: Lang, devices: ElDevice[] = devicesOf(doc, lang)): CablePlan {
  const parts = new Map((doc.parts ?? []).map((p) => [p.id, p]));
  const cab = cabinetAt(doc);
  const cables: Cable[] = [];
  const terminals: Terminal[] = [];
  const motors = devices.filter((d) => d.kind === 'contactor');
  let wd = 0;
  let wg = 0;
  // supply
  cables.push({ bmk: '-WD0', to: L(lang, 'Verteilung', 'Distribution'), toName: L(lang, 'Einspeisung 3/N/PE AC 400 V aus der Unterverteilung (bauseits)', 'Supply 3/N/PE AC 400 V from the sub-distribution (by others)'), type: L(lang, 'Energieleitung', 'Power cable'), cores: '5G16', length: 0, strip: '-XD0' });
  [['L1', '-QB0:1'], ['L2', '-QB0:3'], ['L3', '-QB0:5'], ['N', L(lang, 'N-Schiene', 'N bar')], ['PE', L(lang, 'PE-Schiene', 'PE bar')]].forEach(([n, inside], i) =>
    terminals.push({ strip: '-XD0', n, inside, cable: '-WD0', core: ['L1', 'L2', 'L3', 'BU', 'GNYE'][i], outside: `${L(lang, 'Netz', 'mains')} ${n}` }),
  );
  // motors
  motors.forEach((qa, i) => {
    const m = i + 1;
    const ma = devices.find((d) => d.bmk === `-MA${m}`);
    const at = partCentre(doc, parts.get(qa.part ?? ''));
    wd++;
    cables.push({ bmk: `-WD${wd}`, to: ma?.bmk ?? `-MA${m}`, toName: ma?.name ?? '', type: L(lang, 'Motorleitung PVC', 'Motor cable PVC'), cores: '4G1,5', length: at ? route(cab, at) : 5, strip: '-XD1' });
    ['U', 'V', 'W', 'PE'].forEach((c, k) =>
      terminals.push({ strip: '-XD1', n: String(i * 4 + k + 1), inside: k < 3 ? `${qa.bmk}:${2 + 2 * k}` : L(lang, 'PE-Schiene', 'PE bar'), cable: `-WD${wd}`, core: k < 3 ? String(k + 1) : 'GNYE', outside: `${ma?.bmk ?? `-MA${m}`}:${k < 3 ? `${c}1` : 'PE'}` }),
    );
  });
  // 24 V field devices: sensors (3 cores), valve coils (2 cores), operator panel and emergency stops
  let t2 = 0;
  const term2 = (inside: string, cable: string, core: string, outside: string) => terminals.push({ strip: '-XD2', n: String(++t2), inside, cable, core, outside });
  for (const d of devices) {
    if (d.kind === 'sensor') {
      const at = partCentre(doc, parts.get(d.part ?? ''));
      wg++;
      const bmk = `-WG${wg}`;
      cables.push({ bmk, to: d.bmk, toName: d.name, type: L(lang, 'Sensorleitung PUR, M12 A-codiert', 'Sensor cable PUR, M12 A-coded'), cores: '3×0,34', length: at ? route(cab, at) : 5, strip: '-XD2' });
      term2('L+', bmk, 'BN', `${d.bmk}:1`);
      term2(`-KF1:${d.addr}`, bmk, 'BK', `${d.bmk}:4`);
      term2('M', bmk, 'BU', `${d.bmk}:3`);
    } else if (d.kind === 'valve') {
      const at = partCentre(doc, parts.get(d.part ?? ''));
      wg++;
      const bmk = `-WG${wg}`;
      cables.push({ bmk, to: d.bmk, toName: d.name, type: L(lang, 'Ventilleitung PUR', 'Valve cable PUR'), cores: '2×0,75', length: at ? route(cab, at) : 5, strip: '-XD2' });
      term2(`-KF1:${d.addr}`, bmk, '1', `${d.bmk}:A1`);
      term2('M', bmk, '2', `${d.bmk}:A2`);
    }
  }
  const panel = (doc.parts ?? []).find((p) => /^(Bedienpult|operator panel)/i.test(p.name));
  const ctrl = ['sf1', 'sf2', 'pf1'].map((id) => devices.find((d) => d.id === id)).filter((d): d is ElDevice => !!d);
  if (panel) {
    const at = partCentre(doc, panel);
    wg++;
    const bmk = `-WG${wg}`;
    cables.push({ bmk, to: L(lang, 'Bedienpult', 'Operator panel'), toName: ctrl.map((d) => d.bmk).join(', '), type: L(lang, 'Steuerleitung PVC', 'Control cable PVC'), cores: '7×0,75', length: at ? route(cab, at) : 5, strip: '-XD2' });
    let core = 0;
    for (const d of ctrl) {
      term2(d.io === 'I' ? 'L+' : `-KF1:${d.addr}`, bmk, String(++core), `${d.bmk}:${d.io === 'I' ? (d.id === 'sf2' ? '11' : '13') : 'X1'}`);
      term2(d.io === 'I' ? `-KF1:${d.addr}` : 'M', bmk, String(++core), `${d.bmk}:${d.io === 'I' ? (d.id === 'sf2' ? '12' : '14') : 'X2'}`);
    }
  }
  const estop = (doc.parts ?? []).find((p) => /^(NOT-HALT|emergency stop)/i.test(p.name));
  if (estop) {
    // the buttons sit in series: one cable each, two channels to the safety relay
    const n = Math.max(1, Math.floor(estop.bodies.length / 2));
    for (let i = 0; i < n; i++) {
      const at = bodyCentre(doc, estop.bodies[i * 2]);
      wg++;
      const bmk = `-WG${wg}`;
      cables.push({ bmk, to: `-SF0.${i + 1}`, toName: L(lang, `NOT-HALT ${i + 1} (2 Kanäle in Reihe)`, `Emergency stop ${i + 1} (2 channels in series)`), type: L(lang, 'Steuerleitung PVC', 'Control cable PVC'), cores: '5×0,75', length: at ? route(cab, at) : 5, strip: '-XD2' });
      const prev = i === 0 ? '-KF0' : `-SF0.${i}`;
      term2(`${prev}:${i === 0 ? 'S11' : '12'}`, bmk, '1', `-SF0.${i + 1}:11`);
      term2(i === n - 1 ? '-KF0:S12' : `→ -WG${wg + 1}`, bmk, '2', `-SF0.${i + 1}:12`);
      term2(`${prev}:${i === 0 ? 'S21' : '22'}`, bmk, '3', `-SF0.${i + 1}:21`);
      term2(i === n - 1 ? '-KF0:S22' : `→ -WG${wg + 1}`, bmk, '4', `-SF0.${i + 1}:22`);
    }
  }
  const total = cables.reduce((s, c) => s + c.length, 0);
  const longest = cables.reduce((a, c) => (c.length > a.length ? c : a), cables[0]);
  const fmt = (v: number) => (lang === 'de' ? v.toFixed(1).replace('.', ',') : v.toFixed(1));
  const notes = [
    L(lang, `${cables.length} Kabel, zusammen ≈ ${fmt(total)} m (Weg über Bodenkanal, +10 %), ${terminals.length} Klemmen auf -XD0/-XD1/-XD2.`, `${cables.length} cables, ≈ ${fmt(total)} m in all (route along the floor duct, +10 %), ${terminals.length} terminals on -XD0/-XD1/-XD2.`),
    L(lang, `Längstes Kabel ${longest.bmk} zu ${longest.to}: ${fmt(longest.length)} m.`, `Longest cable ${longest.bmk} to ${longest.to}: ${fmt(longest.length)} m.`),
    L(lang, 'Motorleitungen 4G1,5 als Annahme: Querschnitt nach Motorstrom, Verlegeart und Häufung (EN 60204-1 Tab. 6 und Anhang D) und den Spannungsfall (≤ 5 %) prüfen; mit Frequenzumrichter geschirmte Leitung.', 'Motor cables 4G1.5 assumed: check the size for motor current, installation and grouping (EN 60204-1 table 6 and annex D) and the voltage drop (≤ 5 %); shielded cable with a frequency inverter.'),
    L(lang, 'Aderfarben Sensoren nach IEC 60947-5-2: BN +24 V, BK Signal, BU 0 V. Schutzleiter grün-gelb (GNYE).', 'Sensor core colours after IEC 60947-5-2: BN +24 V, BK signal, BU 0 V. Protective conductor green-yellow (GNYE).'),
  ];
  return { cables, terminals, cabinet: cab, notes };
}

export function cableCsv(plan: CablePlan, lang: Lang): string {
  const n = (v: number) => (lang === 'de' ? v.toFixed(1).replace('.', ',') : v.toFixed(1));
  const head = lang === 'de' ? 'Kabel;Ziel;Beschreibung;Typ;Adern;Länge m;Klemmleiste' : 'cable;to;description;type;cores;length m;terminal strip';
  return [head, ...plan.cables.map((c) => [c.bmk, c.to, c.toName.replace(/;/g, ','), c.type, c.cores, n(c.length), c.strip].join(';'))].join('\n');
}
