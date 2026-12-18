import { describe, expect, it } from 'vitest';
import { designCheck, findingText, minWall, wallFinding } from './designCheck';
import { emptyDocument, type FormaDocument, type HoleFeature } from './model';
import { rebuild } from './rebuild';

const hole = (id: string, x: number, z: number, o: Partial<HoleFeature>): HoleFeature => ({
  id, type: 'hole', name: id, target: 'p', point: { x, y: 0.01, z }, normal: { x: 0, y: 1, z: 0 }, kind: 'simple', diameter: 0.005, ...o,
});

/** Steel plate 60 × 40 × 10 mm from (0,0), holes and a pocket on top. */
function plate(holes: HoleFeature[], extra: Partial<FormaDocument> = {}, material: string | null = 'steel'): FormaDocument {
  return {
    ...emptyDocument(),
    features: [
      { id: 'r', type: 'rect', name: 'Skizze', x: 0, y: 0, w: 0.06, h: 0.04 },
      { id: 'p', type: 'pushpull', name: 'Platte', target: 'r', distance: 0.01, ...(material ? { material } : {}) },
      ...holes,
    ],
    ...extra,
  } as FormaDocument;
}

const run = (doc: FormaDocument) => {
  const r = rebuild(doc);
  return designCheck(doc, r.solids, r.errors);
};

describe('design check', () => {
  it('a clean plate with a good M6 tapped hole has no findings', () => {
    expect(run(plate([hole('h', 0.03, 0.02, { kind: 'thread', thread: 'M6', diameter: 0.005, depth: 0.012 })]))).toEqual([]);
  });

  it('finds a wrong tap drill, too little thread engagement in aluminium, a deep hole, holes at the edge and too close together', () => {
    const doc = plate([
      hole('Kernloch', 0.03, 0.02, { kind: 'thread', thread: 'M8', diameter: 0.006, depth: 0.03 }),
      hole('Flach', 0.015, 0.02, { kind: 'thread', thread: 'M6', diameter: 0.005, depth: 0.008 }),
      hole('Tief', 0.045, 0.02, { diameter: 0.003, depth: 0.04 }),
      hole('Rand', 0.004, 0.035, { diameter: 0.0066 }),
      hole('A', 0.05, 0.008, { diameter: 0.0066 }),
      hole('B', 0.0575, 0.008, { diameter: 0.0066 }),
    ], {}, 'aluminium');
    const f = run(doc);
    const codes = f.map((x) => `${x.code}:${x.select?.join('+')}`);
    expect(codes).toContain('tap-drill:Kernloch');
    expect(codes).toContain('thread-engagement:Flach');
    expect(codes).toContain('deep-hole:Tief');
    expect(codes).toContain('hole-edge:Rand');
    expect(codes).toContain('hole-hole:A+B');
    const eng = f.find((x) => x.code === 'thread-engagement')!;
    // M6 in aluminium: 2·d = 12 mm thread + 3 pitches = 15 mm drill depth
    expect(eng.vars).toMatchObject({ have: 5, need: 15 });
    expect(findingText(eng, 'de')).toBe('„Flach“: Für M6 in Aluminium reicht die Bohrtiefe nicht. Nutzbares Gewinde 5 mm, Bohrtiefe mindestens 15 mm wählen.');
    const tap = f.find((x) => x.code === 'tap-drill')!;
    expect(findingText(tap, 'en')).toContain('Usual is 6.8 mm');
    expect(findingText(tap, 'de')).toContain('Üblich ist 6,8 mm');
    // in steel 1·d is enough for the same M6 hole
    expect(run(plate([hole('Flach', 0.03, 0.02, { kind: 'thread', thread: 'M6', diameter: 0.005, depth: 0.009 })])).map((x) => x.code)).toEqual([]);
  });

  it('flags a body without material, a milled pocket with sharp corners, a too long thread and suppressed steps', () => {
    const doc = plate(
      [],
      {
        threads: [{ id: 't', body: 'p', size: 'M8', start: [0.03, 0, 0.02], dir: [0, 1, 0], length: 0.015 }],
        suppressed: ['x'],
      },
      null,
    );
    doc.features.push(
      { id: 'pr', type: 'rect', name: 'Tasche', x: 0.02, y: 0.01, w: 0.02, h: 0.02, elevation: 0.01 } as never,
      { id: 'pp', type: 'pushpull', name: 'Tasche', target: 'pr', distance: -0.004 } as never,
      { id: 'x', type: 'circle', name: 'Alt', cx: 0, cy: 0, r: 0.001 } as never,
    );
    const codes = run(doc).map((f) => f.code);
    expect(codes).toEqual(expect.arrayContaining(['no-material', 'sharp-pocket', 'thread-long', 'suppressed']));
    // a pocket with rounded corners is fine for milling
    (doc.features.find((f) => f.id === 'pr') as { cornerRadius?: number }).cornerRadius = 0.003;
    expect(run(doc).map((f) => f.code)).not.toContain('sharp-pocket');
  });

  it('assemblies: warns when nothing is fixed, notes parts that are neither fixed nor mated', () => {
    const doc: FormaDocument = {
      ...emptyDocument(),
      features: [
        { id: 'a', type: 'rect', name: 'A', x: 0, y: 0, w: 0.02, h: 0.02 },
        { id: 'pa', type: 'pushpull', name: 'Grundplatte', target: 'a', distance: 0.01, material: 'steel' },
        { id: 'b', type: 'rect', name: 'B', x: 0.05, y: 0, w: 0.02, h: 0.02 },
        { id: 'pb', type: 'pushpull', name: 'Deckel', target: 'b', distance: 0.01, material: 'steel' },
      ],
      parts: [
        { id: 'P1', name: 'Grundplatte', bodies: ['pa'] },
        { id: 'P2', name: 'Deckel', bodies: ['pb'] },
      ],
    } as FormaDocument;
    expect(run(doc).map((f) => f.code)).toEqual(['no-fixed', 'part-free', 'part-free']);
    doc.parts![0].fixed = true;
    expect(run(doc).map((f) => `${f.code}:${f.vars.name}`)).toEqual(['part-free:Deckel']);
  });

  it('build errors come first and name the step', () => {
    const doc = plate([]);
    doc.features.push({ id: 'bad', type: 'pushpull', name: 'Kaputt', target: 'fehlt', distance: 0.01 } as never);
    const f = run(doc);
    expect(f[0]).toMatchObject({ level: 'error', code: 'feature-error', select: ['bad'] });
    expect(findingText(f[0], 'de')).toMatch(/^„Kaputt“ lässt sich nicht bauen: /);
  });

  it('wall thickness from a mesh: a 2 mm sheet is 2 mm, thin for plastic below 1 mm, not checked for concrete', () => {
    // box 20 × 2 × 10 mm, outward winding
    const box = (sx: number, sy: number, sz: number) => {
      const v = [[0, 0, 0], [sx, 0, 0], [sx, sy, 0], [0, sy, 0], [0, 0, sz], [sx, 0, sz], [sx, sy, sz], [0, sy, sz]].flat();
      const f = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5];
      return { positions: new Float32Array(v), indices: new Uint32Array(f) };
    };
    const m = box(0.02, 0.002, 0.01);
    const w = minWall(m.positions, m.indices)!;
    expect(w.t).toBeCloseTo(0.002, 6);
    expect(w.at[1]).toBeCloseTo(0.001, 4);
    expect(wallFinding('b', 'Blech', 'steel', w)).toBeNull();
    const thin = minWall(box(0.02, 0.0006, 0.01).positions, box(0.02, 0.0006, 0.01).indices);
    expect(wallFinding('b', 'Deckel', 'pom', thin)).toMatchObject({ code: 'thin-wall', vars: { t: 0.6, min: 1 } });
    expect(wallFinding('b', 'Wand', 'concrete', thin)).toBeNull();
  });
});
