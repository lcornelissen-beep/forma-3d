import { describe, expect, it } from 'vitest';
import { applyTool } from '../ai/assistant';
import { addKit } from './machineKit';
import { emptyDocument, type Feature } from './model';
import { rebuild } from './rebuild';
import { buildRoofFrame, footprintOf, snowShape, timberListCsv } from './roofFrame';

const count = (r: ReturnType<typeof buildRoofFrame>, name: string) => r.list.filter((e) => e.name === name).reduce((s, e) => s + e.count, 0);

describe('timber roof frame', () => {
  it('builds a gable purlin roof from single timbers that rebuild without errors', () => {
    const r = buildRoofFrame({ length: 12, depth: 9, pitch: 40, knee: 0.5 });
    const doc = addKit(emptyDocument(), r);
    expect(rebuild(doc).errors).toEqual([]);
    // rafter pairs every ≤ 0.8 m over 12 m + 2 × 0.3 m verge
    expect(count(r, 'Sparren')).toBeGreaterThanOrEqual(2 * Math.ceil(12.6 / 0.8));
    expect(count(r, 'Fußpfette')).toBe(2);
    expect(count(r, 'Mittelpfette')).toBe(2);
    expect(count(r, 'Firstpfette')).toBe(1);
    expect(count(r, 'Zange')).toBe(count(r, 'Sparren'));
    expect(count(r, 'Kopfband')).toBe(2 * count(r, 'Stiel'));
    expect(r.checks.every((c) => c.ratio <= 1)).toBe(true);
    // every rafter outline has the birdsmouth seats (more than the 4 corners of a plain board)
    const rafter = r.features.find((f): f is Extract<Feature, { type: 'polyline' }> => f.type === 'polyline' && f.name.startsWith('Sparren vorn'))!;
    expect(rafter.points.length).toBeGreaterThanOrEqual(10);
  });

  it('builds a hip roof with four hip rafters and jack rafters cut to the hips', () => {
    const r = buildRoofFrame({ length: 16.09, depth: 10.67, pitch: 41, kind: 'hip' });
    expect(rebuild(addKit(emptyDocument(), r)).errors).toEqual([]);
    expect(count(r, 'Gratsparren')).toBe(4);
    expect(count(r, 'Schifter')).toBeGreaterThan(20);
    expect(r.notes.join(' ')).toContain('Neigung 31,6°');
  });

  it('turns the frame when the ridge runs along z and reads the footprint of a room', () => {
    const fp = footprintOf({ points: [], thickness: 0.36, height: 2.75 }, [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 11 }, { x: 0, y: 11 }]);
    expect(fp).toEqual({ x0: 0, z0: 0, length: 11, depth: 8, ridge: 'z', floor: 2.75, wall: 0.36 });
    const r = buildRoofFrame({ ...fp, pitch: 35 });
    const ridge = r.features.find((f) => f.type === 'polyline' && f.name.startsWith('Firstpfette')) as Extract<Feature, { type: 'polyline' }>;
    // the ridge purlin's sketch plane now faces +z (u along x) and sits in the middle of the 8 m side
    expect(ridge.face!.u).toEqual({ x: 1, y: 0 });
    expect(rebuild(addKit(emptyDocument(), r)).errors).toEqual([]);
  });

  it('sizes with snow by pitch and writes the timber list as CSV', () => {
    expect(snowShape(25)).toBe(0.8);
    expect(snowShape(45)).toBeCloseTo(0.4, 6);
    expect(snowShape(60)).toBe(0);
    const r = buildRoofFrame({ length: 10, depth: 8, snow: 1.1 });
    const csv = timberListCsv(r.list);
    expect(csv.split('\n')[0]).toBe('Pos;Stück;Bezeichnung;b [cm];h [cm];Länge [m];Güte;Volumen [m³]');
    expect(csv).toContain(';Sparren;');
  });

  it('comes in through the assistant as roof_frame', () => {
    const out = applyTool(emptyDocument(), 'add_features', { features: [{ type: 'roof_frame', length: 12, depth: 9, kind: 'hip', pitch: 40 }] });
    expect(out.isError).toBe(false);
    expect(out.result).toContain('Gratsparren');
    expect(out.result).toContain('without new errors');
    expect(out.doc!.parts!.some((p) => p.name === 'Dachstuhl – Gratsparren')).toBe(true);
  });
});
