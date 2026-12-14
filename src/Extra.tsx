import type { EventStudy, SectorOutput } from '../shared/types.ts';
import { fmtPct, fmtScore } from './lib.ts';

export function fmtUsd(x: number | null): string {
  if (x === null || !Number.isFinite(x)) return '—';
  if (x >= 1e9) return `$${(x / 1e9).toFixed(2)}B`;
  if (x >= 1e6) return `$${(x / 1e6).toFixed(1)}M`;
  if (x >= 1e3) return `$${(x / 1e3).toFixed(0)}K`;
  return `$${x.toFixed(0)}`;
}

/** Which tokens stretch today's loops the most. */
export function Drivers({ sector }: { sector: SectorOutput }) {
  const liq = new Map(sector.liquidity?.tokens.map((t) => [t.id, t]) ?? []);
  const rows = sector.live.drivers.slice(0, 8);
  const max = Math.max(...rows.map((r) => r.share), 0.0001);
  if (!sector.live.loops.length) {
    return <p className="lede">No loop in today's window, so no token is pulling the shape apart.</p>;
  }
  return (
    <div className="drivers">
      {rows.map((d, k) => {
        const c = sector.coins[d.coin];
        if (!c) return null;
        return (
          <div className={`driver reveal d${Math.min(3, k + 1)}`} key={c.id}>
            <span className="driver-rank">{String(k + 1).padStart(2, '0')}</span>
            <span className="driver-name">
              {c.image ? <img className="coin" src={c.image} alt="" loading="lazy" /> : null}
              <b>{c.symbol}</b>
              <span>{c.name}</span>
            </span>
            <span className="driver-bar">
              <i style={{ width: `${(d.share / max) * 100}%` }} />
            </span>
            <span className="driver-share">{Math.round(d.share * 100)}%</span>
            <span className="driver-meta">
              {fmtPct(c.change24h === null ? null : c.change24h / 100)} 24h
            </span>
            <span className="driver-meta">{fmtUsd(liq.get(c.id)?.reserve ?? null)} DEX</span>
          </div>
        );
      })}
    </div>
  );
}

/** On-chain liquidity of the basket, from CoinGecko's onchain API. */
export function LiquidityView({ sector }: { sector: SectorOutput }) {
  const L = sector.liquidity;
  if (!L) {
    return <p className="lede">The agent has not read on-chain liquidity yet. It does on every cycle.</p>;
  }
  const rows = sector.coins
    .map((c) => ({ c, t: L.tokens.find((t) => t.id === c.id) }))
    .filter((r) => r.t && r.t.reserve !== null)
    .sort((a, b) => (a.t?.depth ?? 1) - (b.t?.depth ?? 1));
  const thinnest = rows[0];
  const h = L.history;
  let spark = '';
  if (h.length > 1) {
    const lo = Math.min(...h.map((x) => x.total));
    const hi = Math.max(...h.map((x) => x.total));
    spark = h
      .map((x, i) => `${i ? 'L' : 'M'}${((i / (h.length - 1)) * 300).toFixed(1)},${(58 - ((x.total - lo) / (hi - lo || 1)) * 52).toFixed(1)}`)
      .join('');
  }
  const first = h[0]?.total ?? L.total;
  return (
    <>
      <div className="liq-top reveal d2">
        <div>
          <div className="fact-label">
            Basket reserve in Solana DEX pools{L.excluded?.length ? `, excluding ${L.excluded.join(', ')}` : ''}
          </div>
          <div className="big-number" style={{ fontSize: 'clamp(56px, 7vw, 110px)' }}>
            {fmtUsd(L.total)}
          </div>
          <div className="reading-meta" style={{ marginTop: 14 }}>
            <span>
              {fmtUsd(L.volume24h)} traded on-chain in 24h. {h.length > 1 ? `${fmtPct(L.total / first - 1)} since tracking began (${h.length} readings).` : 'Tracking began with this reading.'}
            </span>
          </div>
        </div>
        {spark && (
          <svg className="spark" viewBox="0 0 300 64" preserveAspectRatio="none" aria-hidden="true" style={{ maxWidth: 420 }}>
            <path d={spark} />
          </svg>
        )}
      </div>
      {thinnest?.t && (
        <p className="story reveal d2">
          Thinnest exit: <em>{thinnest.c.symbol}</em> has {fmtUsd(thinnest.t.reserve)} in pools, about{' '}
          {((thinnest.t.depth ?? 0) * 100).toFixed(2)}% of its market cap. When the shape tears, this is where
          selling hurts most.
        </p>
      )}
      <table className="compare reveal d3" style={{ marginTop: 32 }}>
        <thead>
          <tr>
            <th>Token</th>
            <th>DEX reserve</th>
            <th>24h on-chain volume</th>
            <th>Reserve / market cap</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ c, t }) => (
            <tr key={c.id}>
              <td>{c.symbol}</td>
              <td className="num small">{fmtUsd(t?.reserve ?? null)}</td>
              <td className="num small">{fmtUsd(t?.volume24h ?? null)}</td>
              <td className="num small">{t?.depth === null || t?.depth === undefined ? '—' : `${(t.depth * 100).toFixed(2)}%`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="attribution">
        On-chain data: <a href="https://www.geckoterminal.com/solana/pools" target="_blank" rel="noreferrer">GeckoTerminal</a>, via the{' '}
        <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">CoinGecko API</a>
      </p>
    </>
  );
}

/** Average score around crashes against the band luck alone produces. */
export function EventChart({ es }: { es: EventStudy }) {
  const W = 1000;
  const H = 260;
  const P = { l: 34, r: 10, t: 12, b: 28 };
  const n = es.offsets.length;
  const x = (k: number) => P.l + (k / (n - 1)) * (W - P.l - P.r);
  const y = (v: number) => P.t + (1 - v / 100) * (H - P.t - P.b);
  const band =
    es.hi.map((v, k) => `${k ? 'L' : 'M'}${x(k)},${y(v)}`).join('') +
    es.lo.map((_, k) => `L${x(n - 1 - k)},${y(es.lo[n - 1 - k])}`).join('') +
    'Z';
  let line = '';
  es.mean.forEach((v, k) => {
    if (v !== null) line += `${line ? 'L' : 'M'}${x(k)},${y(v)}`;
  });
  const zero = es.offsets.indexOf(0);
  return (
    <svg className="chart event-chart" viewBox={`0 0 ${W} ${H}`} style={{ height: 'auto' }} role="img" aria-label="Average score before crashes">
      <path d={band} fill="currentColor" fillOpacity={0.07} />
      <line x1={P.l} x2={W - P.r} y1={y(es.baseline)} y2={y(es.baseline)} stroke="currentColor" strokeOpacity={0.35} strokeDasharray="3 5" />
      <line x1={x(zero)} x2={x(zero)} y1={P.t} y2={H - P.b} stroke="#1f3fae" strokeOpacity={0.5} />
      <path d={line} fill="none" stroke="currentColor" strokeWidth={2} />
      {[0, 50, 100].map((v) => (
        <text key={v} x={0} y={y(v) + 4}>
          {v}
        </text>
      ))}
      {es.offsets.map((o, k) =>
        o % 7 === 0 || o === POST_LAST(es) ? (
          <text key={o} x={x(k) - 8} y={H - 6}>
            {o === 0 ? 'crash' : `${o}d`}
          </text>
        ) : null,
      )}
    </svg>
  );
}

const POST_LAST = (es: EventStudy) => es.offsets[es.offsets.length - 1];

export function eventSentence(es: EventStudy): string {
  if (es.preMean === null || es.chance === null) return '';
  const diff = es.preMean - es.baseline;
  const dir = diff >= 0 ? 'above' : 'below';
  return `In the two weeks before ${es.crashes === 1 ? 'the crash' : `the ${es.crashes} crashes`}, the score averaged ${fmtScore(es.preMean)}, ${Math.abs(Math.round(diff))} points ${dir} its usual ${fmtScore(es.baseline)}. Random days reach a gap that large ${Math.round(es.chance * 100)}% of the time. With ${es.crashes} crash${es.crashes === 1 ? '' : 'es'}, this is exploratory evidence, not a significance test and not proof that the score predicts.`;
}
