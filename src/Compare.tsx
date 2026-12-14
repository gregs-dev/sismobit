import type { Loop, SectorOutput } from '../shared/types.ts';
import { daysOf, linkDiff, loopDiff, snapshot } from '../shared/compare.ts';

import { fmtDate, fmtScore } from './lib.ts';

const life = (l: Loop) => l.death - l.birth;
const span = (l: Loop, sector: SectorOutput) => {
  const ds = [...daysOf(l)].sort((x, y) => x - y);
  const d0 = sector.days[ds[0]]?.date;
  const d1 = sector.days[ds[ds.length - 1]]?.date;
  const short = (d: string) => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  return d0 && d1 ? `${short(d0)} to ${short(d1)}` : `${ds.length} days`;
};

export function ComparePanel({
  sector,
  from,
  to,
  onClear,
}: {
  sector: SectorOutput;
  from: number;
  to: number;
  onClear: () => void;
}) {
  const A = snapshot(sector, Math.min(from, to));
  const B = snapshot(sector, Math.max(from, to));
  const loops = loopDiff(A.loops, B.loops);
  const net = linkDiff(A.links, B.links);
  const sym = (i: number) => sector.coins[i]?.symbol ?? '?';
  const pair = ([a, b]: [number, number]) => `${sym(a)} ${sym(b)}`;
  const pct = A.l1 && B.l1 !== null ? Math.round((B.l1 / A.l1 - 1) * 100) : null;
  const showPairs = (ls: [number, number][]) =>
    ls.length ? ls.slice(0, 6).map(pair).join(', ') + (ls.length > 6 ? ` and ${ls.length - 6} more` : '') : 'none';

  return (
    <div className="compare-panel">
      <div className="cp-head">
        <div>
          <span className="cp-from">{fmtDate(A.date)}</span>
          <span className="cp-to"> to {fmtDate(B.date)}</span>
        </div>
        <button className="linkish" onClick={onClear}>
          Unpin
        </button>
      </div>
      <div className="cp-grid">
        <div className="cp-cell">
          <span className="fact-label">Shape score</span>
          <b>
            {fmtScore(A.score)} <em>then</em> {fmtScore(B.score)}
          </b>
          <p>
            Total persistence (L1) {pct === null ? 'not comparable' : `${pct >= 0 ? 'up' : 'down'} ${Math.abs(pct)}%`}.
          </p>
        </div>
        <div className="cp-cell">
          <span className="fact-label">Strongest loops</span>
          <b>
            {loops.born.length} new, {loops.died.length} gone, {loops.kept.length} still there
            {loops.ambiguous.length ? `, ${loops.ambiguous.length} split or merged` : ''}
          </b>
          <p>
            {loops.kept.map((k, i) => (
              <span key={`k${i}`}>
                Still there: {span(k.to, sector)}, {Math.round(k.overlap * 100)}% of days shared, life {life(k.from).toFixed(3)}{' '}
                then {life(k.to).toFixed(3)}.
              </span>
            ))}
            {loops.born.map((l, i) => (
              <span key={`b${i}`}>
                New: {span(l, sector)}, life {life(l).toFixed(3)}.
              </span>
            ))}
            {loops.died.map((l, i) => (
              <span key={`d${i}`}>
                Gone: {span(l, sector)}.
              </span>
            ))}
            {loops.ambiguous.map((g, i) => (
              <span key={`a${i}`}>
                {g.from.length === 1 ? 'Split' : g.to.length === 1 ? 'Merged' : 'Regrouped'}: {g.from.length} loop
                {g.from.length > 1 ? 's' : ''} then, {g.to.length} now, over the same days. Not paired on purpose.
              </span>
            ))}
            {!A.loops.length && !B.loops.length && 'No loop on either date.'}
          </p>
        </div>
        <div className="cp-cell">
          <span className="fact-label">Token network</span>
          <b>
            {A.links.length} <em>then</em> {B.links.length} links
          </b>
          <p>
            Curvature {A.curvature === null ? '—' : A.curvature.toFixed(1)} then{' '}
            {B.curvature === null ? '—' : B.curvature.toFixed(1)}. Coupling {fmtScore(A.netScore)} then{' '}
            {fmtScore(B.netScore)}.
          </p>
        </div>
        <div className="cp-cell">
          <span className="fact-label">Links that changed</span>
          <b>
            <span className="cp-gain">+{net.gained.length}</span> <span className="cp-lost">−{net.lost.length}</span>
          </b>
          <p>
            New: {showPairs(net.gained)}. Broken: {showPairs(net.lost)}.
          </p>
        </div>
      </div>
      <p className="cp-note">
        How loops are matched: the two strongest loops of each day are stored, and a loop is the same loop on both dates
        when the days it runs through overlap by at least half (shared days over all days, 50% or more). A loop that
        matches two on the other side is shown as a split or a merge instead of being paired arbitrarily. The order of
        the loops never changes the result. Each day looks at the 40 days before it, so a loop also disappears when its
        days leave the window; two dates more than 40 days apart share no days at all.
      </p>
    </div>
  );
}
