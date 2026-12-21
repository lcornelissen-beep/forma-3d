/**
 * Timber roof frame (Dachstuhl) as a carpenter builds it: purlin roof (Pfettendach) over a rectangular
 * building, gable (Satteldach) or hip (Walmdach) roof. Every piece is its own body with its real cuts:
 * rafters with birdsmouth notches (Kerven) on each purlin and plumb cuts at ridge and eave, hip rafters,
 * jack rafters cut at the hip, purlins, posts with knee braces, collar ties (Zangen) and ridge plates.
 * The members are sized for dead load and snow (EN 1995 / EN 1991-1-3 with the German annex, simplified),
 * and a timber list (Holzliste) comes with it.
 *
 * Plan: x along the ridge from the outer wall face (0 … length), z across (0 … depth), heights in y.
 */
import type { Feature, Vec2 } from './model';
import { newId } from './model';
import type { KitPart, KitResult } from './machineKit';

type Lang = 'de' | 'en';

export interface RoofFrameParams {
  /** ridge along plan x (default) or along plan z (then `length` runs along z) */
  ridge?: 'x' | 'z';
  /** outer wall faces: corner (smallest x and z) and size in m; length along the ridge */
  x0: number;
  z0: number;
  length: number;
  depth: number;
  /** top of the floor slab under the roof (posts stand here) */
  floor: number;
  /** knee wall (Kniestock) height above the floor: bottom of the wall plate */
  knee: number;
  wall: number;
  kind: 'gable' | 'hip';
  pitch: number;
  /** eave overhang (horizontal, from the outer wall face) and verge overhang (gable ends) */
  eave: number;
  verge: number;
  /** characteristic snow load on the ground s_k (kN/m²) and roof dead load g_k (kN/m² roof area) */
  snow: number;
  dead: number;
  /** maximum rafter spacing (m) */
  spacing: number;
  /** rafter section in cm; missing = sized */
  rafter?: [number, number];
  /** purlin under the middle of the rafters: auto (when the rafter span needs it), yes or no */
  middle: 'auto' | 'yes' | 'no';
}

export const ROOF_FRAME_DEFAULTS: Omit<RoofFrameParams, 'x0' | 'z0' | 'length' | 'depth'> = {
  floor: 0,
  knee: 0.5,
  wall: 0.36,
  kind: 'gable',
  pitch: 40,
  eave: 0.5,
  verge: 0.3,
  snow: 0.85,
  dead: 0.6,
  spacing: 0.8,
  middle: 'auto',
};

export interface TimberPiece {
  pos: number;
  name: string;
  count: number;
  b: number;
  h: number;
  length: number;
  grade: string;
  volume: number;
}

export interface RoofFrameResult extends KitResult {
  list: TimberPiece[];
  /** rafter span check etc. */
  checks: { name: string; ratio: number; text: string }[];
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const RAFTERS: [number, number][] = [[6, 16], [6, 18], [6, 20], [8, 18], [8, 20], [8, 22], [8, 24], [10, 22], [10, 24], [10, 26], [12, 26], [12, 28]];
const BEAMS: [number, number][] = [[12, 12], [12, 16], [12, 20], [14, 20], [12, 24], [14, 24], [16, 24], [16, 28], [16, 32], [20, 32], [20, 36], [20, 40], [24, 40]];

/** C24 softwood and GL24h glulam (EN 338, EN 14080), design values for medium-term load (snow), service class 1/2. */
const C24 = { fmk: 24, fc0k: 21, E: 11000, E05: 7400, kmod: 0.8, gM: 1.3 };
const GL24 = { fmk: 24, fc0k: 24, E: 11500, E05: 9600, kmod: 0.8, gM: 1.25 };

/** Snow shape coefficient μ1 (EN 1991-1-3, pitched roof). */
export function snowShape(pitch: number): number {
  if (pitch <= 30) return 0.8;
  if (pitch >= 60) return 0;
  return (0.8 * (60 - pitch)) / 30;
}

/** Simply supported beam: bending utilisation and deflection ratio (l/300) for the given section. */
function beamCheck(bCm: number, hCm: number, span: number, qd: number, qk: number, mat: typeof C24, cosA = 1) {
  const b = bCm / 100;
  const h = hCm / 100;
  // inclined members: load per horizontal length, span horizontal; bending as for the horizontal beam
  const M = (qd * span * span) / 8; // kNm
  const W = (b * h * h) / 6;
  const sigma = M / W / 1000; // MPa
  const fmd = (mat.kmod * mat.fmk) / mat.gM;
  const ls = span / cosA;
  const qPerp = qk * cosA * cosA; // kN/m along the slope, perpendicular part
  const I = (b * h ** 3) / 12;
  const u = (5 * qPerp * ls ** 4) / (384 * mat.E * 1000 * I); // m
  return { bend: sigma / fmd, defl: u / (ls / 300), sigma, fmd, u, ls };
}

function columnCheck(bCm: number, N: number, l: number, mat: typeof C24) {
  const b = bCm / 100;
  const lam = (Math.sqrt(12) * l) / b;
  const rel = (lam / Math.PI) * Math.sqrt(mat.fc0k / mat.E05);
  const k = 0.5 * (1 + 0.2 * (rel - 0.3) + rel * rel);
  const kc = Math.min(1, 1 / (k + Math.sqrt(k * k - rel * rel)));
  const sigma = N / (b * b) / 1000;
  const fcd = (mat.kmod * mat.fc0k) / mat.gM;
  return { ratio: sigma / (kc * fcd), kc, lam };
}

const f1 = (v: number, lang: Lang) => (lang === 'de' ? v.toFixed(1).replace('.', ',') : v.toFixed(1));
const f2 = (v: number, lang: Lang) => (lang === 'de' ? v.toFixed(2).replace('.', ',') : v.toFixed(2));

export function buildRoofFrame(input: Partial<RoofFrameParams> & Pick<RoofFrameParams, 'length' | 'depth'>, lang: Lang = 'de'): RoofFrameResult {
  const p: RoofFrameParams = { x0: 0, z0: 0, ...ROOF_FRAME_DEFAULTS, ...input };
  const L = (de: string, en: string) => (lang === 'de' ? de : en);
  const features: Feature[] = [];
  const notes: string[] = [];
  const checks: RoofFrameResult['checks'] = [];
  const groups = new Map<string, { bodies: string[]; material: string }>();
  const pieces: { name: string; b: number; h: number; length: number; grade: string }[] = [];
  const hip = p.kind === 'hip' && p.length > p.depth + 0.5;
  const a = (Math.max(15, Math.min(60, p.pitch)) * Math.PI) / 180;
  const t = Math.tan(a);
  const cosA = Math.cos(a);
  const D = p.depth;
  const Lx = p.length;

  // ---- loads (per m² plan) and rafter / purlin sizing
  const s = snowShape(p.pitch) * p.snow;
  const g = p.dead / cosA;
  const qd = 1.35 * g + 1.5 * s;
  const qk = g + s;
  const wallPlate: [number, number] = [12, 12];
  const zFP = p.wall / 2; // wall plate centre (from the outer face)
  const ridgeZ = D / 2;
  const needMiddle = (span: number, sec: [number, number]) => {
    const c = beamCheck(sec[0], sec[1], span, qd * p.spacing, qk * p.spacing, C24, cosA);
    return Math.max(c.bend, c.defl) > 1;
  };
  const fullSpan = ridgeZ - zFP;
  const middle = p.middle === 'yes' || (p.middle === 'auto' && (fullSpan > 4.2 || (p.rafter ? needMiddle(fullSpan, p.rafter) : needMiddle(fullSpan, [8, 24]))));
  const zM = middle ? (zFP + ridgeZ) / 2 : 0;
  const span = middle ? Math.max(zM - zFP, ridgeZ - zM) : fullSpan;
  let rafter = p.rafter;
  if (!rafter) rafter = RAFTERS.find((sec) => !needMiddle(span, sec) && sec[1] >= 20) ?? RAFTERS[RAFTERS.length - 1];
  const rc = beamCheck(rafter[0], rafter[1], span, qd * p.spacing, qk * p.spacing, C24, cosA);
  checks.push({ name: L('Sparren', 'rafter'), ratio: Math.max(rc.bend, rc.defl), text: L(`Sparren ${rafter[0]}/${rafter[1]} C24, Stützweite ${f2(span, lang)} m waagerecht (${f2(rc.ls, lang)} m schräg): Biegung ${Math.round(rc.bend * 100)} %, Durchbiegung ${Math.round(rc.defl * 100)} % von l/300`, `rafter ${rafter[0]}/${rafter[1]} C24, span ${f2(span, lang)} m plan (${f2(rc.ls, lang)} m on slope): bending ${Math.round(rc.bend * 100)} %, deflection ${Math.round(rc.defl * 100)} % of l/300`) });
  const b = rafter[0] / 100;
  const h = rafter[1] / 100;
  const k = Math.min(h / 4, 0.04); // birdsmouth depth (plumb)

  // purlin line loads: half the rafter spans on both sides
  const postMax = 4;
  const purlin = (trib: number, spanP: number, label: string, glulam = false): [number, number] => {
    const mat = glulam ? GL24 : C24;
    const sec = BEAMS.find((sx) => {
      const c = beamCheck(sx[0], sx[1], spanP, qd * trib, qk * trib, mat);
      return Math.max(c.bend, c.defl) <= 1 && sx[1] >= sx[0];
    }) ?? BEAMS[BEAMS.length - 1];
    const c = beamCheck(sec[0], sec[1], spanP, qd * trib, qk * trib, mat);
    checks.push({ name: label, ratio: Math.max(c.bend, c.defl), text: L(`${label} ${sec[0]}/${sec[1]} ${glulam ? 'GL24h' : 'C24'}, Stützweite ${f2(spanP, lang)} m, Last ${f1(qd * trib, lang)} kN/m: Biegung ${Math.round(c.bend * 100)} %, Durchbiegung ${Math.round(c.defl * 100)} %`, `${label} ${sec[0]}/${sec[1]} ${glulam ? 'GL24h' : 'C24'}, span ${f2(spanP, lang)} m, load ${f1(qd * trib, lang)} kN/m: bending ${Math.round(c.bend * 100)} %, deflection ${Math.round(c.defl * 100)} %`) });
    return sec;
  };
  const midSec = middle ? purlin((zM - zFP) / 2 + (ridgeZ - zM) / 2, postMax, L('Mittelpfette', 'middle purlin'), true) : undefined;
  const ridgeSec = purlin(middle ? ridgeZ - zM : fullSpan, postMax, L('Firstpfette', 'ridge purlin'), true);

  // ---- reference planes: rafter underside U(d) and top O(d), d = horizontal distance from the outer wall face
  const plateTop = p.floor + p.knee + wallPlate[1] / 100;
  const yU0 = plateTop - k - t * (zFP - wallPlate[0] / 200);
  const U = (d: number) => yU0 + t * d;
  const hv = h / cosA;
  const O = (d: number) => U(d) + hv;
  const Oinv = (y: number) => (y - yU0 - hv) / t;
  const topOf = (dCentre: number, bw: number) => U(dCentre - bw / 2) + k;
  const ridgeTop = topOf(ridgeZ, ridgeSec[0] / 100);
  const midTop = midSec ? topOf(zM, midSec[0] / 100) : 0;
  notes.push(
    L(
      `Dachstuhl: ${hip ? 'Walmdach' : 'Satteldach'} als Pfettendach, ${p.pitch}°, Grundriss ${f2(Lx, lang)} × ${f2(D, lang)} m, Kniestock ${f2(p.knee, lang)} m, First ${f2(O(ridgeZ) , lang)} m über Rohdecke`,
      `roof frame: ${hip ? 'hip' : 'gable'} purlin roof, ${p.pitch}°, plan ${f2(Lx, lang)} × ${f2(D, lang)} m, knee wall ${f2(p.knee, lang)} m, ridge ${f2(O(ridgeZ), lang)} m above the slab`,
    ),
    L(`Lasten: Eigengewicht ${f2(p.dead, lang)} kN/m² Dachfläche, Schnee s_k ${f2(p.snow, lang)} × μ ${f2(snowShape(p.pitch), lang)} = ${f2(s, lang)} kN/m², Bemessung 1,35 g + 1,5 s = ${f2(qd, lang)} kN/m² Grundfläche (Wind getrennt prüfen)`, `loads: dead ${f2(p.dead, lang)} kN/m² roof area, snow s_k ${f2(p.snow, lang)} × μ ${f2(snowShape(p.pitch), lang)} = ${f2(s, lang)} kN/m², design 1.35 g + 1.5 s = ${f2(qd, lang)} kN/m² plan (check wind separately)`),
  );

  // ---- member helper: closed outline (s, y) in a vertical plane through plan point o along unit u, width w
  const add = (group: string, name: string, pts: [number, number][], o: Vec2, u: Vec2, w: number, centred: boolean, sec: [number, number], len: number, material = 'spruce', grade = 'C24') => {
    const n = { x: -u.y, y: u.x };
    const origin = centred ? { x: o.x - (n.x * w) / 2, y: o.y - (n.y * w) / 2 } : o;
    const sk = newId('polyline');
    const pp = newId('pushpull');
    features.push(
      { id: sk, type: 'polyline', name: `${name} ${L('Skizze', 'sketch')}`, points: pts.map(([sx, y]) => ({ x: r3(sx), y: r3(y) })), closed: true, face: { origin: { x: r3(origin.x), y: r3(origin.y) }, u: { x: Math.round(u.x * 1e6) / 1e6, y: Math.round(u.y * 1e6) / 1e6 } } } as Feature,
      { id: pp, type: 'pushpull', name, target: sk, distance: r3(w), material } as Feature,
    );
    const gr = groups.get(group) ?? { bodies: [], material };
    gr.bodies.push(pp);
    groups.set(group, gr);
    pieces.push({ name: group, b: sec[0], h: sec[1], length: len, grade });
  };
  // plane along x (sketch s = −z) or along z (sketch s = x); both look at the member from the side
  const alongZ = { u: { x: 0, y: -1 } }; // section plane y–z, extruded along +x
  const SQ2 = Math.SQRT2;

  /**
   * Outline of a sloped member: underside u(s) rising with s from s0 to s1 (plan distance along the member),
   * top = underside + hTop, plumb cuts at both ends, birdsmouth notches over the supports [sFrom, sTo, top].
   */
  const sloped = (s0: number, s1: number, under: (s: number) => number, hTop: number, supports: [number, number, number][]): [number, number][] => {
    const pts: [number, number][] = [[s0, under(s0)]];
    const slope = (under(s1) - under(s0)) / (s1 - s0);
    for (const [sa, sb, top] of supports.filter(([sa2, sb2]) => sb2 > s0 && sa2 < s1).sort((x, y) => x[0] - y[0])) {
      const ua = under(Math.max(sa, s0));
      if (ua >= top - 1e-4) continue;
      const sc = Math.min(sb, s1, sa + (top - ua) / slope);
      if (sa > s0) pts.push([sa, ua]);
      pts.push([Math.max(sa, s0), top], [sc, top]);
      if (sc >= sb - 1e-6 && under(sb) < top - 1e-4) pts.push([sb, under(sb)]);
    }
    pts.push([s1, under(s1)], [s1, under(s1) + hTop], [s0, under(s0) + hTop]);
    // drop repeated points
    return pts.filter((q, i) => i === 0 || Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) > 1e-4);
  };

  // supports across a rafter on the front slope: [d from, d to, top]
  const plateSec = wallPlate;
  const supportsD: [number, number, number][] = [
    [zFP - plateSec[0] / 200, zFP + plateSec[0] / 200, plateTop],
    ...(midSec ? [[zM - midSec[0] / 200, zM + midSec[0] / 200, midTop] as [number, number, number]] : []),
    [ridgeZ - ridgeSec[0] / 200, ridgeZ + ridgeSec[0] / 200, ridgeTop],
  ];

  // ---- rafter positions along a run [from, to] with spacing ≤ p.spacing
  const positions = (from: number, to: number) => {
    const n = Math.max(1, Math.ceil((to - from) / p.spacing));
    return Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
  };
  const xFrom = hip ? -p.eave + b / 2 + 0.05 : -p.verge + b / 2;
  const xTo = hip ? Lx + p.eave - b / 2 - 0.05 : Lx + p.verge - b / 2;
  const xs = positions(xFrom, xTo);
  const hipW = Math.max(b, 0.1);
  const hipH = h + 0.04;
  const rafterLen = (d0: number, d1: number) => (d1 - d0) / cosA;
  const name = { rafter: L('Sparren', 'rafter'), jack: L('Schifter', 'jack rafter'), hip: L('Gratsparren', 'hip rafter'), plate: L('Fußpfette', 'wall plate'), mid: L('Mittelpfette', 'middle purlin'), ridge: L('Firstpfette', 'ridge purlin'), post: L('Stiel', 'post'), brace: L('Kopfband', 'knee brace'), collar: L('Zange', 'collar tie'), lasche: L('Firstlasche', 'ridge plate') };
  const fullPairs: number[] = [];
  for (const x of xs) {
    // a rafter reaches the ridge where no hip cuts it
    const dEnd = hip ? Math.min(ridgeZ, x - b / 2 - hipW / SQ2, Lx - x - b / 2 - hipW / SQ2) : ridgeZ;
    if (dEnd < 0.3) continue;
    const full = dEnd >= ridgeZ - 1e-6;
    const grp = full ? name.rafter : name.jack;
    for (const side of [0, 1] as const) {
      // front slope: d = z; back slope: d = D − z. Sketch s = −z on a plane facing +x.
      const pts = sloped(-p.eave, dEnd, U, hv, supportsD).map(([d, y]) => [side === 0 ? -d : -(D - d), y] as [number, number]);
      add(grp, `${grp} ${side === 0 ? L('vorn', 'front') : L('hinten', 'back')} x ${f2(x, lang)}`, pts, { x, y: 0 }, alongZ.u, b, true, rafter, rafterLen(-p.eave, dEnd));
    }
    if (full) fullPairs.push(x);
  }
  if (hip) {
    // end slopes: rafters along x at positions z (Walmschifter and the Anfallsparren in the middle)
    const zs = positions(-p.eave + b / 2 + 0.05, D + p.eave - b / 2 - 0.05);
    if (!zs.some((z) => Math.abs(z - ridgeZ) < 1e-6)) zs.push(ridgeZ);
    for (const z of zs) {
      const dEnd = Math.abs(z - ridgeZ) < 1e-6 ? ridgeZ - ridgeSec[0] / 200 : Math.min(z - b / 2 - hipW / SQ2, D - z - b / 2 - hipW / SQ2);
      if (dEnd < 0.3) continue;
      const grp = Math.abs(z - ridgeZ) < 1e-6 ? name.rafter : name.jack;
      const ends = [
        { o: { x: 0, y: z }, u: { x: 1, y: 0 }, sgn: 1 },
        { o: { x: Lx, y: z }, u: { x: -1, y: 0 }, sgn: -1 },
      ];
      for (const e of ends) {
        const pts = sloped(-p.eave, dEnd, U, hv, supportsD);
        add(grp, `${grp} ${L('Walm', 'hip end')} ${e.sgn > 0 ? L('links', 'left') : L('rechts', 'right')} z ${f2(z, lang)}`, pts, e.o, e.u, b, true, rafter, rafterLen(-p.eave, dEnd));
      }
    }
    // hip rafters: from the eave corner to the ridge end, top in both roof planes
    const tb = t / SQ2;
    const hipUnder = (sd: number) => O(sd / SQ2) - hipH / Math.cos(Math.atan(tb));
    const hipTop = hipH / Math.cos(Math.atan(tb));
    const hipSupports: [number, number, number][] = supportsD.map(([d0, d1, top]) => [d0 * SQ2, d1 * SQ2, top]);
    const sEnd = ridgeZ * SQ2 - ridgeSec[0] / 200;
    const hips = [
      { o: { x: 0, y: 0 }, u: { x: 1 / SQ2, y: 1 / SQ2 } },
      { o: { x: Lx, y: 0 }, u: { x: -1 / SQ2, y: 1 / SQ2 } },
      { o: { x: 0, y: D }, u: { x: 1 / SQ2, y: -1 / SQ2 } },
      { o: { x: Lx, y: D }, u: { x: -1 / SQ2, y: -1 / SQ2 } },
    ];
    hips.forEach((hp, i) => {
      const pts = sloped(-p.eave * SQ2, sEnd, hipUnder, hipTop, hipSupports);
      add(name.hip, `${name.hip} ${i + 1}`, pts, hp.o, hp.u, hipW, true, [Math.round(hipW * 100), Math.round(hipH * 100)], (sEnd + p.eave * SQ2) / Math.cos(Math.atan(tb)));
    });
    notes.push(L(`Gratsparren ${Math.round(hipW * 100)}/${Math.round(hipH * 100)}: Neigung ${f1((Math.atan(tb) * 180) / Math.PI, lang)}° (tan α / √2), Schifter mit Schmiege an den Grat`, `hip rafters ${Math.round(hipW * 100)}/${Math.round(hipH * 100)}: pitch ${f1((Math.atan(tb) * 180) / Math.PI, lang)}° (tan α / √2), jack rafters bevel-cut to the hip`));
  }

  // ---- purlins (along x; on hip roofs also along z at the ends: a ring)
  const beamAlongX = (grp: string, label: string, d: number, sec: [number, number], top: number, xa: number, xb: number, back: boolean, grade: string, material: string) => {
    const bw = sec[0] / 100;
    const z = back ? D - d : d;
    const pts: [number, number][] = [[-(z - bw / 2), top - sec[1] / 100], [-(z + bw / 2), top - sec[1] / 100], [-(z + bw / 2), top], [-(z - bw / 2), top]];
    add(grp, label, pts, { x: xa, y: 0 }, alongZ.u, xb - xa, false, sec, xb - xa, material, grade);
  };
  const beamAlongZ = (grp: string, label: string, d: number, sec: [number, number], top: number, za: number, zb: number, right: boolean, grade: string, material: string) => {
    const bw = sec[0] / 100;
    const x = right ? Lx - d : d;
    // plane facing −z … sketch s = x, extruded along +z from za
    const pts: [number, number][] = [[x - bw / 2, top - sec[1] / 100], [x + bw / 2, top - sec[1] / 100], [x + bw / 2, top], [x - bw / 2, top]];
    add(grp, label, pts, { x: 0, y: za }, { x: 1, y: 0 }, zb - za, false, sec, zb - za, material, grade);
  };
  const pxA = hip ? 0 : -p.verge;
  const pxB = hip ? Lx : Lx + p.verge;
  for (const back of [false, true]) beamAlongX(name.plate, `${name.plate} ${back ? L('hinten', 'back') : L('vorn', 'front')}`, zFP, plateSec, plateTop, pxA, pxB, back, 'C24', 'spruce');
  if (hip) for (const right of [false, true]) beamAlongZ(name.plate, `${name.plate} ${L('Walm', 'hip end')} ${right ? L('rechts', 'right') : L('links', 'left')}`, zFP, plateSec, plateTop, zFP + plateSec[0] / 200, D - zFP - plateSec[0] / 200, right, 'C24', 'spruce');
  if (midSec) {
    const ma = hip ? zM - midSec[0] / 200 : pxA;
    const mb = hip ? Lx - zM + midSec[0] / 200 : pxB;
    for (const back of [false, true]) beamAlongX(name.mid, `${name.mid} ${back ? L('hinten', 'back') : L('vorn', 'front')}`, zM, midSec, midTop, ma, mb, back, 'GL24h', 'glulam');
    if (hip) for (const right of [false, true]) beamAlongZ(name.mid, `${name.mid} ${L('Walm', 'hip end')} ${right ? L('rechts', 'right') : L('links', 'left')}`, zM, midSec, midTop, zM + midSec[0] / 200, D - zM - midSec[0] / 200, right, 'GL24h', 'glulam');
  }
  const ra = hip ? ridgeZ - ridgeSec[0] / 200 : pxA;
  const rb = hip ? Lx - ridgeZ + ridgeSec[0] / 200 : pxB;
  beamAlongX(name.ridge, name.ridge, ridgeZ, ridgeSec, ridgeTop, ra, rb, false, 'GL24h', 'glulam');

  // ---- posts with knee braces under middle and ridge purlins, between rafters
  const postSec: [number, number] = [14, 14];
  const bp = postSec[0] / 100;
  const midBay = (x: number) => {
    // move a post to the middle between the two nearest rafters (no clash with collar ties)
    const all = xs;
    let best = x;
    let bd = Infinity;
    for (let i = 0; i + 1 < all.length; i++) {
      const m = (all[i] + all[i + 1]) / 2;
      if (Math.abs(m - x) < bd) {
        bd = Math.abs(m - x);
        best = m;
      }
    }
    return best;
  };
  const postsAlong = (xa: number, xb: number, ends: boolean) => {
    const n = Math.max(1, Math.ceil((xb - xa) / postMax));
    const raw = Array.from({ length: n + 1 }, (_, i) => xa + ((xb - xa) * i) / n);
    // ends (corners of a purlin ring) stay where the purlins meet; posts in between go mid-bay
    return ends ? raw.map((x, i) => (i === 0 || i === raw.length - 1 ? x : midBay(x))) : raw.slice(1, -1).map(midBay);
  };
  const braceLeg = 0.6;
  const braceW = 0.1;
  const addPost = (x: number, z: number, top: number, label: string) => {
    const pts: [number, number][] = [[-(z - bp / 2), p.floor], [-(z + bp / 2), p.floor], [-(z + bp / 2), top], [-(z - bp / 2), top]];
    add(name.post, `${name.post} ${label}`, pts, { x: x - bp / 2, y: 0 }, alongZ.u, bp, false, postSec, top - p.floor);
    // knee braces along x in the purlin plane (45°)
    for (const dir of [-1, 1]) {
      if (top - p.floor < braceLeg + 0.8) continue;
      const x0 = x + (dir * bp) / 2;
      const w2 = braceW * SQ2;
      const pts2: [number, number][] = [[0, top - braceLeg - w2], [braceLeg + w2, top], [braceLeg, top], [0, top - braceLeg]].map(([sx, y]) => [x0 + dir * sx, y] as [number, number]);
      // plane facing −z: sketch s = x, centred on the post
      add(name.brace, `${name.brace} ${label} ${dir < 0 ? '←' : '→'}`, dir < 0 ? pts2.reverse() : pts2, { x: 0, y: z }, { x: 1, y: 0 }, braceW, true, [10, 10], (braceLeg + braceW) * SQ2);
    }
  };
  let nPosts = 0;
  if (midSec) {
    const top = midTop - midSec[1] / 100;
    const xa = hip ? zM : 0;
    const xb = hip ? Lx - zM : Lx;
    for (const back of [false, true]) for (const x of postsAlong(xa, xb, hip)) {
      addPost(x, back ? D - zM : zM, top, `${L('Mittelpfette', 'middle purlin')} ${back ? L('hinten', 'back') : L('vorn', 'front')} x ${f2(x, lang)}`);
      nPosts++;
    }
  }
  {
    const top = ridgeTop - ridgeSec[1] / 100;
    const xa = hip ? ridgeZ : 0;
    const xb = hip ? Lx - ridgeZ : Lx;
    for (const x of postsAlong(xa, xb, hip)) {
      addPost(x, ridgeZ, top, `${L('First', 'ridge')} x ${f2(x, lang)}`);
      nPosts++;
    }
  }
  if (nPosts) {
    const trib = middle ? ridgeZ - zM : fullSpan;
    const N = qd * trib * postMax * 1.1;
    const c = columnCheck(postSec[0], N, ridgeTop - ridgeSec[1] / 100 - p.floor, C24);
    checks.push({ name: name.post, ratio: c.ratio, text: L(`Stiele ${postSec[0]}/${postSec[1]} C24, Abstand ≤ ${postMax} m, Last ≈ ${f1(N, lang)} kN, Knicken k_c ${f2(c.kc, lang)}: ${Math.round(c.ratio * 100)} %`, `posts ${postSec[0]}/${postSec[1]} C24, spacing ≤ ${postMax} m, load ≈ ${f1(N, lang)} kN, buckling k_c ${f2(c.kc, lang)}: ${Math.round(c.ratio * 100)} %`) });
  }

  // ---- collar ties (Zangen) on both sides of each full rafter pair, on the middle purlins; ridge plates
  const tz = 0.06;
  if (midSec) {
    const hz = 0.16;
    const zb = Oinv(midTop);
    const zt = Oinv(midTop + hz);
    for (const x of fullPairs) for (const side of [-1, 1]) {
      const pts: [number, number][] = [[-zb, midTop], [-(D - zb), midTop], [-(D - zt), midTop + hz], [-zt, midTop + hz]];
      add(name.collar, `${name.collar} x ${f2(x, lang)} ${side < 0 ? 'a' : 'b'}`, pts, { x: x + side * (b / 2 + tz / 2), y: 0 }, alongZ.u, tz, true, [6, 16], D - 2 * zb);
    }
  }
  {
    const tl = 0.03;
    const hl = 0.16;
    const y1 = ridgeTop - ridgeSec[1] / 100 - 0.03;
    const y0 = y1 - hl;
    const zb = Oinv(y0);
    const zt = Oinv(y1);
    if (zt < ridgeZ - 0.1)
      for (const x of fullPairs) for (const side of [-1, 1]) {
        const pts: [number, number][] = [[-zb, y0], [-(D - zb), y0], [-(D - zt), y1], [-zt, y1]];
        add(name.lasche, `${name.lasche} x ${f2(x, lang)} ${side < 0 ? 'a' : 'b'}`, pts, { x: x + side * (b / 2 + tl / 2), y: 0 }, alongZ.u, tl, true, [3, 16], D - 2 * zb);
      }
  }
  notes.push(L(`Sparren ${rafter[0]}/${rafter[1]} im Abstand ${f2(xs.length > 1 ? xs[1] - xs[0] : p.spacing, lang)} m, Kerve ${Math.round(k * 100)} cm (≤ h/4); Fußpfette ${plateSec[0]}/${plateSec[1]} verankert, ${middle ? `Mittelpfetten ${midSec![0]}/${midSec![1]} GL24h, ` : ''}Firstpfette ${ridgeSec[0]}/${ridgeSec[1]} GL24h, Stiele ${postSec[0]}/${postSec[1]} mit Kopfbändern 10/10${middle ? ', Zangen 2 × 6/16 je Sparrenpaar' : ''}`, `rafters ${rafter[0]}/${rafter[1]} at ${f2(xs.length > 1 ? xs[1] - xs[0] : p.spacing, lang)} m, birdsmouth ${Math.round(k * 100)} cm (≤ h/4); wall plate ${plateSec[0]}/${plateSec[1]} anchored, ${middle ? `middle purlins ${midSec![0]}/${midSec![1]} GL24h, ` : ''}ridge purlin ${ridgeSec[0]}/${ridgeSec[1]} GL24h, posts ${postSec[0]}/${postSec[1]} with knee braces 10/10${middle ? ', collar ties 2 × 6/16 per rafter pair' : ''}`));
  for (const c of checks) notes.push(`${c.ratio <= 1 ? '✓' : '✗'} ${c.text}`);

  // ---- timber list (Holzliste)
  const key = (q: (typeof pieces)[number]) => `${q.name}|${q.b}/${q.h}|${Math.round(q.length * 100)}|${q.grade}`;
  const agg = new Map<string, TimberPiece>();
  for (const q of pieces) {
    const kk = key(q);
    const e = agg.get(kk);
    if (e) e.count++;
    else agg.set(kk, { pos: 0, name: q.name, count: 1, b: q.b, h: q.h, length: Math.ceil(q.length * 100) / 100, grade: q.grade, volume: 0 });
  }
  const list = [...agg.values()].sort((x, y) => x.name.localeCompare(y.name) || y.length - x.length);
  list.forEach((e, i) => {
    e.pos = i + 1;
    e.volume = Math.round(e.count * (e.b / 100) * (e.h / 100) * e.length * 1000) / 1000;
  });
  const vol = list.reduce((sum, e) => sum + e.volume, 0);
  notes.push(L(`Holzliste: ${list.length} Positionen, ${pieces.length} Hölzer, ${f2(vol, lang)} m³`, `timber list: ${list.length} items, ${pieces.length} pieces, ${f2(vol, lang)} m³`));

  // local frame (x along the ridge from 0) → world: turn by 90° when the ridge runs along z
  const turn = p.ridge === 'z';
  const placed = features.map((f) => {
    const face = (f as { face?: { origin: Vec2; u: Vec2 } }).face;
    if (!face) return f;
    const o = turn ? { x: p.x0 + p.depth - face.origin.y, y: p.z0 + face.origin.x } : { x: p.x0 + face.origin.x, y: p.z0 + face.origin.y };
    const u = turn ? { x: -face.u.y, y: face.u.x } : face.u;
    return { ...f, face: { ...face, origin: { x: r3(o.x), y: r3(o.y) }, u: { x: Math.round(u.x * 1e6) / 1e6 + 0, y: Math.round(u.y * 1e6) / 1e6 + 0 } } } as Feature;
  });
  const parts: KitPart[] = [...groups.entries()].map(([gname, gr]) => ({ name: `${L('Dachstuhl', 'Roof frame')} – ${gname}`, bodies: gr.bodies, material: gr.material }));
  return { features: placed, parts, notes, list, checks };
}

/** CSV of the timber list (semicolon, German Excel). */
export function timberListCsv(list: TimberPiece[], lang: Lang = 'de'): string {
  const head = lang === 'de' ? 'Pos;Stück;Bezeichnung;b [cm];h [cm];Länge [m];Güte;Volumen [m³]' : 'Pos;Qty;Name;b [cm];h [cm];Length [m];Grade;Volume [m³]';
  const num = (v: number) => (lang === 'de' ? String(v).replace('.', ',') : String(v));
  return [head, ...list.map((e) => [e.pos, e.count, e.name, e.b, e.h, num(e.length), e.grade, num(e.volume)].join(';'))].join('\n');
}

/**
 * Footprint for a roof frame from a closed room (wall): outer faces, wall thickness, top of the walls
 * as the floor of the attic, ridge along the longer side.
 */
export function footprintOf(w: { points: Vec2[]; thickness: number; height: number; elevation?: number }, outer: Vec2[]): Pick<RoofFrameParams, 'x0' | 'z0' | 'length' | 'depth' | 'floor' | 'wall' | 'ridge'> {
  const xs = outer.map((q) => q.x);
  const zs = outer.map((q) => q.y);
  const dx = Math.max(...xs) - Math.min(...xs);
  const dz = Math.max(...zs) - Math.min(...zs);
  return { x0: Math.min(...xs), z0: Math.min(...zs), length: Math.max(dx, dz), depth: Math.min(dx, dz), ridge: dx >= dz ? 'x' : 'z', floor: (w.elevation ?? 0) + w.height, wall: w.thickness };
}
