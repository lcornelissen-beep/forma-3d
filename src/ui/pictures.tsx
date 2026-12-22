import type { ReactNode } from 'react';

/**
 * Small two-tone pictures for the catalogue of functions: the part in grey, what the function does in the
 * accent colour. Drawn from a few building blocks (isometric box, cylinder, sheet of paper …), 64 × 48.
 */
type P = [number, number];
type Tone = 'g' | 'a' | 'n';
let k = 0;
const key = () => `p${k++}`;
const pts = (p: P[]) => p.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');

/** isometric point: x right-front, z left-front, y up; the origin sits at the middle of the picture */
const iso = (x: number, y: number, z: number): P => [32 + (x - z) * 0.87, 30 + (x + z) * 0.5 - y];
const poly = (p: P[], cls: string) => <polygon key={key()} points={pts(p)} className={cls} />;
const line = (p: P[], cls = 'l') => <polyline key={key()} points={pts(p)} className={cls} />;
const path = (d: string, cls = 'l') => <path key={key()} d={d} className={cls} />;
const text = (x: number, y: number, s: string, cls = 'tx') => <text key={key()} x={x} y={y} className={cls} textAnchor="middle">{s}</text>;
/** box with its lower back corner at (x, y, z) */
const box = (x: number, y: number, z: number, w: number, h: number, d: number, c: Tone = 'g'): ReactNode[] => [
  poly([iso(x, y + h, z), iso(x + w, y + h, z), iso(x + w, y + h, z + d), iso(x, y + h, z + d)], `${c}1`),
  poly([iso(x, y, z + d), iso(x + w, y, z + d), iso(x + w, y + h, z + d), iso(x, y + h, z + d)], `${c}2`),
  poly([iso(x + w, y, z), iso(x + w, y, z + d), iso(x + w, y + h, z + d), iso(x + w, y + h, z)], `${c}3`),
];
/** flat shape on the ground (or at height y) */
const flat = (p: [number, number][], y = 0, cls = 'a1') => poly(p.map(([x, z]) => iso(x, y, z)), cls);
const rectFlat = (x: number, z: number, w: number, d: number, y = 0, cls = 'a1') => flat([[x, z], [x + w, z], [x + w, z + d], [x, z + d]], y, cls);
const cyl = (cx: number, by: number, r: number, h: number, c: Tone = 'g', taper = 1): ReactNode[] => {
  const t = r * taper;
  return [
    path(`M${cx - r} ${by} A${r} ${r / 2} 0 0 0 ${cx + r} ${by} L${cx + t} ${by - h} L${cx - t} ${by - h}Z`, `${c}2`),
    path(`M${cx} ${by + r / 2} A${r} ${r / 2} 0 0 0 ${cx + r} ${by} L${cx + t} ${by - h} L${cx} ${by - h}Z`, `${c}3`),
    <ellipse key={key()} cx={cx} cy={by - h} rx={Math.max(t, 0.1)} ry={Math.max(t / 2, 0.1)} className={`${c}1`} />,
  ];
};
const ell = (cx: number, cy: number, rx: number, ry = rx / 2, cls = 'h') => <ellipse key={key()} cx={cx} cy={cy} rx={rx} ry={ry} className={cls} />;
const circ = (cx: number, cy: number, r: number, cls = 'la') => <circle key={key()} cx={cx} cy={cy} r={r} className={cls} />;
const arrow = (x1: number, y1: number, x2: number, y2: number, cls = 'la') => {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const q = (o: number): P => [x2 - 5 * Math.cos(a + o), y2 - 5 * Math.sin(a + o)];
  return [line([[x1, y1], [x2, y2]], cls), line([q(0.5), [x2, y2], q(-0.5)], cls)];
};
const sheet = (label: string, extra: ReactNode[] = []): ReactNode[] => [path('M17 5h22l8 8v30H17z', 'paper'), path('M39 5v8h8', 'l'), ...extra, <rect key={key()} x="13" y="27" width="38" height="12" rx="2.5" className="a2" />, text(32, 36, label, 'txw')];
const paper = (extra: ReactNode[]) => [<rect key={key()} x="8" y="7" width="48" height="34" rx="2" className="paper" />, ...extra];
const dot = (x: number, y: number, r = 2) => circ(x, y, r, 'a2');
const plate = () => box(-13, 0, -13, 26, 7, 26);
const cube = (c: Tone = 'g') => box(-9, 0, -9, 18, 17, 18, c);
const house = (c: Tone = 'g', roof: Tone = 'a'): ReactNode[] => [...box(-11, -4, -11, 22, 13, 22, c).slice(1), poly([iso(-13, 9, 13), iso(13, 9, 13), iso(13, 21, 0), iso(-13, 21, 0)], `${roof}2`), poly([iso(13, 9, 13), iso(13, 9, -13), iso(13, 21, 0)], `${roof}3`)];
const walls = (c: Tone = 'g'): ReactNode[] => [...box(-15, -3, -15, 30, 14, 3, c), ...box(-15, -3, -12, 3, 14, 27, c), ...box(-12, -3, 12, 27, 14, 3, c), ...box(12, -3, -12, 3, 14, 24, c)];
const wall = () => box(-18, -4, 0, 36, 24, 5);
/** plane standing or lying, with a pencil line on it */
const plane = (n: 'top' | 'front' | 'right') => {
  const s = 15;
  const c: P[] = n === 'top' ? [iso(-s, 0, -s), iso(s, 0, -s), iso(s, 0, s), iso(-s, 0, s)] : n === 'front' ? [iso(-s, -8, 0), iso(s, -8, 0), iso(s, 18, 0), iso(-s, 18, 0)] : [iso(0, -8, -s), iso(0, -8, s), iso(0, 18, s), iso(0, 18, -s)];
  return poly(c, 'pl');
};
const axes = () => [line([iso(-20, 0, 0), iso(20, 0, 0)], 'lm'), line([iso(0, 0, -20), iso(0, 0, 20)], 'lm'), line([iso(0, 0, 0), iso(0, 22, 0)], 'lm')];
const mouse = (label: string) => [<rect key={key()} x="22" y="5" width="20" height="28" rx="10" className="paper" />, path('M32 5v11M22 16h20', 'l'), <rect key={key()} x="30" y="8" width="4" height="7" rx="2" className="a2" />, text(32, 44, label)];
const gear = (cx: number, cy: number, r: number, cls: string) => {
  const p: P[] = [];
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    const q = i % 4 < 2 ? r : r * 0.78;
    p.push([cx + Math.cos(a) * q, cy + Math.sin(a) * q]);
  }
  return [poly(p, cls), circ(cx, cy, r * 0.3, 'hole')];
};

const PICTURES: Record<string, () => ReactNode[]> = {
  sketch: () => [...plate(), rectFlat(-8, -8, 16, 16, 7, 'sk'), path('M44 6l5 5-14 14-6 1 1-6z', 'a2')],
  'sketch.top': () => [...axes(), plane('top'), line([iso(-7, 0, -7), iso(7, 0, -7), iso(7, 0, 7), iso(-7, 0, 7), iso(-7, 0, -7)], 'la')],
  'sketch.front': () => [...axes(), plane('front'), line([iso(-7, 0, 0), iso(7, 0, 0), iso(7, 11, 0), iso(-7, 11, 0), iso(-7, 0, 0)], 'la')],
  'sketch.right': () => [...axes(), plane('right'), line([iso(0, 0, -7), iso(0, 0, 7), iso(0, 11, 7), iso(0, 11, -7), iso(0, 0, -7)], 'la')],
  showPlanes: () => [plane('top'), plane('front'), plane('right')],
  'tool.line': () => [line([[9, 36], [24, 14], [38, 28]], 'l'), line([[38, 28], [54, 12]], 'la'), dot(9, 36), dot(24, 14), dot(38, 28), dot(54, 12)],
  'tool.arc': () => [line([[8, 36], [28, 36]], 'l'), path('M28 36A18 18 0 0046 18V10', 'la'), dot(8, 36), dot(28, 36), dot(46, 10)],
  'tool.spline': () => [path('M7 34C16 2 28 8 32 24S50 44 57 12', 'la'), dot(7, 34), dot(32, 24), dot(57, 12)],
  'tool.rect': () => [<rect key={key()} x="12" y="10" width="40" height="28" className="sk" />, dot(12, 10), dot(52, 38)],
  'tool.rectCenter': () => [<rect key={key()} x="12" y="10" width="40" height="28" className="sk" />, line([[12, 10], [52, 38]], 'd'), line([[52, 10], [12, 38]], 'd'), dot(32, 24, 2.6)],
  'tool.circle': () => [circ(32, 24, 16, 'sk'), line([[32, 24], [48, 24]], 'l'), dot(32, 24), dot(48, 24)],
  'tool.polygon': () => [circ(32, 24, 17, 'd'), poly([0, 1, 2, 3, 4, 5].map((i): P => [32 + 17 * Math.cos((i * Math.PI) / 3), 24 + 17 * Math.sin((i * Math.PI) / 3)]), 'sk')],
  'tool.slot': () => [<rect key={key()} x="9" y="14" width="46" height="20" rx="10" className="sk" />, line([[19, 24], [45, 24]], 'd'), dot(19, 24), dot(45, 24)],
  'tool.ellipse': () => [ell(32, 24, 23, 13, 'sk'), line([[9, 24], [55, 24]], 'd'), line([[32, 11], [32, 37]], 'd')],
  mirrorSketch: () => [poly([[8, 36], [26, 36], [26, 12]], 'paper'), poly([[56, 36], [38, 36], [38, 12]], 'sk'), line([[32, 6], [32, 42]], 'd')],
  convertEntities: () => [...plate(), line([iso(-13, 7, -13), iso(13, 7, -13), iso(13, 7, 13), iso(-13, 7, 13), iso(-13, 7, -13)], 'lb')],
  'tool.construction': () => [circ(32, 24, 12, 'l'), line([[6, 24], [58, 24]], 'da'), line([[32, 4], [32, 44]], 'da')],
  'tool.offset': () => [<rect key={key()} x="20" y="16" width="24" height="16" className="paper" />, <rect key={key()} x="11" y="8" width="42" height="32" rx="2" className="na" />, ...arrow(44, 24, 52, 24)],
  'tool.trim': () => [line([[8, 24], [36, 24]], 'l'), line([[36, 6], [36, 42]], 'l'), line([[36, 24], [56, 24]], 'da'), line([[43, 18], [53, 30]], 'la'), line([[53, 18], [43, 30]], 'la')],
  roundCorners: () => [path('M12 40V10H52', 'd'), path('M12 40V24A14 14 0 0126 10H52', 'la')],
  'plane.auto': () => [...cube(), poly([iso(-9, 17, -9), iso(9, 17, -9), iso(9, 17, 9), iso(-9, 17, 9)], 'a1'), path('M31 12l0 11 3-3 5 6', 'l')],
  'plane.top': () => [...axes(), plane('top')],
  'plane.front': () => [...axes(), plane('front')],
  'plane.right': () => [...axes(), plane('right')],
  box: () => cube('a'),
  cylinder: () => cyl(32, 36, 14, 24, 'a'),
  sphere: () => [circ(32, 24, 17, 'a2'), ell(27, 17, 8, 6, 'a1')],
  cone: () => cyl(32, 36, 15, 28, 'a', 0),
  'tool.pushpull': () => [rectFlat(-12, -12, 24, 24, -5, 'g1'), ...box(-12, -5, -12, 24, 13, 24, 'a'), ...arrow(32, 20, 32, 3, 'lb')],
  revolve: () => [path('M24 40V9h7v8h9v10h-6v13z', 'g2'), path('M24 9V40', 'da'), path('M40 12A20 7 0 0112 13', 'la'), ...arrow(16, 15, 11, 11).slice(1), path('M24 40V9h-7v8H8v10h6v13z', 'pl')],
  sweep: () => [path('M10 38C30 38 22 14 48 14', 'pipe'), path('M10 38C30 38 22 14 48 14', 'pipeg'), ell(48, 14, 4, 6.5, 'a1'), ell(10, 38, 4, 6, 'a1')],
  loft: () => [poly([iso(-13, 0, 13), iso(13, 0, 13), [38, 9], [26, 9]], 'g2'), poly([iso(13, 0, 13), iso(13, 0, -13), [40, 8], [38, 9]], 'g3'), line([iso(-13, 0, 13), iso(13, 0, 13), iso(13, 0, -13)], 'la'), ell(32, 8, 9, 4.5, 'a1')],
  surface: () => [path('M8 30C20 16 30 34 44 20L58 30C44 44 32 28 18 42Z', 'a1'), path('M8 30C20 16 30 34 44 20', 'lb'), path('M18 42C32 28 44 44 58 30', 'lb')],
  dome: () => [...cyl(32, 38, 15, 12), path('M17 26A15 17 0 0147 26A15 7.5 0 0117 26', 'a2')],
  rib: () => [...box(-14, -6, -12, 28, 4, 24), ...box(-14, -2, -12, 4, 22, 24), poly([iso(-10, -2, 2), iso(8, -2, 2), iso(-10, 16, 2)], 'a2')],
  sheetMetal: () => [poly([iso(-16, 14, -10), iso(-16, 14, 12), iso(-16, 0, 12), iso(-16, 0, -10)], 'a3'), poly([iso(-16, 0, -10), iso(8, 0, -10), iso(8, 0, 12), iso(-16, 0, 12)], 'a1'), poly([iso(8, 0, -10), iso(8, 0, 12), iso(8, -10, 12), iso(8, -10, -10)], 'a2')],
  sheetFlange: () => [poly([iso(-14, 0, -12), iso(10, 0, -12), iso(10, 0, 12), iso(-14, 0, 12)], 'g1'), poly([iso(10, 0, -12), iso(10, 0, 12), iso(10, 16, 12), iso(10, 16, -12)], 'a2')],
  flatPattern: () => paper([path('M20 14h24v6h8v10h-8v6H20v-6h-8V20h8z', 'a1'), line([[20, 20], [20, 30]], 'd'), line([[44, 20], [44, 30]], 'd'), line([[20, 20], [44, 20]], 'd'), line([[20, 30], [44, 30]], 'd')]),
  frame: () => [...box(-16, -6, -14, 3, 22, 3), ...box(-16, 13, -11, 3, 3, 22), ...box(-13, 13, -14, 26, 3, 3), ...box(13, -6, -14, 3, 22, 3), ...box(13, 13, -11, 3, 3, 22, 'a'), ...box(-16, -6, 11, 3, 22, 3, 'a'), ...box(-13, 13, 11, 26, 3, 3, 'a'), ...box(13, -6, 11, 3, 22, 3, 'a')],
  cutList: () => paper([0, 1, 2, 3].flatMap((i) => [<rect key={key()} x="13" y={12 + i * 7} width={[24, 18, 28, 12][i]} height="3.5" className="a2" />, text(50, 15.5 + i * 7, `${[4, 2, 6, 8][i]}×`, 'txs')])),
  fillet: () => [path('M14 12L36 5L54 12V34L34 43L14 34Z', 'g2'), path('M14 12L36 5L54 12L41 17Q34 20 34 27V43L14 34Z', 'g1'), path('M14 12L30 18Q34 20 34 27V43L14 34Z', 'g2'), path('M30 18Q34 14 41 17Q37 21 37 27V42L34 43V27Q34 20 30 18Z', 'a2')],
  chamfer: () => [...cube(), poly([iso(9, 17, -9), iso(9, 11, 9), iso(3, 17, 9), iso(3, 17, -9)], 'a1'), poly([iso(9, 11, 9), iso(3, 17, 9), iso(3, 17, -9), iso(9, 11, -9)], 'a2')],
  shell: () => [...box(-14, -3, -14, 28, 15, 28), poly([iso(-11, 12, -11), iso(11, 12, -11), iso(11, 12, 11), iso(-11, 12, 11)], 'a2'), poly([iso(-11, 12, -11), iso(11, 12, -11), iso(11, 4, -11), iso(-11, 4, -11)], 'a3'), poly([iso(-11, 12, -11), iso(-11, 4, -11), iso(-11, 4, 3), iso(-11, 12, 11)], 'a1')],
  'tool.hole': () => [...plate(), ell(32, 23, 8, 4, 'a3'), path('M24 23A8 4 0 0140 23A8 3 0 0024 23', 'a1'), ...arrow(32, 3, 32, 18)],
  mirror: () => [...box(-22, 0, 2, 11, 14, 11), plane('right'), ...box(8, 0, -12, 11, 14, 11, 'a')],
  linearPattern: () => [...box(-22, 0, -3, 8, 10, 8), ...box(-8, 0, -3, 8, 10, 8, 'a'), ...box(6, 0, -3, 8, 10, 8, 'a')],
  circularPattern: () => [ell(32, 26, 21, 11, 'd'), ...[-90, -18, 54, 126, 198].flatMap((a, i) => cyl(32 + 21 * Math.cos((a * Math.PI) / 180), 28 + 11 * Math.sin((a * Math.PI) / 180), 4, 6, i ? 'a' : 'g'))],
  pointPattern: () => [line([[8, 36], [22, 16], [40, 32], [56, 14]], 'd'), ...[[8, 36], [22, 16], [40, 32], [56, 14]].flatMap(([x, y], i) => cyl(x, y + 2, 4.5, 6, i ? 'a' : 'g'))],
  curvePattern: () => [path('M7 36C18 4 40 44 57 14', 'd'), ...[[8, 35], [19, 21], [32, 25], [45, 27], [56, 15]].flatMap(([x, y], i) => cyl(x, y + 2, 4, 5, i ? 'a' : 'g'))],
  split: () => [...box(-13, 0, -20, 26, 12, 12), ...box(-13, 0, 2, 26, 12, 12), poly([iso(-17, -5, -2), iso(17, -5, -2), iso(17, 20, -2), iso(-17, 20, -2)], 'pl')],
  moveFace: () => [...cube(), poly([iso(15, 0, -9), iso(15, 0, 9), iso(15, 17, 9), iso(15, 17, -9)], 'a2'), ...arrow(...iso(15, 8, 0), ...iso(27, 8, 0), 'lb')],
  mold: () => [...box(-14, 14, -14, 28, 7, 28), ...box(-14, -8, -14, 28, 7, 28), ell(32, 31, 10, 5, 'h'), ...cyl(32, 27, 7, 7, 'a', 0.8)],
  union: () => [circ(25, 24, 14, 'a2'), circ(39, 24, 14, 'a2')],
  subtract: () => [circ(39, 24, 14, 'nd'), path('M32 11.900A14 14 0 1032 36.100A14 14 0 0132 11.9', 'a2')],
  intersect: () => [circ(25, 24, 14, 'l'), circ(39, 24, 14, 'l'), path('M32 11.900A14 14 0 0132 36.100A14 14 0 0132 11.9', 'a2')],
  'tool.select': () => [...cube(), path('M34 16l16 9-7 2-3 7z', 'a2')],
  'pick.body': () => cube('a'),
  'pick.face': () => [...cube(), poly([iso(-9, 17, -9), iso(9, 17, -9), iso(9, 17, 9), iso(-9, 17, 9)], 'a1')],
  'pick.edge': () => [...cube(), line([iso(9, 0, 9), iso(9, 17, 9)], 'lb')],
  'pick.vertex': () => [...cube(), circ(...iso(9, 17, 9), 3, 'a2')],
  selectAll: () => [...box(-22, 0, -4, 10, 10, 10, 'a'), ...box(0, 0, -10, 10, 16, 10, 'a'), <rect key={key()} x="5" y="5" width="54" height="38" className="nd" />],
  delete: () => [...cube(), line([[14, 8], [50, 42]], 'lr'), line([[50, 8], [14, 42]], 'lr')],
  'tool.dim': () => [poly([[14, 20], [50, 20], [50, 40], [14, 40]], 'pl'), line([[14, 17], [14, 6]], 'l'), line([[50, 17], [50, 6]], 'l'), ...arrow(32, 9, 14, 9), ...arrow(32, 9, 50, 9), text(25, 34, '50', 'txa')],
  'tool.measure': () => [...plate(), ...arrow(...iso(0, 0, 21), ...iso(-13, 0, 21)), ...arrow(...iso(0, 0, 21), ...iso(13, 0, 21)), text(17, 14, '120', 'txa')],
  massProps: () => [...cube(), circ(32, 22, 5, 'hole'), path('M32 17A5 5 0 0137 22H27A5 5 0 0132 27Z', 'a2'), text(53, 42, 'kg', 'txa')],
  'tool.wall': () => [...box(-18, -4, -2, 36, 20, 5, 'a')],
  'tool.room': () => walls('a'),
  'tool.door': () => [...wall(), poly([iso(-5, -4, 5), iso(5, -4, 5), iso(5, 13, 5), iso(-5, 13, 5)], 'a2'), circ(...iso(3, 4, 5), 0.9, 'hole')],
  'tool.window': () => [...wall(), poly([iso(-9, 3, 5), iso(9, 3, 5), iso(9, 15, 5), iso(-9, 15, 5)], 'a1'), line([iso(0, 3, 5), iso(0, 15, 5)], 'l'), line([iso(-9, 9, 5), iso(9, 9, 5)], 'l')],
  'tool.stair': () => [0, 1, 2, 3, 4].flatMap((i) => box(-16 + i * 6.5, -8, -7, 6.5, 5 + i * 5, 14, i === 4 ? 'g' : 'a')),
  roof: () => house(),
  dormer: () => [...house('g', 'g'), poly([iso(-4, 11, 11), iso(4, 11, 11), iso(4, 17, 11), iso(-4, 17, 11)], 'a1'), poly([iso(-6, 17, 12), iso(6, 17, 12), iso(5, 21, 2), iso(-5, 21, 2)], 'a2')],
  roofFrame: () => [line([[6, 40], [58, 40]], 'lt'), line([[6, 40], [32, 8], [58, 40]], 'lta'), line([[16, 27], [48, 27]], 'lta'), line([[23, 40], [23, 19]], 'lt'), line([[41, 40], [41, 19]], 'lt')],
  floorSlab: () => [...box(-17, -8, -17, 34, 4, 34, 'a'), ...walls().map((e) => e)],
  ceilingSlab: () => [...walls(), ...box(-15, 13, -15, 30, 3, 30, 'a')],
  addStorey: () => [...box(-13, -8, -13, 26, 11, 26), ...box(-13, 5, -13, 26, 11, 26, 'a')],
  archSheet: () => paper([path('M13 24V17l7-5 7 5v7z', 'a1'), <rect key={key()} x="33" y="13" width="17" height="11" className="na" />, path('M13 36h14v-7H13zM20 29v7', 'l'), path('M33 36h17v-7H33z', 'l')]),
  importPdf: () => sheet('PDF', [path('M22 11h12v11H22zM28 11v6', 'l')]),
  importIfc: () => sheet('IFC', [path('M24 22v-7l6-4 6 4v7z', 'a1')]),
  exportIfc: () => [...sheet('IFC'), ...arrow(24, 20, 36, 12)],
  roiguard: () => [poly([[8, 30], [30, 8], [56, 14], [36, 38]], 'a1'), line([[8, 30], [36, 38]], 'lb'), text(33, 27, 'm²', 'txd')],
  foil: () => [...house('g', 'a'), line([iso(-13, 13, 9), iso(13, 13, 9)], 'l'), line([iso(-13, 17, 4.5), iso(13, 17, 4.5)], 'l')],
  machine: () => [...box(-18, -8, -8, 36, 8, 16), ...box(-14, 0, -4, 8, 14, 8, 'a'), ...box(2, 0, -4, 12, 5, 8), ...gear(49, 12, 9, 'a2')],
  addPart: () => [...box(-14, 0, -5, 11, 11, 11, 'a'), ...box(3, 0, -5, 11, 7, 11, 'a'), <rect key={key()} x="7" y="8" width="50" height="34" rx="4" className="nd" />],
  partCopy: () => [...box(-18, 0, -3, 12, 12, 12), ...box(4, 0, -9, 12, 12, 12, 'a'), path('M50 8v8M46 12h8', 'la')],
  stdParts: () => [...cyl(24, 40, 4, 22), ...cyl(24, 19, 9, 8, 'a'), ...gear(47, 30, 9, 'g2')],
  fixPart: () => [...cube(), path('M46 24a5 5 0 0110 0v4', 'la'), <rect key={key()} x="43" y="28" width="16" height="12" rx="2" className="a2" />],
  motion: () => [...box(-20, -6, -5, 40, 4, 10), ...box(-14, -2, -5, 10, 11, 10, 'a'), ...arrow(33, 12, 53, 23)],
  plc: () => [<rect key={key()} x="8" y="8" width="48" height="32" rx="2" className="paper" />, path('M13 32V24h8v8h9V20h8v12h13', 'la'), path('M13 16h38', 'd')],
  schematic: () => paper([path('M16 12v7M16 27v9M16 19l5 7M32 12v8M32 28v8M48 12v24', 'l'), circ(32, 24, 4, 'sk'), <rect key={key()} x="45" y="20" width="6" height="8" className="a2" />]),
  cabinet: () => [<rect key={key()} x="15" y="4" width="34" height="40" rx="2" className="g2" />, ...[0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((c) => <rect key={key()} x={19 + c * 7} y={9 + r * 11} width="5" height="8" rx="1" className={r === 1 ? 'a2' : 'g1'} />))],
  plant: () => [...cyl(16, 38, 9, 24), path('M24 32H38V16H52', 'pipe'), path('M24 32H38V16H52', 'pipeg'), circ(54, 16, 5, 'a2')],
  pid: () => paper([circ(18, 26, 6, 'l'), path('M24 26h8M44 26h7M32 21l12 10V21L32 31z', 'la'), path('M38 26V15', 'l'), circ(38, 13, 3, 'l')]),
  designCheck: () => [...cube(), circ(47, 32, 9, 'a2'), path('M42.5 32l3.5 3.5 6-7', 'lw')],
  calc: () => [<rect key={key()} x="17" y="4" width="30" height="40" rx="3" className="g2" />, <rect key={key()} x="21" y="8" width="22" height="8" rx="1" className="a1" />, ...[0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => <rect key={key()} x={21 + c * 8} y={20 + r * 7} width="6" height="5" rx="1" className={c === 2 && r === 2 ? 'a2' : 'g1'} />))],
  collisions: () => [...box(-16, 0, -6, 18, 12, 14), ...box(-3, 4, -6, 18, 12, 14), poly([iso(-3, 12, 8), iso(2, 12, 8), iso(2, 4, 8), iso(-3, 4, 8)], 'r2')],
  simulate: () => [...box(-20, -3, -5, 5, 20, 10), <polygon key={key()} points={pts([iso(-15, 8, 5), iso(18, 8, 5), iso(18, 3, 5), iso(-15, 3, 5)])} fill="url(#pic-heat)" className="hl" />, poly([iso(-15, 8, -5), iso(18, 8, -5), iso(18, 8, 5), iso(-15, 8, 5)], 'g1'), ...arrow(...iso(16, 24, 0), ...iso(16, 9, 0))],
  bom: () => paper([...[0, 1, 2, 3].flatMap((i) => [text(14, 16 + i * 7, String(i + 1), 'txs'), line([[20, 14 + i * 7], [42, 14 + i * 7]], 'l'), <rect key={key()} x="46" y={11.5 + i * 7} width="6" height="4" className="a2" />])]),
  explode: () => [...cyl(32, 42, 12, 4), ...cyl(32, 30, 8, 5, 'a'), ...cyl(32, 17, 12, 4), line([[32, 36], [32, 32]], 'd'), line([[32, 23], [32, 19]], 'd')],
  drawing: () => paper([<rect key={key()} x="14" y="13" width="18" height="9" className="na" />, <rect key={key()} x="14" y="27" width="18" height="9" className="na" />, circ(44, 18, 5, 'la'), <rect key={key()} x="38" y="31" width="16" height="8" className="g1" />]),
  drawingSection: () => paper([<rect key={key()} x="14" y="14" width="36" height="16" className="na" />, path('M14 24l10-10M14 30l16-16M20 30l8-8M36 30l14-14M42 30l8-8', 'la'), text(32, 38, 'A–A', 'txs')]),
  'view.iso': () => cube('a'),
  'view.top': () => [...cube(), poly([iso(-9, 17, -9), iso(9, 17, -9), iso(9, 17, 9), iso(-9, 17, 9)], 'a1'), ...arrow(32, 1, 32, 10, 'lb')],
  'view.front': () => [...cube().slice(0, 1), poly([iso(-9, 0, 9), iso(9, 0, 9), iso(9, 17, 9), iso(-9, 17, 9)], 'a2'), cube()[2], ...arrow(10, 40, 19, 34, 'lb')],
  'view.right': () => [...cube().slice(0, 2), poly([iso(9, 0, -9), iso(9, 0, 9), iso(9, 17, 9), iso(9, 17, -9)], 'a2'), ...arrow(54, 40, 45, 34, 'lb')],
  zoomFit: () => [...box(-7, 0, -7, 14, 13, 14), path('M8 16V7h10M46 7h10v9M56 32v9H46M18 41H8v-9', 'la')],
  saveView: () => [<rect key={key()} x="8" y="13" width="34" height="24" rx="3" className="g2" />, circ(25, 25, 7, 'a2'), path('M42 21l13-6v20l-13-6z', 'g1')],
  playTour: () => [path('M8 38C14 6 48 6 56 34', 'da'), ...box(-6, -2, -6, 12, 10, 12), poly([[4, 34], [12, 34], [8, 42]], 'a2')],
  labels: () => [...box(-14, -4, -8, 16, 14, 16), line([[36, 22], [44, 13]], 'l'), <rect key={key()} x="40" y="5" width="21" height="9" rx="2" className="a2" />, text(50.5, 12, 'Part', 'txw')],
  zebra: () => [circ(32, 24, 17, 'paper'), path('M18 15C28 20 36 20 46 15M15.5 23C26 29 38 29 48.5 23M17 31C28 37 36 37 47 31', 'zb')],
  draftAnalysis: () => [poly([[14, 40], [20, 10], [44, 10], [50, 40]], 'g2'), poly([[14, 40], [20, 10], [25, 10], [22, 40]], 'a2'), ...arrow(32, 32, 32, 14)],
  curvatureAnalysis: () => [<path key={key()} d="M8 38C14 6 34 6 38 22S52 34 56 14V38Z" fill="url(#pic-heat)" className="hl" />],
  photo: () => [<rect key={key()} x="8" y="6" width="48" height="36" rx="3" className="paper" />, ell(32, 34, 17, 4, 'g3'), circ(32, 24, 11, 'a2'), ell(28, 19, 5, 3.5, 'a1')],
  sun: () => [...box(-8, -8, -4, 13, 13, 13), poly([[31, 41], [43, 34], [60, 40], [46, 46]], 'g3'), circ(12, 11, 6, 'a2'), path('M12 1v2M12 19v3M2 11h2M20 11h3M5 4l2 2M19 18l-2-2M19 4l-2 2M5 18l2-2', 'la')],
  stage: () => [<rect key={key()} x="4" y="4" width="56" height="40" rx="4" className="a1" />, path('M4 32Q20 24 36 31T60 28V40a4 4 0 01-4 4H8a4 4 0 01-4-4z', 'a3'), circ(48, 13, 4, 'paper'), ...house('g', 'g')],
  depthShade: () => [...box(-16, -6, -14, 32, 5, 28), ...box(-7, -1, -8, 14, 14, 14), ell(27, 34, 11, 4, 'sh')],
  theme: () => [circ(32, 24, 15, 'paper'), path('M32 9A15 15 0 0132 39Z', 'a2')],
  level: () => [<rect key={key()} x="6" y="14" width="52" height="20" rx="10" className="g2" />, circ(48, 24, 8, 'a2'), circ(16, 24, 3, 'g1'), circ(27, 24, 3, 'g1')],
  pinPanels: () => [path('M25 6h14l-2 13 8 8H19l8-8z', 'a2'), path('M32 27v16', 'l')],
  togglePanels: () => [<rect key={key()} x="7" y="7" width="50" height="34" rx="3" className="paper" />, <rect key={key()} x="10" y="10" width="11" height="28" rx="1.5" className="a2" />, <rect key={key()} x="43" y="10" width="11" height="28" rx="1.5" className="a2" />],
  section: () => [...box(-13, -3, -13, 26, 16, 13), poly([iso(-13, -3, 0), iso(13, -3, 0), iso(13, 13, 0), iso(-13, 13, 0)], 'a2'), path('M22 27l5-6M27 31l9-10M34 34l7-8', 'lw')],
  new: () => [path('M18 5h20l8 8v30H18z', 'paper'), path('M38 5v8h8', 'l'), path('M32 20v14M25 27h14', 'la')],
  open: () => [path('M8 12h16l4 5h26v23H8z', 'g2'), path('M8 40l7-17h45l-6 17z', 'a2')],
  save: () => [path('M13 6h32l7 7v29H13z', 'a2'), <rect key={key()} x="21" y="6" width="20" height="12" className="g1" />, <rect key={key()} x="19" y="25" width="27" height="17" className="paper" />],
  importCad: () => sheet('STEP', box(-5, 12, -5, 9, 8, 9, 'a')),
  importDxf: () => sheet('DXF', [path('M24 21l6-9 8 9z', 'la')]),
  exportStep: () => [...sheet('STEP'), ...arrow(24, 20, 36, 12)],
  exportStl: () => [...sheet('STL'), ...arrow(24, 20, 36, 12)],
  export3mf: () => [...sheet('3MF'), ...arrow(24, 20, 36, 12)],
  exportGlb: () => [...sheet('GLB'), ...arrow(24, 20, 36, 12)],
  exportDxf: () => [...sheet('DXF'), ...arrow(24, 20, 36, 12)],
  exportPlan: () => [...sheet('SVG'), ...arrow(24, 20, 36, 12)],
  exportImage: () => [...sheet('PNG'), ...arrow(24, 20, 36, 12)],
  exportGcode: () => [...sheet('G1 X'), ...arrow(24, 20, 36, 12)],
  exportVideo: () => [<rect key={key()} x="8" y="9" width="48" height="30" rx="3" className="g2" />, poly([[27, 16], [27, 32], [40, 24]], 'a2')],
  shareLink: () => [path('M27 29l10-10M24 22l-6 6a7 7 0 0010 10l6-6M40 26l6-6a7 7 0 00-10-10l-6 6', 'la')],
  print3d: () => [path('M10 42V8h44v34', 'l'), ...box(-9, -8, -9, 18, 10, 18, 'a'), poly([[28, 8], [36, 8], [32, 15]], 'g3')],
  cam: () => [...box(-16, -8, -14, 32, 9, 28), poly([iso(-9, 1, -5), iso(9, 1, -5), iso(9, 1, 5), iso(-9, 1, 5)], 'a1'), ...cyl(38, 28, 3, 22, 'a')],
  suppress: () => [...cube().map((e) => e), path('M8 40L56 8', 'la')],
  rollbackHere: () => [path('M12 11h40M12 19h40', 'l'), path('M12 35h40M12 42h40', 'd'), <rect key={key()} x="8" y="25" width="48" height="4" rx="2" className="a2" />],
  rollForward: () => [path('M12 9h40M12 17h40M12 25h40', 'l'), <rect key={key()} x="8" y="35" width="48" height="4" rx="2" className="a2" />],
  subd: () => [line([iso(-12, 0, 12), iso(-12, 19, 12), iso(12, 19, 12), iso(12, 0, 12), iso(-12, 0, 12)], 'd'), line([iso(-12, 19, 12), iso(-12, 19, -12), iso(12, 19, -12), iso(12, 19, 12)], 'd'), line([iso(12, 19, -12), iso(12, 0, -12), iso(12, 0, 12)], 'd'), path('M32 10C46 10 47 18 46 25S40 39 32 39 18 32 18 25 18 10 32 10', 'a2'), ell(29, 17, 8, 4, 'a1')],
  addLayer: () => [flat([[-14, -14], [14, -14], [14, 14], [-14, 14]], -8, 'g2'), flat([[-14, -14], [14, -14], [14, 14], [-14, 14]], 0, 'g1'), flat([[-14, -14], [14, -14], [14, 14], [-14, 14]], 8, 'a1')],
  addVariable: () => [text(32, 31, 'b = 80', 'txb')],
  macros: () => [<rect key={key()} x="8" y="7" width="48" height="34" rx="3" className="paper" />, path('M15 17l7 6-7 6', 'la'), line([[27, 31], [42, 31]], 'l')],
  installApp: () => [<rect key={key()} x="9" y="7" width="46" height="28" rx="3" className="g2" />, line([[22, 42], [42, 42]], 'l'), ...arrow(32, 11, 32, 28)],
  saveVersion: () => [circ(32, 24, 16, 'paper'), path('M32 14v10l7 5', 'la'), path('M10 24A22 22 0 0116 9', 'l')],
  webTension: () => [circ(13, 30, 9, 'g2'), circ(32, 13, 7, 'g2'), circ(51, 30, 9, 'g2'), path('M13 21L27 8M37 8L51 21', 'la')],
  flowSim: () => [path('M5 33h54', 'lt'), ...[9, 25, 41].map((x, i) => <rect key={key()} x={x} y="21" width="10" height="10" className={i === 1 ? 'a2' : 'g2'} />), ...arrow(14, 11, 50, 11)],
  stickyTool: () => [path('M36 5l12 12-14 14-7 2-4-4 2-7z', 'a2'), path('M8 42c10-8 14 4 26-2', 'l')],
  lang: () => [<rect key={key()} x="6" y="9" width="28" height="20" rx="4" className="g2" />, text(20, 23, 'DE', 'txd'), <rect key={key()} x="30" y="20" width="28" height="20" rx="4" className="a2" />, text(44, 34, 'EN', 'txw')],
  units: () => [<rect key={key()} x="6" y="15" width="52" height="17" rx="2" className="a1" />, path('M12 15v8M18 15v5M24 15v8M30 15v5M36 15v8M42 15v5M48 15v8', 'l'), text(32, 43, 'mm · cm · m', 'txs')],
  tutorial: () => [path('M32 12C26 7 16 7 9 9v29c7-2 17-2 23 3 6-5 16-5 23-3V9c-7-2-17-2-23 3z', 'paper'), path('M32 12v29', 'l'), poly([[40, 18], [40, 30], [50, 24]], 'a2')],
  undo: () => [path('M18 12L9 20l9 8M9 20h28a12 12 0 010 22h-8', 'la')],
  redo: () => [path('M46 12l9 8-9 8M55 20H27a12 12 0 000 22h8', 'la')],
  undoList: () => [path('M22 12h32M22 24h32M22 36h32', 'l'), dot(12, 12, 3), circ(12, 24, 3, 'g2'), circ(12, 36, 3, 'g2')],
  allFunctions: () => [0, 1, 2].flatMap((x) => [0, 1].map((y) => <rect key={key()} x={10 + x * 16} y={8 + y * 17} width="12" height="13" rx="2" className={x === 1 && y === 0 ? 'a2' : 'g2'} />)),
  readDrawing: () => paper([<rect key={key()} x="14" y="13" width="16" height="10" className="na" />, circ(22, 32, 5, 'l'), path('M44 12l2.5 6.500L53 21l-6.5 2.500L44 30l-2.5-6.500L35 21l6.5-2.500z', 'a2')]),
  assistant: () => [path('M10 8h44v26H30l-9 8v-8H10z', 'paper'), path('M32 11l2.5 6.500L41 20l-6.5 2.500L32 29l-2.5-6.500L23 20l6.5-2.500z', 'a2')],
  help: () => [circ(32, 24, 17, 'paper'), text(32, 32, '?', 'txb')],
};

export const hasPicture = (id: string) => id in PICTURES || id.startsWith('nav.');

/** Gradient shared by the pictures that show a colour result; put once near the pictures. */
export function PictureDefs() {
  return (
    <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}>
      <defs>
        <linearGradient id="pic-heat">
          <stop offset="0" stopColor="#e0483f" />
          <stop offset="0.35" stopColor="#f2c230" />
          <stop offset="0.7" stopColor="#3dbb63" />
          <stop offset="1" stopColor="#3a78e0" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function Picture({ id }: { id: string }) {
  k = 0;
  const parts = id.startsWith('nav.') ? mouse(id === 'nav.solidworks' ? 'SolidWorks' : id === 'nav.autocad' ? 'AutoCAD' : id === 'nav.forma' ? 'FORMA' : id[4].toUpperCase() + id.slice(5)) : PICTURES[id]?.();
  return (
    <svg className="pic" viewBox="0 0 64 48" aria-hidden="true">
      {parts}
    </svg>
  );
}
