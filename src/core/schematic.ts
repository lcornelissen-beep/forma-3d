/**
 * Circuit diagram (Stromlaufplan) of a machine, drawn automatically from its electrical devices
 * (core/electric.ts): A3 landscape sheets with numbered current paths (IEC 61082-1), symbols after
 * IEC 60617 and reference designations after IEC 81346-2.
 *
 * Sheets: 1… feed and main circuits (main switch -QB0, power supply -TB1, per motor a motor protection
 * breaker -FC, the contactor's main contacts -QA and the motor -MA), then 24 V DC and the emergency stop
 * (safety relay -KF0), PLC inputs, PLC outputs (coils, solenoid valves, lamp) and the device list.
 * Every contactor shows where its coil is and every coil where its contacts are ("/sheet.path").
 * It is a starting point for the electrician, not a checked design: wire sizes, fuses and the safety
 * function (ISO 13849-1) still have to be worked out.
 */
import { devicesOf } from './electric';
import { cablePlan, type CablePlan } from './cables';
import type { FormaDocument } from './model';

export interface SchematicSheet {
  title: string;
  svg: string;
}

export interface SchematicRef {
  bmk: string;
  name: string;
  /** where it is drawn, "/3.4" = sheet 3, current path 4 */
  at: string;
}

export interface Schematic {
  sheets: SchematicSheet[];
  /** every device with its position, also the ones only the diagram knows (-QB0, -FC1 …) */
  devices: SchematicRef[];
  /** cables and terminals (also drawn as sheets) */
  cables: CablePlan;
}

const W = 420;
const H = 297;
const FR = { x0: 20, y0: 10, x1: 410, y1: 287 };
const COLS = 10;
const CW = (FR.x1 - FR.x0) / COLS; // 39 mm per current path
const cx = (c: number) => FR.x0 + CW * (c + 0.5);
const f = (n: number) => (Math.round(n * 100) / 100).toString();
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const L = (lang: 'de' | 'en', de: string, en: string) => (lang === 'de' ? de : en);

const line = (x1: number, y1: number, x2: number, y2: number, cls = '') => `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}"${cls ? ` class="${cls}"` : ''}/>`;
const text = (x: number, y: number, s: string, cls = 't', anchor: 'start' | 'middle' | 'end' = 'start') =>
  `<text x="${f(x)}" y="${f(y)}" class="${cls}"${anchor !== 'start' ? ` text-anchor="${anchor}"` : ''}>${esc(s)}</text>`;
const dot = (x: number, y: number) => `<circle cx="${f(x)}" cy="${f(y)}" r="0.7" class="dot"/>`;
const terminal = (x: number, y: number) => `<circle cx="${f(x)}" cy="${f(y)}" r="1" class="open"/>`;

/** Breaks a name into at most `lines` lines of about `chars` characters. */
function wrap(s: string, chars: number, lines = 2): string[] {
  const out: string[] = [];
  let cur = '';
  for (const w of s.split(/\s+/)) {
    if ((cur + ' ' + w).trim().length > chars && cur) {
      out.push(cur);
      cur = w;
    } else cur = (cur + ' ' + w).trim();
  }
  if (cur) out.push(cur);
  if (out.length > lines) {
    out.length = lines;
    out[lines - 1] = out[lines - 1].slice(0, chars - 1) + '…';
  }
  return out.map((l) => (l.length > chars ? l.slice(0, chars - 1) + '…' : l));
}

/* ---------- symbols (IEC 60617), drawn vertically between y0 (top) and y0 + 12 ---------- */

/** Make contact (NO): fixed contact at the top, blade from the bottom tilted left. */
function noContact(x: number, y0: number, opts: { contactor?: boolean; breaker?: boolean } = {}) {
  let s = line(x, y0, x, y0 + 4) + line(x, y0 + 12, x - 4, y0 + 4.6) + line(x, y0 + 12, x, y0 + 16);
  if (opts.contactor) s += `<path d="M${f(x - 1.2)} ${f(y0 + 4)} a1.2 1.2 0 0 0 2.4 0" class="open"/>`;
  if (opts.breaker) s += line(x - 1, y0 + 3, x + 1, y0 + 5) + line(x + 1, y0 + 3, x - 1, y0 + 5);
  return s;
}

/** Break contact (NC): blade from the bottom crossing to the right of the fixed contact. */
function ncContact(x: number, y0: number) {
  return line(x, y0, x, y0 + 4) + line(x, y0 + 4, x + 2.4, y0 + 4) + line(x, y0 + 12, x + 3, y0 + 3.4) + line(x, y0 + 12, x, y0 + 16);
}

/** Push button actuator (dashed link to an E-shaped push head on the left). */
function pushHead(x: number, y: number, mushroom = false) {
  const hx = x - 8;
  let s = line(x - 2, y, hx, y, 'link');
  s += mushroom ? `<path d="M${f(hx)} ${f(y - 3)} a3 3 0 0 0 0 6 z" class="fill"/>` : line(hx, y - 2, hx, y + 2) + line(hx, y - 2, hx + 1, y - 2) + line(hx, y + 2, hx + 1, y + 2);
  return s;
}

/** Coil (electromechanical operating device): rectangle with A1/A2. */
function coil(x: number, y: number, kind: 'contactor' | 'valve' | 'relay') {
  let s = `<rect x="${f(x - 5)}" y="${f(y)}" width="10" height="6" class="open"/>`;
  if (kind === 'valve') s += line(x - 5, y + 6, x + 5, y);
  s += text(x + 6, y + 1.5, 'A1', 's') + text(x + 6, y + 6.5, 'A2', 's');
  return s;
}

/** Proximity sensor, 3-wire PNP: box with the rhombus of a proximity switch and a NO contact. */
function sensor(x: number, y: number) {
  return (
    `<rect x="${f(x - 5)}" y="${f(y)}" width="10" height="14" class="open"/>` +
    `<path d="M${f(x - 2.8)} ${f(y + 4)} l2 -2 l2 2 l-2 2 z" class="open"/>` +
    line(x + 1.5, y + 12, x + 3.6, y + 6.5) + line(x + 3.2, y + 4, x + 3.2, y + 6) + text(x - 4.2, y + 12.5, 'PNP', 'xs')
  );
}

function lamp(x: number, y: number) {
  const r = 3.5;
  const d = r * Math.SQRT1_2;
  return `<circle cx="${f(x)}" cy="${f(y + r)}" r="${r}" class="open"/>` + line(x - d, y + r - d, x + d, y + r + d) + line(x - d, y + r + d, x + d, y + r - d);
}

function motor(x: number, y: number, r = 9) {
  return `<circle cx="${f(x)}" cy="${f(y + r)}" r="${r}" class="open"/>` + text(x, y + r, 'M', 'm', 'middle') + text(x, y + r + 4.2, '3~', 's', 'middle');
}

/* ---------- sheet frame ---------- */

interface SheetCtx {
  lang: 'de' | 'en';
  project: string;
  date: string;
}

function frame(ctx: SheetCtx, n: number, total: number, title: string, body: string) {
  const T = { x: FR.x1 - 190, y: FR.y1 - 26 };
  let s = `<rect x="${FR.x0}" y="${FR.y0}" width="${FR.x1 - FR.x0}" height="${FR.y1 - FR.y0}" class="frame"/>`;
  // current path numbers along the top
  for (let c = 0; c < COLS; c++) {
    s += line(FR.x0 + CW * c, FR.y0, FR.x0 + CW * c, FR.y0 + 5) + text(cx(c), FR.y0 + 3.8, String(c), 's', 'middle');
  }
  s += line(FR.x0, FR.y0 + 5, FR.x1, FR.y0 + 5);
  // title block
  s += `<rect x="${T.x}" y="${T.y}" width="190" height="26" class="frame"/>`;
  s += line(T.x, T.y + 9, FR.x1, T.y + 9) + line(T.x + 120, T.y, T.x + 120, T.y + 26) + line(T.x + 120, T.y + 17, FR.x1, T.y + 17);
  s += text(T.x + 2, T.y + 6.5, ctx.project, 'b');
  s += text(T.x + 2, T.y + 15, title, 'm');
  s += text(T.x + 2, T.y + 22.5, L(ctx.lang, 'Stromlaufplan · IEC 60617 · BMK nach IEC 81346-2', 'Circuit diagram · IEC 60617 · designations IEC 81346-2'), 's');
  s += text(T.x + 122, T.y + 6.5, ctx.date, 's');
  s += text(T.x + 122, T.y + 14.5, L(ctx.lang, `Blatt ${n} von ${total}`, `Sheet ${n} of ${total}`), 't');
  s += text(T.x + 122, T.y + 22.5, L(ctx.lang, 'aus dem 3D-Modell, FORMA', 'from the 3D model, FORMA'), 's');
  s += text(FR.x0 + 2, FR.y1 - 2.5, L(ctx.lang, 'Automatisch erzeugt: vor dem Bau durch eine Elektrofachkraft prüfen und ergänzen (EN 60204-1, Leitungsquerschnitte, Absicherung, Sicherheitsfunktion nach ISO 13849-1).', 'Generated automatically: to be checked and completed by a qualified electrician before building (EN 60204-1, wire sizes, fuses, safety function to ISO 13849-1).'), 'xs');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}" data-sheet="${n}">` +
    `<style>text{font-family:"Helvetica Neue",Arial,sans-serif;fill:#000;stroke:none}.t{font-size:2.8px}.s{font-size:2.3px}.xs{font-size:1.9px}.m{font-size:3.4px;font-weight:600}.b{font-size:4.2px;font-weight:700}.bmk{font-size:2.8px;font-weight:700}.ref{font-size:2.2px;fill:#0b57d0}` +
    `line,path,rect,circle{stroke:#000;stroke-width:0.35;fill:none}.frame{stroke-width:0.5}.link{stroke-dasharray:1.2 0.8;stroke-width:0.25}.dot,.fill{fill:#000}.open{fill:#fff}.rail{stroke-width:0.5}.pe{stroke:#2e7d32}</style>` +
    `<rect width="${W}" height="${H}" fill="#fff" stroke="none"/>` +
    s +
    body +
    `</svg>`
  );
}

/* ---------- the diagram ---------- */

type Loc = { sheet: number; col: number };
const at = (l: Loc | undefined) => (l ? `/${l.sheet}.${l.col}` : '');

export function schematic(doc: FormaDocument, lang: 'de' | 'en', opts: { date?: string } = {}): Schematic {
  const devices = devicesOf(doc, lang);
  const ctx: SheetCtx = { lang, project: doc.name || L(lang, 'Maschine', 'Machine'), date: opts.date ?? new Date().toISOString().slice(0, 10) };
  const motors = devices.filter((d) => d.kind === 'contactor');
  const inputs = devices.filter((d) => d.io === 'I');
  const outputs = devices.filter((d) => d.io === 'Q');
  const byId = new Map(devices.map((d) => [d.id, d]));

  // layout first, so cross references can point forward
  // the last current path stays free for the PE conductor of the motor before it
  const MOTORS_FIRST = COLS - 3;
  const MOTORS_NEXT = COLS - 1;
  const mainSheets = motors.length <= MOTORS_FIRST ? 1 : 1 + Math.ceil((motors.length - MOTORS_FIRST) / MOTORS_NEXT);
  const loc = new Map<string, Loc>(); // device / contact id → place
  motors.forEach((d, i) => {
    const sheet = i < MOTORS_FIRST ? 1 : 2 + Math.floor((i - MOTORS_FIRST) / MOTORS_NEXT);
    const col = i < MOTORS_FIRST ? i + 2 : (i - MOTORS_FIRST) % MOTORS_NEXT;
    loc.set(`main:${d.id}`, { sheet, col });
  });
  const ctrlSheet = mainSheets + 1;
  const inSheets = Math.max(1, Math.ceil(inputs.length / COLS));
  const outSheets = Math.max(1, Math.ceil(outputs.length / COLS));
  const firstIn = ctrlSheet + 1;
  const firstOut = firstIn + inSheets;
  const listSheet = firstOut + outSheets;
  const cp = cablePlan(doc, lang, devices);
  const TERM_ROWS = 60;
  const CABLE_ROWS = 58;
  const termSheets = Math.max(1, Math.ceil(cp.terminals.length / TERM_ROWS));
  const cableSheets = Math.max(1, Math.ceil(cp.cables.length / CABLE_ROWS));
  const total = listSheet + termSheets + cableSheets;
  inputs.forEach((d, i) => loc.set(d.id, { sheet: firstIn + Math.floor(i / COLS), col: i % COLS }));
  outputs.forEach((d, i) => loc.set(d.id, { sheet: firstOut + Math.floor(i / COLS), col: i % COLS }));
  loc.set('qb0', { sheet: 1, col: 0 });
  loc.set('tb1', { sheet: 1, col: 1 });
  loc.set('kf0', { sheet: ctrlSheet, col: 2 });
  loc.set('kf1', { sheet: ctrlSheet, col: 5 });
  const refs: SchematicRef[] = [];
  const ref = (bmk: string, name: string, l: Loc | undefined) => refs.push({ bmk, name, at: at(l) });

  const sheets: SchematicSheet[] = [];
  const RY = { L1: 26, L2: 31, L3: 36, N: 41, PE: 46 };

  // --- main circuits
  for (let s = 1; s <= mainSheets; s++) {
    let b = '';
    const title = s === 1 ? L(lang, 'Einspeisung und Hauptstromkreise', 'Feed and main circuits') : L(lang, 'Hauptstromkreise (Fortsetzung)', 'Main circuits (continued)');
    const x0 = FR.x0 + 2;
    for (const [k, y] of Object.entries(RY)) {
      b += line(s === 1 ? FR.x0 + 30 : x0 + 8, y, FR.x1 - 6, y, `rail${k === 'PE' ? ' pe' : ''}`) + text(s === 1 ? FR.x0 + 31 : x0 + 2, s === 1 ? y - 0.8 : y + 1, k, 's');
      if (s < mainSheets) b += text(FR.x1 - 5, y + 1, `/${s + 1}.0`, 'ref');
    }
    if (s === 1) {
      // main switch -QB0 in L1–L3, N and PE pass through
      b += text(FR.x0 + 2, RY.L1 - 4, L(lang, '3/N/PE AC 400 V 50 Hz', '3/N/PE AC 400 V 50 Hz'), 's');
      for (const y of [RY.L1, RY.L2, RY.L3]) {
        b += line(FR.x0 + 2, y, FR.x0 + 12, y) + line(FR.x0 + 12, y, FR.x0 + 19, y - 3.5) + line(FR.x0 + 20, y, FR.x0 + 30, y);
      }
      for (const y of [RY.N, RY.PE]) b += line(FR.x0 + 2, y, FR.x0 + 30, y, y === RY.PE ? 'pe' : '');
      b += line(FR.x0 + 16, RY.L1 - 1.8, FR.x0 + 16, RY.L3 - 1.8, 'link');
      b += text(FR.x0 + 13, RY.PE + 6, '-QB0', 'bmk') + text(FR.x0 + 13, RY.PE + 9, L(lang, 'Hauptschalter', 'Main switch'), 's');
      ref('-QB0', L(lang, 'Hauptschalter (Netztrennung, EN 60204-1 5.3)', 'Main switch (supply disconnect, EN 60204-1 5.3)'), loc.get('qb0'));
      // power supply -TB1 from L1 and N
      const x = cx(1);
      b += dot(x - 4, RY.L1) + line(x - 4, RY.L1, x - 4, 70) + dot(x + 4, RY.N) + line(x + 4, RY.N, x + 4, 70) + dot(x + 9, RY.PE) + line(x + 9, RY.PE, x + 9, 74, 'pe');
      b += `<rect x="${f(x - 9)}" y="70" width="18" height="16" class="open"/>` + line(x - 9, 86, x + 9, 70) + text(x - 6, 75, '~', 't') + text(x + 3, 84.5, '=', 't');
      b += line(x - 4, 86, x - 4, 110) + line(x + 4, 86, x + 4, 110) + text(x - 4, 114, 'L+', 's', 'middle') + text(x + 4, 114, 'M', 's', 'middle');
      b += text(x - 4, 117, `/${ctrlSheet}.0`, 'ref', 'middle');
      b += text(x + 6, 91, '-TB1', 'bmk') + text(x + 6, 94.5, L(lang, 'Netzteil', 'Power supply'), 's') + text(x + 6, 97.5, 'AC 230 V', 'xs') + text(x + 6, 100, 'DC 24 V', 'xs');
      ref('-TB1', L(lang, 'Netzteil AC 230 V / DC 24 V', 'Power supply AC 230 V / DC 24 V'), loc.get('tb1'));
    }
    motors.forEach((d, i) => {
      const l = loc.get(`main:${d.id}`)!;
      if (l.sheet !== s) return;
      const x = cx(l.col);
      const m = i + 1;
      const xs = [x - 6, x, x + 6];
      xs.forEach((px, k) => {
        const ry = [RY.L1, RY.L2, RY.L3][k];
        b += dot(px, ry) + line(px, ry, px, 58) + noContact(px, 58, { breaker: true }) + line(px, 74, px, 92) + noContact(px, 92, { contactor: true }) + line(px, 108, px, 124) + terminal(px, 126) + line(px, 127, px, 148 + (k === 1 ? 0 : 1.2));
        b += text(px + 1.2, 125, ['U', 'V', 'W'][k], 'xs');
      });
      b += line(x - 10, 66, x + 6, 66, 'link') + `<rect x="${f(x - 14)}" y="63" width="4" height="6" class="open"/>` + text(x - 13.6, 67.4, 'I>', 'xs');
      b += line(x - 8, 100, x + 4, 100, 'link');
      b += dot(x + 17, RY.PE) + line(x + 17, RY.PE, x + 17, 158, 'pe') + line(x + 17, 158, x + 9.8, 158, 'pe') + text(x + 13, 156.8, 'PE', 'xs');
      b += motor(x, 148, 10);
      b += text(x + 7.5, 62, `-FC${m}`, 'bmk');
      b += text(x + 7.5, 96, d.bmk, 'bmk') + text(x + 7.5, 99.5, at(loc.get(d.id)), 'ref');
      b += text(x + 7.5, 129, `-XD${m}`, 'bmk');
      const mot = byId.get(`ma${m}`);
      b += text(x, 175, mot?.bmk ?? `-MA${m}`, 'bmk', 'middle');
      wrap((mot?.name ?? d.name).replace(/^Motor /, ''), 22, 3).forEach((ln, k) => (b += text(x, 179 + k * 3, ln, 's', 'middle')));
      ref(`-FC${m}`, L(lang, `Motorschutzschalter ${mot?.bmk ?? ''}`, `Motor protection breaker ${mot?.bmk ?? ''}`), l);
      ref(`${d.bmk}`, `${d.name} (${L(lang, 'Hauptkontakte', 'main contacts')})`, l);
      if (mot) ref(mot.bmk, mot.name, l);
    });
    sheets.push({ title, svg: frame(ctx, s, total, title, b) });
  }

  // --- 24 V DC and emergency stop
  {
    let b = '';
    const title = L(lang, 'Steuerspannung DC 24 V und Not-Halt', 'Control voltage DC 24 V and emergency stop');
    const top = 26;
    const bot = 240;
    b += line(FR.x0 + 8, top, FR.x1 - 6, top, 'rail') + text(FR.x0 + 2, top + 1, 'L+', 's') + text(FR.x0 + 8, top - 2, '/1.1', 'ref');
    b += line(FR.x0 + 8, bot, FR.x1 - 6, bot, 'rail') + text(FR.x0 + 2, bot + 1, 'M', 's');
    // col 1: emergency stop chain to the safety relay
    let x = cx(1);
    const estop = byId.get('sf0');
    b += dot(x, top) + line(x, top, x, 60) + ncContact(x, 60) + pushHead(x, 68, true) + line(x, 76, x, 90) + ncContact(x, 90) + pushHead(x, 98, true) + line(x, 106, x, 130);
    b += text(x + 4, 66, '-SF0', 'bmk') + text(x + 4, 69.5, L(lang, 'Not-Halt', 'E-stop'), 's') + text(x + 4, 72.5, L(lang, 'Kanal 1/2', 'channel 1/2'), 'xs');
    // col 2: safety relay -KF0
    const xr = cx(2);
    b += line(x, 130, xr - 3, 130) + text(xr - 8.5, 128.6, 'S12', 'xs') + `<rect x="${f(xr - 9)}" y="130" width="18" height="24" class="open"/>` + text(xr, 138, '-KF0', 'bmk', 'middle') + text(xr, 142, L(lang, 'Sicherheits-', 'Safety'), 'xs', 'middle') + text(xr, 144.5, L(lang, 'schaltgerät', 'relay'), 'xs', 'middle');
    b += line(xr, 154, xr, bot) + dot(xr, bot) + text(xr + 1, 152, 'A2', 'xs');
    b += dot(xr + 6, top) + line(xr + 6, top, xr + 6, 130) + text(xr + 7, 128, 'A1', 'xs');
    // reset button and enabling contact 13-14 → output supply
    const xe = cx(3);
    b += dot(xe, top) + line(xe, top, xe, 60) + noContact(xe, 60, { contactor: true }) + line(xe, 76, xe, 200) + text(xe + 4, 66, '-KF0', 'bmk') + text(xe + 4, 69.5, '13-14', 'xs') + text(xe + 1.5, 204, L(lang, 'L+ sicher', 'L+ safe'), 's') + text(xe + 1.5, 207, `/${firstOut}.0`, 'ref');
    const xq = cx(4);
    b += dot(xq, top) + line(xq, top, xq, 60) + noContact(xq, 60) + pushHead(xq, 68) + line(xq, 76, xq, 140) + line(xq, 140, xr + 9, 140) + text(xr + 10, 139, 'S34', 'xs') + text(xq + 4, 66, '-SF3', 'bmk') + text(xq + 4, 69.5, L(lang, 'Quittieren', 'Reset'), 's');
    // PLC supply -KF1
    x = cx(5);
    b += dot(x, top) + line(x, top, x, 130) + `<rect x="${f(x - 10)}" y="130" width="40" height="24" class="open"/>` + text(x + 10, 139, '-KF1', 'bmk', 'middle') + text(x + 10, 143, L(lang, 'SPS, Versorgung', 'PLC, supply'), 's', 'middle') + text(x + 1, 128, 'L+', 'xs') + line(x, 154, x, bot) + dot(x, bot) + text(x + 1, 158, 'M', 'xs');
    b += text(x + 10, 147, L(lang, `Eingänge /${firstIn}.0 · Ausgänge /${firstOut}.0`, `Inputs /${firstIn}.0 · Outputs /${firstOut}.0`), 'ref', 'middle');
    b += text(FR.x0 + 6, 249, L(lang, 'Not-Halt nach ISO 13850, Stoppkategorie 0 oder 1 (EN 60204-1 9.2.2): zweikanalig auf das Sicherheitsschaltgerät; die SPS liest nur einen Meldekontakt (/' + firstIn + '.2).', 'Emergency stop to ISO 13850, stop category 0 or 1 (EN 60204-1 9.2.2): two channels to the safety relay; the PLC only reads a signal contact (/' + firstIn + '.2).'), 's');
    b += text(FR.x0 + 6, 253, L(lang, 'Die Freigabe -KF0 13-14 schaltet die Versorgung der SPS-Ausgänge ab: Schütze und Ventile fallen sicher ab.', 'The enable -KF0 13-14 cuts the supply of the PLC outputs: contactors and valves drop out safely.'), 's');
    ref('-SF0', estop?.name ?? 'Not-Halt', { sheet: ctrlSheet, col: 1 });
    ref('-KF0', L(lang, 'Sicherheitsschaltgerät Not-Halt', 'Safety relay emergency stop'), loc.get('kf0'));
    ref('-SF3', L(lang, 'Quittiertaster Sicherheitskreis', 'Reset button safety circuit'), { sheet: ctrlSheet, col: 4 });
    ref('-KF1', L(lang, 'SPS (Steuerung)', 'PLC (controller)'), loc.get('kf1'));
    sheets.push({ title, svg: frame(ctx, ctrlSheet, total, title, b) });
  }

  // --- PLC inputs
  for (let p = 0; p < inSheets; p++) {
    const n = firstIn + p;
    const title = L(lang, 'SPS Eingänge', 'PLC inputs') + (inSheets > 1 ? ` ${p + 1}` : '');
    let b = '';
    const top = 26;
    const card = { y: 190, h: 22 };
    b += line(FR.x0 + 8, top, FR.x1 - 6, top, 'rail') + text(FR.x0 + 2, top + 1, 'L+', 's') + text(FR.x0 + 8, top - 2, `/${ctrlSheet}.0`, 'ref');
    const here = inputs.slice(p * COLS, (p + 1) * COLS);
    b += `<rect x="${f(FR.x0 + 4)}" y="${card.y}" width="${f(CW * here.length - 8)}" height="${card.h}" class="open"/>`;
    b += text(FR.x0 + 6, card.y + card.h - 3, `-KF1  ${L(lang, 'Digitale Eingänge DI 24 V', 'Digital inputs DI 24 V')}`, 'bmk');
    here.forEach((d, i) => {
      const x = cx(i);
      b += dot(x, top) + line(x, top, x, 80);
      if (d.kind === 'sensor') b += sensor(x, 80) + line(x, 94, x, card.y);
      else if (d.kind === 'estop') b += ncContact(x, 80) + pushHead(x, 88, true) + line(x, 96, x, card.y);
      else if (d.id === 'sf2') b += ncContact(x, 80) + pushHead(x, 88) + line(x, 96, x, card.y);
      else b += noContact(x, 80) + pushHead(x, 88) + line(x, 96, x, card.y);
      b += text(x + 6, 86, d.bmk, 'bmk');
      wrap(d.name, 20, 3).forEach((ln, k) => (b += text(x + 6, 100 + k * 3, ln, 's')));
      if (d.kind === 'estop') b += text(x + 6, 112, L(lang, `Meldekontakt, Kreis /${ctrlSheet}.1`, `signal contact, circuit /${ctrlSheet}.1`), 'ref');
      if (d.kind === 'sensor') b += text(x + 6, 112, L(lang, `M an /${ctrlSheet}.0`, `M to /${ctrlSheet}.0`), 'ref');
      b += terminal(x, card.y) + text(x, card.y + 5, d.addr ?? '', 't', 'middle');
      ref(d.bmk, d.name, loc.get(d.id));
    });
    sheets.push({ title, svg: frame(ctx, n, total, title, b) });
  }

  // --- PLC outputs
  for (let p = 0; p < outSheets; p++) {
    const n = firstOut + p;
    const title = L(lang, 'SPS Ausgänge', 'PLC outputs') + (outSheets > 1 ? ` ${p + 1}` : '');
    let b = '';
    const card = { y: 24, h: 22 };
    const bot = 240;
    const here = outputs.slice(p * COLS, (p + 1) * COLS);
    b += `<rect x="${f(FR.x0 + 4)}" y="${card.y}" width="${f(CW * here.length - 8)}" height="${card.h}" class="open"/>`;
    b += text(FR.x0 + 6, card.y + 5, `-KF1  ${L(lang, 'Digitale Ausgänge DO 24 V, 0,5 A', 'Digital outputs DO 24 V, 0.5 A')}`, 'bmk') + text(FR.x0 + 6, card.y + 9, L(lang, `Versorgung L+ sicher /${ctrlSheet}.3`, `supply L+ safe /${ctrlSheet}.3`), 'ref');
    b += line(FR.x0 + 8, bot, FR.x1 - 6, bot, 'rail') + text(FR.x0 + 2, bot + 1, 'M', 's');
    here.forEach((d, i) => {
      const x = cx(i);
      b += text(x, card.y + card.h - 3, d.addr ?? '', 't', 'middle') + terminal(x, card.y + card.h) + line(x, card.y + card.h + 1, x, 110);
      if (d.kind === 'lamp') b += lamp(x, 110) + line(x, 117, x, bot);
      else b += coil(x, 110, d.kind === 'valve' ? 'valve' : 'contactor') + line(x, 116, x, bot);
      b += dot(x, bot);
      b += text(x - 6, 108, d.bmk, 'bmk', 'end');
      wrap(d.name, 20, 3).forEach((ln, k) => (b += text(x + 2, 124 + k * 3, ln, 's')));
      if (d.kind === 'contactor') {
        // contact mirror: where the main contacts are
        const ml = loc.get(`main:${d.id}`);
        b += line(x + 1, 136, x + 14, 136) + text(x + 2, 139, `1-2 3-4 5-6`, 'xs') + text(x + 2, 142, at(ml), 'ref');
      }
      if (d.kind === 'valve') b += text(x + 2, 139, L(lang, 'Ventilspule (Y)', 'valve coil (Y)'), 'xs');
      if (d.kind !== 'contactor') ref(d.bmk, d.name, loc.get(d.id));
      else ref(d.bmk, `${d.name} (${L(lang, 'Spule', 'coil')})`, loc.get(d.id));
    });
    sheets.push({ title, svg: frame(ctx, n, total, title, b) });
  }

  // --- cylinders that hang on valves are listed with the valve's place
  for (const d of devices.filter((x) => x.kind === 'cylinder')) {
    const valve = devices.find((v) => v.kind === 'valve' && v.part === d.part);
    refs.push({ bmk: d.bmk, name: `${d.name} (${L(lang, 'pneumatisch, über', 'pneumatic, via')} ${valve?.bmk ?? '-QM'})`, at: at(valve ? loc.get(valve.id) : undefined) });
  }

  // --- device list
  {
    const title = L(lang, 'Betriebsmittelliste', 'Device list');
    const order = (r: SchematicRef) => r.bmk.replace(/\d+/g, (m) => m.padStart(3, '0'));
    const rows = [...refs].sort((a, b) => order(a).localeCompare(order(b)));
    let b = '';
    const colW = 190;
    const perCol = 60;
    rows.slice(0, perCol * 2).forEach((r, i) => {
      const x = FR.x0 + 6 + Math.floor(i / perCol) * colW;
      const y = 24 + (i % perCol) * 3.6;
      b += text(x, y, r.bmk, 'bmk') + text(x + 18, y, wrap(r.name, 80, 1)[0] ?? '', 's') + text(x + colW - 10, y, r.at, 'ref', 'end');
    });
    if (rows.length > perCol * 2) b += text(FR.x0 + 6, 248, L(lang, `… und ${rows.length - perCol * 2} weitere (siehe CSV-Signalliste)`, `… and ${rows.length - perCol * 2} more (see the CSV signal list)`), 's');
    sheets.push({ title, svg: frame(ctx, listSheet, total, title, b) });
  }

  // --- terminal diagram (one table per sheet)
  const table = (cols: { h: string; x: number; cls?: string }[], rows: string[][], group: boolean, y0 = 22) => {
    let b = '';
    cols.forEach((c) => (b += text(FR.x0 + 6 + c.x, y0, c.h, 'bmk')));
    b += line(FR.x0 + 6, y0 + 1.5, FR.x1 - 6, y0 + 1.5);
    rows.forEach((r, i) => {
      const y = y0 + 5.5 + i * 3.6;
      if (group && i > 0 && r[0] !== rows[i - 1][0]) b += line(FR.x0 + 6, y - 2.6, FR.x1 - 6, y - 2.6);
      r.forEach((v, k) => (b += text(FR.x0 + 6 + cols[k].x, y, v, cols[k].cls ?? 's')));
    });
    return b;
  };
  for (let p = 0; p < termSheets; p++) {
    const title = L(lang, 'Klemmenplan', 'Terminal diagram') + (termSheets > 1 ? ` ${p + 1}` : '');
    const rows = cp.terminals.slice(p * TERM_ROWS, (p + 1) * TERM_ROWS).map((t) => [t.strip, t.n, t.inside, t.cable, t.core, t.outside]);
    const b = table(
      [
        { h: L(lang, 'Leiste', 'Strip'), x: 0, cls: 'bmk' },
        { h: L(lang, 'Klemme', 'Terminal'), x: 22 },
        { h: L(lang, 'innen (Schrank)', 'inside (cabinet)'), x: 45 },
        { h: L(lang, 'Kabel', 'Cable'), x: 120, cls: 'bmk' },
        { h: L(lang, 'Ader', 'Core'), x: 145 },
        { h: L(lang, 'außen (Feld)', 'outside (field)'), x: 170 },
      ],
      rows,
      true,
    );
    sheets.push({ title, svg: frame(ctx, listSheet + 1 + p, total, title, b) });
  }
  const fmt1 = (v: number) => (lang === 'de' ? v.toFixed(1).replace('.', ',') : v.toFixed(1));
  for (let p = 0; p < cableSheets; p++) {
    const title = L(lang, 'Kabelliste', 'Cable list') + (cableSheets > 1 ? ` ${p + 1}` : '');
    const rows = cp.cables.slice(p * CABLE_ROWS, (p + 1) * CABLE_ROWS).map((c) => [c.bmk, c.to, wrap(c.toName, 52, 1)[0] ?? '', c.type, c.cores, c.length ? `${fmt1(c.length)} m` : L(lang, 'bauseits', 'by others'), c.strip]);
    let b = table(
      [
        { h: L(lang, 'Kabel', 'Cable'), x: 0, cls: 'bmk' },
        { h: L(lang, 'Ziel', 'To'), x: 18, cls: 'bmk' },
        { h: L(lang, 'Beschreibung', 'Description'), x: 52 },
        { h: L(lang, 'Typ', 'Type'), x: 150 },
        { h: L(lang, 'Adern', 'Cores'), x: 215 },
        { h: L(lang, 'Länge', 'Length'), x: 240 },
        { h: L(lang, 'Klemmen', 'Terminals'), x: 262 },
      ],
      rows,
      false,
    );
    if (p === cableSheets - 1) cp.notes.forEach((n, i) => (b += text(FR.x0 + 6, 236 + i * 3.4, n, 'xs')));
    sheets.push({ title, svg: frame(ctx, listSheet + termSheets + 1 + p, total, title, b) });
  }
  return { sheets, devices: refs, cables: cp };
}

/** Short text for the assistant: sheets and counts. */
export function schematicSummary(s: Schematic, lang: 'de' | 'en'): string {
  const sheets = s.sheets.map((x, i) => `${i + 1} ${x.title}`).join('; ');
  return L(lang, `Stromlaufplan mit ${s.sheets.length} Blättern (${sheets}), ${s.devices.length} Betriebsmittel.`, `Circuit diagram with ${s.sheets.length} sheets (${sheets}), ${s.devices.length} devices.`);
}

