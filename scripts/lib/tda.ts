// Persistent homology in dimension 1 for a Vietoris-Rips filtration.
// Pure TypeScript, no dependencies. Built for small point clouds
// (a 40-day window of daily returns), where the full complex up to
// triangles is small enough to reduce exactly.

export interface LoopPair {
  /** Scale at which the loop appears. */
  birth: number;
  /** Scale at which the loop is filled in. */
  death: number;
  /** Representative cycle: edges as pairs of point indices. */
  cycle: [number, number][];
}

function dist(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    s += d * d;
  }
  return Math.sqrt(s);
}

/**
 * Computes the H1 persistence pairs of the Vietoris-Rips filtration
 * of `points` (Euclidean metric), with representative cycles.
 * Pairs are returned sorted by persistence, largest first.
 */
export function ripsH1(points: number[][]): LoopPair[] {
  const n = points.length;
  if (n < 4) return [];

  // 1. Edges, sorted by length (ties broken by index for a stable order).
  const edgeA: number[] = [];
  const edgeB: number[] = [];
  const edgeLen: number[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      edgeA.push(i);
      edgeB.push(j);
      edgeLen.push(dist(points[i], points[j]));
    }
  }
  const m = edgeLen.length;
  const order = Array.from({ length: m }, (_, k) => k);
  order.sort((x, y) => edgeLen[x] - edgeLen[y] || x - y);
  // rank[i*n+j] = position of edge (i,j) in the filtration
  const rank = new Int32Array(n * n);
  const sortedLen = new Float64Array(m);
  const sortedA = new Int32Array(m);
  const sortedB = new Int32Array(m);
  for (let r = 0; r < m; r++) {
    const k = order[r];
    rank[edgeA[k] * n + edgeB[k]] = r;
    rank[edgeB[k] * n + edgeA[k]] = r;
    sortedLen[r] = edgeLen[k];
    sortedA[r] = edgeA[k];
    sortedB[r] = edgeB[k];
  }

  // 2. Triangles with their filtration value (the longest edge) and
  //    boundary (three edge ranks, sorted descending so [0] is the pivot).
  const triCount = (n * (n - 1) * (n - 2)) / 6;
  const triVal = new Float64Array(triCount);
  const triE = new Int32Array(triCount * 3);
  let t = 0;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const eij = rank[i * n + j];
      for (let k = j + 1; k < n; k++) {
        const eik = rank[i * n + k];
        const ejk = rank[j * n + k];
        const e = [eij, eik, ejk].sort((p, q) => q - p);
        triE[t * 3] = e[0];
        triE[t * 3 + 1] = e[1];
        triE[t * 3 + 2] = e[2];
        triVal[t] = sortedLen[e[0]];
        t++;
      }
    }
  }
  const triOrder = Array.from({ length: triCount }, (_, k) => k);
  // Filtration order: by value, then by the boundary's edges (lexicographic,
  // descending), which keeps faces before cofaces and the order deterministic.
  triOrder.sort((x, y) => {
    if (triVal[x] !== triVal[y]) return triVal[x] - triVal[y];
    for (let c = 0; c < 3; c++) {
      const d = triE[x * 3 + c] - triE[y * 3 + c];
      if (d !== 0) return d;
    }
    return 0;
  });

  // 3. Standard column reduction over Z/2. Columns are kept as arrays of
  //    edge ranks sorted descending; the pivot is the first entry.
  const pivotOwner = new Map<number, number[]>();
  const pairs: LoopPair[] = [];

  const xor = (a: number[], b: number[]): number[] => {
    const out: number[] = [];
    let i = 0;
    let j = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) {
        i++;
        j++;
      } else if (a[i] > b[j]) {
        out.push(a[i++]);
      } else {
        out.push(b[j++]);
      }
    }
    while (i < a.length) out.push(a[i++]);
    while (j < b.length) out.push(b[j++]);
    return out;
  };

  for (const tri of triOrder) {
    let col = [triE[tri * 3], triE[tri * 3 + 1], triE[tri * 3 + 2]];
    while (col.length > 0) {
      const owner = pivotOwner.get(col[0]);
      if (!owner) break;
      col = xor(col, owner);
    }
    if (col.length === 0) continue;
    const pivot = col[0];
    pivotOwner.set(pivot, col);
    const birth = sortedLen[pivot];
    const death = triVal[tri];
    if (death > birth) {
      pairs.push({
        birth,
        death,
        cycle: col.map((r) => [sortedA[r], sortedB[r]] as [number, number]),
      });
    }
  }

  pairs.sort((a, b) => b.death - b.birth - (a.death - a.birth));
  return pairs;
}

/**
 * L1 norm of the persistence landscape, summed over all levels.
 * Every pair contributes a tent of height (d-b)/2, whose area is (d-b)^2/4,
 * and the landscape levels together cover exactly the sum of the tents.
 */
export function landscapeL1(pairs: LoopPair[]): number {
  let s = 0;
  for (const p of pairs) {
    const h = p.death - p.birth;
    s += (h * h) / 4;
  }
  return s;
}
