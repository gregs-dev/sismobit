import { landscapeL1, ripsH1, type LoopPair } from './tda.ts';
import { correlationMatrix, meanCurvature, thresholdEdges, tokenMap } from '../../shared/network.ts';
import { METHOD, SECTORS } from './config.ts';
import { mean, percentileRank, principalAxes, std, type RawSector } from './series.ts';
import type { MarketRow } from './coingecko.ts';
import {
  stateOf,
  type Coin,
  type DayReading,
  type Driver,
  type EventStudy,
  type Evaluation,
  type Loop,
  type MarkedDay,
  type Precursor,
  type SectorOutput,
  type SignalStats,
  type Vec3,
  type Warning,
} from '../../shared/types.ts';

const W = METHOD.window;

function toLoops(pairs: LoopPair[], offset: number, keep = 2): Loop[] {
  return pairs.slice(0, keep).map((p) => ({
    birth: round(p.birth),
    death: round(p.death),
    edges: p.cycle.slice(0, 80).map(([a, b]) => [a + offset, b + offset] as [number, number]),
  }));
}

const round = (x: number, d = 6) => Math.round(x * 10 ** d) / 10 ** d;

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Fires when the score crosses the alert line, then waits out the cooldown. */
export function alertDays(scores: (number | null)[]): number[] {
  const out: number[] = [];
  let lastAlert = -Infinity;
  for (let i = 0; i < scores.length; i++) {
    const s = scores[i];
    if (s === null || s < METHOD.alertPercentile) continue;
    if (i - lastAlert < METHOD.alertCooldown) continue;
    out.push(i);
    lastAlert = i;
  }
  return out;
}

export function judge(
  alerts: number[],
  crashes: MarkedDay[],
  firstScored: number,
  totalDays: number,
): SignalStats & { leads: Map<number, number> } {
  const evaluable = crashes.filter((c) => firstScored >= 0 && c.i - METHOD.horizon >= firstScored);
  const leads = new Map<number, number>();
  for (const c of evaluable) {
    const early = alerts.filter((a) => a < c.i && a >= c.i - METHOD.horizon);
    if (early.length) leads.set(c.i, c.i - early[0]);
  }
  // Alerts from the last `horizon` days have no known outcome yet, so they
  // are left out of the false-alarm count and of precision.
  const judged = alerts.filter((a) => a + METHOD.horizon < totalDays);
  const falseAlarms = judged.filter((a) => !crashes.some((c) => c.i > a && c.i <= a + METHOD.horizon)).length;
  return {
    alerts: alerts.length,
    warned: leads.size,
    falseAlarms,
    medianLead: median([...leads.values()]),
    precision: judged.length ? round((judged.length - falseAlarms) / judged.length, 4) : null,
    leads,
  };
}

/**
 * How much each token stretches the strongest loops: for every edge of the
 * representative cycles, the squared gap between the two days along each
 * token's axis, weighted by the loop's persistence.
 */
function driverShares(vecs: number[][], loops: Loop[], n: number): number[] {
  const c = new Array<number>(n).fill(0);
  loops.forEach((l, li) => {
    const w = (l.death - l.birth) * (li === 0 ? 1 : 0.5);
    for (const [a, b] of l.edges) {
      const va = vecs[a];
      const vb = vecs[b];
      if (!va || !vb) continue;
      for (let j = 0; j < n; j++) {
        const d = va[j] - vb[j];
        c[j] += w * d * d;
      }
    }
  });
  const total = c.reduce((x, y) => x + y, 0);
  return total > 0 ? c.map((x) => x / total) : c;
}

const PRE = METHOD.horizon;
const POST = 3;

function eventStudy(score: (number | null)[], crashes: MarkedDay[], firstScored: number): EventStudy | null {
  const T = score.length;
  const valid = (i: number) => firstScored >= 0 && i - PRE >= firstScored && i + POST < T;
  const events = crashes.filter((c) => valid(c.i)).map((c) => c.i);
  if (!events.length) return null;
  const offsets = Array.from({ length: PRE + POST + 1 }, (_, k) => k - PRE);
  const avgPath = (days: number[]) =>
    offsets.map((o) => {
      const vals = days.map((d) => score[d + o]).filter((v): v is number => v !== null);
      return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    });
  const preAvg = (path: (number | null)[]) => {
    const vals = path.slice(0, PRE).filter((v): v is number => v !== null);
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  };

  const mean = avgPath(events);
  const preMean = preAvg(mean);

  // Same statistic on random sets of days, to see what luck alone produces.
  const pool: number[] = [];
  for (let i = 0; i < T; i++) if (valid(i)) pool.push(i);
  let seed = 12345;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const DRAWS = 2000;
  const paths: (number | null)[][] = [];
  let atLeast = 0;
  for (let d = 0; d < DRAWS; d++) {
    const pick = events.map(() => pool[Math.floor(rnd() * pool.length)]);
    const p = avgPath(pick);
    paths.push(p);
    const pm = preAvg(p);
    if (preMean !== null && pm !== null && pm >= preMean) atLeast++;
  }
  const q = (k: number, f: number) => {
    const vals = paths.map((p) => p[k]).filter((v): v is number => v !== null).sort((a, b) => a - b);
    return vals.length ? vals[Math.min(vals.length - 1, Math.floor(f * vals.length))] : 0;
  };
  const scored = score.filter((v): v is number => v !== null);

  return {
    offsets,
    mean: mean.map((v) => (v === null ? null : round(v, 2))),
    lo: offsets.map((_, k) => round(q(k, 0.05), 2)),
    hi: offsets.map((_, k) => round(q(k, 0.95), 2)),
    crashes: events.length,
    baseline: round(scored.reduce((a, b) => a + b, 0) / Math.max(1, scored.length), 2),
    preMean: preMean === null ? null : round(preMean, 2),
    chance: preMean === null ? null : round(atLeast / DRAWS, 3),
  };
}

export function analyze(raw: RawSector, liveRows: MarketRow[] = []): SectorOutput {
  const cfg = SECTORS.find((s) => s.id === raw.sectorId);
  if (!cfg) throw new Error(`Unknown sector ${raw.sectorId}`);

  // Common calendar: days on which every basket token has a close.
  const dateSets = raw.coins.map((c) => new Set(Object.keys(c.closes)));
  const dates = [...dateSets[0]].filter((d) => dateSets.every((s) => s.has(d))).sort();
  if (dates.length < W + METHOD.minHistory + 2) {
    throw new Error(`${cfg.name}: only ${dates.length} common days, not enough history.`);
  }

  // Daily log returns: one vector per day, one coordinate per token.
  const vectors: number[][] = [];
  for (let k = 1; k < dates.length; k++) {
    vectors.push(raw.coins.map((c) => Math.log(c.closes[dates[k]] / c.closes[dates[k - 1]])));
  }
  const retDates = dates.slice(1);
  const T = vectors.length;

  // Basket level and volatility baseline.
  const basketRet = vectors.map((v) => mean(v));
  const index: number[] = [];
  let level = 1;
  for (const r of basketRet) {
    level *= Math.exp(r);
    index.push(level);
  }

  // Shape of every 40-day window.
  const l1: (number | null)[] = new Array(T).fill(null);
  const loops: Loop[][] = Array.from({ length: T }, () => []);
  for (let k = W - 1; k < T; k++) {
    const cloud = vectors.slice(k - W + 1, k + 1);
    const pairs = ripsH1(cloud);
    l1[k] = landscapeL1(pairs);
    loops[k] = toLoops(pairs, k - W + 1);
  }

  // Scores: percentile against the past only, never the future.
  const score: (number | null)[] = new Array(T).fill(null);
  const vol: (number | null)[] = new Array(T).fill(null);
  const volScore: (number | null)[] = new Array(T).fill(null);
  const l1Hist: number[] = [];
  const volHist: number[] = [];
  let firstScored = -1;
  for (let k = 0; k < T; k++) {
    const x = l1[k];
    if (x !== null) {
      l1Hist.push(x);
      if (l1Hist.length >= METHOD.minHistory) {
        score[k] = round(percentileRank(l1Hist, x), 2);
        if (firstScored < 0) firstScored = k;
      }
    }
    if (k >= METHOD.volWindow - 1) {
      const v = std(basketRet.slice(k - METHOD.volWindow + 1, k + 1));
      vol[k] = v;
      // Start the baseline on the same day as the shape so they face the same crashes.
      if (k >= W - 1) {
        volHist.push(v);
        if (volHist.length >= METHOD.minHistory) volScore[k] = round(percentileRank(volHist, v), 2);
      }
    }
  }

  // Token network of every window: links, curvature, and a coupling score
  // ranked against its own past exactly like the shape score.
  const N0 = raw.coins.length;
  const curv: (number | null)[] = new Array(T).fill(null);
  const netScore: (number | null)[] = new Array(T).fill(null);
  const links: [number, number][][] = Array.from({ length: T }, () => []);
  const maps: [number, number][][] = Array.from({ length: T }, () => []);
  const couplingHist: number[] = [];
  let prevMap: [number, number][] | undefined;
  for (let k = W - 1; k < T; k++) {
    const corr = correlationMatrix(vectors.slice(k - W + 1, k + 1));
    links[k] = thresholdEdges(corr, METHOD.linkCorrelation);
    const c = meanCurvature(N0, links[k]);
    curv[k] = c === null ? null : round(c, 4);
    maps[k] = tokenMap(corr, prevMap).map(([x, y]) => [round(x, 3), round(y, 3)] as [number, number]);
    prevMap = maps[k];
    // No links at all means a fully decoupled market: coupling 0.
    const coupling = c === null ? 0 : -c;
    couplingHist.push(coupling);
    if (couplingHist.length >= METHOD.minHistory) netScore[k] = round(percentileRank(couplingHist, coupling), 2);
  }

  // Crashes: the basket falls `crashDrop` below its recent high.
  const crashes: MarkedDay[] = [];
  let lastCrash = -Infinity;
  for (let k = 0; k < T; k++) {
    const from = Math.max(0, k - METHOD.crashLookback);
    const high = Math.max(...index.slice(from, k + 1), from === 0 ? 1 : 0);
    const dd = index[k] / high - 1;
    if (dd <= -cfg.crashDrop && k - lastCrash >= METHOD.crashCooldown) {
      // Depth: the low reached in the following horizon.
      const low = Math.min(...index.slice(k, Math.min(T, k + METHOD.horizon + 1)));
      crashes.push({ i: k, date: retDates[k], value: round(low / high - 1, 4) });
      lastCrash = k;
    }
  }

  const shapeAlerts = alertDays(score);
  const volAlerts = alertDays(volScore);
  const netAlerts = alertDays(netScore);
  const shapeJudge = judge(shapeAlerts, crashes, firstScored, T);
  const volJudge = judge(volAlerts, crashes, firstScored, T);
  const netJudge = judge(netAlerts, crashes, firstScored, T);

  let best: Warning | null = null;
  for (const c of crashes) {
    const lead = shapeJudge.leads.get(c.i);
    if (lead === undefined) continue;
    if (!best || c.value < best.drop) {
      best = { crashDate: c.date, alertDate: retDates[c.i - lead], leadDays: lead, drop: c.value };
    }
  }

  const precursors: Precursor[] = crashes
    .filter((c) => firstScored >= 0 && c.i - METHOD.horizon >= firstScored)
    .map((c) => {
      let peak: number | null = null;
      let peakDay = -1;
      for (let k = c.i - METHOD.horizon; k < c.i; k++) {
        const v = score[k];
        if (v !== null && (peak === null || v > peak)) {
          peak = v;
          peakDay = k;
        }
      }
      return {
        crashDate: c.date,
        drop: c.value,
        from: score[c.i - METHOD.horizon],
        peak,
        peakDate: peakDay >= 0 ? retDates[peakDay] : null,
      };
    });

  const strip = ({ leads: _l, ...s }: SignalStats & { leads: Map<number, number> }): SignalStats => s;
  const evaluation: Evaluation = {
    scoredFrom: firstScored >= 0 ? retDates[firstScored] : null,
    crashes: crashes.length,
    evaluable: crashes.filter((c) => firstScored >= 0 && c.i - METHOD.horizon >= firstScored).length,
    shape: strip(shapeJudge),
    network: strip(netJudge),
    volatility: strip(volJudge),
    best,
    precursors,
    eventStudy: eventStudy(score, crashes, firstScored),
    networkEventStudy: eventStudy(netScore, crashes, firstScored),
  };

  // Live reading: today's partial-day move appended as the newest point.
  const lastClose = dates[dates.length - 1];
  const byId = new Map(liveRows.map((r) => [r.id, r]));
  const liveVec = raw.coins.map((c) => {
    const p = byId.get(c.id)?.current_price;
    return p && p > 0 ? Math.log(p / c.closes[lastClose]) : 0;
  });
  const liveCloud = [...vectors.slice(T - W + 1), liveVec];
  const livePairs = ripsH1(liveCloud);
  const liveL1 = landscapeL1(livePairs);
  const liveScore = l1Hist.length >= METHOD.minHistory ? round(percentileRank(l1Hist, liveL1), 2) : null;

  // 3D picture: project every day on the three main axes of the whole history.
  const { center, axes } = principalAxes(vectors);
  const project = (v: number[]): number[] =>
    axes.map((a) => a.reduce((s, x, j) => s + x * (v[j] - center[j]), 0));
  const raw3 = [...vectors, liveVec].map(project);
  const norms = raw3.map((p) => Math.hypot(p[0], p[1], p[2] ?? 0)).sort((a, b) => a - b);
  const scale = norms[Math.floor(norms.length * 0.85)] || 1;
  const points: Vec3[] = raw3.map((p) => {
    const x = p[0] / scale;
    const y = (p[1] ?? 0) / scale;
    const z = (p[2] ?? 0) / scale;
    const r = Math.hypot(x, y, z) || 1;
    // Soft-compress outliers so a crash day stays on screen but still flies out.
    const rr = r < 1.3 ? r : 1.3 + 0.55 * Math.log1p(r - 1.3);
    const f = rr / r;
    return [round(x * f, 4), round(y * f, 4), round(z * f, 4)];
  });

  const allVec = [...vectors, liveVec];
  const N = raw.coins.length;
  const top3 = (shares: number[]): [number, number][] =>
    shares
      .map((v, i) => [i, round(v, 3)] as [number, number])
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);
  const liveShares = driverShares(allVec, toLoops(livePairs, T - W + 1), N);
  const liveDrivers: Driver[] = liveShares
    .map((share, coin) => ({ coin, share: round(share, 4) }))
    .sort((a, b) => b.share - a.share);

  const days: DayReading[] = retDates.map((date, k) => ({
    date,
    l1: l1[k] === null ? null : round(l1[k] as number, 8),
    score: score[k],
    volScore: volScore[k],
    index: round(index[k], 5),
    loops: loops[k],
    drivers: loops[k].length ? top3(driverShares(allVec, loops[k], N)) : [],
    curvature: curv[k],
    netScore: netScore[k],
    links: links[k],
    map: maps[k],
  }));

  // Live network: the last W-1 days plus today's partial move.
  const liveCorr = correlationMatrix(liveCloud);
  const liveLinks = thresholdEdges(liveCorr, METHOD.linkCorrelation);
  const liveCurv = meanCurvature(N, liveLinks);
  const liveCoupling = liveCurv === null ? 0 : -liveCurv;
  const liveNetScore = couplingHist.length >= METHOD.minHistory ? round(percentileRank(couplingHist, liveCoupling), 2) : null;
  const liveMap = tokenMap(liveCorr, prevMap).map(([x, y]) => [round(x, 3), round(y, 3)] as [number, number]);

  const coins: Coin[] = raw.coins.map((c) => {
    const row = byId.get(c.id);
    return {
      id: c.id,
      symbol: c.symbol.toUpperCase(),
      name: c.name,
      image: row?.image ?? c.image,
      price: row?.current_price ?? c.closes[lastClose] ?? null,
      change24h: row?.price_change_percentage_24h ?? null,
      marketCap: row?.market_cap ?? null,
    };
  });

  return {
    id: cfg.id,
    name: cfg.name,
    category: cfg.category,
    crashDrop: cfg.crashDrop,
    coins,
    days,
    points,
    crashes,
    alerts: shapeAlerts.map((i) => ({ i, date: retDates[i], value: score[i] ?? 0 })),
    evaluation,
    live: {
      at: new Date().toISOString(),
      score: liveScore,
      state: stateOf(liveScore),
      l1: round(liveL1, 8),
      loops: toLoops(livePairs, T - W + 1),
      point: points.length - 1,
      basketChange: round(Math.expm1(mean(liveVec)), 5),
      drivers: liveDrivers,
      curvature: liveCurv === null ? null : round(liveCurv, 4),
      netScore: liveNetScore,
      links: liveLinks,
      map: liveMap,
    },
    liquidity: null,
  };
}
