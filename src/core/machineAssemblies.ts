/**
 * Assemblies a machine designer puts together from the elements, sized by the design calculations:
 * a complete drive unit (gear motor → coupling with guard → shaft with key → two pillow blocks, with
 * welded pedestals) and a belt conveyor in detail (aluminium profile frame, drive and tail drum on flange
 * bearings, slide bed, return idlers, shaft-mounted gear motor with torque arm, guards at the drums).
 */
import type { Kit, V3 } from './machineKit';
import { designAxis, designCylinder, designDrive, type DriveInput, type DriveDesign } from './machineDesign';
import { aluProfilePts, flangeBearing, Frame3, gearMotorUnit, iso15552, ISO15552, carriageOffset, jawCoupling, levellingFoot, linearAxis, operatorPanel, pillowBlock, profileGuard, stackLight, steppedShaft } from './machineElements';

const mm = (v: number) => v / 1000;

export interface DriveUnitOpts {
  name: string;
  /** centre of the shaft between the bearings */
  at: V3;
  axis: 'x' | 'z';
  /** bearing distance (m) */
  span?: number;
  load: DriveInput;
  /** drum or roller between the bearings (m) */
  drum?: { dia: number; face: number; material?: string };
  motorSide?: 1 | -1;
  /** top of the supporting surface, default the floor */
  baseY?: number;
  steps?: string[];
}

/**
 * Complete drive: sized with designDrive, then built: stepped shaft (bearing seats, shoulder, coupling
 * seat with key), drum, two pillow blocks on pedestals, jaw coupling under a mesh guard, foot-mounted
 * gear motor on a motor base. The shaft with drum and coupling turns (revolute joint at n₂).
 */
export function driveUnit(k: Kit, o: DriveUnitOpts): DriveDesign {
  const span = o.span ?? Math.max(0.3, (o.drum?.face ?? 0.3) + 0.16);
  const design = designDrive({ ...o.load, span, drum: o.load.drum ?? o.drum?.dia }, k.lang);
  const s = o.motorSide ?? 1;
  const d = design.shaft;
  const f = new Frame3(k, o.at, o.axis, s);
  const baseY = o.baseY ?? 0;
  const seat = Math.max(20, d * 1.1);
  // shaft from the free end over both bearings to the coupling seat
  const free = 0.035;
  const segs: [number, number][] = [
    [d, (free + 0.03) * 1000],
    [d + 10, (span - 0.06) * 1000],
    [d, 0.06 * 1000],
    [d - 5, seat + 6],
  ];
  const start = f.w(-span / 2 - free, 0, 0);
  const shaftIds = steppedShaft(k, `${o.name} – ${k.L('Welle', 'shaft')} C45E Ø${d}`, start, o.axis, segs, [[3, 3, Math.min(seat - 6, design.key.l)]], s);
  const rot: string[] = [...shaftIds];
  if (o.drum) {
    const r = o.drum.dia / 2;
    rot.push(f.cylA(`${o.name} – ${k.L('Trommel', 'drum')} Ø${Math.round(o.drum.dia * 1000)}`, -o.drum.face / 2, o.drum.face / 2, 0, 0, r, o.drum.material ?? 'steel'));
    for (const e of [-1, 1]) rot.push(f.cylA(`${o.name} – ${k.L('Trommelboden', 'drum end disc')}`, (e * o.drum.face) / 2 - 0.006, (e * o.drum.face) / 2 + 0.006, 0, 0, r * 0.35, 'steel'));
  }
  // coupling: shaft end at span/2 + 0.03 + seat + 6, coupling centre just beyond
  const shaftEnd = span / 2 - 0.03 + 0.06 + mm(seat + 6);
  const cc = shaftEnd + 0.006;
  const coupling = jawCoupling(k, f.w(cc, 0, 0), o.axis, Math.max(d, design.d2));
  rot.push(...coupling);
  const T = `${k.L('Welle', 'shaft')} Ø${d} ${k.L('mit', 'with')} ${o.drum ? k.L('Trommel und ', 'drum and ') : ''}${k.L('Kupplung', 'coupling')}`;
  const wAxis = f.w(1, 0, 0);
  const axisVec: V3 = [wAxis[0] - o.at[0], wAxis[1] - o.at[1], wAxis[2] - o.at[2]];
  k.part(`${o.name} – ${T}`, rot, { material: 'steel', ...(o.steps ? { steps: o.steps } : {}), joint: { kind: 'revolute', origin: o.at, axis: axisVec, drive: { mode: 'turn', rpm: Math.round(design.n2 * 10) / 10 } } });
  // bearings on pedestals
  const bear: string[] = [];
  const ped: string[] = [];
  let code = '';
  for (const e of [-1, 1]) {
    const pb = pillowBlock(k, f.w((e * span) / 2, 0, 0), o.axis, d);
    code = pb.code;
    bear.push(...pb.bodies);
    if (pb.baseY > baseY + 0.004) {
      const pf = new Frame3(k, f.w((e * span) / 2, 0, 0), o.axis);
      ped.push(pf.box(k.L('Lagerbock', 'bearing pedestal'), -0.04, 0.04, -0.12, 0.12, baseY - o.at[1], pb.baseY - o.at[1], 's235+ral5015'));
    }
  }
  k.part(`${o.name} – ${k.L('Stehlager', 'pillow blocks')} ${code} (2×)`, bear, { material: 's235+ral5015' });
  // coupling guard (fixed, mesh, ISO 14120)
  const cD = Math.max(30, Math.max(d, design.d2) * 2.2) / 1000;
  const cl = Math.max(20, Math.max(d, design.d2) * 1.1) / 1000;
  const guard = [f.box(k.L('Kupplungsschutz Lochblech', 'coupling guard perforated sheet'), cc - cl - 0.03, cc + cl + 0.03, -cD / 2 - 0.02, cD / 2 + 0.02, cD / 2 + 0.02, cD / 2 + 0.023, 'mesh')];
  for (const e of [-1, 1]) guard.push(f.box(k.L('Kupplungsschutz Lochblech', 'coupling guard perforated sheet'), cc - cl - 0.03, cc + cl + 0.03, e > 0 ? cD / 2 + 0.02 : -cD / 2 - 0.023, e > 0 ? cD / 2 + 0.023 : -cD / 2 - 0.02, -cD / 2 - 0.02, cD / 2 + 0.023, 'mesh'));
  k.part(`${o.name} – ${k.L('Kupplungsschutz (ISO 14120)', 'coupling guard (ISO 14120)')}`, guard, { material: 'mesh' });
  // gear motor behind the coupling, on a motor base
  const gm = gearMotorUnit(k, `${o.name} – ${k.L('Getriebemotor', 'gear motor')}`, f.w(cc + 0.006, 0, 0), o.axis, s, { kw: design.motor.kw, torque: design.T, mount: 'foot' });
  k.part(`${o.name} – ${k.L('Getriebemotor', 'gear motor')} ${design.motor.frame} ${String(design.motor.kw).replace('.', k.lang === 'de' ? ',' : '.')} kW, i = ${String(Math.round(design.i * 10) / 10).replace('.', k.lang === 'de' ? ',' : '.')}`, gm.bodies, { material: 's235+ral5015' });
  if (gm.foot && gm.footY > baseY + 0.004) ped.push(k.box(k.L('Motorkonsole', 'motor base'), [gm.foot.min[0] - 0.02, baseY, gm.foot.min[2] - 0.02], [gm.foot.size[0] + 0.04, gm.footY - baseY, gm.foot.size[2] + 0.04], 's235+ral5015'));
  if (ped.length) k.part(`${o.name} – ${k.L('Lagerböcke und Motorkonsole (S235, geschweißt)', 'bearing pedestals and motor base (S235, welded)')}`, ped, { material: 's235+ral5015' });
  k.notes.push(...design.notes);
  return design;
}

export interface ConveyorOpts {
  name: string;
  x0: number;
  z: number;
  len: number;
  width: number;
  /** top of the belt (m) */
  h: number;
  /** m/min */
  speed: number;
  /** goods on the belt (kg) */
  load?: number;
  steps?: string[];
}

/**
 * Belt conveyor along x in detail: side frames from two aluminium profiles 40×40, legs with cross braces
 * and levelling feet, slide bed, drive drum (end at x0 + len) and tail drum on flange bearings,
 * belt top and return run, return idlers, shaft-mounted gear motor with torque arm on the −z side.
 */
export function conveyorDetailed(k: Kit, o: ConveyorOpts): DriveDesign {
  const { x0, z, len, width, h } = o;
  const a = 0.04;
  const prof = aluProfilePts(a, a * 0.205);
  const drumD = width >= 0.6 ? 0.114 : 0.089;
  const r = drumD / 2;
  const yAxis = h - r - 0.004;
  const zi = width / 2 + 0.03; // inner face of the side frames
  const frame: string[] = [];
  const pn = `${k.L('Alu-Profil', 'aluminium profile')} 40×40`;
  for (const sz of [-1, 1]) {
    const zc = z + sz * (zi + a / 2);
    for (const yy of [yAxis + a / 2, yAxis - a / 2]) frame.push(k.profileZY(`${o.name} – ${k.L('Seitenprofil', 'side profile')} ${pn}`, prof.map((p) => ({ x: zc + p.x, y: yy + p.y })), x0, len, '6060+anodized'));
  }
  // slide bed (steel sheet) under the top run
  frame.push(k.box(`${o.name} – ${k.L('Gleitbett (Stahlblech 3 mm)', 'slide bed (steel sheet 3 mm)')}`, [x0 + r + 0.02, h - 0.004 - 0.003 - 0.002, z - width / 2], [len - 2 * r - 0.04, 0.003, width], 'steel'));
  // legs: posts, cross braces, feet
  const nLegs = Math.max(2, Math.ceil(len / 1.5) + 1);
  const legTop = yAxis - a;
  const feet: string[] = [];
  for (let i = 0; i < nLegs; i++) {
    const x = x0 + 0.12 + ((len - 0.24) * i) / (nLegs - 1);
    for (const sz of [-1, 1]) {
      const zc = z + sz * (zi + a / 2);
      frame.push(k.plan(`${o.name} – ${k.L('Stütze', 'leg')} ${pn}`, prof.map((p) => ({ x: x + p.x, y: zc + p.y })), 0.075, legTop - 0.075, '6060+anodized'));
      feet.push(...levellingFoot(k, x, zc, 'M12'));
    }
    for (const yy of [0.3, legTop - 0.02 - a / 2]) frame.push(k.profileXY(`${o.name} – ${k.L('Querstrebe', 'cross brace')} ${pn}`, prof.map((p) => ({ x: x + p.x, y: yy + p.y })), z - zi, 2 * zi, '6060+anodized'));
  }
  k.part(`${o.name} – ${k.L('Gestell', 'frame')} (${pn})`, frame, { material: '6060+anodized' });
  k.part(`${o.name} – ${k.L('Stellfüße', 'levelling feet')} M12 (${nLegs * 2}×)`, feet, { material: 'steel+zinc-blue' });
  // belt: top and return run, wrapped around the drums
  const xd = x0 + len - r - 0.01;
  const xt = x0 + r + 0.01;
  const belt = [
    k.box(`${o.name} – ${k.L('Fördergurt PVC 2-lagig', 'conveyor belt PVC 2-ply')}`, [xt, h - 0.004, z - width / 2], [xd - xt, 0.004, width], 'rubber'),
    k.box(`${o.name} – ${k.L('Fördergurt Untertrum', 'conveyor belt return run')}`, [xt, yAxis - r - 0.004, z - width / 2], [xd - xt, 0.004, width], 'rubber'),
  ];
  k.part(`${o.name} – ${k.L('Fördergurt', 'conveyor belt')} ${Math.round(width * 1000)} mm`, belt, { material: 'rubber' });
  // drive sized from the load: shaft-mounted gear unit on the drum shaft, flange bearings
  const design = designDrive({ kind: 'conveyor', mass: (o.load ?? 15 * len) + 1.2 * width * len * 2, speed: o.speed / 60, drum: drumD, mu: 0.33, accel: 0.8, span: width + 0.12, hours: 16, mount: 'hollow' }, k.lang);
  const ds = design.shaft;
  // drums with lagging, on flange bearings at the outer faces of the side frames
  const rpm = o.speed / (Math.PI * drumD);
  const drum = (x: number, label: string, driven: boolean) => {
    const f = new Frame3(k, [x, yAxis, z], 'z');
    const ids = [
      f.cylA(`${o.name} – ${label} Ø${Math.round(drumD * 1000)}`, -width / 2, width / 2, 0, 0, r - 0.003, 'steel'),
      f.cylA(`${o.name} – ${k.L('Reibbelag', 'lagging')}`, -width / 2 + 0.01, width / 2 - 0.01, 0, 0, r, 'rubber'),
      f.cylA(`${o.name} – ${k.L('Trommelachse', 'drum shaft')} Ø${ds}`, -zi - a - (driven ? 0.09 : 0.05), zi + a + 0.05, 0, 0, ds / 2000, 'c45+ground'),
    ];
    k.part(`${o.name} – ${label}`, ids, { material: 'steel', ...(o.steps ? { steps: o.steps } : {}), joint: { kind: 'revolute', origin: [x, yAxis, z], axis: [0, 0, -1], drive: { mode: 'turn', rpm: Math.round(rpm * 10) / 10 } } });
    const bear: string[] = [];
    let code = '';
    for (const e of [-1, 1] as const) {
      const fb = flangeBearing(k, [x, yAxis, z + e * (zi + a)], 'z', e, ds);
      code = fb.code;
      bear.push(...fb.bodies);
    }
    k.part(`${o.name} – ${label} ${k.L('Flanschlager', 'flange bearings')} ${code} (2×)`, bear, { material: 's235+ral5015' });
  };
  drum(xd, k.L('Antriebstrommel', 'drive drum'), true);
  drum(xt, k.L('Umlenktrommel mit Spannstation', 'tail drum with take-up'), false);
  // return idlers
  const idl: string[] = [];
  for (let i = 1; i < nLegs; i++) {
    const x = x0 + 0.12 + ((len - 0.24) * (i - 0.5)) / (nLegs - 1);
    idl.push(k.cylZ(k.L('Tragrolle Untertrum Ø50', 'return idler Ø50'), [x, yAxis - r - 0.004 - 0.025, z - width / 2 - 0.01], 0.025, width + 0.02, 'steel+zinc-blue'));
  }
  if (idl.length) k.part(`${o.name} – ${k.L('Tragrollen Untertrum', 'return idlers')} (${idl.length}×)`, idl, { material: 'steel+zinc-blue' });
  // drive: shaft-mounted helical gear motor on the −z side with a torque arm
  const gm = gearMotorUnit(k, `${o.name} – ${k.L('Aufsteckgetriebemotor', 'shaft-mounted gear motor')}`, [xd, yAxis, z - zi - a - 0.05], 'z', -1, { kw: Math.max(0.18, design.motor.kw), torque: design.T, mount: 'flange' });
  const tq = new Frame3(k, [xd, yAxis, z - zi - a - 0.07], 'z');
  gm.bodies.push(tq.box(k.L('Drehmomentstütze', 'torque arm'), -0.012, 0, -0.03, 0.03, -0.25, 0, 's235+ral5015'));
  gm.bodies.push(tq.cylA(k.L('Gummipuffer Drehmomentstütze', 'torque arm rubber buffer'), -0.012, 0.02, 0, -0.25, 0.02, 'rubber'));
  k.part(`${o.name} – ${k.L('Aufsteckgetriebemotor', 'shaft-mounted gear motor')} ${design.motor.frame} ${String(Math.max(0.18, design.motor.kw)).replace('.', k.lang === 'de' ? ',' : '.')} kW`, gm.bodies, { material: 's235+ral5015' });
  // drum guards (pinch points at the in-running nips, ISO 14120 / EN 620)
  const guards: string[] = [];
  for (const x of [xd, xt]) for (const sz of [-1, 1]) guards.push(k.box(k.L('Einzugsschutz Trommel', 'drum nip guard'), [x - r - 0.03, yAxis - r - 0.03, z + sz * (zi - 0.002) - (sz > 0 ? 0.003 : 0)], [2 * r + 0.06, 2 * r + 0.03, 0.003], 'safetyYellow'));
  k.part(`${o.name} – ${k.L('Einzugsschutz an den Trommeln', 'nip guards at the drums')}`, guards, { material: 'safetyYellow' });
  k.notes.push(
    k.L(
      `${o.name}: Gurtgeschwindigkeit ${String(o.speed).replace('.', ',')} m/min, Trommel Ø${Math.round(drumD * 1000)} → ${Math.round(rpm)} min⁻¹. Auflaufstellen an den Trommeln gesichert (ISO 14120, EN 620).`,
      `${o.name}: belt speed ${o.speed} m/min, drum Ø${Math.round(drumD * 1000)} → ${Math.round(rpm)} rpm. In-running nips at the drums guarded (ISO 14120, EN 620).`,
    ),
    ...design.notes,
  );
  return design;
}

export interface PickPlaceParams {
  /** product: mass kg and size (m) x, height, z */
  mass: number;
  size: [number, number, number];
  /** cycle time (s) for one pick and place */
  cycle: number;
  /** belt speed m/min */
  beltSpeed: number;
  at?: { x: number; y: number };
}

export const PICK_PLACE_DEFAULTS: PickPlaceParams = { mass: 5, size: [0.2, 0.15, 0.15], cycle: 4, beltSpeed: 18 };

/**
 * Pick-and-place transfer cell: an infeed and an outfeed belt conveyor pass through a guarded cell; a
 * portal (welded SHS) carries a ball screw axis across the conveyors, a vertical ISO 15552 cylinder and a
 * pneumatic parallel gripper move the product from belt to belt. Guard with interlocked door and tunnels
 * at the passages, stopper and sensors at the pick point, valve terminal, signal tower, operator panel,
 * e-stops. Every drive and actuator is sized from the product.
 */
export function pickPlaceStation(k: Kit, input: Partial<PickPlaceParams> = {}): void {
  const p = { ...PICK_PLACE_DEFAULTS, ...input };
  const ox = p.at?.x ?? 0;
  const oz = p.at?.y ?? 0;
  const X = (x: number) => ox + x;
  const Z = (z: number) => oz + z;
  const [px, ph, pz] = p.size;
  const hBelt = 0.9;
  const zIn = -0.35;
  const zOut = 0.35;
  const xPick = 1.02;
  const bw = Math.max(0.3, Math.ceil((pz + 0.1) * 10) / 10);
  k.notes.push(
    k.L(
      `Aufgabe: Produkt ${Math.round(px * 1000)}×${Math.round(pz * 1000)}×${Math.round(ph * 1000)} mm, ${p.mass} kg, vom Zuführband auf das Abführband umsetzen, Taktzeit ${p.cycle} s → ${Math.round(3600 / p.cycle)} Stück/h.`,
      `Task: move the product ${Math.round(px * 1000)}×${Math.round(pz * 1000)}×${Math.round(ph * 1000)} mm, ${p.mass} kg from the infeed to the outfeed belt, cycle ${p.cycle} s → ${Math.round(3600 / p.cycle)} pieces/h.`,
    ),
  );
  // conveyors: infeed ends just after the pick point, outfeed starts before the place point
  conveyorDetailed(k, { name: k.L('Zuführband', 'infeed conveyor'), x0: X(-1.5), z: Z(zIn), len: xPick + px / 2 + 0.16 + 1.5, width: bw, h: hBelt, speed: p.beltSpeed, load: p.mass * 4 });
  conveyorDetailed(k, { name: k.L('Abführband', 'outfeed conveyor'), x0: X(xPick - px / 2 - 0.16), z: Z(zOut), len: 2.6, width: bw, h: hBelt, speed: p.beltSpeed, load: p.mass * 4 });
  // products on the belts
  const prod = (x: number, z: number, label: string) => k.box(label, [X(x - px / 2), hBelt, Z(z - pz / 2)], [px, ph, pz], 'cardboard');
  k.part(k.L('Produkte (Kartons)', 'products (cartons)'), [prod(xPick, zIn, k.L('Karton an der Greifposition', 'carton at the pick point')), prod(xPick - 0.5, zIn, k.L('Karton', 'carton')), prod(xPick + 0.45, zOut, k.L('Karton abgelegt', 'carton placed'))], { material: 'cardboard' });
  // stopper and sensors at the pick point
  const stopX = X(xPick + px / 2 + 0.01);
  k.part(k.L('Anschlag mit Dämpfer am Zuführband', 'stop with damper at the infeed'), [k.box(k.L('Anschlagleiste', 'stop bar'), [stopX, hBelt + 0.01, Z(zIn - bw / 2)], [0.015, 0.05, bw], 'pom')], { material: 'pom' });
  const opt = (x: number, z: number, side: 1 | -1, label: string) => [
    k.box(label, [x - 0.01, hBelt + 0.03, z + side * (bw / 2 + 0.075) - 0.006], [0.02, 0.032, 0.012], 'black'),
    k.box(`${label} ${k.L('Optik', 'lens')}`, [x - 0.006, hBelt + 0.04, z + side * (bw / 2 + 0.075) - 0.008 * side - (side > 0 ? 0.002 : 0)], [0.012, 0.012, 0.002], 'flowOrange'),
    k.box(`${label} ${k.L('Haltewinkel', 'bracket')}`, [x - 0.012, hBelt - 0.04, z + side * (bw / 2 + 0.075) - 0.008], [0.024, 0.07, 0.003], 'stainless'),
  ];
  k.part(k.L('Reflexlichttaster Produkt an Greifposition (B1)', 'photoelectric sensor product at pick point (B1)'), opt(X(xPick), Z(zIn), -1, k.L('Reflexlichttaster', 'photoelectric sensor')), { material: 'black' });
  k.part(k.L('Reflexlichttaster Ablage frei (B2)', 'photoelectric sensor place point free (B2)'), opt(X(xPick), Z(zOut), 1, k.L('Reflexlichttaster', 'photoelectric sensor')), { material: 'black' });
  // portal: two posts and a beam across the conveyors (SHS 80×80×4), foot plates, feet
  const xP = X(0.9);
  const zb = 0.7;
  const yBeam = 1.5;
  const sec = 'shs-80x80x4';
  const portal = [
    k.weld(k.L('Portalstütze', 'portal post'), [{ x: xP, y: 0.087 }, { x: xP, y: yBeam - 0.04 }], false, sec, { onZ: Z(-zb) }),
    k.weld(k.L('Portalstütze', 'portal post'), [{ x: xP, y: 0.087 }, { x: xP, y: yBeam - 0.04 }], false, sec, { onZ: Z(zb) }),
    k.weld(k.L('Portalträger', 'portal beam'), [{ x: xP, y: Z(-zb - 0.04) }, { x: xP, y: Z(zb + 0.04) }], false, sec, { y: yBeam }),
  ];
  for (const z of [-zb, zb]) portal.push(k.box(k.L('Fußplatte 160×160×15', 'foot plate 160×160×15'), [xP - 0.08, 0.075, Z(z) - 0.08], [0.16, 0.015, 0.16], 's235+ral5015'));
  k.part(k.L('Portal (geschweißt, S235JRH, Quadratrohr 80×80×4)', 'portal (welded, S235JRH, SHS 80×80×4)'), portal, { material: 's235+ral5015' });
  const feet = [...levellingFoot(k, xP, Z(-zb)), ...levellingFoot(k, xP, Z(zb))];
  k.part(k.L('Stellfüße Portal M16 (2×)', 'portal levelling feet M16 (2×)'), feet, { material: 'steel+zinc-blue' });
  // cross axis on the beam: carriage centre at the pick point at start, travel to the place point
  const travel = zOut - zIn;
  const tTravel = p.cycle * 0.35;
  const axisDes = designAxis({ mass: p.mass + 6, stroke: travel * 1000, time: tTravel }, k.lang);
  const startZ = Z(zIn) - carriageOffset(axisDes.rail, axisDes.screw);
  const la = linearAxis(k, { name: k.L('Querachse Y1', 'cross axis Y1'), start: [xP, yBeam + 0.04, startZ], axis: 'z', length: Z(zb) - startZ + 0.0, stroke: travel, rail: axisDes.rail, screw: axisDes.screw, lead: axisDes.lead, period: p.cycle });
  const axisName = k.L('Querachse Y1 (Kugelgewindeachse, Servo)', 'cross axis Y1 (ball screw axis, servo)');
  k.part(axisName, la.fixed, { material: 'aluminium' });
  const carriage = k.L('Querachse Y1 – Schlitten', 'cross axis Y1 – carriage');
  k.part(carriage, la.carriage, { material: 'aluminium', joint: { kind: 'slider', origin: la.joint.origin, axis: la.joint.axis, drive: { mode: 'stroke', amp: travel, period: p.cycle } } });
  k.notes.push(...axisDes.notes);
  // bracket on the carriage, vertical cylinder beside the beam
  const zc = Z(zIn);
  const xc = xP + 0.12;
  const yTop = la.top;
  const bracket = [
    k.box(k.L('Konsole Hubzylinder (Alu 15 mm)', 'lift cylinder bracket (aluminium 15 mm)'), [xP - 0.06, yTop, zc - 0.08], [0.24, 0.015, 0.16], '6082+anodized'),
    k.box(k.L('Konsole Hubzylinder Steg', 'lift cylinder bracket web'), [xc + 0.035, yTop - 0.2, zc - 0.06], [0.015, 0.215, 0.12], '6082+anodized'),
  ];
  const gripH = 0.12;
  const grip = 0.04; // jaws reach this far down the product
  const bottomDown = hBelt + ph - grip;
  const bore0 = designCylinder({ force: (p.mass + 2.5) * 9.81 * 1.5, stroke: 100, lift: true }, k.lang).bore;
  const [, L0mm, dr, out] = ISO15552[bore0];
  const base = yTop - 0.004;
  // stroke so the jaws grip the product when down and clear it by ≥ 30 mm when up
  const free = base - L0mm / 1000 - (out + dr * 1.4) / 1000 - 0.012 - gripH - bottomDown;
  const strokeM = Math.max(grip + 0.03, Math.floor((free / 2) * 200) / 200);
  const cylDes = designCylinder({ force: (p.mass + 2.5) * 9.81 * 1.5, stroke: Math.round(strokeM * 1000), lift: true, time: p.cycle * 0.12, cycles: 60 / p.cycle }, k.lang);
  const cyl = iso15552(k, k.L('Hubzylinder Z1', 'lift cylinder Z1'), [xc, base, zc], 'y', -1, cylDes.bore, Math.round(strokeM * 1000), 'none');
  const cylName = k.L(`Hubzylinder Z1 (ISO 15552 Ø${cyl.bore}×${Math.round(strokeM * 1000)})`, `lift cylinder Z1 (ISO 15552 Ø${cyl.bore}×${Math.round(strokeM * 1000)})`);
  k.part(cylName, [...cyl.barrel, ...bracket], { material: 'aluminium', joint: { kind: 'slider', origin: [xc, base, zc], axis: [0, 0, 1], on: carriage } });
  k.notes.push(...cylDes.notes);
  // gripper on the rod: flange, pneumatic parallel gripper, two jaws
  const tipY = cyl.tip[1];
  const gb = tipY - 0.012;
  const gripper = [
    k.box(k.L('Adapterflansch', 'adapter flange'), [xc - 0.04, gb, zc - 0.04], [0.08, 0.012, 0.08], '6082+anodized'),
    k.box(k.L('Parallelgreifer pneumatisch', 'pneumatic parallel gripper'), [xc - 0.06, gb - 0.05, zc - 0.035], [0.12, 0.05, 0.07], '6082+anodized'),
    k.box(k.L('Greiferbacke', 'gripper jaw'), [xc - px / 2 - 0.022, gb - gripH, zc - 0.03], [0.012, gripH - 0.05, 0.06], 'pom'),
    k.box(k.L('Greiferbacke', 'gripper jaw'), [xc + px / 2 + 0.01, gb - gripH, zc - 0.03], [0.012, gripH - 0.05, 0.06], 'pom'),
    k.box(k.L('Backenträger', 'jaw carrier'), [xc - px / 2 - 0.022, gb - 0.062, zc - 0.03], [px + 0.044, 0.012, 0.06], '6082+anodized'),
  ];
  const rodName = k.L('Hubzylinder Z1 – Kolbenstange mit Greifer', 'lift cylinder Z1 – rod with gripper');
  k.part(rodName, [...cyl.rod, ...gripper], { material: 'aluminium', joint: { kind: 'slider', origin: cyl.tip, axis: [0, -1, 0], on: carriage, drive: { mode: 'stroke', amp: strokeM, period: p.cycle / 2, phase: Math.PI } } });
  const mu = 0.3;
  const Fg = (p.mass * (9.81 + axisDes.acc) * 2) / (2 * mu);
  k.notes.push(k.L(`Greifer: Reibschluss, Greifkraft F = m·(g + a)·S/(2·µ) = ${Math.round(Fg)} N (µ ${mu} Karton auf POM, Sicherheit S = 2) → Parallelgreifer mit ≥ ${Math.round(Fg * 1.2)} N bei 6 bar, Backen aus POM.`, `Gripper: friction grip, force F = m·(g + a)·S/(2·µ) = ${Math.round(Fg)} N (µ ${mu} carton on POM, safety S = 2) → parallel gripper with ≥ ${Math.round(Fg * 1.2)} N at 6 bar, POM jaws.`));
  // valve terminal and service unit on the post
  const pn = [
    k.box(k.L('Ventilinsel 4× 5/2-Wege', 'valve terminal 4× 5/2-way'), [xP + 0.04, 1.1, Z(-zb) - 0.06], [0.04, 0.1, 0.12], 'black'),
    k.box(k.L('Wartungseinheit (Filterregler, Einschaltventil, Druckschalter)', 'service unit (filter regulator, soft start valve, pressure switch)'), [xP + 0.04, 0.8, Z(-zb) - 0.08], [0.06, 0.18, 0.16], 'ral7035'),
  ];
  k.part(k.L('Pneumatik: Ventilinsel und Wartungseinheit', 'pneumatics: valve terminal and service unit'), pn, { material: 'black' });
  // guard around the cell, passages with tunnels for both conveyors, door on the operator side
  const gx0 = X(0.3);
  const gx1 = X(1.7);
  const gz0 = Z(-0.9);
  const gz1 = Z(0.9);
  const g = profileGuard(k, {
    name: k.L('Schutzeinhausung', 'guard housing'),
    x0: gx0,
    z0: gz0,
    x1: gx1,
    z1: gz1,
    y0: 0,
    y1: 2.0,
    door: true,
    openings: [
      { side: 'x0', z0: Z(zIn - bw / 2 - 0.08), z1: Z(zIn + bw / 2 + 0.08), y0: hBelt - 0.12, y1: hBelt + ph + 0.02 },
      { side: 'x1', z0: Z(zOut - bw / 2 - 0.08), z1: Z(zOut + bw / 2 + 0.08), y0: hBelt - 0.12, y1: hBelt + ph + 0.02 },
    ],
  });
  k.notes.push(...g.notes, k.L(`Durchlauföffnungen ${Math.round((ph + 0.02) * 1000)} mm hoch (≤ 180 mm) mit Tunnel 850 mm (ISO 13857 Tab. 4), so kein Erreichen der Gefahrstelle.`, `Passages ${Math.round((ph + 0.02) * 1000)} mm high (≤ 180 mm) with an 850 mm tunnel (ISO 13857 table 4), so the danger zone cannot be reached.`));
  k.part(k.L('Signalsäule rot/gelb/grün mit Summer', 'signal tower red/yellow/green with buzzer'), stackLight(k, [gx1 - 0.05, 2.0, gz0 + 0.05], 0.15), { material: 'black' });
  k.part(k.L('Bedienpult mit NOT-HALT', 'operator panel with e-stop'), operatorPanel(k, X(0.1), gz1 + 0.5, 1), { material: 'dc01+ral7035' });
  const es = (x: number, z: number, f: 1 | -1) => [k.box(k.L('NOT-HALT Gehäuse', 'e-stop box'), [x - 0.04, 1.06, f > 0 ? z : z - 0.07], [0.08, 0.08, 0.07], 'safetyYellow'), k.cylZ(k.L('NOT-HALT Taster', 'e-stop button'), [x, 1.1, f > 0 ? z + 0.07 : z - 0.1], 0.02, 0.03, 'signalRed')];
  k.part(k.L('NOT-HALT-Taster (ISO 13850, 2 Stück)', 'emergency stop buttons (ISO 13850, 2)'), [...es(gx1 + 0.03, gz1 - 0.2, 1), ...es(gx0 - 0.03, gz0 + 0.2, -1)], { material: 'signalRed' });
  k.part(k.L('Schaltschrank 800×1800×400', 'control cabinet 800×1800×400'), [k.box(k.L('Schaltschrank', 'control cabinet'), [X(0.6), 0.1, gz0 - 0.9], [0.8, 1.8, 0.4], 'dc01+ral7035'), k.box(k.L('Sockel', 'plinth'), [X(0.6), 0, gz0 - 0.9], [0.8, 0.1, 0.4], 'black')], { material: 'dc01+ral7035' });
  k.notes.push(k.L(`Ablauf: Produkt an B1 → senken (${Math.round(strokeM * 1000)} mm) → greifen → heben → Querfahrt ${Math.round(travel * 1000)} mm → senken → lösen → heben → zurück. Zylinder und Achse laufen im Bewegungsstudium überlagert, eine Periode = ${p.cycle} s.`, `Sequence: product at B1 → lower (${Math.round(strokeM * 1000)} mm) → grip → lift → cross travel ${Math.round(travel * 1000)} mm → lower → release → lift → back. Cylinder and axis overlap in the motion study, one period = ${p.cycle} s.`));
}
