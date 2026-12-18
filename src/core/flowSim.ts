/**
 * Material flow of a production line (discrete event simulation in small time steps): products come
 * from a source, pass stations with cycle times, parallel machines, batches, changeovers, breakdowns
 * (MTBF / MTTR) and scrap, wait in buffers between them and leave at the sink. Gives throughput, the
 * bottleneck, utilisation (working, waiting for parts, blocked, down, changeover), buffer levels, WIP,
 * lead time, line OEE and whether the takt from the demand is met; plus the moves of the first minutes
 * for the animation in the 3D view.
 */

export type FlowStationKind = 'source' | 'process' | 'assembly' | 'inspection' | 'transport' | 'robot' | 'pack' | 'sink';

export interface FlowStation {
  id: string;
  name: string;
  kind: FlowStationKind;
  /** part of the assembly where this station stands (products move between the parts) */
  part?: string;
  /** cycle time per piece (or per batch), s */
  cycle: number;
  /** machines working in parallel */
  machines?: number;
  /** pieces processed together (oven, press with several cavities) */
  batch?: number;
  /** changeover after every lot: minutes; lot size in pieces */
  setup?: number;
  lot?: number;
  /** mean time between failures (operating time) and mean time to repair, minutes */
  mtbf?: number;
  mttr?: number;
  /** scrap, % */
  scrap?: number;
  /** places in the buffer after this station */
  buffer?: number;
  /** time to bring a piece to the next station, s */
  transport?: number;
}

export interface FlowLine {
  name?: string;
  product: string;
  /** what a piece is: piece, coil, roll, pallet, sheet, box … (only shown) */
  unit?: string;
  /** simulated time, hours */
  hours?: number;
  /** demand in pieces for that time (gives the takt) */
  demand?: number;
  /** a new raw piece every … s at the source (default: as fast as the first station takes it) */
  arrival?: number;
  seed?: number;
  stations: FlowStation[];
}

export interface FlowStationResult {
  id: string;
  name: string;
  /** shares of the time, % */
  working: number;
  starved: number;
  blocked: number;
  down: number;
  setup: number;
  /** pieces finished (good + scrap) and scrapped */
  done: number;
  scrapped: number;
  /** buffer after the station: mean and max fill, capacity */
  bufferMean: number;
  bufferMax: number;
  bufferCap: number;
  /** capacity of the station alone, pieces per hour (cycle, machines, batch, availability, setup) */
  capacity: number;
}

export interface FlowMove {
  /** start time, s; from station index to station index; travel time, s */
  t: number;
  from: number;
  to: number;
  dur: number;
}

export interface FlowResult {
  hours: number;
  /** good pieces at the sink, per hour */
  good: number;
  perHour: number;
  stations: FlowStationResult[];
  /** station index of the bottleneck (highest working + down + setup share) */
  bottleneck: number;
  /** pieces in the line on average, and mean lead time, min (Little's law) */
  wip: number;
  leadTime: number;
  /** takt from the demand, s; actual cycle of the line, s */
  takt?: number;
  lineCycle: number;
  /** good output × ideal bottleneck cycle / time, % */
  oee: number;
  meetsDemand?: boolean;
  /** moves of the first minutes for the animation */
  moves: FlowMove[];
  /** fill of each buffer every 10 s of the first minutes (for the animation) */
  levels: number[][];
}

/** Small seeded random generator (mulberry32) so runs repeat exactly. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type MState = 'idle' | 'busy' | 'blocked' | 'down' | 'setup';
interface Machine {
  state: MState;
  left: number;
  /** pieces on the machine */
  load: number;
  /** operating time until the next failure, s */
  toFail: number;
  /** state to go back to after a repair */
  resume: MState;
  /** processing time still to do when the machine broke down, s */
  rest: number;
  lotCount: number;
}

const ANIM_SECONDS = 600;

/** Capacity of one station alone, pieces per hour. */
export function stationCapacity(s: FlowStation): number {
  if (s.kind === 'source' || s.kind === 'sink' || !(s.cycle > 0)) return Infinity;
  const m = s.machines ?? 1;
  const b = s.batch ?? 1;
  const avail = s.mtbf && s.mttr ? s.mtbf / (s.mtbf + s.mttr) : 1;
  const setupPerPiece = s.setup && s.lot ? (s.setup * 60) / s.lot : 0;
  const perPiece = s.cycle / b + setupPerPiece;
  return ((3600 / perPiece) * m * avail) * (1 - (s.scrap ?? 0) / 100);
}

export function simulateFlow(line: FlowLine): FlowResult {
  const hours = Math.min(168, Math.max(0.1, line.hours ?? 8));
  const T = hours * 3600;
  const st = line.stations.filter((s) => s.kind !== 'source' && s.kind !== 'sink');
  const rand = rng(line.seed ?? 1);
  const expo = (mean: number) => -Math.log(1 - rand() * 0.999999) * mean;
  const minCycle = Math.min(...st.map((s) => s.cycle / Math.max(1, s.batch ?? 1)).filter((v) => v > 0), line.arrival ?? Infinity, 10);
  const dt = Math.min(1, Math.max(0.02, minCycle / 20));
  const n = st.length;
  // buffers[i] = pieces waiting in front of station i (buffer after station i−1); buffers[n] = sink
  const cap = st.map((s, i) => (i === n - 1 ? Infinity : Math.max(0, Math.floor(s.buffer ?? 5))));
  // a batch station needs at least a full batch in front of it
  for (let i = 1; i < n; i++) cap[i - 1] = Math.max(cap[i - 1], Math.floor(st[i].batch ?? 1));
  const queue: number[] = new Array(n + 1).fill(0);
  // transport: pieces on the way to station i with their arrival times
  const transit: number[][] = Array.from({ length: n + 1 }, () => []);
  const machines: Machine[][] = st.map((s) =>
    Array.from({ length: Math.max(1, Math.floor(s.machines ?? 1)) }, () => ({ state: 'idle' as MState, left: 0, load: 0, toFail: s.mtbf && s.mttr ? expo(s.mtbf * 60) : Infinity, resume: 'idle' as MState, rest: 0, lotCount: 0 })),
  );
  const time = st.map(() => ({ working: 0, starved: 0, blocked: 0, down: 0, setup: 0 }));
  const done = new Array(n).fill(0);
  const scrapped = new Array(n).fill(0);
  const bufSum = new Array(n).fill(0);
  const bufMax = new Array(n).fill(0);
  let good = 0;
  let wipSum = 0;
  let sourceClock = 0;
  const moves: FlowMove[] = [];
  const levels: number[][] = [];
  let nextLevel = 0;
  // index in the full station list (with source / sink) for the animation
  const fullIndex = st.map((s) => line.stations.indexOf(s));
  const srcIndex = line.stations.findIndex((s) => s.kind === 'source');
  const sinkIndex = line.stations.findIndex((s) => s.kind === 'sink');

  // space in front of station i (its queue plus pieces on the way must fit the buffer of station i−1)
  const room = (i: number) => (i >= n ? Infinity : i === 0 ? Infinity : cap[i - 1] - queue[i] - transit[i].length);

  for (let t = 0; t < T; t += dt) {
    // raw material arrives at the source
    if (line.arrival && line.arrival > 0) {
      sourceClock += dt;
      while (sourceClock >= line.arrival) {
        sourceClock -= line.arrival;
        queue[0]++;
      }
    } else queue[0] = Math.max(queue[0], 1000);
    // pieces on the way arrive
    for (let i = 1; i <= n; i++) {
      const tr = transit[i];
      while (tr.length && tr[0] <= t) {
        tr.shift();
        if (i === n) good++;
        else queue[i]++;
      }
    }
    // stations from the end of the line to the start, so space frees up in one step
    for (let i = n - 1; i >= 0; i--) {
      const s = st[i];
      const batch = Math.max(1, Math.floor(s.batch ?? 1));
      for (const m of machines[i]) {
        const push = () => {
          // a finished load leaves the machine if there is room behind it
          while (m.load > 0) {
            if (room(i + 1) <= 0) return false;
            const dur = Math.max(0, s.transport ?? 0);
            if (dur > 0) transit[i + 1].push(t + dur);
            else if (i + 1 === n) good++;
            else queue[i + 1]++;
            if (t < ANIM_SECONDS && moves.length < 4000) moves.push({ t, from: fullIndex[i], to: i + 1 < n ? fullIndex[i + 1] : sinkIndex >= 0 ? sinkIndex : fullIndex[i], dur: Math.max(dur, 1.5) });
            done[i]++;
            m.load--;
          }
          return true;
        };
        if (m.state === 'down') {
          m.left -= dt;
          time[i].down += dt;
          if (m.left <= 0) {
            m.state = m.resume;
            m.toFail = expo((s.mtbf ?? 0) * 60);
            m.left = m.rest;
          }
          continue;
        }
        if (m.state === 'setup') {
          m.left -= dt;
          time[i].setup += dt;
          if (m.left <= 0) m.state = 'idle';
          continue;
        }
        if (m.state === 'busy') {
          m.left -= dt;
          m.toFail -= dt;
          time[i].working += dt;
          if (m.toFail <= 0) {
            m.resume = 'busy';
            m.state = 'down';
            m.rest = Math.max(0, m.left);
            m.left = Math.max(1, expo((s.mttr ?? 1) * 60));
            continue;
          }
          if (m.left > 0) continue;
          // scrap is decided once, when the work is done (not again while the piece waits for room)
          for (let k = m.load; k > 0; k--)
            if (rand() * 100 < (s.scrap ?? 0)) {
              scrapped[i]++;
              done[i]++;
              m.load--;
            }
          m.state = 'blocked';
        }
        if (m.state === 'blocked') {
          if (!push()) {
            time[i].blocked += dt;
            continue;
          }
          m.state = 'idle';
          if (s.setup && s.lot && m.lotCount >= s.lot) {
            m.lotCount = 0;
            m.state = 'setup';
            m.left = s.setup * 60;
            continue;
          }
        }
        if (m.state === 'idle') {
          const avail = queue[i];
          // a batch machine starts when the batch is full (or the source feeds without limit)
          if (avail >= batch || (i === 0 && !line.arrival)) {
            const take = Math.min(batch, avail);
            queue[i] -= take;
            m.load = take;
            m.lotCount += take;
            m.state = 'busy';
            m.left = s.cycle;
          } else time[i].starved += dt;
        }
      }
      if (i > 0) {
        bufSum[i - 1] += queue[i] * dt;
        bufMax[i - 1] = Math.max(bufMax[i - 1], queue[i]);
      }
    }
    // work in progress: everything between the first station's input and the sink
    let wip = 0;
    for (let i = 1; i < n; i++) wip += queue[i] + transit[i].length;
    for (const ms of machines) for (const m of ms) wip += m.load;
    wipSum += wip * dt;
    if (t >= nextLevel && t < ANIM_SECONDS) {
      levels.push(queue.slice(1, n));
      nextLevel += 10;
    }
  }
  void srcIndex;

  const share = (v: number) => (v / T / 1) * 100;
  const stations: FlowStationResult[] = st.map((s, i) => {
    const k = machines[i].length;
    return {
      id: s.id,
      name: s.name,
      working: share(time[i].working / k),
      starved: share(time[i].starved / k),
      blocked: share(time[i].blocked / k),
      down: share(time[i].down / k),
      setup: share(time[i].setup / k),
      done: done[i],
      scrapped: scrapped[i],
      bufferMean: i < n - 1 ? bufSum[i] / T : 0,
      bufferMax: i < n - 1 ? bufMax[i] : 0,
      bufferCap: i < n - 1 ? cap[i] : 0,
      capacity: stationCapacity(s),
    };
  });
  let bottleneck = 0;
  stations.forEach((r, i) => {
    const b = stations[bottleneck];
    if (r.working + r.down + r.setup > b.working + b.down + b.setup) bottleneck = i;
  });
  const perHour = good / hours;
  const wip = wipSum / T;
  const leadTime = perHour > 0 ? (wip / perHour) * 60 : Infinity;
  const takt = line.demand && line.demand > 0 ? T / line.demand : undefined;
  const lineCycle = good > 0 ? T / good : Infinity;
  const bn = st[bottleneck];
  const ideal = bn ? bn.cycle / Math.max(1, bn.batch ?? 1) / Math.max(1, bn.machines ?? 1) : 0;
  const oee = Math.min(100, ((good * ideal) / T) * 100);
  return {
    hours,
    good,
    perHour,
    stations,
    bottleneck,
    wip,
    leadTime,
    ...(takt !== undefined ? { takt, meetsDemand: good >= (line.demand ?? 0) } : {}),
    lineCycle,
    oee,
    moves,
    levels,
  };
}

/** Accepts a flow line from a file or the AI. */
export function sanitizeFlow(o: unknown): FlowLine | null {
  if (!o || typeof o !== 'object') return null;
  const r = o as Record<string, unknown>;
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  if (!Array.isArray(r.stations)) return null;
  const kinds: FlowStationKind[] = ['source', 'process', 'assembly', 'inspection', 'transport', 'robot', 'pack', 'sink'];
  const stations: FlowStation[] = [];
  for (const [i, x] of (r.stations as unknown[]).entries()) {
    if (!x || typeof x !== 'object') continue;
    const s = x as Record<string, unknown>;
    const kind = kinds.includes(s.kind as FlowStationKind) ? (s.kind as FlowStationKind) : 'process';
    const cycle = num(s.cycle) && (s.cycle as number) >= 0 ? (s.cycle as number) : kind === 'source' || kind === 'sink' ? 0 : NaN;
    if (!Number.isFinite(cycle)) continue;
    const out: FlowStation = { id: typeof s.id === 'string' ? s.id : `s${i + 1}`, name: typeof s.name === 'string' ? s.name.slice(0, 80) : `Station ${i + 1}`, kind, cycle };
    if (typeof s.part === 'string') out.part = s.part;
    for (const k of ['machines', 'batch', 'setup', 'lot', 'mtbf', 'mttr', 'scrap', 'buffer', 'transport'] as const)
      if (num(s[k]) && (s[k] as number) >= 0) (out as unknown as Record<string, number>)[k] = s[k] as number;
    stations.push(out);
  }
  if (!stations.some((s) => s.kind !== 'source' && s.kind !== 'sink' && s.cycle > 0)) return null;
  return {
    ...(typeof r.name === 'string' ? { name: r.name.slice(0, 80) } : {}),
    product: typeof r.product === 'string' ? r.product.slice(0, 80) : 'Produkt',
    ...(typeof r.unit === 'string' ? { unit: r.unit.slice(0, 20) } : {}),
    ...(num(r.hours) && (r.hours as number) > 0 ? { hours: Math.min(168, r.hours as number) } : {}),
    ...(num(r.demand) && (r.demand as number) > 0 ? { demand: r.demand as number } : {}),
    ...(num(r.arrival) && (r.arrival as number) > 0 ? { arrival: r.arrival as number } : {}),
    ...(num(r.seed) ? { seed: r.seed as number } : {}),
    stations: stations.slice(0, 100),
  };
}

/** Plain-text summary for the AI. */
export function flowReport(line: FlowLine, r: FlowResult): string {
  const f = (v: number, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '∞');
  const st = line.stations.filter((s) => s.kind !== 'source' && s.kind !== 'sink');
  return [
    `Material flow of ${line.product} over ${r.hours} h: ${r.good} good (${f(r.perHour, 1)}/h), line cycle ${f(r.lineCycle, 1)} s${r.takt !== undefined ? `, takt ${f(r.takt, 1)} s from demand ${line.demand} → ${r.meetsDemand ? 'demand met' : 'demand NOT met'}` : ''}. Bottleneck: ${st[r.bottleneck]?.name}. WIP ${f(r.wip, 1)}, lead time ${f(r.leadTime, 1)} min, line OEE ${f(r.oee, 0)} %.`,
    'Stations (working | waiting for parts | blocked | down | changeover %, done, scrap, buffer after: mean/max/capacity, capacity alone /h):',
    ...r.stations.map((s, i) => `- ${s.name}${i === r.bottleneck ? ' [BOTTLENECK]' : ''}: ${f(s.working, 0)} | ${f(s.starved, 0)} | ${f(s.blocked, 0)} | ${f(s.down, 0)} | ${f(s.setup, 0)} %, ${s.done} done, ${s.scrapped} scrap, buffer ${f(s.bufferMean, 1)}/${s.bufferMax}/${Number.isFinite(s.bufferCap) ? s.bufferCap : '-'}, ${f(s.capacity, 0)}/h`),
    'Read it like a production engineer: the bottleneck works most; stations before it get blocked, after it wait for parts. Improve the bottleneck first (second machine, shorter cycle, SMED changeover, higher availability), then size buffers behind unreliable stations (buffer ≈ MTTR / cycle of the next station).',
  ].join('\n');
}
