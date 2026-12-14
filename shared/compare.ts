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

/**
 * Loops are matched across the two dates by the days they run through: a loop
 * at B that shares at least half of its days with a loop at A is the same loop,
 * still alive. Days are global indices, so this works across windows.
 */
export function loopDiff(a: Loop[], b: Loop[]) {
  const used = new Set<number>();
  const kept: { from: Loop; to: Loop }[] = [];
  const born: Loop[] = [];
  for (const lb of b) {
    const sb = daysOf(lb);
    let best = -1;
    let bestJ = 0;
    a.forEach((la, k) => {
      if (used.has(k)) return;
      const sa = daysOf(la);
      let inter = 0;
      for (const x of sb) if (sa.has(x)) inter++;
      const j = inter / (sa.size + sb.size - inter || 1);
      if (j > bestJ) {
        bestJ = j;
        best = k;
      }
    });
    if (best >= 0 && bestJ >= 0.5) {
      used.add(best);
      kept.push({ from: a[best], to: lb });
    } else born.push(lb);
  }
  const died = a.filter((_, k) => !used.has(k));
  return { kept, born, died };
}

