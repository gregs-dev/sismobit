// The token network: tokens are nodes, and two tokens are linked when their
// daily returns moved together over the window. Its geometry is summarised by
// the Forman-Ricci curvature of the edges. Pure TypeScript, shared by the agent
// and the browser.

/** Pearson correlation matrix of the columns of `rows` (rows = days, columns = tokens). */
export function correlationMatrix(rows: number[][]): number[][] {
  const n = rows[0]?.length ?? 0;
  const T = rows.length;
  const mean = Array.from({ length: n }, (_, j) => rows.reduce((s, r) => s + r[j], 0) / T);
  const sd = Array.from({ length: n }, (_, j) =>
    Math.sqrt(rows.reduce((s, r) => s + (r[j] - mean[j]) ** 2, 0)),
  );
  const c = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    c[i][i] = 1;
    for (let j = i + 1; j < n; j++) {
      let s = 0;
      for (const r of rows) s += (r[i] - mean[i]) * (r[j] - mean[j]);
      const v = sd[i] && sd[j] ? s / (sd[i] * sd[j]) : 0;
      c[i][j] = v;
      c[j][i] = v;
    }
  }
  return c;
}

/** Edges between tokens whose correlation is at least `threshold`. */
export function thresholdEdges(corr: number[][], threshold: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < corr.length; i++)
    for (let j = i + 1; j < corr.length; j++) if (corr[i][j] >= threshold) out.push([i, j]);
  return out;
}

/**
 * Forman-Ricci curvature of each edge of an unweighted graph: 4 - deg(u) - deg(v).
 * Edges in a dense, tightly coupled graph are strongly negative; edges in a
 * sparse graph are near zero or positive.
 */
export function formanRicci(n: number, edges: [number, number][]): number[] {
  const deg = new Array<number>(n).fill(0);
  for (const [a, b] of edges) {
    deg[a]++;
    deg[b]++;
  }
  return edges.map(([a, b]) => 4 - deg[a] - deg[b]);
}

/** Mean Forman-Ricci curvature, or null for a graph without edges. */
export function meanCurvature(n: number, edges: [number, number][]): number | null {
  if (!edges.length) return null;
  const f = formanRicci(n, edges);
  return f.reduce((s, x) => s + x, 0) / f.length;
}

/**
 * 2D map of the tokens by classical multidimensional scaling of the
 * correlation distance sqrt(2(1 - corr)): tokens that move together sit close.
 * If `previous` is given, the map is flipped and rotated to match it, so the
 * picture deforms smoothly from one day to the next instead of jumping.
 */
export function tokenMap(corr: number[][], previous?: [number, number][]): [number, number][] {
  const n = corr.length;
  const d2 = corr.map((row) => row.map((c) => 2 * (1 - c)));
  // Double centering: B = -1/2 J D2 J.
  const rowMean = d2.map((r) => r.reduce((s, x) => s + x, 0) / n);
  const all = rowMean.reduce((s, x) => s + x, 0) / n;
  const B = d2.map((r, i) => r.map((x, j) => -0.5 * (x - rowMean[i] - rowMean[j] + all)));

  const axes: number[][] = [];
  const lams: number[] = [];
  const work = B.map((r) => r.slice());
  for (let a = 0; a < 2; a++) {
    let v = Array.from({ length: n }, (_, i) => 1 + (i === a ? 1 : 0) + i * 0.01);
    let lam = 0;
    for (let it = 0; it < 200; it++) {
      const w = work.map((r) => r.reduce((s, x, j) => s + x * v[j], 0));
      const norm = Math.hypot(...w) || 1;
      v = w.map((x) => x / norm);
      lam = norm;
    }
    axes.push(v);
    lams.push(Math.max(0, lam));
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) work[i][j] -= lam * v[i] * v[j];
  }
  let pts = Array.from({ length: n }, (_, i) => [
    axes[0][i] * Math.sqrt(lams[0]),
    axes[1][i] * Math.sqrt(lams[1]),
  ] as [number, number]);

  if (previous && previous.length === n) {
    // Best of the four axis flips, then the best rotation (2D Procrustes).
    let best = pts;
    let bestErr = Infinity;
    for (const sx of [1, -1])
      for (const sy of [1, -1]) {
        const cand = pts.map(([x, y]) => [x * sx, y * sy] as [number, number]);
        let num = 0;
        let den = 0;
        cand.forEach(([x, y], i) => {
          const [px, py] = previous[i];
          num += x * py - y * px;
          den += x * px + y * py;
        });
        const t = Math.atan2(num, den);
        const rot = cand.map(([x, y]) => [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)] as [number, number]);
        const err = rot.reduce((s, [x, y], i) => s + (x - previous[i][0]) ** 2 + (y - previous[i][1]) ** 2, 0);
        if (err < bestErr) {
          bestErr = err;
          best = rot;
        }
      }
    pts = best;
  }
  return pts;
}
