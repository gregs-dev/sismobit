// Comparing two days of the replay: which loops and links appeared or broke.
import type { Loop, SectorOutput } from './types.ts';

/** Everything stored for one point of the replay (a past day or the live reading). */
export function snapshot(sector: SectorOutput, i: number) {
  const live = i >= sector.points.length - 1;
  const d = live ? null : sector.days[i];
  return {
    date: live ? sector.live.at : (d?.date ?? ''),
    loops: (live ? sector.live.loops : d?.loops) ?? [],
    l1: live ? sector.live.l1 : (d?.l1 ?? null),
    score: live ? sector.live.score : (d?.score ?? null),
    links: (live ? sector.live.links : d?.links) ?? [],
    curvature: live ? sector.live.curvature : (d?.curvature ?? null),
    netScore: live ? sector.live.netScore : (d?.netScore ?? null),
  };
}

const key = ([a, b]: [number, number]) => (a < b ? `${a}-${b}` : `${b}-${a}`);

/** Links present at B and not at A, and the reverse. */
export function linkDiff(a: [number, number][], b: [number, number][]) {
  const A = new Set(a.map(key));
  const B = new Set(b.map(key));
  return {
    gained: b.filter((l) => !A.has(key(l))),
    lost: a.filter((l) => !B.has(key(l))),
    kept: b.filter((l) => A.has(key(l))).length,
  };
}

export const daysOf = (l: Loop) => new Set(l.edges.flat());

/** Share of days two loops have in common: |A and B| / |A or B|, 0 to 1. */
export function jaccard(a: Set<number>, b: Set<number>): number {
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  const union = a.size + b.size - inter;
  return union ? inter / union : 0;
}

/** Two loops count as the same loop when they share at least half of their days. */
export const SAME_LOOP = 0.5;

export interface LoopMatch {
  /** One loop at A and one at B, and nothing else close: the same loop, still alive. */
  kept: { from: Loop; to: Loop; overlap: number }[];
  /** Loops at B close to no loop at A. */
  born: Loop[];
  /** Loops at A close to no loop at B. */
  died: Loop[];
  /** A loop close to two or more on the other side: a split or a merge, not forced into a pair. */
  ambiguous: { from: Loop[]; to: Loop[] }[];
}

/**
 * Matches the strongest loops of two dates by the days they run through.
 * Days are global indices, so this works across windows. Every pair that
 * shares at least half of its days is a link; each connected group of linked
 * loops is then classified as a whole. No pair is chosen over another, so the
 * result does not depend on the order of the loops or on ties.
 */
export function loopDiff(a: Loop[], b: Loop[]): LoopMatch {
  const sa = a.map(daysOf);
  const sb = b.map(daysOf);
  // Union-find over a's loops (0..a-1) and b's loops (a..a+b-1).
  const parent = Array.from({ length: a.length + b.length }, (_, i) => i);
  const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  const overlap = new Map<string, number>();
  sa.forEach((x, i) =>
    sb.forEach((y, j) => {
      const o = jaccard(x, y);
      if (o >= SAME_LOOP) {
        parent[find(i)] = find(a.length + j);
        overlap.set(`${i}-${j}`, o);
      }
    }),
  );
  const groups = new Map<number, { from: number[]; to: number[] }>();
  for (let k = 0; k < a.length + b.length; k++) {
    const g = groups.get(find(k)) ?? { from: [], to: [] };
    if (k < a.length) g.from.push(k);
    else g.to.push(k - a.length);
    groups.set(find(k), g);
  }
  const out: LoopMatch = { kept: [], born: [], died: [], ambiguous: [] };
  for (const g of groups.values()) {
    if (g.from.length === 1 && g.to.length === 1)
      out.kept.push({ from: a[g.from[0]], to: b[g.to[0]], overlap: overlap.get(`${g.from[0]}-${g.to[0]}`) ?? 0 });
    else if (!g.from.length) out.born.push(...g.to.map((j) => b[j]));
    else if (!g.to.length) out.died.push(...g.from.map((i) => a[i]));
    else out.ambiguous.push({ from: g.from.map((i) => a[i]), to: g.to.map((j) => b[j]) });
  }
  return out;
}
