import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SectorOutput, SismoData } from '../shared/types.ts';
import { Cloud } from './Cloud.tsx';
import { Chart } from './Chart.tsx';
import { Proof } from './Proof.tsx';
import { ShapeLab } from './ShapeLab.tsx';
import { ProofLab } from './ProofLab.tsx';
import { ForecastPanel } from './Forecast.tsx';
import { Drivers, EventChart, LiquidityView, eventSentence } from './Extra.tsx';
import { ago, fmtDate, fmtPct, fmtScore, loadData, scoreAt, type Scene, type Theme } from './lib.ts';

type SectionId =
  | 'hero'
  | 'shape'
  | 'lab'
  | 'drivers'
  | 'seismo'
  | 'scrub'
  | 'evidence'
  | 'liquidity'
  | 'sectors'
  | 'proof'
  | 'prooflab'
  | 'forecast'
  | 'agent';

interface Look {
  theme: Theme;
  anchorX: number;
  anchorY: number;
  size: number;
  opacity: number;
  mesh: boolean;
}

const LOOKS: Record<SectionId, Look> = {
  hero: { theme: 'dark', anchorX: 0.72, anchorY: 0.46, size: 1.2, opacity: 1, mesh: false },
  shape: { theme: 'light', anchorX: 0.78, anchorY: 0.3, size: 0.95, opacity: 0.95, mesh: true },
  lab: { theme: 'dark', anchorX: 0.5, anchorY: 0.5, size: 1, opacity: 0, mesh: false },
  drivers: { theme: 'dark', anchorX: 0.86, anchorY: 0.26, size: 0.62, opacity: 0.75, mesh: true },
  seismo: { theme: 'light', anchorX: 0.88, anchorY: 0.17, size: 0.42, opacity: 0.6, mesh: false },
  scrub: { theme: 'dark', anchorX: 0.5, anchorY: 0.56, size: 1.25, opacity: 1, mesh: true },
  evidence: { theme: 'light', anchorX: 0.84, anchorY: 0.26, size: 0.62, opacity: 0.55, mesh: false },
  liquidity: { theme: 'navy', anchorX: 0.86, anchorY: 0.24, size: 0.6, opacity: 0.45, mesh: false },
  sectors: { theme: 'light', anchorX: 0.5, anchorY: 0.5, size: 1.9, opacity: 0.25, mesh: true },
  proof: { theme: 'dark', anchorX: 0.82, anchorY: 0.3, size: 0.75, opacity: 0.6, mesh: false },
  prooflab: { theme: 'light', anchorX: 0.9, anchorY: 0.2, size: 0.4, opacity: 0.25, mesh: false },
  forecast: { theme: 'dark', anchorX: 0.88, anchorY: 0.22, size: 0.55, opacity: 0.5, mesh: true },
  agent: { theme: 'navy', anchorX: 0.86, anchorY: 0.3, size: 0.6, opacity: 0.4, mesh: false },
};

const ORDER: SectionId[] = [
  'hero',
  'shape',
  'lab',
  'seismo',
  'scrub',
  'evidence',
  'drivers',
  'liquidity',
  'sectors',
  'proof',
  'prooflab',
  'forecast',
  'agent',
];

function Mark() {
  return (
    <svg className="brand-mark" viewBox="0 0 24 24" aria-hidden="true">
      {Array.from({ length: 9 }, (_, i) => {
        const a = (i / 9) * Math.PI * 2;
        return <circle key={i} cx={12 + Math.cos(a) * 8} cy={12 + Math.sin(a) * 8} r={1.4} fill="currentColor" />;
      })}
      <path d="M4 12a8 8 0 0 1 16 0" fill="none" stroke="#c8f53a" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function Spark({ sector }: { sector: SectorOutput }) {
  const vals = sector.days.slice(-140).map((d) => d.score);
  const n = vals.length;
  let d = '';
  let pen = false;
  vals.forEach((v, i) => {
    if (v === null) {
      pen = false;
      return;
    }
    d += `${pen ? 'L' : 'M'}${((i / (n - 1)) * 300).toFixed(1)},${(60 - (v / 100) * 56).toFixed(1)}`;
    pen = true;
  });
  return (
    <svg className="spark" viewBox="0 0 300 64" preserveAspectRatio="none" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

function HeroTrace({ sector }: { sector: SectorOutput }) {
  const vals = sector.days.map((d) => d.score);
  const n = vals.length;
  let d = '';
  let pen = false;
  vals.forEach((v, i) => {
    if (v === null) {
      pen = false;
      return;
    }
    d += `${pen ? 'L' : 'M'}${((i / (n - 1)) * 1000).toFixed(1)},${(96 - (v / 100) * 92).toFixed(1)}`;
    pen = true;
  });
  return (
    <svg className="hero-trace" viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
      <path key={sector.id} d={d} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function App() {
  const [data, setData] = useState<SismoData | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [sectorId, setSectorId] = useState('memes');
  const [active, setActive] = useState<SectionId>('hero');
  const [hoverEnd, setHoverEnd] = useState<number | null>(null);
  const [scrubEnd, setScrubEnd] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [tick, setTick] = useState(0);

  const scene = useRef<Scene>({
    sector: null,
    end: 0,
    ...LOOKS.hero,
  });

  // Data, refreshed every minute while the agent keeps writing.
  useEffect(() => {
    let alive = true;
    const pull = async () => {
      const d = await loadData();
      if (!alive) return;
      if (d) setData(d);
      setLoaded(true);
      setTick((t) => t + 1);
    };
    pull();
    const id = setInterval(pull, 60_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  const sector = useMemo(
    () => data?.sectors.find((s) => s.id === sectorId) ?? data?.sectors[0] ?? null,
    [data, sectorId],
  );
  const W = data?.method.window ?? 40;
  const liveEnd = sector ? sector.points.length - 1 : 0;
  const firstEnd = W - 1;
  const scrubAt = scrubEnd ?? liveEnd;

  // Which screen sits in the middle of the viewport.
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(e.target.id as SectionId);
      },
      { rootMargin: '-50% 0px -50% 0px' },
    );
    ORDER.forEach((id) => {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    });
    return () => io.disconnect();
  }, [loaded]);

  // Fade-in of text blocks.
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) e.target.classList.add('in');
      },
      { threshold: 0.15 },
    );
    document.querySelectorAll('.reveal:not(.in)').forEach((el) => io.observe(el));
    return () => io.disconnect();
  });

  // Feed the background.
  const bestEnd = useMemo(() => {
    if (!sector?.evaluation.best) return null;
    const i = sector.days.findIndex((d) => d.date === sector.evaluation.best?.alertDate);
    return i >= 0 ? i : null;
  }, [sector]);

  useEffect(() => {
    const look = LOOKS[active];
    let end = liveEnd;
    if (active === 'seismo' && hoverEnd !== null) end = Math.max(firstEnd, hoverEnd);
    if (active === 'scrub') end = scrubAt;
    if (active === 'evidence' && bestEnd !== null) end = Math.max(firstEnd, bestEnd);
    scene.current = { ...look, sector, end };
    document.documentElement.dataset.theme = look.theme;
  }, [active, sector, hoverEnd, scrubAt, bestEnd, liveEnd, firstEnd]);

  // Play through the year.
  useEffect(() => {
    if (!playing || !sector) return;
    const id = setInterval(() => {
      setScrubEnd((e) => {
        const next = (e ?? firstEnd) + 1;
        if (next >= liveEnd) {
          setPlaying(false);
          return liveEnd;
        }
        return next;
      });
    }, 90);
    return () => clearInterval(id);
  }, [playing, sector, firstEnd, liveEnd]);

  const onHover = useCallback((i: number | null) => setHoverEnd(i), []);

  const startPlay = () => {
    if (scrubAt >= liveEnd) setScrubEnd(firstEnd);
    setPlaying((p) => !p);
  };

  const ev = sector?.evaluation;
  // The crash whose run-up moved the score the most, alert or not.
  const closest = useMemo(() => {
    const list = (ev?.precursors ?? []).filter((p) => p.peak !== null);
    if (!list.length) return null;
    const pick = list.reduce((a, b) => ((b.peak ?? 0) - (b.from ?? 0) > (a.peak ?? 0) - (a.from ?? 0) ? b : a));
    return (pick.peak ?? 0) > (pick.from ?? 0) ? pick : null;
  }, [ev]);
  const scrubDate = sector ? (scrubAt >= liveEnd ? sector.live.at : sector.days[scrubAt]?.date) : null;
  const scrubScore = sector ? scoreAt(sector, scrubAt) : null;
  const scrubIndex = sector ? (scrubAt >= liveEnd ? (sector.days.at(-1)?.index ?? 1) * (1 + sector.live.basketChange) : sector.days[scrubAt]?.index ?? 1) : 1;

  const scrubPull = sector
    ? (scrubAt >= liveEnd
        ? sector.live.drivers.slice(0, 2).map((d) => [d.coin, d.share] as [number, number])
        : (sector.days[scrubAt]?.drivers ?? []).slice(0, 2)
      )
        .map(([i]) => sector.coins[i]?.symbol)
        .filter(Boolean)
        .join(' ')
    : '';

  const better = (a: number | null, b: number | null, higher = true) =>
    a !== null && b !== null && (higher ? a > b : a < b);

  return (
    <>
      <Cloud scene={scene} windowSize={W} />
      <div className="grain" />

      <header className="nav">
        <a className="brand" href="#hero">
          <Mark />
          SismoBit
        </a>
        <div className="nav-right">
          {data && <span className="live-dot">Live, updated {ago(data.generatedAt)}</span>}
          {data && data.sectors.length > 1 && (
            <div className="switch" role="group" aria-label="Basket">
              {data.sectors.map((s) => (
                <button key={s.id} aria-pressed={s.id === sector?.id} onClick={() => setSectorId(s.id)}>
                  {s.id === 'memes' ? 'Tokens' : 'Ecosystem'}
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      <main>
        <section className="screen" id="hero">
          <p className="eyebrow reveal">Solana market seismograph</p>
          <h1 className="title reveal d1">
            <span>The market has a shape.</span>
            <span>
              Does it <em>tear</em> before it falls?
            </span>
          </h1>
          <p className="lede reveal d2">
            An agent reads CoinGecko prices for two Solana baskets every hour, measures the geometry of the last
            forty days and signs each reading on Solana, so the answer is tested in public, misses included.
          </p>
          {sector ? (
            <div className="hero-reading reveal d3">
              <div className="big-number">
                {fmtScore(sector.live.score)}
                <small>/100</small>
              </div>
              <div className="reading-meta">
                <span className="state">{sector.live.state}</span>
                <span>{sector.name} instability, read {ago(sector.live.at)}</span>
                <span>Basket {fmtPct(sector.live.basketChange, 2)} since the daily close</span>
              </div>
            </div>
          ) : (
            loaded && (
              <p className="empty reveal d3">
                Waiting for the first reading. Run <code>npm run agent:once</code> and refresh.
              </p>
            )
          )}
          {sector && <HeroTrace sector={sector} />}
        </section>

        <section className="screen" id="shape">
          <p className="eyebrow reveal">How it reads the market</p>
          <h2 className="title reveal d1">
            <span>Every day is a point.</span>
            <span>
              Forty make a <em>shape.</em>
            </span>
          </h2>
          <div className="split" style={{ marginTop: 8 }}>
            <div>
              <p className="lede reveal d2">
                Each dot in the background is one real day of the basket: the returns of {sector?.coins.length ?? 12}{' '}
                tokens placed in a {sector?.coins.length ?? 12}-dimensional space and projected here to three. In calm
                weeks the days gather in a tight cloud.
              </p>
              <p className="lede reveal d2" style={{ marginTop: 18 }}>
                When the market starts to swing back and forth, the cloud opens into <strong>loops</strong>. SismoBit
                counts how many appear and how long they survive across every scale, using persistent homology from
                topological data analysis. The highlighted ring is the strongest loop today.
              </p>
            </div>
            {sector && (
              <div className="right-col reveal d3">
                <div className="facts">
                  <div>
                    <div className="fact-label">Tokens</div>
                    <div className="fact-value">{sector.coins.length}</div>
                  </div>
                  <div>
                    <div className="fact-label">Window</div>
                    <div className="fact-value">{W} days</div>
                  </div>
                  <div>
                    <div className="fact-label">Loops now</div>
                    <div className="fact-value">{sector.live.loops.length}</div>
                  </div>
                  <div>
                    <div className="fact-label">Strongest loop lives</div>
                    <div className="fact-value">
                      {sector.live.loops[0]
                        ? (sector.live.loops[0].death - sector.live.loops[0].birth).toFixed(3)
                        : '0'}
                    </div>
                  </div>
                </div>
                <div className="coins">
                  {sector.coins.map((c) =>
                    c.image ? (
                      <img key={c.id} className="coin" src={c.image} alt={c.symbol} title={`${c.name} (${c.symbol})`} loading="lazy" />
                    ) : null,
                  )}
                </div>
              </div>
            )}
          </div>
        </section>

        <section className="screen" id="lab">
          <p className="eyebrow reveal">Try the method yourself</p>
          <h2 className="title reveal d1">
            <span>Build a market.</span>
            <span>
              Watch it form <em>loops.</em>
            </span>
          </h2>
          <p className="lede reveal d2">
            Here each day is a point: how much token A and token B moved. Click to add days, or pick a scenario. Then
            grow the bubbles: when two touch, the days connect; when connections close a ring, a loop is born; when the
            ring fills in, it dies. The barcode on the right is the record of those lives, the same object the agent
            measures every hour.
          </p>
          <div className="reveal d3">
            <ShapeLab sector={sector} />
          </div>
        </section>

        <section className="screen" id="seismo">
          <p className="eyebrow reveal">The seismograph</p>
          <h2 className="title reveal d1">
            <span>A year of readings,</span>
            <span>
              one line you can <em>audit.</em>
            </span>
          </h2>
          {sector ? (
            <div className="reveal d2">
              <Chart sector={sector} alertLine={data?.method.alertPercentile ?? 95} onHover={onHover} />
            </div>
          ) : null}
        </section>

        <section className="screen" id="scrub">
          <p className="eyebrow reveal">Replay</p>
          <h2 className="title reveal d1">
            <span>Drag through the year</span>
            <span>
              and watch it <em>tear.</em>
            </span>
          </h2>
          {sector && (
            <div className="scrub reveal d2" style={{ marginTop: '38vh' }}>
              <div className="scrub-top">
                <div className="scrub-date">{scrubDate ? fmtDate(scrubDate) : ''}</div>
                <div className="scrub-stats">
                  <div>
                    Instability
                    <b>{fmtScore(scrubScore)}</b>
                  </div>
                  <div>
                    Basket since start
                    <b>{fmtPct(scrubIndex - 1)}</b>
                  </div>
                  <div>
                    Pulling
                    <b>{scrubPull || '—'}</b>
                  </div>
                  <button className="btn solid" onClick={startPlay}>
                    {playing ? 'Pause' : 'Play the year'}
                  </button>
                </div>
              </div>
              <div>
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
                  {sector.alerts.filter((a) => a.i >= firstEnd).map((a) => (
                    <span key={`a${a.i}`} style={{ left: `${((a.i - firstEnd) / (liveEnd - firstEnd)) * 100}%` }} />
                  ))}
                  {sector.crashes.filter((c) => c.i >= firstEnd).map((c) => (
                    <span className="crash" key={`c${c.i}`} style={{ left: `${((c.i - firstEnd) / (liveEnd - firstEnd)) * 100}%` }} />
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>

        <section className="screen" id="evidence">
          <p className="eyebrow reveal">Backtest</p>
          <h2 className="title reveal d1">
            <span>We count every miss,</span>
            <span>
              not only the <em>hits.</em>
            </span>
          </h2>
          {sector && ev && (
            <>
              <table className="compare reveal d2">
                <thead>
                  <tr>
                    <th>{sector.name}</th>
                    <th>Shape (SismoBit)</th>
                    <th>Volatility baseline</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Crashes warned in advance</td>
                    <td className={`num ${better(ev.shape.warned, ev.volatility.warned) ? 'win' : ''}`}>
                      {ev.shape.warned} of {ev.evaluable}
                    </td>
                    <td className={`num ${better(ev.volatility.warned, ev.shape.warned) ? 'win' : ''}`}>
                      {ev.volatility.warned} of {ev.evaluable}
                    </td>
                  </tr>
                  <tr>
                    <td>Median warning</td>
                    <td className="num">{ev.shape.medianLead === null ? '—' : `${ev.shape.medianLead} days`}</td>
                    <td className="num">{ev.volatility.medianLead === null ? '—' : `${ev.volatility.medianLead} days`}</td>
                  </tr>
                  <tr>
                    <td>Alerts raised</td>
                    <td className="num">{ev.shape.alerts}</td>
                    <td className="num">{ev.volatility.alerts}</td>
                  </tr>
                  <tr>
                    <td>False alarms</td>
                    <td className={`num ${better(ev.shape.falseAlarms, ev.volatility.falseAlarms, false) ? 'win' : ''}`}>
                      {ev.shape.falseAlarms}
                    </td>
                    <td className={`num ${better(ev.volatility.falseAlarms, ev.shape.falseAlarms, false) ? 'win' : ''}`}>
                      {ev.volatility.falseAlarms}
                    </td>
                  </tr>
                </tbody>
              </table>
              <p className="story reveal d3">
                {ev.best ? (
                  <>
                    The clearest case: on <em>{fmtDate(ev.best.alertDate)}</em> the shape crossed the{' '}
                    {data?.method.alertPercentile}th percentile. {ev.best.leadDays} days later the basket was{' '}
                    {Math.round(Math.abs(ev.best.drop) * 100)}% below its recent high.
                  </>
                ) : closest ? (
                  <>
                    No alert came before a crash in this sample. The closest call: in the two weeks before the{' '}
                    <em>{fmtDate(closest.crashDate)}</em> fall of {Math.round(Math.abs(closest.drop) * 100)}%, the
                    score climbed from {fmtScore(closest.from)} to {fmtScore(closest.peak)}, short of the{' '}
                    {data?.method.alertPercentile} line. We publish the misses too.
                  </>
                ) : (
                  <>
                    In this sample the shape did not raise an alert ahead of any crash. We publish that too, because a
                    signal you cannot check is not worth reading.
                  </>
                )}
              </p>
              <p className="fine reveal d3">
                Parameters were fixed before the first run on real data: {W}-day window, alert at the{' '}
                {data?.method.alertPercentile}th percentile of the score's own past, {data?.method.alertCooldown}-day
                cooldown, warning horizon of {data?.method.horizon} days. Scores use only past data. Scored since{' '}
                {ev.scoredFrom ? fmtDate(ev.scoredFrom) : '—'}, {ev.crashes} crashes detected, {ev.evaluable} with enough
                history to judge. Alerts younger than the horizon are left out of the false alarm count.
              </p>
              {ev.eventStudy && (
                <div className="event">
                  <div className="reveal d2">
                    <EventChart es={ev.eventStudy} />
                  </div>
                  <div className="reveal d3">
                    <div className="fact-label">Event study</div>
                    <p className="story" style={{ marginTop: 12 }}>
                      {eventSentence(ev.eventStudy)}
                    </p>
                    <p className="fine">
                      Line: average score around each crash. Shaded band: the 5th to 95th percentile of the same
                      average over 2,000 random sets of days. Dashed: the score's usual level.
                    </p>
                  </div>
                </div>
              )}
            </>
          )}
        </section>

        <section className="screen" id="drivers">
          <p className="eyebrow reveal">Inside the loop</p>
          <h2 className="title reveal d1">
            <span>Who is pulling</span>
            <span>
              the shape <em>apart?</em>
            </span>
          </h2>
          <p className="lede reveal d2">
            Each loop is a set of days that circle away from each other. SismoBit measures how much of that stretch
            comes from each token, so a reading names its causes, not only its size.
          </p>
          {sector && <Drivers sector={sector} />}
        </section>

        <section className="screen" id="liquidity">
          <p className="eyebrow reveal">On-chain liquidity</p>
          <h2 className="title reveal d1">
            <span>Shape is the warning.</span>
            <span>
              Liquidity is the <em>exit.</em>
            </span>
          </h2>
          {sector && <LiquidityView sector={sector} />}
        </section>

        <section className="screen" id="sectors">
          <p className="eyebrow reveal">Live</p>
          <h2 className="title reveal d1">
            <span>Two baskets,</span>
            <span>
              two <em>geometries.</em>
            </span>
          </h2>
          {data && (
            <div className="cards">
              {data.sectors.map((s, k) => (
                <button
                  key={s.id}
                  className={`card reveal d${k + 1}`}
                  aria-pressed={s.id === sector?.id}
                  onClick={() => setSectorId(s.id)}
                >
                  <div className="card-head">
                    <span className="card-name">{s.name}</span>
                    <span className="state">{s.live.state}</span>
                  </div>
                  <div className="card-score">{fmtScore(s.live.score)}</div>
                  <Spark sector={s} />
                  <div className="coins">
                    {s.coins.map((c) =>
                      c.image ? <img key={c.id} className="coin" src={c.image} alt={c.symbol} title={c.name} loading="lazy" /> : null,
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
          <p className="attribution reveal">
            Token data and logos: <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data provided by CoinGecko</a>
          </p>
        </section>

        <section className="screen" id="proof">
          <p className="eyebrow reveal">Proof on Solana</p>
          <h2 className="title reveal d1">
            <span>Signed on Solana</span>
            <span>
              before the <em>outcome.</em>
            </span>
          </h2>
          <p className="lede reveal d2">
            Every reading is saved as a file, hashed with SHA-256 and written into a Solana Memo by the agent's own
            wallet. This page downloads each file again, hashes it in your browser and compares it with the memo read
            straight from the chain. A warning cannot be edited after the fact.
          </p>
          <Proof data={data} refresh={tick} />
        </section>

        <section className="screen" id="prooflab">
          <p className="eyebrow reveal">Why the readings can be trusted</p>
          <h2 className="title reveal d1">
            <span>Change one digit.</span>
            <span>
              The chain will <em>know.</em>
            </span>
          </h2>
          <p className="lede reveal d2">
            How a value becomes public evidence without anyone having to trust anyone: a fingerprint, a signature and a
            shared ledger. Try to forge the agent's reading below.
          </p>
          <ProofLab data={data} />
        </section>

        <section className="screen" id="forecast">
          <p className="eyebrow reveal">Your turn</p>
          <h2 className="title reveal d1">
            <span>Read the shape.</span>
            <span>
              Sign your <em>call.</em>
            </span>
          </h2>
          <p className="lede reveal d2">
            Answer the same question SismoBit answers, with your own wallet, on Solana. The agent finds every forecast
            on-chain, judges it with CoinGecko data when the window closes and keeps a public score of traders against
            the machine.
          </p>
          <ForecastPanel data={data} sector={sector} refresh={tick} />
        </section>

        <section className="screen" id="agent">
          <p className="eyebrow reveal">The agent</p>
          <h2 className="title reveal d1">
            <span>It runs on its own,</span>
            <span>
              every hour, <em>unattended.</em>
            </span>
          </h2>
          <div className="steps">
            <div className="reveal d1">
              <div className="step-n">01</div>
              <div className="step-t">Read</div>
              <div className="step-d">Builds each basket from a CoinGecko category, keeps a year of daily closes and pulls live prices.</div>
            </div>
            <div className="reveal d2">
              <div className="step-n">02</div>
              <div className="step-t">Measure</div>
              <div className="step-d">Turns forty days into a point cloud and computes its loops with persistent homology.</div>
            </div>
            <div className="reveal d3">
              <div className="step-n">03</div>
              <div className="step-t">Sign</div>
              <div className="step-d">Writes the reading's hash to Solana from the agent wallet, so it is public before the outcome.</div>
            </div>
            <div className="reveal d3">
              <div className="step-n">04</div>
              <div className="step-t">Warn</div>
              <div className="step-d">When a basket crosses into tearing, it sends a Telegram alert with the on-chain proof.</div>
            </div>
          </div>
          <div className="cmd reveal">
            <div><span>$ </span>npm install</div>
            <div><span>$ </span>npm run wallet</div>
            <div><span>$ </span>npm run agent</div>
            <div><span>$ </span>npm run dev</div>
          </div>
        </section>
      </main>

      <footer className="footer">
        <span>SismoBit. A research tool, not financial advice.</span>
        <span>
          <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data provided by CoinGecko</a>
          {data?.generatedAt ? `, last reading ${fmtDate(data.generatedAt)}` : ''}. Readings signed on Solana Devnet.
        </span>
      </footer>
    </>
  );
}
