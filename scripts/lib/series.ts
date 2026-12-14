// Shared numeric helpers for the pipeline.

export interface CoinHistory {
  id: string;
  symbol: string;
  name: string;
  image: string;
  /** Daily close by UTC date (YYYY-MM-DD). */
  closes: Record<string, number>;
}

export interface RawSector {
  basketVersion?: number;
  sectorId: string;
  category: string;
  fetchedAt: string;
  plan: string;
  coins: CoinHistory[];
}

export const utcDate = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

export function todayUtc(): string {
  return utcDate(Date.now());
}

/** Keeps the last price of each full UTC day; today's partial day is dropped. */
export function toDailyCloses(prices: [number, number][]): Record<string, number> {
  const out: Record<string, number> = {};
  const today = todayUtc();
  for (const [ts, p] of prices) {
    if (!(p > 0)) continue;
    // CoinGecko stamps a daily point at 00:00 UTC with the previous day's close.
    const d = utcDate(ts - 1);
    if (d >= today) continue;
    out[d] = p;
  }
  return out;
}

export function logReturns(closes: number[]): number[] {
  const r: number[] = [];
  for (let i = 1; i < closes.length; i++) r.push(Math.log(closes[i] / closes[i - 1]));
  return r;
}

export function mean(xs: number[]): number {
  let s = 0;
  for (const x of xs) s += x;
  return xs.length ? s / xs.length : 0;
}

export function std(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  let s = 0;
  for (const x of xs) s += (x - m) * (x - m);
  return Math.sqrt(s / (xs.length - 1));
}

export function correlation(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n < 10) return 0;
  const ma = mean(a.slice(-n));
  const mb = mean(b.slice(-n));
  let sab = 0;
  let saa = 0;
  let sbb = 0;
  for (let i = 0; i < n; i++) {
    const x = a[a.length - n + i] - ma;
    const y = b[b.length - n + i] - mb;
    sab += x * y;
    saa += x * x;
    sbb += y * y;
  }
  return saa && sbb ? sab / Math.sqrt(saa * sbb) : 0;
}

/** Share of `history` values at or below `x`, from 0 to 100. */
export function percentileRank(history: number[], x: number): number {
  if (!history.length) return 0;
  let c = 0;
  for (const h of history) if (h <= x) c++;
  return (100 * c) / history.length;
}

/** Top-3 principal axes of the rows of `data` (rows = observations). */
export function principalAxes(data: number[][], k = 3): { center: number[]; axes: number[][] } {
  const d = data[0].length;
  const center = Array.from({ length: d }, (_, j) => mean(data.map((r) => r[j])));
  const cov = Array.from({ length: d }, () => new Array<number>(d).fill(0));
  for (const r of data) {
    for (let i = 0; i < d; i++) {
      const xi = r[i] - center[i];
      for (let j = i; j < d; j++) cov[i][j] += xi * (r[j] - center[j]);
    }
  }
  for (let i = 0; i < d; i++) for (let j = 0; j < i; j++) cov[i][j] = cov[j][i];

  const axes: number[][] = [];
  const work = cov.map((row) => row.slice());
  for (let a = 0; a < Math.min(k, d); a++) {
    // Deterministic start so the picture is stable from run to run.
    let v = Array.from({ length: d }, (_, i) => 1 / Math.sqrt(d) + (i === a ? 0.5 : 0));
    let lambda = 0;
    for (let it = 0; it < 300; it++) {
      const w = work.map((row) => row.reduce((s, x, j) => s + x * v[j], 0));
      const norm = Math.sqrt(w.reduce((s, x) => s + x * x, 0)) || 1;
      v = w.map((x) => x / norm);
      lambda = norm;
    }
    // Fix the sign so the largest component is positive.
    const big = v.reduce((bi, x, i) => (Math.abs(x) > Math.abs(v[bi]) ? i : bi), 0);
    if (v[big] < 0) v = v.map((x) => -x);
    axes.push(v);
    for (let i = 0; i < d; i++) for (let j = 0; j < d; j++) work[i][j] -= lambda * v[i] * v[j];
  }
  return { center, axes };
}

/**
 * Lag-1 autocorrelation of a return series. Strongly negative values mean the
 * price jumps and snaps back the next day: thin or broken pricing, not a market.
 */
export function lag1Autocorrelation(xs: number[]): number {
  if (xs.length < 3) return 0;
  const m = mean(xs);
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i++) {
    const d = xs[i] - m;
    den += d * d;
    if (i > 0) num += d * (xs[i - 1] - m);
  }
  return den > 0 ? num / den : 0;
}
