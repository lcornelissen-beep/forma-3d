import { expect, it } from 'vitest';
import { detectWalls, type Seg } from './pdfplan';

it('a real-sized plan with 40 000 segments (hatching, furniture, text) is analysed quickly', () => {
  const segs: Seg[] = [];
  let seed = 1;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const line = (x0: number, y0: number, x1: number, y1: number) => segs.push({ a: { x: x0, y: y0 }, b: { x: x1, y: y1 } });
  const rect = (x0: number, y0: number, x1: number, y1: number) => {
    line(x0, y0, x1, y0);
    line(x1, y0, x1, y1);
    line(x1, y1, x0, y1);
    line(x0, y1, x0, y0);
  };
  // a 10 × 8 m house, outer walls 30 cm
  rect(0, 0, 10, 8);
  rect(0.3, 0.3, 9.7, 7.7);
  // masonry hatching inside the bottom wall: short 45° strokes every 5 cm
  for (let x = 0.3; x < 9.4; x += 0.05) line(x, 0, x + 0.3, 0.3);
  // tiled / insulation areas: 45° lines 4 cm apart in 60 patches of 1.5 × 1.5 m
  for (let p = 0; p < 60; p++) {
    const x0 = 1 + rnd() * 7;
    const y0 = 1 + rnd() * 5;
    for (let k = 0; k < 75; k++) line(x0 + k * 0.02, y0, x0 + k * 0.02 + 1.5, y0 + 1.5);
  }
  // furniture outlines and text strokes: short segments in every direction
  while (segs.length < 40000) {
    const x = rnd() * 10;
    const y = rnd() * 8;
    const a = rnd() * Math.PI;
    const l = 0.02 + rnd() * 0.8;
    line(x, y, x + Math.cos(a) * l, y + Math.sin(a) * l);
  }
  const t = performance.now();
  const walls = detectWalls(segs);
  const ms = performance.now() - t;
  expect(ms).toBeLessThan(3000);
  const outer = walls.filter((w) => Math.abs(w.thickness - 0.3) < 1e-6 && Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) > 7);
  expect(outer.length).toBe(4);
  // only a few strays survive this (very dense) clutter
  expect(walls.length).toBeLessThan(120);
});
