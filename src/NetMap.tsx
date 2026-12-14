import { useEffect, useRef, useState } from 'react';
import type { SectorOutput } from '../shared/types.ts';
import { fmtScore } from './lib.ts';
import { linkDiff, snapshot } from '../shared/compare.ts';

interface Props {
  sector: SectorOutput;
  /** Index into `sector.points` of the day shown (the last one is live). */
  end: number;
  /** Small version without labels and numbers. */
  compact?: boolean;
  /** Pinned day to compare with: new links glow, broken ones show dashed. */
  compareFrom?: number | null;
}

/**
 * The token network of one window: tokens that moved together are linked and
 * sit close. As the day changes the map glides to its new shape, so dragging
 * through the year shows the market's geometry deforming.
 */
export function NetMap({ sector, end, compact = false, compareFrom = null }: Props) {
  const live = end >= sector.points.length - 1;
  const day = live ? null : sector.days[end];
  const target = (live ? sector.live.map : day?.map) ?? [];
  const links = (live ? sector.live.links : day?.links) ?? [];
  const curvature = live ? sector.live.curvature : (day?.curvature ?? null);
  const score = live ? sector.live.netScore : (day?.netScore ?? null);

  // Normalise the map to the box: scale by the typical distance from the
  // centre, and soft-compress outliers so one stray token does not squash the
  // rest into a dot. Then glide towards it.
  const cx = target.reduce((s, p) => s + p[0], 0) / Math.max(1, target.length);
  const cy = target.reduce((s, p) => s + p[1], 0) / Math.max(1, target.length);
  const radii = target.map(([x, y]) => Math.hypot(x - cx, y - cy)).sort((a, b) => a - b);
  const typical = Math.max(0.05, radii[Math.floor(radii.length * 0.6)] ?? 0.5);
  const goal = target.map(([x, y]) => {
    const dx = (x - cx) / typical;
    const dy = (y - cy) / typical;
    const r = Math.hypot(dx, dy) || 1;
    const rr = r <= 1 ? r * 0.75 : 0.75 + 0.3 * Math.log(r);
    return [(dx / r) * Math.min(rr, 1.05), (dy / r) * Math.min(rr, 1.05)];
  });
  const [pos, setPos] = useState<number[][]>(goal);
  const goalRef = useRef(goal);
  goalRef.current = goal;

  useEffect(() => {
    let raf = 0;
    const step = () => {
      setPos((p) => {
        const g = goalRef.current;
        if (p.length !== g.length) return g;
        let moving = false;
        const next = p.map(([x, y], i) => {
          const nx = x + (g[i][0] - x) * 0.18;
          const ny = y + (g[i][1] - y) * 0.18;
          if (Math.abs(nx - g[i][0]) + Math.abs(ny - g[i][1]) > 0.001) moving = true;
          return [nx, ny];
        });
        if (moving) raf = requestAnimationFrame(step);
        return next;
      });
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [end, sector.id]);

  const diff =
    compareFrom !== null && compareFrom !== end ? linkDiff(snapshot(sector, compareFrom).links, links) : null;
  const gainedKeys = new Set((diff?.gained ?? []).map(([a, b]) => `${a}-${b}`));

  const S = 150;
  const X = (v: number) => 180 + v * S;
  const Y = (v: number) => 180 + v * S;
  const degree = new Array<number>(sector.coins.length).fill(0);
  for (const [a, b] of links) {
    degree[a]++;
    degree[b]++;
  }

  return (
    <div className={`netmap ${compact ? 'compact' : ''}`}>
      <svg viewBox="0 0 360 360" aria-label="Token network">
        {links.map(([a, b]) =>
          pos[a] && pos[b] ? (
            <line
              key={`${a}-${b}`}
              x1={X(pos[a][0])}
              y1={Y(pos[a][1])}
              x2={X(pos[b][0])}
              y2={Y(pos[b][1])}
              className={`net-link ${gainedKeys.has(`${a}-${b}`) ? 'gained' : diff ? 'kept' : ''}`}
            />
          ) : null,
        )}
        {diff?.lost.map(([a, b]) =>
          pos[a] && pos[b] ? (
            <line
              key={`lost-${a}-${b}`}
              x1={X(pos[a][0])}
              y1={Y(pos[a][1])}
              x2={X(pos[b][0])}
              y2={Y(pos[b][1])}
              className="net-link lost"
            />
          ) : null,
        )}
        {sector.coins.map((c, i) =>
          pos[i] ? (
            <g key={c.id} transform={`translate(${X(pos[i][0])},${Y(pos[i][1])})`}>
              <circle r={3 + degree[i] * 0.35} className={degree[i] ? 'net-node on' : 'net-node'} />
              {!compact && (
                <text y={-7 - degree[i] * 0.35} textAnchor="middle" className="net-label">
                  {c.symbol}
                </text>
              )}
            </g>
          ) : null,
        )}
      </svg>
      {!compact && (
      <div className="net-stats">
        <div>
          <span className="fact-label">Links</span>
          <b>{links.length}</b>
        </div>
        <div>
          <span className="fact-label">Curvature</span>
          <b>{curvature === null ? '—' : curvature.toFixed(1)}</b>
        </div>
        <div>
          <span className="fact-label">Coupling</span>
          <b>{fmtScore(score)}</b>
        </div>
      </div>
      )}
    </div>
  );
}
