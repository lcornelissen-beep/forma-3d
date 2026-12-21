import { describe, expect, it } from 'vitest';
import type { OpeningFeature, WallFeature } from './model';
import { openingOutline } from './walls';

const ring = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 8 }, { x: 0, y: 8 }];

describe('openings in closed walls', () => {
  for (const turn of ['clockwise', 'counter-clockwise'])
    for (const justify of ['left', 'right', 'center'] as const)
      it(`go right through the wall (${justify}, ${turn})`, () => {
        const points = turn === 'clockwise' ? ring : [...ring].reverse();
        const w: WallFeature = { id: 'w', type: 'wall', name: 'w', points, closed: true, thickness: 0.3, height: 2.75, justify };
        // outside of the axis: 'right', inside: 'left'
        const [from, to] = justify === 'right' ? [0, 0.3] : justify === 'left' ? [-0.3, 0] : [-0.15, 0.15];
        points.forEach((_, segment) => {
          const o: OpeningFeature = { id: 'o', type: 'opening', name: 'o', target: 'w', kind: 'window', segment, offset: 3, width: 1, height: 1, sill: 1 };
          // distance outside the 10 × 8 rectangle of the side the opening lies on
          const out = openingOutline(w, o)!.map((p) => Math.max(-p.x, p.x - 10, -p.y, p.y - 8));
          expect(Math.min(...out)).toBeLessThan(from);
          expect(Math.max(...out)).toBeGreaterThan(to);
          expect(Math.max(...out) - Math.min(...out)).toBeCloseTo(0.4);
        });
      });
});
