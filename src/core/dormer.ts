/**
 * Dormers (Gauben) on a pitched roof: front wall, two side walls (Gaubenwangen) and their own roof, built from the
 * dimensions a plan gives (width, position along the eave, eave height, setback, pitch). The main roof gets a
 * vertical cut below the dormer, up to the line where the dormer roof meets it (Kehle / Anschluss).
 *
 * Local frame of a roof face: a runs along the eave from the left outer wall corner (seen from outside),
 * d runs in plan from the outer wall face towards the ridge, heights are world heights.
 */
import { roofPieces, sideW, type SideProfile } from './arch';
import type { DormerFeature, RoofFeature, Vec2, WallFeature } from './model';

export interface DormerParts {
  /** plan outline of the opening in the main roof (vertical cut between y0 and y1) */
  cut: Vec2[];
  y0: number;
  y1: number;
  /** dormer roof body and the bodies cut away from it (shape of hips, verges, valley) */
  roof: SideProfile;
  roofCuts: SideProfile[];
  /** side walls and front wall */
  cheeks: [SideProfile, SideProfile];
  front: SideProfile;
  /** window opening in the front wall (plan outline, heights) */
  window?: { outline: Vec2[]; y0: number; y1: number };
  /** where the dormer roof meets the main roof: distance from the outer wall face (at the cheeks / at the ridge) */
  reach: number;
}

export type DormerError = 'dormer-roof' | 'dormer-side' | 'dormer-fit' | 'dormer-height' | 'dormer-pitch';

/** Which roof faces can carry a dormer: both slopes of a gable, the one slope of a shed roof. */
export function dormerSides(roof: RoofFeature): DormerFeature['side'][] {
  if (roof.kind === 'gable') return roof.ridge === 'x' ? ['front', 'back'] : ['left', 'right'];
  if (roof.kind === 'shed') return [roof.ridge === 'x' ? 'front' : 'left'];
  return [];
}

/** Eave length and horizontal run (outer wall face to ridge) of a roof face, for checks and defaults. */
export function roofFaceSize(roof: RoofFeature, wall: WallFeature, side: DormerFeature['side']): { length: number; run: number; top: number } | null {
  const frame = faceFrame(roof, wall, side);
  return frame && { length: frame.length, run: frame.run, top: frame.top };
}

function faceFrame(roof: RoofFeature, wall: WallFeature, side: DormerFeature['side']) {
  if (!dormerSides(roof).includes(side)) return null;
  const piece = roofPieces(roof, wall)?.[0];
  if (!piece) return null;
  const r = piece.rect;
  const frames = {
    front: { c0: { x: r.minX, y: r.maxY }, e: { x: 1, y: 0 }, n: { x: 0, y: -1 } },
    back: { c0: { x: r.maxX, y: r.minY }, e: { x: -1, y: 0 }, n: { x: 0, y: 1 } },
    left: { c0: { x: r.minX, y: r.minY }, e: { x: 0, y: 1 }, n: { x: 1, y: 0 } },
    right: { c0: { x: r.maxX, y: r.maxY }, e: { x: 0, y: -1 }, n: { x: -1, y: 0 } },
  }[side];
  const alongX = side === 'front' || side === 'back';
  const length = alongX ? r.maxX - r.minX : r.maxY - r.minY;
  const across = alongX ? r.maxY - r.minY : r.maxX - r.minX;
  const top = (wall.elevation ?? 0) + wall.height;
  return { ...frames, length, run: roof.kind === 'gable' ? across / 2 : across, top };
}

/** Planar profile swept `len` along the plan direction `sweep` (flips the profile axis when needed). */
function sideOf(origin: Vec2, u: Vec2, points: Vec2[], sweep: Vec2, len: number): SideProfile {
  const w = sideW(u);
  if (w.x * sweep.x + w.y * sweep.y > 0) return { origin, u, points, length: len };
  return { origin, u: { x: -u.x, y: -u.y }, points: points.map((p) => ({ x: -p.x, y: p.y })), length: len };
}

export function dormerParts(d: DormerFeature, roof: RoofFeature, wall: WallFeature): DormerParts | DormerError {
  if (roof.kind === 'flat' || !(roof.pitch > 0 && roof.pitch < 80)) return 'dormer-roof';
  const fr = faceFrame(roof, wall, d.side);
  if (!fr) return 'dormer-side';
  const { c0, e, n, top, run } = fr;
  const P = (a: number, dd: number): Vec2 => ({ x: c0.x + e.x * a + n.x * dd, y: c0.y + e.y * a + n.y * dd });
  const tanA = Math.tan((roof.pitch * Math.PI) / 180);
  const t = roof.thickness;
  const tv = t / Math.cos((roof.pitch * Math.PI) / 180);
  const beta = d.kind === 'flat' ? 0 : d.pitch;
  if (!(beta >= 0 && beta < 80)) return 'dormer-pitch';
  const tanB = Math.tan((beta * Math.PI) / 180);
  const tvb = t / Math.cos((beta * Math.PI) / 180);
  const W = d.width;
  const w = d.wall;
  const s = d.setback;
  const H = d.height;
  const ov = Math.max(0, d.overhang);
  const a0 = d.offset - W / 2;
  const a1 = d.offset + W / 2;
  const ac = d.offset;
  if (!(w > 0) || !(W > 2 * w + 0.1) || a0 < -1e-6 || a1 > fr.length + 1e-6 || !(s >= 0) || s >= run) return 'dormer-fit';
  // the front must stand clear of the roof surface
  if (!(H > s * tanA + tv + 0.1)) return 'dormer-height';
  const ze = top + H;
  const zU = (dd: number) => top + dd * tanA;
  const zT = (dd: number) => zU(dd) + tv;
  const zb = zU(s);
  const dStart = s > 1e-3 ? s : -roof.overhang - 0.05;
  const low = top - roof.overhang * tanA - 5;
  const sweepE = (from: number, to: number) => ({ origin: P(from, 0), len: to - from });

  let cut: Vec2[];
  let reach: number;
  let roofBody: SideProfile;
  const roofCuts: SideProfile[] = [];
  let cheekTop: Vec2[];
  let front: Vec2[];
  if (d.kind === 'shed' || d.kind === 'flat') {
    // one plane rising from the dormer eave until it runs into the main roof
    if (!(tanB < tanA - 0.05)) return 'dormer-pitch';
    const dTop = (H + tvb - tv - s * tanB) / (tanA - tanB);
    const dUnder = (H - s * tanB) / (tanA - tanB);
    if (dTop > run - 0.05) return 'dormer-height';
    reach = dTop;
    cut = [P(a0, dStart), P(a1, dStart), P(a1, dTop), P(a0, dTop)];
    const sw = sweepE(a0 - ov, a1 + ov);
    const z0 = ze - ov * tanB;
    roofBody = sideOf(sw.origin, n, [{ x: s - ov, y: z0 }, { x: dUnder, y: ze + (dUnder - s) * tanB }, { x: dUnder, y: ze + (dUnder - s) * tanB + tvb }, { x: s - ov, y: z0 + tvb }], e, sw.len);
    cheekTop = [{ x: s, y: zb }, { x: s, y: ze }, { x: dUnder, y: zU(dUnder) }];
    front = [{ x: a0 + w, y: zb }, { x: a1 - w, y: zb }, { x: a1 - w, y: ze + 1e-3 }, { x: a0 + w, y: ze + 1e-3 }];
  } else {
    // two planes across the dormer, ridge running into the main roof; filled down to the eave level inside
    const zRidge = ze + (W / 2) * tanB;
    const dEave = (H + tvb - tv) / tanA;
    const dRidge = (H + (W / 2) * tanB + tvb - tv) / tanA;
    if (dRidge > run - 0.05) return 'dormer-height';
    reach = dRidge;
    cut = [P(a0, dStart), P(a1, dStart), P(a1, dEave), P(ac, dRidge), P(a0, dEave)];
    const z0 = ze - ov * tanB;
    const far = dRidge + 0.5;
    // the cross section is swept from the front overhang towards the ridge (along n)
    const sec = [
      { x: a0 - ov, y: z0 },
      { x: a0, y: ze },
      { x: a1, y: ze },
      { x: a1 + ov, y: z0 },
      { x: a1 + ov, y: z0 + tvb },
      { x: ac, y: zRidge + tvb },
      { x: a0 - ov, y: z0 + tvb },
    ];
    roofBody = sideOf(P(0, s - ov), e, sec, n, far - (s - ov));
    const sw = sweepE(a0 - ov - 0.1, a1 + ov + 0.1);
    // everything below the main roof surface goes: the valleys (Kehlen) come out exact
    const x0 = s - ov - 1;
    const x1 = far + 1;
    roofCuts.push(sideOf(sw.origin, n, [{ x: x0, y: zT(x0) }, { x: x1, y: zT(x1) }, { x: x1, y: low }, { x: x0, y: low }], e, sw.len));
    if (d.kind === 'gable') {
      // the gable stands back by the overhang: hollow out the verge (Ortgang) in front of it
      const q = ov + 0.01;
      // it ends a little inside the front wall, so the two faces are not in one plane
      roofCuts.push(sideOf(P(0, s - ov - 0.01), e, [{ x: a0 - q, y: ze - q * tanB }, { x: ac, y: zRidge }, { x: a1 + q, y: ze - q * tanB }], n, ov + 0.015));
    } else {
      // hip (Walm): a third plane at the same pitch over the front; its soffit slopes as well
      const zh = z0 + tvb;
      const high = zRidge + tvb + 5;
      roofCuts.push(sideOf(sw.origin, n, [{ x: x0, y: zh - (s - ov - x0) * tanB }, { x: x1, y: zh + (x1 - (s - ov)) * tanB }, { x: x1, y: high }, { x: x0, y: high }], e, sw.len));
      roofCuts.push(sideOf(sw.origin, n, [{ x: x0, y: ze - (s - x0) * tanB }, { x: s, y: ze }, { x: s, y: low }, { x: x0, y: low }], e, sw.len));
    }
    cheekTop = [{ x: s, y: zb }, { x: s, y: ze }, { x: H / tanA, y: ze }];
    front =
      d.kind === 'gable'
        ? [{ x: a0 + w, y: zb }, { x: a1 - w, y: zb }, { x: a1 - w, y: ze + w * tanB }, { x: ac, y: zRidge }, { x: a0 + w, y: ze + w * tanB }]
        : [{ x: a0 + w, y: zb }, { x: a1 - w, y: zb }, { x: a1 - w, y: ze + 1e-3 }, { x: a0 + w, y: ze + 1e-3 }];
  }
  const cheeks: [SideProfile, SideProfile] = [sideOf(P(a0, 0), n, cheekTop, e, w), sideOf(P(a1 - w, 0), n, cheekTop, e, w)];
  // front wall: a vertical slab from the setback line inwards
  const frontBody = sideOf(P(0, s), e, front, n, w);
  const ridgeTop = top + run * tanA + tv + 1;
  let window: DormerParts['window'];
  const ww = Math.min(d.windowWidth, W - 2 * w - 0.1);
  if (ww > 0.1 && d.windowHeight > 0.1) {
    const wTop = ze - 0.1;
    const minBottom = s > 1e-3 ? zT(s) + 0.1 : zb + 0.05;
    const wBottom = Math.max(minBottom, wTop - d.windowHeight);
    if (wTop - wBottom > 0.1)
      window = { outline: [P(ac - ww / 2, s - 0.05), P(ac + ww / 2, s - 0.05), P(ac + ww / 2, s + w + 0.05), P(ac - ww / 2, s + w + 0.05)], y0: wBottom, y1: wTop };
  }
  return { cut, y0: low, y1: ridgeTop, roof: roofBody, roofCuts, cheeks, front: frontBody, ...(window ? { window } : {}), reach };
}

/** Sensible first dormer for a roof face: a shed dormer in the middle, 2.5 m wide (or a third of the eave). */
export function defaultDormer(roof: RoofFeature, wall: WallFeature, side?: DormerFeature['side']): Omit<DormerFeature, 'id' | 'name'> | null {
  const sd = side ?? dormerSides(roof)[0];
  const fr = sd ? faceFrame(roof, wall, sd) : null;
  if (!sd || !fr) return null;
  const tanA = Math.tan((roof.pitch * Math.PI) / 180);
  const width = Math.min(2.5, Math.max(1.2, fr.length / 3));
  const setback = Math.min(1, fr.run / 4);
  const tv = roof.thickness / Math.cos((roof.pitch * Math.PI) / 180);
  const kind: DormerFeature['kind'] = roof.pitch > 25 ? 'shed' : 'flat';
  const pitch = kind === 'shed' ? Math.max(5, Math.min(15, roof.pitch - 15)) : 0;
  // eave high enough for a 1.1 m window above the roof surface
  const height = Math.round((setback * tanA + tv + 1.45) * 20) / 20;
  return {
    type: 'dormer',
    target: roof.id,
    kind,
    side: sd,
    offset: Math.round((fr.length / 2) * 100) / 100,
    width,
    height,
    setback,
    pitch,
    overhang: 0.25,
    wall: 0.15,
    windowWidth: Math.max(0.6, width - 0.8),
    windowHeight: 1.1,
  };
}
