/**
 * Screws, nuts and washers (metric ISO coarse thread). Nominal sizes from the standards' tables;
 * threads are not modelled (drawings show them by ISO 6410).
 */
import { hexagon, type PartBuilder } from './build';
import type { TbItem, TbParam } from './types';

const M = ['M3', 'M4', 'M5', 'M6', 'M8', 'M10', 'M12', 'M16', 'M20', 'M24', 'M30'];
const dOf = (size: string) => Number(size.replace(/^M/, ''));
const pick = <T>(t: Record<string, T>, size: string): T => t[size] ?? t.M8;
const sizesOf = (t: Record<string, unknown>) => M.filter((s) => s in t);

/** ISO 888 preferred lengths. */
const LENGTHS = [4, 5, 6, 8, 10, 12, 14, 16, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 180, 200, 220, 240, 260, 280, 300];
const lengthParam = (min: (d: number) => number, max: (d: number) => number, def: (d: number) => number): TbParam => ({
  key: 'l',
  de: 'Länge',
  en: 'Length',
  unit: 'mm',
  values: (s) => LENGTHS.filter((l) => l >= min(dOf(s)) && l <= max(dOf(s))),
  def: (s) => {
    const d = dOf(s);
    const ls = LENGTHS.filter((l) => l >= min(d) && l <= max(d));
    return ls.find((l) => l >= def(d)) ?? ls[ls.length - 1];
  },
});

/** Shank with a small chamfer at the free end, from 0 up to L (mm). */
function shank(b: PartBuilder, d: number, L: number, label: string) {
  const c = Math.min(d * 0.1, 1.5);
  b.revolve([[0, 0], [d / 2 - c, 0], [d / 2, c], [d / 2, L], [0, L]], { label });
}

// ISO 4017 / 4014: across flats s, head height k
const HEX: Record<string, [number, number]> = { M3: [5.5, 2], M4: [7, 2.8], M5: [8, 3.5], M6: [10, 4], M8: [13, 5.3], M10: [16, 6.4], M12: [18, 7.5], M16: [24, 10], M20: [30, 12.5], M24: [36, 15], M30: [46, 18.7] };
// ISO 4762: head ⌀ dk, socket s, socket depth t (head height k = d)
const SHCS: Record<string, [number, number, number]> = { M3: [5.5, 2.5, 1.3], M4: [7, 3, 2], M5: [8.5, 4, 2.5], M6: [10, 5, 3], M8: [13, 6, 4], M10: [16, 8, 5], M12: [18, 10, 6], M16: [24, 14, 8], M20: [30, 17, 10], M24: [36, 19, 12], M30: [45, 22, 15.5] };
// ISO 10642: head ⌀ dk (theoretical), k, socket s
const CSK: Record<string, [number, number, number]> = { M3: [6.72, 1.86, 2], M4: [8.96, 2.48, 2.5], M5: [11.2, 3.1, 3], M6: [13.44, 3.72, 4], M8: [17.92, 4.96, 5], M10: [22.4, 6.2, 6], M12: [26.88, 7.44, 8], M16: [33.6, 8.8, 10], M20: [40.32, 10.16, 12] };
// ISO 7380-1: head ⌀ dk, k, socket s
const BUTTON: Record<string, [number, number, number]> = { M3: [5.7, 1.65, 2], M4: [7.6, 2.2, 2.5], M5: [9.5, 2.75, 3], M6: [10.5, 3.3, 4], M8: [14, 4.4, 5], M10: [17.5, 5.5, 6], M12: [21, 6.6, 8], M16: [28, 8.8, 10] };
// ISO 4026 set screw: socket s
const SET: Record<string, number> = { M3: 1.5, M4: 2, M5: 2.5, M6: 3, M8: 4, M10: 5, M12: 6, M16: 8, M20: 10 };
// nut heights: ISO 4032 m, ISO 4035 thin m, ISO 7040 h (with nylon insert)
const NUT_M: Record<string, number> = { M3: 2.4, M4: 3.2, M5: 4.7, M6: 5.2, M8: 6.8, M10: 8.4, M12: 10.8, M16: 14.8, M20: 18, M24: 21.5, M30: 25.6 };
const THIN_M: Record<string, number> = { M3: 1.8, M4: 2.2, M5: 2.7, M6: 3.2, M8: 4, M10: 5, M12: 6, M16: 8, M20: 10, M24: 12, M30: 15 };
const LOCK_H: Record<string, number> = { M3: 4, M4: 5, M5: 5, M6: 6, M8: 8, M10: 10, M12: 12, M16: 16, M20: 20, M24: 24 };
// DIN 1587 cap nut: s, h total
const CAP: Record<string, [number, number]> = { M4: [7, 8], M5: [8, 9], M6: [10, 11], M8: [13, 15], M10: [17, 18], M12: [19, 22], M16: [24, 28], M20: [30, 34] };
// DIN 6923 flange nut: s, m, flange ⌀ dc
const FLANGE_NUT: Record<string, [number, number, number]> = { M5: [8, 5, 11.8], M6: [10, 6, 14.2], M8: [13, 8, 17.9], M10: [15, 10, 21.8], M12: [18, 12, 26], M16: [24, 16, 34.5], M20: [30, 20, 42.8] };
// washers d1, d2, h: ISO 7089, ISO 7093-1 (large), ISO 7092 (small), DIN 127 B spring lock washer
const W7089: Record<string, [number, number, number]> = { M3: [3.2, 7, 0.5], M4: [4.3, 9, 0.8], M5: [5.3, 10, 1], M6: [6.4, 12, 1.6], M8: [8.4, 16, 1.6], M10: [10.5, 20, 2], M12: [13, 24, 2.5], M16: [17, 30, 3], M20: [21, 37, 3], M24: [25, 44, 4], M30: [31, 56, 4] };
const W7093: Record<string, [number, number, number]> = { M3: [3.2, 9, 0.8], M4: [4.3, 12, 1], M5: [5.3, 15, 1.2], M6: [6.4, 18, 1.6], M8: [8.4, 24, 2], M10: [10.5, 30, 2.5], M12: [13, 37, 3], M16: [17, 50, 3], M20: [22, 60, 4] };
const W7092: Record<string, [number, number, number]> = { M3: [3.2, 6, 0.5], M4: [4.3, 8, 0.5], M5: [5.3, 9, 1], M6: [6.4, 11, 1.6], M8: [8.4, 15, 1.6], M10: [10.5, 18, 1.6], M12: [13, 20, 2], M16: [17, 28, 2.5], M20: [21, 34, 3] };
const W127: Record<string, [number, number, number]> = { M3: [3.1, 6.2, 0.8], M4: [4.1, 7.6, 0.9], M5: [5.1, 9.2, 1.2], M6: [6.1, 11.8, 1.6], M8: [8.2, 14.8, 2], M10: [10.2, 18.1, 2.2], M12: [12.2, 21.1, 2.5], M16: [16.2, 27.4, 3.5], M20: [20.2, 33.6, 4] };

function hexSocket(b: PartBuilder, sk: number, top: number, depth: number) {
  b.prism(hexagon(sk), depth + 0.5, top - depth, { cut: true, label: 'Innensechskant' });
}

function washer(b: PartBuilder, d1: number, d2: number, h: number) {
  b.revolve([[d1 / 2, 0], [d2 / 2, 0], [d2 / 2, h], [d1 / 2, h]]);
}

function hexNut(b: PartBuilder, d: number, s: number, m: number) {
  b.prism(hexagon(s), m, 0);
  b.cylinder(d / 2, m + 1, -0.5, { cut: true, label: 'Gewinde' });
}

export const FASTENERS: TbItem[] = [
  {
    id: 'iso4017', cat: 'screws', std: 'ISO 4017', de: 'Sechskantschraube, Gewinde bis Kopf', en: 'Hex bolt, fully threaded', sizes: sizesOf(HEX), def: 'M8', material: 'steel',
    params: [lengthParam((d) => 2 * d, (d) => 10 * d, (d) => 3 * d)], tags: 'DIN 933 Sechskant hex bolt screw Schraube',
    dims: (s, p) => [['d', dOf(s)], ['s', pick(HEX, s)[0]], ['k', pick(HEX, s)[1]], ['l', p.l]],
    build: (b, s, p) => {
      const [sw, k] = pick(HEX, s);
      shank(b, dOf(s), p.l, 'Schaft');
      b.thread(s, 0, p.l);
      b.prism(hexagon(sw), k, p.l, { label: 'Kopf' });
    },
  },
  {
    id: 'iso4014', cat: 'screws', std: 'ISO 4014', de: 'Sechskantschraube mit Schaft', en: 'Hex bolt, partly threaded', sizes: sizesOf(HEX).filter((s) => dOf(s) >= 5), def: 'M10', material: 'steel',
    params: [lengthParam((d) => 5 * d, (d) => 15 * d, (d) => 6 * d)], tags: 'DIN 931 Sechskant hex bolt Schaftschraube',
    dims: (s, p) => [['d', dOf(s)], ['s', pick(HEX, s)[0]], ['k', pick(HEX, s)[1]], ['l', p.l], ['thread', `b = ${p.l <= 125 ? 2 * dOf(s) + 6 : 2 * dOf(s) + 12} mm`]],
    build: (b, s, p) => {
      const [sw, k] = pick(HEX, s);
      shank(b, dOf(s), p.l, 'Schaft');
      b.thread(s, 0, Math.min(p.l, p.l <= 125 ? 2 * dOf(s) + 6 : 2 * dOf(s) + 12));
      b.prism(hexagon(sw), k, p.l, { label: 'Kopf' });
    },
  },
  {
    id: 'iso4762', cat: 'screws', std: 'ISO 4762', de: 'Zylinderschraube mit Innensechskant', en: 'Socket head cap screw', sizes: sizesOf(SHCS), def: 'M8', material: 'black',
    params: [lengthParam((d) => 2 * d, (d) => 10 * d, (d) => 3 * d)], tags: 'DIN 912 Inbus Zylinderkopf socket cap screw',
    dims: (s, p) => [['d', dOf(s)], ['dk', pick(SHCS, s)[0]], ['k', dOf(s)], ['sk', pick(SHCS, s)[1]], ['l', p.l]],
    build: (b, s, p) => {
      const d = dOf(s);
      const [dk, sk, t] = pick(SHCS, s);
      shank(b, d, p.l, 'Schaft');
      b.thread(s, 0, Math.min(p.l, 2 * d + 12));
      const c = d * 0.08;
      b.revolve([[0, p.l], [dk / 2, p.l], [dk / 2, p.l + d - c], [dk / 2 - c, p.l + d], [0, p.l + d]], { label: 'Kopf' });
      hexSocket(b, sk, p.l + d, t);
    },
  },
  {
    id: 'iso10642', cat: 'screws', std: 'ISO 10642', de: 'Senkschraube mit Innensechskant', en: 'Countersunk socket screw', sizes: sizesOf(CSK), def: 'M6', material: 'black',
    params: [lengthParam((d) => 2 * d, (d) => 10 * d, (d) => 3 * d)], tags: 'DIN 7991 Senkkopf countersunk flat head',
    dims: (s, p) => [['d', dOf(s)], ['dk', pick(CSK, s)[0]], ['k', pick(CSK, s)[1]], ['sk', pick(CSK, s)[2]], ['l', p.l]],
    suffix: (_s, p) => ` × ${p.l}`,
    build: (b, s, p) => {
      const d = dOf(s);
      const [dk, k, sk] = pick(CSK, s);
      // total length includes the 90° head
      b.revolve([[0, 0], [d / 2 - 0.3, 0], [d / 2, 0.3], [d / 2, p.l - k], [dk / 2, p.l], [0, p.l]]);
      b.thread(s, 0, p.l - k);
      hexSocket(b, sk, p.l, Math.min(k * 0.9, sk * 0.9));
    },
  },
  {
    id: 'iso7380', cat: 'screws', std: 'ISO 7380-1', de: 'Linsenkopfschraube mit Innensechskant', en: 'Button head socket screw', sizes: sizesOf(BUTTON), def: 'M6', material: 'black',
    params: [lengthParam((d) => 1.5 * d, (d) => 8 * d, (d) => 2.5 * d)], tags: 'Flachkopf button head Linse',
    dims: (s, p) => [['d', dOf(s)], ['dk', pick(BUTTON, s)[0]], ['k', pick(BUTTON, s)[1]], ['sk', pick(BUTTON, s)[2]], ['l', p.l]],
    build: (b, s, p) => {
      const d = dOf(s);
      const [dk, k, sk] = pick(BUTTON, s);
      shank(b, d, p.l, 'Schaft');
      b.thread(s, 0, p.l);
      // dome: quarter ellipse through (dk/2, l + 0.25 k) and (0, l + k)
      const pts: [number, number][] = [[0, p.l], [dk / 2, p.l], [dk / 2, p.l + 0.25 * k]];
      for (let i = 1; i <= 6; i++) {
        const a = (Math.PI / 2) * (i / 6);
        pts.push([(dk / 2) * Math.cos(a), p.l + 0.25 * k + 0.75 * k * Math.sin(a)]);
      }
      b.revolve(pts, { label: 'Kopf' });
      hexSocket(b, sk, p.l + k, k * 0.6);
    },
  },
  {
    id: 'iso4026', cat: 'screws', std: 'ISO 4026', de: 'Gewindestift mit Kegelstumpf', en: 'Set screw, flat point', sizes: sizesOf(SET), def: 'M6', material: 'black',
    params: [lengthParam((d) => d, (d) => 6 * d, (d) => 1.5 * d)], tags: 'DIN 913 Madenschraube grub screw Gewindestift',
    dims: (s, p) => [['d', dOf(s)], ['sk', pick(SET, s)], ['l', p.l]],
    build: (b, s, p) => {
      const d = dOf(s);
      const c = d * 0.15;
      b.revolve([[0, 0], [d / 2 - c, 0], [d / 2, c], [d / 2, p.l - c], [d / 2 - c, p.l], [0, p.l]]);
      b.thread(s, 0, p.l);
      hexSocket(b, pick(SET, s), p.l, Math.min(p.l * 0.6, d));
    },
  },
  {
    id: 'din938', cat: 'screws', std: 'DIN 938', de: 'Stiftschraube (Einschraubende 1·d)', en: 'Stud bolt (screw-in end 1·d)', sizes: ['M6', 'M8', 'M10', 'M12', 'M16', 'M20'], def: 'M10', material: 'steel',
    params: [lengthParam((d) => 3 * d, (d) => 12 * d, (d) => 4 * d)], tags: 'Stehbolzen stud',
    dims: (s, p) => [['d', dOf(s)], ['l', p.l], ['thread', `e = ${dOf(s)} mm`]],
    build: (b, s, p) => {
      const d = dOf(s);
      const c = d * 0.1;
      // l is the length above the screw-in end
      const L = p.l + d;
      b.revolve([[0, 0], [d / 2 - c, 0], [d / 2, c], [d / 2, L - c], [d / 2 - c, L], [0, L]]);
      // screw-in end from below, nut end from the top
      b.thread(s, 0, d);
      b.thread(s, L, Math.min(p.l * 0.7, 2 * d + 6), -1);
    },
  },
  {
    id: 'iso4032', cat: 'nuts', std: 'ISO 4032', de: 'Sechskantmutter', en: 'Hex nut', sizes: sizesOf(NUT_M), def: 'M8', material: 'steel', tags: 'DIN 934 Mutter nut',
    dims: (s) => [['d', dOf(s)], ['s', pick(HEX, s)[0]], ['m', pick(NUT_M, s)]],
    build: (b, s) => hexNut(b, dOf(s), pick(HEX, s)[0], pick(NUT_M, s)),
  },
  {
    id: 'iso4035', cat: 'nuts', std: 'ISO 4035', de: 'Sechskantmutter, niedrig', en: 'Hex thin nut', sizes: sizesOf(THIN_M), def: 'M8', material: 'steel', tags: 'DIN 439 Kontermutter jam nut flach',
    dims: (s) => [['d', dOf(s)], ['s', pick(HEX, s)[0]], ['m', pick(THIN_M, s)]],
    build: (b, s) => hexNut(b, dOf(s), pick(HEX, s)[0], pick(THIN_M, s)),
  },
  {
    id: 'iso7040', cat: 'nuts', std: 'ISO 7040', de: 'Sicherungsmutter mit Klemmteil', en: 'Prevailing torque nut (nylon insert)', sizes: sizesOf(LOCK_H), def: 'M8', material: 'steel', tags: 'DIN 985 DIN 982 Stoppmutter Nyloc lock nut',
    dims: (s) => [['d', dOf(s)], ['s', pick(HEX, s)[0]], ['m', pick(LOCK_H, s)]],
    build: (b, s) => {
      const d = dOf(s);
      const sw = pick(HEX, s)[0];
      const h = pick(LOCK_H, s);
      const m = h * 0.72;
      b.prism(hexagon(sw), m, 0);
      b.revolve([[0, m - 0.01], [sw * 0.46, m - 0.01], [sw * 0.46, h - 0.6], [sw * 0.4, h], [0, h]], { label: 'Klemmteil', material: 'black' });
      b.cylinder(d / 2, h + 1, -0.5, { cut: true, label: 'Gewinde' });
    },
  },
  {
    id: 'din1587', cat: 'nuts', std: 'DIN 1587', de: 'Hutmutter, hohe Form', en: 'Domed cap nut', sizes: sizesOf(CAP), def: 'M8', material: 'steel', tags: 'Hutmutter acorn cap nut',
    dims: (s) => [['d', dOf(s)], ['s', pick(CAP, s)[0]], ['m', pick(CAP, s)[1]]],
    build: (b, s) => {
      const d = dOf(s);
      const [sw, h] = pick(CAP, s);
      const m = h - sw * 0.45;
      b.prism(hexagon(sw), m, 0);
      const r = sw * 0.45;
      const pts: [number, number][] = [[0, m - 0.01], [r, m - 0.01]];
      for (let i = 1; i <= 6; i++) {
        const a = (Math.PI / 2) * (i / 6);
        pts.push([r * Math.cos(a), m + (h - m) * Math.sin(a)]);
      }
      b.revolve(pts, { label: 'Kappe' });
      b.cylinder(d / 2, m * 0.9 + 0.5, -0.5, { cut: true, label: 'Gewinde' });
    },
  },
  {
    id: 'din6923', cat: 'nuts', std: 'DIN 6923', de: 'Sechskantmutter mit Flansch', en: 'Hex flange nut', sizes: sizesOf(FLANGE_NUT), def: 'M8', material: 'steel', tags: 'ISO 4161 Flanschmutter flange nut',
    dims: (s) => [['d', dOf(s)], ['s', pick(FLANGE_NUT, s)[0]], ['m', pick(FLANGE_NUT, s)[1]], ['D', pick(FLANGE_NUT, s)[2]]],
    build: (b, s) => {
      const d = dOf(s);
      const [sw, m, dc] = pick(FLANGE_NUT, s);
      const c = m * 0.22;
      b.revolve([[0, 0], [dc / 2, 0], [dc / 2, c * 0.4], [sw * 0.45, c], [0, c]], { label: 'Flansch' });
      b.prism(hexagon(sw), m - c * 0.5, c * 0.5);
      b.cylinder(d / 2, m + 1, -0.5, { cut: true, label: 'Gewinde' });
    },
  },
  {
    id: 'din981', cat: 'nuts', std: 'DIN 981', de: 'Nutmutter (KM) für Wälzlager', en: 'Slotted lock nut (KM) for bearings', sizes: ['KM0', 'KM1', 'KM2', 'KM3', 'KM4', 'KM5', 'KM6', 'KM7', 'KM8', 'KM10'], def: 'KM4', material: 'steel', tags: 'Wellenmutter lock nut KM Lagermutter',
    dims: (s) => {
      const [d, D, B] = KM[s];
      return [['thread', `M${d}×${d <= 12 ? (d === 10 ? 0.75 : 1) : 1.5}`], ['D', D], ['B', B]];
    },
    note: { de: 'Nuten vereinfacht (4 Stück).', en: 'Slots simplified (4 off).' },
    build: (b, s) => {
      const [d, D, B] = KM[s];
      b.revolve([[d / 2, 0], [D / 2, 0], [D / 2, B], [d / 2, B]]);
      const w = D > 40 ? 6 : D > 25 ? 5 : 4;
      const t = D > 40 ? 2.5 : 2;
      for (let i = 0; i < 4; i++) {
        const a = (Math.PI / 2) * i;
        const c = Math.cos(a);
        const sn = Math.sin(a);
        const r0 = D / 2 - t;
        const r1 = D / 2 + 1;
        const pts: [number, number][] = [
          [r0 * c - (w / 2) * sn, r0 * sn + (w / 2) * c],
          [r1 * c - (w / 2) * sn, r1 * sn + (w / 2) * c],
          [r1 * c + (w / 2) * sn, r1 * sn - (w / 2) * c],
          [r0 * c + (w / 2) * sn, r0 * sn - (w / 2) * c],
        ];
        b.prism(pts.reverse(), B + 1, -0.5, { cut: true, label: 'Nut' });
      }
    },
  },
  {
    id: 'iso7089', cat: 'washers', std: 'ISO 7089', de: 'Scheibe, normale Reihe', en: 'Plain washer, normal series', sizes: sizesOf(W7089), def: 'M8', material: 'steel', tags: 'DIN 125 U-Scheibe washer Unterlegscheibe',
    dims: (s) => [['d1', pick(W7089, s)[0]], ['d2', pick(W7089, s)[1]], ['h', pick(W7089, s)[2]]],
    build: (b, s) => washer(b, ...pick(W7089, s)),
  },
  {
    id: 'iso7093', cat: 'washers', std: 'ISO 7093-1', de: 'Scheibe, große Reihe', en: 'Plain washer, large series', sizes: sizesOf(W7093), def: 'M8', material: 'steel', tags: 'DIN 9021 Karosseriescheibe large washer',
    dims: (s) => [['d1', pick(W7093, s)[0]], ['d2', pick(W7093, s)[1]], ['h', pick(W7093, s)[2]]],
    build: (b, s) => washer(b, ...pick(W7093, s)),
  },
  {
    id: 'iso7092', cat: 'washers', std: 'ISO 7092', de: 'Scheibe, kleine Reihe', en: 'Plain washer, small series', sizes: sizesOf(W7092), def: 'M8', material: 'steel', tags: 'DIN 433 kleine Scheibe für Zylinderschrauben',
    dims: (s) => [['d1', pick(W7092, s)[0]], ['d2', pick(W7092, s)[1]], ['h', pick(W7092, s)[2]]],
    build: (b, s) => washer(b, ...pick(W7092, s)),
  },
  {
    id: 'din127', cat: 'washers', std: 'DIN 127 B', de: 'Federring (zurückgezogen, Bestand)', en: 'Spring lock washer (withdrawn)', sizes: sizesOf(W127), def: 'M8', material: 'black', tags: 'Federring spring washer Sprengring',
    note: { de: 'DIN 127 ist zurückgezogen und sichert nicht wirksam; für neue Konstruktionen Klemmteil-Mutter oder Keilsicherung verwenden.', en: 'DIN 127 is withdrawn and does not lock effectively; use prevailing torque nuts or wedge lock washers in new designs.' },
    dims: (s) => [['d1', pick(W127, s)[0]], ['d2', pick(W127, s)[1]], ['h', pick(W127, s)[2]]],
    build: (b, s) => {
      const [d1, d2, h] = pick(W127, s);
      washer(b, d1, d2, h);
      const w = h * 0.8;
      b.prism([[d1 / 2 - 1, -w / 2], [d2 / 2 + 1, -w / 2], [d2 / 2 + 1, w / 2], [d1 / 2 - 1, w / 2]], h + 1, -0.5, { cut: true, label: 'Schlitz' });
    },
  },
  {
    id: 'din6340', cat: 'washers', std: 'DIN 6340', de: 'Scheibe für Spannzeuge (vergütet)', en: 'Washer for clamping devices', sizes: ['M6', 'M8', 'M10', 'M12', 'M16', 'M20', 'M24'], def: 'M12', material: 'black', tags: 'Spannscheibe clamping washer Vorrichtung',
    dims: (s) => [['d1', W6340[s][0]], ['d2', W6340[s][1]], ['h', W6340[s][2]]],
    build: (b, s) => washer(b, ...W6340[s]),
  },
];

// DIN 981: thread d, outer D, width B
const KM: Record<string, [number, number, number]> = { KM0: [10, 18, 4], KM1: [12, 22, 4], KM2: [15, 25, 5], KM3: [17, 28, 5], KM4: [20, 32, 6], KM5: [25, 38, 7], KM6: [30, 45, 7], KM7: [35, 52, 8], KM8: [40, 58, 9], KM10: [50, 70, 11] };
const W6340: Record<string, [number, number, number]> = { M6: [6.4, 17, 3], M8: [8.4, 23, 4], M10: [10.5, 28, 4], M12: [13, 35, 5], M16: [17, 45, 6], M20: [21, 50, 6], M24: [25, 60, 8] };

