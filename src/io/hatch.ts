/**
 * Section hatching: the cut outline comes as loose SVG path pieces (lines, arcs, curves). They are
 * chained end to end into closed loops, so that one path with fill-rule evenodd can carry the hatch
 * pattern (holes in a cut face stay empty).
 */

type Seg =
  | { c: 'L'; to: [number, number] }
  | { c: 'A'; rx: number; ry: number; rot: number; large: number; sweep: number; to: [number, number] }
  | { c: 'C'; c1: [number, number]; c2: [number, number]; to: [number, number] }
  | { c: 'Q'; c1: [number, number]; to: [number, number] };

interface Piece {
  start: [number, number];
  segs: Seg[];
}

/** Parses absolute M/L/A/C/Q/Z paths (the format replicad writes). Null when it meets anything else. */
export function parsePath(d: string): Piece[] | null {
  const tokens = d.match(/[MLACQZ]|-?\d*\.?\d+(?:e-?\d+)?/gi);
  if (!tokens) return null;
  const out: Piece[] = [];
  let cur: Piece | null = null;
  let i = 0;
  const num = () => Number(tokens[i++]);
  const pt = (): [number, number] => [num(), num()];
  while (i < tokens.length) {
    const c = tokens[i++].toUpperCase();
    if (c === 'M') {
      cur = { start: pt(), segs: [] };
      out.push(cur);
    } else if (!cur) return null;
    else if (c === 'L') cur.segs.push({ c: 'L', to: pt() });
    else if (c === 'A') cur.segs.push({ c: 'A', rx: num(), ry: num(), rot: num(), large: num(), sweep: num(), to: pt() });
    else if (c === 'C') cur.segs.push({ c: 'C', c1: pt(), c2: pt(), to: pt() });
    else if (c === 'Q') cur.segs.push({ c: 'Q', c1: pt(), to: pt() });
    else if (c === 'Z') {
      const s = cur.start;
      const e = end(cur);
      if (Math.hypot(s[0] - e[0], s[1] - e[1]) > 1e-9) cur.segs.push({ c: 'L', to: [...s] });
    } else return null;
  }
  return out;
}

function end(p: Piece): [number, number] {
  return p.segs.length ? p.segs[p.segs.length - 1].to : p.start;
}

function reversed(p: Piece): Piece {
  const pts = [p.start, ...p.segs.map((s) => s.to)];
  const segs: Seg[] = [];
  for (let k = p.segs.length - 1; k >= 0; k--) {
    const s = p.segs[k];
    const to = pts[k];
    if (s.c === 'L') segs.push({ c: 'L', to });
    else if (s.c === 'A') segs.push({ ...s, sweep: s.sweep ? 0 : 1, to });
    else if (s.c === 'C') segs.push({ c: 'C', c1: s.c2, c2: s.c1, to });
    else segs.push({ c: 'Q', c1: s.c1, to });
  }
  return { start: end(p), segs };
}

const r = (n: number) => Math.round(n * 1000) / 1000;
const P = (p: [number, number]) => `${r(p[0])} ${r(p[1])}`;

function segText(s: Seg): string {
  if (s.c === 'L') return `L ${P(s.to)}`;
  if (s.c === 'A') return `A ${r(s.rx)} ${r(s.ry)} ${r(s.rot)} ${s.large} ${s.sweep} ${P(s.to)}`;
  if (s.c === 'C') return `C ${P(s.c1)} ${P(s.c2)} ${P(s.to)}`;
  return `Q ${P(s.c1)} ${P(s.to)}`;
}

/**
 * Closed loops from loose path pieces, as one path string (each loop "M … Z"). Pieces that do not close
 * into a loop are left out; duplicate pieces (HLR reports some edges twice) are dropped first.
 */
export function closedLoops(paths: string[], tol = 0.02): string {
  const pieces: Piece[] = [];
  const seen = new Set<string>();
  for (const d of paths) {
    const parsed = parsePath(d);
    if (!parsed) continue;
    for (const p of parsed) {
      if (!p.segs.length) continue;
      const fwd = `${P(p.start)}>${p.segs.map(segText).join(' ')}`;
      const rv = reversed(p);
      const back = `${P(rv.start)}>${rv.segs.map(segText).join(' ')}`;
      if (seen.has(fwd) || seen.has(back)) continue;
      seen.add(fwd);
      pieces.push(p);
    }
  }
  const near = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]) < tol;
  const used = new Array(pieces.length).fill(false);
  const loops: string[] = [];
  for (let i = 0; i < pieces.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    const start = pieces[i].start;
    const segs = [...pieces[i].segs];
    let tip = end(pieces[i]);
    let guard = 0;
    while (!near(tip, start) && guard++ < pieces.length) {
      let found = -1;
      let rev = false;
      for (let j = 0; j < pieces.length; j++) {
        if (used[j]) continue;
        if (near(pieces[j].start, tip)) {
          found = j;
          break;
        }
        if (near(end(pieces[j]), tip)) {
          found = j;
          rev = true;
          break;
        }
      }
      if (found < 0) break;
      used[found] = true;
      const next = rev ? reversed(pieces[found]) : pieces[found];
      segs.push(...next.segs);
      tip = end(next);
    }
    if (near(tip, start) && segs.length >= 2) loops.push(`M ${P(start)} ${segs.map(segText).join(' ')} Z`);
  }
  return loops.join(' ');
}

/** Hatch pattern (45°, 2.5 mm paper spacing) for <defs>; `id` per scale since the lines live in model units. */
export function hatchPattern(id: string, scale: number): string {
  const gap = 2.5 / scale;
  const w = 0.18 / scale;
  return `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${r(gap)}" height="${r(gap)}" patternTransform="rotate(45)"><path d="M 0 0 V ${r(gap)}" stroke="#000" stroke-width="${r(w)}"/></pattern>`;
}

/** Cut faces of a section view: hatched fill plus heavy outline, in model millimeters under a view transform. */
export function sectionFill(cut: string[], scale: number, patternId: string): string {
  const loops = closedLoops(cut);
  const outline = cut.map((d) => `<path d="${d}"/>`).join('');
  return (
    (loops ? `<path d="${loops}" fill="url(#${patternId})" fill-rule="evenodd" stroke="none" class="hatch"/>` : '') +
    `<g fill="none" stroke="#000" stroke-width="${r(0.7 / scale)}" stroke-linecap="round" stroke-linejoin="round" class="cut">${outline}</g>`
  );
}
