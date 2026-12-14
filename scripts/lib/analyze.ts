import { landscapeL1, ripsH1, type LoopPair } from './tda.ts';
import { METHOD, SECTORS } from './config.ts';
import { mean, percentileRank, principalAxes, std, type RawSector } from './series.ts';
import type { MarketRow } from './coingecko.ts';
import {
  stateOf,
  type Coin,
  type DayReading,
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
function alertDays(scores: (number | null)[]): number[] {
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

function judge(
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
  const shapeJudge = judge(shapeAlerts, crashes, firstScored, T);
  const volJudge = judge(volAlerts, crashes, firstScored, T);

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
    volatility: strip(volJudge),
    best,
    precursors,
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

  const days: DayReading[] = retDates.map((date, k) => ({
    date,
    l1: l1[k] === null ? null : round(l1[k] as number, 8),
    score: score[k],
    volScore: volScore[k],
    index: round(index[k], 5),
    loops: loops[k],
  }));

  const coins: Coin[] = raw.coins.map((c) => {
    const row = byId.get(c.id);
    return {
      id: c.id,
      symbol: c.symbol.toUpperCase(),
      name: c.name,
      image: row?.image ?? c.image,
      price: row?.current_price ?? c.closes[lastClose] ?? null,
      change24h: row?.price_change_percentage_24h ?? null,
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
    },
  };
}
