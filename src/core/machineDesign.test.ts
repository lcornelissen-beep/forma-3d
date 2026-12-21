import { describe, expect, it } from 'vitest';
import { designAxis, designCylinder, designDrive } from './machineDesign';
import { addKit, buildMachine, components, Kit } from './machineKit';
import { emptyDocument } from './model';
import { rebuild } from './rebuild';
import { gearMotorUnit, iecFor, keyFor, pillowBlock, unitFor, UCP_UNITS, weldFrame } from './machineElements';
import { cutList } from './frames';

describe('machine design (sizing from the load)', () => {
  it('sizes a conveyor drive like the textbook: force, torque, motor, ratio, shaft, key, bearings', () => {
    const d = designDrive({ kind: 'conveyor', mass: 300, speed: 0.3, drum: 0.2, mu: 0.3 }, 'de');
    // F = 300 · 9.81 · 0.3 = 883 N, T = 88 Nm, n = 0.3·60/(π·0.2) = 28.6 rpm
    expect(d.T).toBeCloseTo(88.3, 0);
    expect(d.n2).toBeCloseTo(28.6, 1);
    expect(d.motor.kw).toBeGreaterThanOrEqual(d.P);
    expect(d.i).toBeCloseTo(d.motor.n / d.n2, 3);
    expect(d.fB).toBeGreaterThanOrEqual(1.3);
    expect(d.shaftSafety).toBeGreaterThanOrEqual(2);
    expect(d.key.p).toBeLessThanOrEqual(90);
    expect(d.bearing.L10h).toBeGreaterThanOrEqual(20000);
    expect(d.notes.join(' ')).toMatch(/DIN 6885/);
    expect(d.notes.join(' ')).toMatch(/UCP2/);
  });

  it('uses flange bearings and no coupling for a shaft-mounted gear unit', () => {
    const d = designDrive({ kind: 'conveyor', mass: 50, speed: 0.3, drum: 0.089, mount: 'hollow' }, 'en');
    expect(d.bearing.code).toMatch(/^UCF/);
    expect(d.notes.join(' ')).toMatch(/torque arm/);
    expect(d.notes.join(' ')).not.toMatch(/jaw coupling/);
  });

  it('picks a cylinder bore with the load ratio and checks buckling', () => {
    const c = designCylinder({ force: 900, stroke: 200 }, 'de');
    // 900 N / (0.6 MPa · 0.7) = 2143 mm² → Ø52 → ISO 15552 Ø63
    expect(c.bore).toBe(63);
    expect(c.extend).toBeGreaterThan(900);
    expect(c.buckling).toBeGreaterThan(3);
  });

  it('keeps the ball screw below its critical speed and 3000 rpm', () => {
    const a = designAxis({ mass: 11, stroke: 700, time: 1.4 }, 'de');
    expect(a.rpm).toBeLessThanOrEqual(3000);
    expect(a.notes.join(' ')).toMatch(/✓/);
    expect(a.notes.join(' ')).not.toMatch(/✗/);
  });

  it('standard tables: IEC frames, keys, pillow blocks', () => {
    expect(iecFor(1.5).frame).toBe('90L');
    expect(iecFor(4).frame).toBe('112M');
    expect(keyFor(30)).toEqual({ b: 8, h: 7, t1: 4 });
    expect(keyFor(40)).toEqual({ b: 12, h: 8, t1: 5 });
    expect(unitFor(UCP_UNITS, 30)).toBe('UCP206');
  });
});

describe('machine elements and engineered components', () => {
  it('builds a pillow block whose base sits H below the shaft axis', () => {
    const k = new Kit('de');
    const pb = pillowBlock(k, [0, 0.5, 0], 'z', 30);
    expect(pb.code).toBe('UCP206');
    expect(pb.baseY).toBeCloseTo(0.5 - 0.0429, 6);
    expect(pb.bodies.length).toBeGreaterThan(8);
  });

  it('builds gear motors with fins, terminal box and the right frame size', () => {
    const k = new Kit('en');
    const gm = gearMotorUnit(k, 'M1', [0, 0.4, 0], 'z', -1, { kw: 2.2, mount: 'foot' });
    expect(gm.frame).toBe('100L');
    expect(gm.foot).toBeDefined();
    const names = k.features.map((f) => f.name).join(' ');
    expect(names).toMatch(/terminal box/);
    expect(names).toMatch(/fan cowl/);
  });

  it('welds a frame from real sections with a cut list and levelling feet as copies', () => {
    const k = new Kit('de');
    const wf = weldFrame(k, { name: 'Gestell', x0: 0, z0: 0, x1: 2, z1: 1, height: 0.8, plate: 0.02 });
    expect(wf.top).toBeCloseTo(0.82, 6);
    const doc = addKit(emptyDocument('f'), k.result());
    const r = rebuild(doc);
    expect(r.errors).toEqual([]);
    const frames = r.solids.flatMap((s) => (s.frame ? [s.frame] : []));
    expect(frames.length).toBeGreaterThan(4);
    expect(cutList(frames).length).toBeGreaterThan(0);
    const feet = doc.parts!.find((p) => /Stellfuß/.test(p.name))!;
    expect(feet.copies!.length).toBe(5);
    expect(wf.notes[0]).toMatch(/Durchbiegung/);
  });

  it('add_components builds engineered types, sizes them and reports the design', () => {
    const k = new Kit('de');
    const { result, errors } = components(k, [
      { type: 'machine_frame', name: 'Gestell', points: [[0, -0.5], [1.6, 0.5]], height: 0.82, load_kg: 150 },
      { type: 'drive_unit', name: 'Rollenantrieb', at: [0.8, 1.1, 0], axis: 'z', load_kg: 200, speed: 0.4, drum: 0.16, face: 0.5, base_y: 0.84 },
      { type: 'linear_axis', name: 'Achse X', at: [0.1, 0.84, 0.3], axis: 'x', length: 1.2, stroke: 0.8, load_kg: 15, time: 1.2 },
      { type: 'pneumatic_cylinder', name: 'Stopper', at: [0.2, 0.9, -0.3], axis: 'z', stroke: 0.1, force: 400 },
      { type: 'guard', name: 'Schutz', points: [[0, -0.5], [1.6, 0.5]], at: [0, 0.84, 0], height: 1.0 },
      { type: 'belt_drive', name: 'Riementrieb', points: [[0.3, 1.2], [0.6, 1.3]], at: [0, 0, 0.6], d1_mm: 64, d2_mm: 128, width_mm: 30, rpm: 300 },
      { type: 'sensor', name: 'B1', at: [0.5, 0.95, 0.2], axis: 'y', facing: 1 },
      { type: 'stack_light', name: 'Ampel', at: [1.5, 1.84, -0.45] },
      { type: 'operator_panel', name: 'Bedienpult', at: [0.3, 0, 1.0], facing: 1 },
    ]);
    expect(errors).toEqual([]);
    const doc = addKit(emptyDocument('m'), result);
    expect(rebuild(doc).errors).toEqual([]);
    const names = doc.parts!.map((p) => p.name).join('\n');
    for (const w of ['Stehlager UCP', 'Getriebemotor', 'Kupplungsschutz', 'Schlitten', 'ISO 15552 Ø40', 'Schutztür', 'Sicherheitsschalter', 'Zahnriemen', 'Stellfuß']) expect(names).toContain(w);
    const notes = result.notes.join(' ');
    expect(notes).toMatch(/Betriebsfaktor/);
    expect(notes).toMatch(/L₁₀h/);
    expect(notes).toMatch(/Kugelgewindetrieb/);
    expect(notes).toMatch(/Knickung/);
    // the carriage slides, the drive shaft turns
    expect(doc.parts!.find((p) => /Schlitten/.test(p.name))!.joint!.kind).toBe('slider');
    expect(doc.parts!.find((p) => /Welle Ø/.test(p.name))!.joint!.drive).toMatchObject({ mode: 'turn' });
  });

  it('builds the pick-and-place cell: portal, axis, cylinder and gripper riding on the carriage, guarded passages', () => {
    const res = buildMachine('pick_place', { mass: 5, cycle: 4 }, 'de');
    const doc = addKit(emptyDocument('pp'), res);
    expect(rebuild(doc).errors).toEqual([]);
    const parts = doc.parts!;
    const carriage = parts.find((p) => /Querachse Y1 – Schlitten/.test(p.name))!;
    const rod = parts.find((p) => /Kolbenstange mit Greifer/.test(p.name))!;
    expect(carriage.joint!.kind).toBe('slider');
    expect(rod.joint!.on).toBe(carriage.id);
    expect(parts.some((p) => /Durchlauftunnel/.test(p.name))).toBe(true);
    expect(parts.some((p) => /Portal/.test(p.name))).toBe(true);
    expect(res.notes.join(' ')).toMatch(/900 Stück\/h/);
    expect(res.notes.join(' ')).toMatch(/Greifkraft/);
  });
});
