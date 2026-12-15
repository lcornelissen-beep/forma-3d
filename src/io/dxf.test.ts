import { describe, expect, it } from 'vitest';
import { exportDxf, importDxf } from './dxf';
import { emptyDocument } from '../core/model';
import { polylineLength } from '../core/sketch';

describe('DXF', () => {
  it('round-trips circles, rectangles and polylines with arcs (in mm)', () => {
    const doc = emptyDocument();
    doc.features = [
      { id: 'c', type: 'circle', name: 'K', cx: 1, cy: 2, r: 0.5 },
      { id: 'r', type: 'rect', name: 'R', x: 0, y: 0, w: 4, h: 3, elevation: 2.5 },
      { id: 'l', type: 'polyline', name: 'L', points: [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 1 }], closed: false, bulges: [0, 0.4142, 0] },
    ];
    const dxf = exportDxf(doc);
    expect(dxf).toContain('AC1009');
    expect(dxf).toContain('4000.0'); // 4 m in mm
    const back = importDxf(dxf);
    expect(back).toHaveLength(3);
    expect(back[0]).toMatchObject({ type: 'circle', cx: 1, cy: 2, r: 0.5 });
    expect(back[1]).toMatchObject({ type: 'polyline', closed: true, elevation: 2.5 });
    const l = back[2];
    expect(l.type).toBe('polyline');
    if (l.type === 'polyline') {
      expect(l.points[2]).toEqual({ x: 2, y: 1 });
      expect(l.bulges?.[1]).toBeCloseTo(0.4142);
      expect(polylineLength(l.points, false, l.bulges)).toBeCloseTo(polylineLength(doc.features[2].type === 'polyline' ? doc.features[2].points : [], false, [0, 0.4142, 0]));
    }
  });

  it('joins touching LINEs and ARCs into one closed polyline and respects $INSUNITS', () => {
    const e = (...p: (string | number)[]) => p.join('\n');
    const dxf = e(
      0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 6, 0, 'ENDSEC',
      0, 'SECTION', 2, 'ENTITIES',
      0, 'LINE', 8, '0', 10, 0, 20, 0, 11, 2, 21, 0,
      0, 'LINE', 8, '0', 10, 0, 20, 2, 11, 0, 21, 0, // reversed direction
      0, 'ARC', 8, '0', 10, 1, 20, 2, 40, 1, 50, 0, 51, 180, // top half circle from (2,2) to (0,2)
      0, 'LINE', 8, '0', 10, 2, 20, 0, 11, 2, 21, 2,
      0, 'ENDSEC', 0, 'EOF',
    );
    const res = importDxf(dxf);
    expect(res).toHaveLength(1);
    const p = res[0];
    expect(p).toMatchObject({ type: 'polyline', closed: true });
    if (p.type === 'polyline') {
      expect(p.points).toHaveLength(4);
      expect(p.bulges?.filter((b) => Math.abs(b) > 0.9)).toHaveLength(1); // a half circle has bulge ±1
    }
  });

  it('rejects files that are not DXF', () => {
    expect(() => importDxf('hello world\nfoo')).toThrow('error.dxf');
  });
});
