import { useCallback, useEffect, useMemo, useState, type CSSProperties, useRef } from 'react';
import type { SectorOutput, SismoData } from '../shared/types.ts';
import { CloudCanvas } from './CloudCanvas.tsx';
import { Chart } from './Chart.tsx';
import { Proof } from './Proof.tsx';
import { ShapeLab } from './ShapeLab.tsx';
import { ProofLab } from './ProofLab.tsx';
import { WitnessPanel } from './Witness.tsx';
import { NetMap } from './NetMap.tsx';
import { AgentLog, CrashStory, pickCrash } from './Story.tsx';
import { ComparePanel } from './Compare.tsx';
import { Drivers, EventChart, LiquidityView, ScoreWorkings, eventSentence, fmtUsd } from './Extra.tsx';
import { ago, fmtDate, fmtPct, fmtScore, loadData, loadLedger, scoreAt } from './lib.ts';

function Logo() {
  return (
    <svg className="logo-mark" viewBox="0 0 28 28" aria-hidden="true">
      <rect width="28" height="28" rx="8" fill="#111" />
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2;
        return <circle key={i} cx={14 + Math.cos(a) * 7.5} cy={14 + Math.sin(a) * 7.5} r={1.5} fill="#fff" />;
      })}
      <path d="M6.5 14a7.5 7.5 0 0 1 15 0" fill="none" stroke="#c8f53a" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

const STATE_WORD: Record<string, string> = {
  warming: 'Warming up',
  quiet: 'Quiet',
  tense: 'Tense',
  tearing: 'Tearing',
};

function Dashes() {
  return (
    <div className="dashes reveal d1" aria-hidden="true">
      <i className="on" />
      <i />
      <i />
    </div>
  );
}

/** Rows of the real basket tokens drifting across the dark band. */
function TokenRiver({ data }: { data: SismoData }) {
  const coins = data.sectors.flatMap((s) => s.coins);
  const rows = [0, 1, 2, 3].map((r) => {
    const list = coins.filter((_, i) => i % 4 === r);
    return [...list, ...list, ...list, ...list];
  });
  return (
    <div className="river" aria-hidden="true">
      {rows.map((row, r) => (
        <div className={`river-row ${r % 2 ? 'rev' : ''}`} key={r} style={{ animationDuration: `${60 + r * 14}s` }}>
          {row.map((c, i) => (
            <span className="river-chip" key={`${c.id}-${i}`}>
              {c.image ? <img src={c.image} alt="" loading="lazy" /> : null}
              {c.symbol}
              {c.change24h !== null && (
                <em className={c.change24h < 0 ? 'down' : 'up'}>
                  {`${c.change24h > 0 ? '+' : ''}${c.change24h.toFixed(1)}%`}
                </em>
              )}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

interface AlertProps {
  tag: string;
  time: string;
  quote: string;
  note?: string;
  style?: CSSProperties;
  className?: string;
}

function AlertCard({ tag, time, quote, note, style, className = '' }: AlertProps) {
  return (
    <div className={`alert-card ${className}`} style={style}>
      <div className="alert-top">
        <span className="chip">{tag}</span>
        <span>{time}</span>
      </div>
      <div className="alert-quote">{quote}</div>
      {note && <div className="alert-note">{note}</div>}
    </div>
  );
}

export function App() {
  const [data, setData] = useState<SismoData | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [lastHash, setLastHash] = useState('');
  const [sectorId, setSectorId] = useState('memes');
  const [scrubEnd, setScrubEnd] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [stopAt, setStopAt] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  useEffect(() => setPinned(null), [sectorId]);
  const [tick, setTick] = useState(0);
  const lastAt = useRef<string | null>(null);

  useEffect(() => {
    let alive = true;
    const pull = async () => {
      const d = await loadData();
      if (!alive) return;
      setLoaded(true);
      // Only a new reading changes the data; re-checking the chain every minute would hit
      // the public Devnet RPC's per-IP limit for nothing.
      if (d && d.generatedAt !== lastAt.current) {
        lastAt.current = d.generatedAt;
        setData(d);
        setTick((t) => t + 1);
      }
    };
    pull();
    const id = setInterval(pull, 60_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  const sector: SectorOutput | null = useMemo(
    () => data?.sectors.find((s) => s.id === sectorId) ?? data?.sectors[0] ?? null,
    [data, sectorId],
  );
  const W = data?.method.window ?? 40;
  const liveEnd = sector ? sector.points.length - 1 : 0;
  const firstEnd = W - 1;
  const scrubAt = Math.min(scrubEnd ?? liveEnd, liveEnd);

  // Fade-in of blocks as they scroll into view.
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && e.target.classList.add('in')),
      { threshold: 0.12 },
    );
    document.querySelectorAll('.reveal:not(.in)').forEach((el) => io.observe(el));
    return () => io.disconnect();
  });

  useEffect(() => {
    if (!playing || !sector) return;
    const id = setInterval(() => {
      setScrubEnd((e) => {
        const next = (e ?? firstEnd) + 1;
        const end = Math.min(stopAt ?? liveEnd, liveEnd);
        if (next >= end) {
          setPlaying(false);
          setStopAt(null);
          return end;
        }
        return next;
      });
    }, stopAt !== null ? 260 : 90);
    return () => clearInterval(id);
  }, [playing, sector, firstEnd, liveEnd, stopAt]);

  const onHover = useCallback(() => {}, []);
  const replayRange = (from: number, to: number) => {
    setScrubEnd(Math.max(firstEnd, from));
    setStopAt(to);
    document.getElementById('replay')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    // Start once the scroll has landed, so the weeks play on screen.
    setTimeout(() => setPlaying(true), 900);
  };
  const startPlay = () => {
    setStopAt(null);
    if (scrubAt >= liveEnd) setScrubEnd(firstEnd);
    setPlaying((p) => !p);
  };

  const ev = sector?.evaluation;
  const closest = useMemo(() => {
    const list = (ev?.precursors ?? []).filter((p) => p.peak !== null);
    if (!list.length) return null;
    const pick = list.reduce((a, b) => ((b.peak ?? 0) - (b.from ?? 0) > (a.peak ?? 0) - (a.from ?? 0) ? b : a));
    return (pick.peak ?? 0) > (pick.from ?? 0) ? pick : null;
  }, [ev]);

  const scrubDate = sector ? (scrubAt >= liveEnd ? sector.live.at : sector.days[scrubAt]?.date) : null;
  const scrubScore = sector ? scoreAt(sector, scrubAt) : null;
  const scrubIndex = sector
    ? scrubAt >= liveEnd
      ? (sector.days.at(-1)?.index ?? 1) * (1 + sector.live.basketChange)
      : (sector.days[scrubAt]?.index ?? 1)
    : 1;
  // Same yardstick as the crash rule: the basket against its high of the last 14 days.
  const scrubDraw = sector
    ? (() => {
        const k = Math.min(scrubAt, sector.days.length - 1);
        const from = Math.max(0, k - 14);
        const high = Math.max(scrubIndex, ...sector.days.slice(from, k + 1).map((d) => d.index));
        return scrubIndex / high - 1;
      })()
    : 0;
  const scrubPull = sector
    ? (scrubAt >= liveEnd
        ? sector.live.drivers.slice(0, 2).map((d) => [d.coin, d.share] as [number, number])
        : (sector.days[scrubAt]?.drivers ?? []).slice(0, 2)
      )
        .map(([i]) => sector.coins[i]?.symbol)
        .filter(Boolean)
        .join(' ')
    : '';

  const better = (a: number, b: number) => a > b;
  const topDriver = sector?.live.drivers[0];
  const thinnest = useMemo(() => {
    const L = sector?.liquidity;
    if (!L) return null;
    const t = [...L.tokens].filter((x) => x.depth !== null).sort((a, b) => (a.depth ?? 1) - (b.depth ?? 1))[0];
    const c = sector?.coins.find((x) => x.id === t?.id);
    return t && c ? { c, t } : null;
  }, [sector]);
  const totalTokens = data ? data.sectors.reduce((t, s) => t + s.coins.length, 0) : 24;

  const tabs =
    data && data.sectors.length > 1 ? (
      <div className="tabs" role="group" aria-label="Basket">
        {data.sectors.map((s) => (
          <button key={s.id} aria-pressed={s.id === sector?.id} onClick={() => setSectorId(s.id)}>
            {s.id === 'memes' ? 'Memes' : 'Ecosystem'}
          </button>
        ))}
      </div>
    ) : null;

  // The hash in step 03 is the agent's latest signed reading, refreshed with each new reading.
  useEffect(() => {
    if (!data) return;
    let alive = true;
    loadLedger().then((all) => {
      const last = [...all].reverse().find((e) => e.signature);
      if (alive && last) setLastHash(last.hash);
    });
    return () => {
      alive = false;
    };
  }, [data]);

  return (
    <>
      <header className="nav">
        <a className="brand" href="#top">
          <Logo />
          SismoBit
        </a>
        <nav className="nav-links" aria-label="Sections">
          <a href="#how">How it works</a>
          <a href="#reading">The reading</a>
          <a href="#case">Case</a>
          <a href="#lab">Lab</a>
          <a href="#proof">Proof</a>
          <a href="#agent">Agent</a>
        </nav>
        <div className="nav-right">
          {data && <span className="live">Live, {ago(data.generatedAt)}</span>}
          <a className="btn dark" href="#witness">
            Be a witness <i className="btn-dot" />
          </a>
        </div>
      </header>

      <main id="top">
        <section className="hero">
          <div className="hero-copy">
            <h1 className="display xl reveal">
              The Solana market
              <br />
              has a <mark>shape.</mark>
              <br />
              Does it tear
              <br />
              before it falls?
            </h1>
            <Dashes />
            <p className="lead reveal d1">
              SismoBit reads CoinGecko prices for two Solana baskets every hour, measures the geometry of the last forty
              days and signs every reading on Solana, so the answer is tested in public.
            </p>
            <div className="hero-cta reveal d2">
              <a className="btn dark" href="#reading">
                See today's reading <i className="btn-dot" />
              </a>
              <a className="btn ghost" href="#witness">
                Check it yourself
              </a>
            </div>
            <p className="micro reveal d3">
              Data provided by{' '}
              <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
                CoinGecko
              </a>
              . Readings signed on Solana Devnet. Not financial advice.
            </p>
            {!sector && loaded && (
              <p className="micro">
                Waiting for the first reading. Run <code>npm run agent:once</code> and refresh.
              </p>
            )}
          </div>

          <div className="hero-grid reveal d1">
            <div className="tile tile-cloud">
              <CloudCanvas sector={sector} end={liveEnd} windowSize={W} dark zoom={1.05} />
              <span className="tile-label">Last 40 days, one dot per day</span>
            </div>
            <div className="tile tile-lime">
              <span className="tile-label">{sector?.name ?? 'Basket'}</span>
              <div className="tile-score">
                {sector ? fmtScore(sector.live.score) : <span className="skel" aria-label="Loading" />}
                <small>/100</small>
              </div>
              <div className="tile-state">{sector ? STATE_WORD[sector.live.state] : ''}</div>
              {tabs}
            </div>
            <div className="tile tile-navy">
              <span className="tile-label">Token network</span>
              {sector && <NetMap sector={sector} end={liveEnd} compact />}
              <span className="tile-foot">
                {sector ? `${sector.live.links.length} links · coupling ${fmtScore(sector.live.netScore)}` : ''}
              </span>
            </div>
            {sector && (
              <AlertCard
                className="hero-alert"
                tag="Reading"
                time={`${ago(sector.live.at)} · signed`}
                quote={
                  topDriver
                    ? `${sector.coins[topDriver.coin]?.symbol} is pulling ${Math.round(topDriver.share * 100)}% of the shape.`
                    : 'No loop in today’s window.'
                }
                note={`Basket ${fmtPct(sector.live.basketChange, 2)} since the daily close.`}
              />
            )}
          </div>
        </section>

        {data && sector && (
          <section className="band dark storyband">
            <p className="eyebrow">Right now</p>
            <h2 className="display">
              Every hour, {totalTokens} tokens move.
              <br />
              <span className="dim">Nobody watches them all.</span>
            </h2>
            <TokenRiver data={data} />
            <div className="story-cards">
              <AlertCard
                className="reveal"
                tag={STATE_WORD[sector.live.state]}
                time={sector.name}
                quote={`Shape score ${fmtScore(sector.live.score)} out of 100.`}
                note="Shape of the last forty days against its own past."
              />
              <AlertCard
                className="reveal d1"
                tag="Network"
                time={`${sector.live.links.length} links`}
                quote={
                  sector.live.netScore === null
                    ? 'Network reading arrives with the next cycle.'
                    : `Coupling ${fmtScore(sector.live.netScore)}. ${
                        sector.live.netScore >= 90 ? 'Tokens are moving as one block.' : 'Tokens are moving on their own.'
                      }`
                }
                note="Forman-Ricci curvature of the token network."
              />
              {thinnest && (
                <AlertCard
                  className="reveal d2"
                  tag="Exit"
                  time="on-chain"
                  quote={`Thinnest exit: ${thinnest.c.symbol}, ${fmtUsd(thinnest.t.reserve)} in pools.`}
                  note={`About ${((thinnest.t.depth ?? 0) * 100).toFixed(2)}% of its market cap.`}
                />
              )}
            </div>
            <p className="lead dim">
              SismoBit watches them for you and writes down what it sees, every hour, before anyone knows what happens next.
            </p>
          </section>
        )}

        <section className="band" id="how">
          <div className="head-row">
            <div>
              <p className="eyebrow">How it works</p>
              <h2 className="display">
                Three steps.
                <br />
                Every one of them public.
              </h2>
            </div>
            <div className="step-index" aria-hidden="true">
              <span>01</span>
              <i />
              <span>02</span>
              <i />
              <span>03</span>
            </div>
          </div>
          <div className="step-cards">
            <article className="step-card lime reveal">
              <div className="step-num">01</div>
              <div className="coin-stack">
                {(sector?.coins ?? []).slice(0, 7).map((c) => (c.image ? <img key={c.id} src={c.image} alt={c.symbol} /> : null))}
              </div>
              <h3>Read the market.</h3>
              <p>Baskets built from CoinGecko categories. A year of daily closes, live prices every hour.</p>
            </article>
            <article className="step-card dark reveal d1">
              <div className="step-num">02</div>
              <div className="mini-bars" aria-hidden="true">
                {[0.92, 0.6, 0.42, 0.24, 0.14].map((v, i) => (
                  <i key={i} style={{ width: `${v * 90}%`, marginLeft: `${i * 5}%` }} />
                ))}
              </div>
              <h3>Measure the shape.</h3>
              <p>Forty days become a cloud of points. Loops that survive across scales mean the market is going in circles.</p>
            </article>
            <article className="step-card navy reveal d2">
              <div className="step-num">03</div>
              <div className="hash-chip">sismobit:v1 | sha256={lastHash ? `${lastHash.slice(0, 8)}…` : '…'}</div>
              <h3>Sign it on Solana.</h3>
              <p>Every reading is hashed and written to a Memo by the agent's wallet. It cannot be edited later.</p>
            </article>
          </div>
        </section>

        <section className="band soft" id="reading">
          <div className="head-row">
            <div>
              <p className="eyebrow">The reading</p>
              <h2 className="display">
                A year of readings,
                <br />
                one line you can <mark>audit.</mark>
              </h2>
            </div>
            {tabs}
          </div>
          {sector && (
            <div className="card reveal">
              <Chart sector={sector} alertLine={data?.method.alertPercentile ?? 95} onHover={onHover} />
            </div>
          )}
        </section>

        {sector && (
          <section className="band" id="replay">
            <div className="head-row">
              <div>
                <p className="eyebrow">Replay</p>
                <h2 className="display">
                  Drag through the year.
                  <br />
                  Watch it <mark>tear.</mark>
                </h2>
              </div>
              {tabs}
            </div>
            <div className="replay card dark reveal">
              <div className="replay-views">
                <div className="replay-view">
                  <span className="tile-label">Days</span>
                  <CloudCanvas sector={sector} end={scrubAt} windowSize={W} dark mesh zoom={1.1} />
                </div>
                <div className="replay-view">
                  <span className="tile-label">Tokens</span>
                  <NetMap sector={sector} end={scrubAt} compareFrom={pinned} />
                </div>
              </div>
              <div className="replay-bar">
                <div className="scrub-date">{scrubDate ? fmtDate(scrubDate) : ''}</div>
                <div className="scrub-stats">
                  <div>
                    Shape score<b>{fmtScore(scrubScore)}</b>
                  </div>
                  <div>
                    From 14-day high<b>{fmtPct(scrubDraw)}</b>
                  </div>
                  <div>
                    Pulling<b>{scrubPull || '—'}</b>
                  </div>
                </div>
                <div className="replay-actions">
                  <button
                    className="btn ghost-dark"
                    aria-pressed={pinned !== null}
                    onClick={() => setPinned(pinned === scrubAt ? null : scrubAt)}
                  >
                    {pinned === null ? 'Pin this day' : pinned === scrubAt ? 'Unpin' : 'Pin this day instead'}
                  </button>
                  <button className="btn lime" onClick={startPlay}>
                    {playing ? 'Pause' : 'Play the year'}
                  </button>
                </div>
              </div>
              <div className="range-wrap">
                <input
                  className="range"
                  type="range"
                  min={firstEnd}
                  max={liveEnd}
                  value={scrubAt}
                  onChange={(e) => {
                    setPlaying(false);
                    setScrubEnd(Number(e.target.value));
                  }}
                  aria-label="Day"
                />
                <div className="ticks">
                  {sector.alerts
                    .filter((a) => a.i >= firstEnd)
                    .map((a) => (
                      <span key={`a${a.i}`} style={{ left: `${((a.i - firstEnd) / (liveEnd - firstEnd)) * 100}%` }} />
                    ))}
                  {pinned !== null && pinned >= firstEnd && (
                    <span className="pin" style={{ left: `${((pinned - firstEnd) / (liveEnd - firstEnd)) * 100}%` }} />
                  )}
                  {sector.crashes
                    .filter((c) => c.i >= firstEnd)
                    .map((c) => (
                      <span
                        className="crash"
                        key={`c${c.i}`}
                        style={{ left: `${((c.i - firstEnd) / (liveEnd - firstEnd)) * 100}%` }}
                      />
                    ))}
                </div>
                <div className="tick-legend">
                  <span>
                    <i className="lime" />
                    Alert
                  </span>
                  <span>
                    <i />
                    Crash
                  </span>
                  {pinned !== null && (
                    <span>
                      <i className="pin" />
                      Pinned day
                    </span>
                  )}
                </div>
              </div>
              {pinned !== null && pinned !== scrubAt ? (
                <ComparePanel sector={sector} from={pinned} to={scrubAt} onClear={() => setPinned(null)} />
              ) : (
                <p className="replay-hint">
                  {pinned === null
                    ? 'Pin a day, then drag to another one to see which loops and links appeared or broke in between.'
                    : 'Now drag to another day to compare.'}
                </p>
              )}
            </div>
          </section>
        )}

        {sector && (
          <section className="band soft">
            <div className="head-row">
              <div>
                <p className="eyebrow">Inside today's reading</p>
                <h2 className="display">
                  Who pulls the shape,
                  <br />
                  and where the <mark>exit</mark> is.
                </h2>
              </div>
              {tabs}
            </div>
            <div className="two-cards">
              <div className="card reveal">
                <h3 className="card-title">Pulling the shape apart</h3>
                <p className="card-sub">Share of today's loops explained by each token.</p>
                <Drivers sector={sector} />
                <ScoreWorkings sector={sector} />
              </div>
              <div className="card reveal d1">
                <h3 className="card-title">On-chain liquidity</h3>
                <p className="card-sub">Reserve in Solana DEX pools, from CoinGecko's onchain data.</p>
                <LiquidityView sector={sector} />
              </div>
            </div>
          </section>
        )}

        {sector && ev && pickCrash(sector, data?.method.horizon ?? 14) && (
          <section className="band dark storyband" id="case">
            <div className="head-row">
              <div>
                <p className="eyebrow">One crash, up close</p>
                <h2 className="display">
                  The shape moved.
                  <br />
                  The alarm <mark>{pickCrash(sector, data?.method.horizon ?? 14)?.alertAt != null ? 'rang.' : "didn't."}</mark>
                </h2>
              </div>
              {tabs}
            </div>
            <div className="reveal">
              <CrashStory
                sector={sector}
                alertLine={data?.method.alertPercentile ?? 95}
                horizon={data?.method.horizon ?? 14}
                onReplay={replayRange}
              />
            </div>
          </section>
        )}

        {sector && ev && (
          <section className="band" id="evidence">
            <div className="head-row">
              <div>
                <p className="eyebrow">Backtest</p>
                <h2 className="display">
                  We count every miss,
                  <br />
                  not only the <mark>hits.</mark>
                </h2>
              </div>
              {tabs}
            </div>
            <div className="card reveal">
              <table className="compare">
                <thead>
                  <tr>
                    <th>{sector.name}</th>
                    <th>Shape</th>
                    <th>Network</th>
                    <th>Volatility</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Crashes warned in advance</td>
                    <td className={`num ${better(ev.shape.warned, ev.volatility.warned) ? 'win' : ''}`}>
                      {ev.shape.warned} of {ev.evaluable}
                    </td>
                    <td className={`num ${better(ev.network.warned, ev.volatility.warned) ? 'win' : ''}`}>
                      {ev.network.warned} of {ev.evaluable}
                    </td>
                    <td className="num">
                      {ev.volatility.warned} of {ev.evaluable}
                    </td>
                  </tr>
                  <tr>
                    <td>Median warning</td>
                    <td className="num">{ev.shape.medianLead === null ? '—' : `${ev.shape.medianLead} days`}</td>
                    <td className="num">{ev.network.medianLead === null ? '—' : `${ev.network.medianLead} days`}</td>
                    <td className="num">{ev.volatility.medianLead === null ? '—' : `${ev.volatility.medianLead} days`}</td>
                  </tr>
                  <tr>
                    <td>Alerts raised</td>
                    <td className="num">{ev.shape.alerts}</td>
                    <td className="num">{ev.network.alerts}</td>
                    <td className="num">{ev.volatility.alerts}</td>
                  </tr>
                  <tr>
                    <td>False alarms</td>
                    <td className="num">{ev.shape.falseAlarms}</td>
                    <td className="num">{ev.network.falseAlarms}</td>
                    <td className="num">{ev.volatility.falseAlarms}</td>
                  </tr>
                </tbody>
              </table>
              <p className="story">
                {ev.best ? (
                  <>
                    The clearest case: on {fmtDate(ev.best.alertDate)} the shape crossed the {data?.method.alertPercentile}th
                    percentile. {ev.best.leadDays} days later the basket was {Math.round(Math.abs(ev.best.drop) * 100)}% below its
                    recent high. {ev.shape.warned === 1 ? 'One warning' : `${ev.shape.warned} warnings`} out of {ev.evaluable} crashes,
                    with {ev.shape.falseAlarms} false alarms, is a case to watch, not a track record.
                  </>
                ) : closest ? (
                  <>
                    No alert came before a crash in this sample. The closest call: in the two weeks before the{' '}
                    {fmtDate(closest.crashDate)} fall of {Math.round(Math.abs(closest.drop) * 100)}%, the score climbed from{' '}
                    {fmtScore(closest.from)} to {fmtScore(closest.peak)}, short of the {data?.method.alertPercentile} line.
                  </>
                ) : (
                  <>No alert came before a crash in this sample. We publish that too.</>
                )}
              </p>
            </div>
            <div className="two-cards">
              {ev.eventStudy && (
                <div className="card reveal">
                  <h3 className="card-title">Shape, around crashes</h3>
                  <EventChart es={ev.eventStudy} />
                  <p className="card-sub">{eventSentence(ev.eventStudy)}</p>
                </div>
              )}
              {ev.networkEventStudy && (
                <div className="card reveal d1">
                  <h3 className="card-title">Network coupling, around crashes</h3>
                  <EventChart es={ev.networkEventStudy} />
                  <p className="card-sub">
                    {eventSentence(ev.networkEventStudy).replace('the score averaged', 'coupling averaged')}
                  </p>
                </div>
              )}
            </div>
            <p className="fine">
              Parameters fixed before the first run on real data: {W}-day window, alert at the {data?.method.alertPercentile}th
              percentile of each score's own past, {data?.method.alertCooldown}-day cooldown, {data?.method.horizon}-day horizon,
              network link at a correlation of {data?.method.linkCorrelation ?? 0.5}. Scores use only past data. Scored since{' '}
              {ev.scoredFrom ? fmtDate(ev.scoredFrom) : '—'}: {ev.crashes} crashes, {ev.evaluable} with enough history to judge.
              Shaded band: 5th to 95th percentile of the same average over 2,000 random sets of days. The baskets are today's largest tokens, so tokens that died during the year are missing from the past: a survivorship bias that makes old crashes look milder.
            </p>
          </section>
        )}

        <section className="band soft" id="lab">
          <div className="head-row">
            <div>
              <p className="eyebrow">Try the method</p>
              <h2 className="display">
                Build a market.
                <br />
                Watch it form <mark>loops.</mark>
              </h2>
            </div>
          </div>
          <p className="lead">
            Each dot is a day: how much token A and token B moved. Click to add days or pick a scenario, then grow the
            bubbles. Touching bubbles connect, closed rings are loops, filled rings die. The barcode records their lives.
          </p>
          <div className="card dark reveal">
            <ShapeLab sector={sector} />
          </div>
        </section>

        <section className="band" id="proof">
          <div className="head-row">
            <div>
              <p className="eyebrow">Proof on Solana</p>
              <h2 className="display">
                Change one digit.
                <br />
                The chain will <mark>know.</mark>
              </h2>
            </div>
          </div>
          <div className="card reveal" id="agent">
            <h3 className="card-title">What the agent just did</h3>
            <p className="card-sub">Every hour, on its own: CoinGecko in, geometry in the middle, Solana out.</p>
            <AgentLog data={data} refresh={tick} />
          </div>
          <div className="card reveal">
            <div id="prooflab" />
            <ProofLab data={data} />
          </div>
          <div className="card reveal">
            <h3 className="card-title">Latest signed readings</h3>
            <p className="card-sub">Each file is downloaded, hashed in your browser and compared with the memo on Solana.</p>
            <Proof data={data} refresh={tick} />
          </div>
        </section>

        <section className="band navy" id="witness">
          <p className="eyebrow">Your turn</p>
          <h2 className="display">
            Don't trust it.
            <br />
            Check it. <mark>Sign it.</mark>
          </h2>
          <p className="lead dim">
            Your browser checks the agent's latest reading against Solana. If it matches, sign that you checked it, with
            your own wallet. The agent finds every witness on-chain, and each reading shows how many independent wallets
            vouched for it: not only the agent's word.
          </p>
          <WitnessPanel data={data} sector={sector} refresh={tick} />
        </section>

      </main>

      <footer className="footer">
        <span className="brand">
          <Logo />
          SismoBit
        </span>
        <span>
          <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
            Data provided by CoinGecko
          </a>
          {data?.generatedAt ? `, last reading ${fmtDate(data.generatedAt)}` : ''}. A research tool, not financial advice.
        </span>
      </footer>
    </>
  );
}
