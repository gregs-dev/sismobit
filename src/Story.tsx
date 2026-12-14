import { useEffect, useMemo, useState } from 'react';
import type { ForecastData, LedgerEntry, SectorOutput, SismoData } from '../shared/types.ts';
import { ago, explorerTx, fmtDate, fmtScore, fmtTime, loadLedger } from './lib.ts';
import { fmtUsd } from './Extra.tsx';

/* ------------------------------------------------------------------ */
/* One crash, told in three chapters, from the real data.              */
/* ------------------------------------------------------------------ */

/** The crash with the clearest build-up before it, and whether an alert came first. */
export function pickCrash(sector: SectorOutput, horizon: number) {
  const days = sector.days;
  const idx = (date: string | null) => (date ? days.findIndex((d) => d.date === date) : -1);
  const ranked = (sector.evaluation.precursors ?? [])
    .filter((p) => p.from !== null && p.peak !== null && idx(p.crashDate) > horizon)
    .sort((a, b) => b.peak! - b.from! - (a.peak! - a.from!));
  const p = ranked[0];
  if (!p) return null;
  const ci = idx(p.crashDate);
  const si = ci - horizon;
  const pi = Math.min(ci, Math.max(si, idx(p.peakDate)));
  const alert = sector.alerts.find((a) => a.i >= si && a.i < ci);
  return { p, ci, si, pi, alertAt: alert ? alert.i : null };
}

interface Chapter {
  key: string;
  label: string;
  i: number;
  title: string;
  body: string;
}

export function CrashStory({
  sector,
  alertLine,
  horizon,
  onReplay,
}: {
  sector: SectorOutput;
  alertLine: number;
  horizon: number;
  onReplay: (from: number, to: number) => void;
}) {
  const story = useMemo(() => {
    const days = sector.days;
    const pick = pickCrash(sector, horizon);
    if (!pick) return null;
    const { p, ci, si, pi, alertAt } = pick;
    const lo = Math.max(0, ci - horizon * 2);
    const hi = Math.min(days.length - 1, ci + 7);
    const base = days[si].index;
    const pct = (i: number) => Math.round((days[i].index / base - 1) * 100);
    const net = (i: number) => days[i].netScore;
    const drop = Math.round(Math.abs(p.drop) * 100);
    const chapters: Chapter[] = [
      {
        key: 'before',
        label: `${horizon} days before`,
        i: si,
        title: `${fmtDate(days[si].date)}. Nothing on the surface.`,
        body: `The shape score sits at ${fmtScore(days[si].score)} of 100${
          net(si) !== null ? `, network coupling at ${fmtScore(net(si))}` : ''
        }. Prices look ordinary.`,
      },
      {
        key: 'build',
        label: 'The build-up',
        i: pi,
        title: `${fmtDate(days[pi].date)}. The shape stretches.`,
        body: `The score climbs to ${fmtScore(p.peak)}${net(pi) !== null ? `, coupling reads ${fmtScore(net(pi))}` : ''}. The basket is ${pct(pi) >= 0 ? 'up' : 'down'} ${Math.abs(pct(pi))}% from the start. ${
          alertAt !== null
            ? `The alert fires on ${fmtDate(days[alertAt].date)}, ${ci - alertAt} days ahead.`
            : (p.peak ?? 0) < alertLine
              ? `Still under the ${alertLine} line, so no alert.`
              : 'It touches the line, but inside the cooldown of an earlier alert.'
        }`,
      },
      {
        key: 'fall',
        label: 'The fall',
        i: ci,
        title: `${fmtDate(days[ci].date)}. The basket breaks.`,
        body:
          alertAt !== null
            ? `It crosses the crash line, and within two weeks falls to ${drop}% below its recent high. This time the warning came first. One case is not a track record, so the full count is below.`
            : `It crosses the crash line, and within two weeks falls to ${drop}% below its recent high. The rise was there, the alert was not. Where the line sits is the open question, and it was fixed before any of this happened.`,
      },
    ];
    return { chapters, lo, hi, si, ci, drop, date: p.crashDate };
  }, [sector, horizon, alertLine]);


  const [active, setActive] = useState(0);
  useEffect(() => setActive(0), [sector.id]);

  if (!story) {
    return <p className="lead">No crash in this basket yet with enough history to tell its story.</p>;
  }

  const { chapters, lo, hi } = story;
  const W = 1000;
  const H = 340;
  const top = 18;
  const scoreH = 210;
  const basketTop = 262;
  const basketH = 60;
  const x = (i: number) => ((i - lo) / (hi - lo)) * W;
  const ys = (v: number) => top + (1 - v / 100) * scoreH;
  const days = sector.days;
  const idxs = Array.from({ length: hi - lo + 1 }, (_, k) => lo + k);
  const path = (val: (i: number) => number | null, y: (v: number) => number) => {
    let d = '';
    let pen = false;
    for (const i of idxs) {
      const v = val(i);
      if (v === null) {
        pen = false;
        continue;
      }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    }
    return d;
  };
  const levels = idxs.map((i) => days[i].index);
  const lmin = Math.min(...levels);
  const lmax = Math.max(...levels);
  const yb = (v: number) => basketTop + (1 - (v - lmin) / (lmax - lmin || 1)) * basketH;
  const ch = chapters[active];

  return (
    <div className="crash-story">
      <div className="cs-chapters" role="tablist" aria-label="Chapters">
        {chapters.map((c, k) => (
          <button
            key={c.key}
            role="tab"
            aria-selected={k === active}
            className={k === active ? 'on' : ''}
            onClick={() => setActive(k)}
          >
            <span className="cs-num">0{k + 1}</span>
            {c.label}
          </button>
        ))}
      </div>
      <div className="cs-body">
        <div className="cs-text" key={ch.key}>
          <h3>{ch.title}</h3>
          <p>{ch.body}</p>
          <div className="cs-actions">
            {active < chapters.length - 1 ? (
              <button className="btn lime" onClick={() => setActive(active + 1)}>
                Next chapter
              </button>
            ) : (
              <button className="btn lime" onClick={() => onReplay(story.si, story.ci)}>
                Replay these weeks
              </button>
            )}
          </div>
        </div>
        <svg className="cs-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Scores and basket around the crash">
          <rect x={x(story.si)} y={top} width={x(story.ci) - x(story.si)} height={basketTop + basketH - top} className="cs-window" />
          <line x1={0} x2={W} y1={ys(alertLine)} y2={ys(alertLine)} className="cs-alert" />
          <text x={4} y={ys(alertLine) - 6} className="cs-axis">
            Alert line {alertLine}
          </text>
          <path d={path((i) => days[i].netScore, ys)} className="cs-net" />
          <path d={path((i) => days[i].score, ys)} className="cs-shape" />
          <path d={path((i) => days[i].index, yb)} className="cs-basket" />
          <text x={4} y={basketTop - 8} className="cs-axis">
            Basket
          </text>
          {chapters.map((c, k) => (
            <g key={c.key} className={k === active ? 'cs-mark on' : 'cs-mark'}>
              <line x1={x(c.i)} x2={x(c.i)} y1={top} y2={basketTop + basketH} />
              {days[c.i].score !== null && <circle cx={x(c.i)} cy={ys(days[c.i].score!)} r={k === active ? 7 : 4} />}
            </g>
          ))}
        </svg>
        <div className="cs-key">
          <span>
            <i className="k-shape" />
            Shape score
          </span>
          <span>
            <i className="k-net" />
            Network coupling
          </span>
          <span>
            <i className="k-basket" />
            Basket level
          </span>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* What the agent did in its last cycle, and where each input came from. */
/* ------------------------------------------------------------------ */

async function loadForecasts(): Promise<ForecastData | null> {
  try {
    const res = await fetch(`/data/forecasts.json?t=${Date.now()}`);
    return res.ok ? ((await res.json()) as ForecastData) : null;
  } catch {
    return null;
  }
}

const shortSig = (s: string) => `${s.slice(0, 6)}...${s.slice(-6)}`;

export function AgentLog({ data, refresh }: { data: SismoData | null; refresh: number }) {
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [fc, setFc] = useState<ForecastData | null>(null);

  useEffect(() => {
    let alive = true;
    Promise.all([loadLedger(), loadForecasts()]).then(([l, f]) => {
      if (!alive) return;
      setLedger(l);
      setFc(f);
    });
    return () => {
      alive = false;
    };
  }, [refresh]);

  const cycle = useMemo(() => {
    if (!ledger.length) return [];
    const last = Math.max(...ledger.map((e) => Date.parse(e.at)));
    return ledger.filter((e) => last - Date.parse(e.at) < 10 * 60_000);
  }, [ledger]);

  // One slot per hour over the last day: did the agent sign a reading in it?
  const hours = useMemo(() => {
    const now = Date.now();
    const slots = Array.from({ length: 24 }, (_, k) => ({ k, signed: false, ran: false, at: '' }));
    for (const e of ledger) {
      const age = (now - Date.parse(e.at)) / 3_600_000;
      if (age < 0 || age >= 24) continue;
      const s = slots[23 - Math.floor(age)];
      s.ran = true;
      s.at = e.at;
      if (e.signature) s.signed = true;
    }
    return slots;
  }, [ledger]);

  if (!data) return null;
  const tokens = data.sectors.reduce((t, s) => t + s.coins.length, 0);
  const mints = data.sectors.reduce((t, s) => t + (s.liquidity?.tokens.length ?? 0), 0);
  const reserve = data.sectors.reduce((t, s) => t + (s.liquidity?.total ?? 0), 0);
  const ranHours = hours.filter((h) => h.ran).length;
  const next = Date.parse(data.generatedAt) + data.agent.intervalMinutes * 60_000;
  const mins = Math.round((next - Date.now()) / 60_000);
  const judged = fc ? fc.forecasts.filter((f) => f.outcome !== null).length : 0;

  const steps = [
    {
      what: 'Read prices',
      text: `${tokens} Solana tokens in ${data.sectors.length} baskets, plus a year of daily closes for each.`,
      src: ['CoinGecko /coins/markets', 'CoinGecko /coins/{id}/market_chart'],
    },
    mints > 0 && {
      what: 'Read pools',
      text: `DEX reserve for ${mints} mints on Solana, ${fmtUsd(reserve)} in total${
        data.sectors.some((s) => s.liquidity?.excluded?.length) ? ', SOL left out' : ''
      }.`,
      src: ['CoinGecko /onchain/networks/solana/tokens/multi'],
    },
    {
      what: 'Measured',
      text: data.sectors
        .map(
          (s) =>
            `${s.id === 'memes' ? 'Tokens' : 'Ecosystem'} shape ${fmtScore(s.live.score)}${
              s.live.netScore !== null ? `, coupling ${fmtScore(s.live.netScore)}` : ''
            }`,
        )
        .join('. ') + '.',
      src: ['Persistent homology', 'Forman-Ricci curvature'],
    },
    {
      what: 'Signed',
      text: cycle.length
        ? `${cycle.filter((e) => e.signature).length} of ${cycle.length} readings hashed and written to Solana Devnet.`
        : 'Waiting for the first signed reading.',
      sigs: cycle.filter((e) => e.signature).map((e) => e.signature!) as string[],
      src: ['Solana Memo program'],
    },
    {
      what: 'Checked calls',
      text: fc
        ? `${fc.forecasts.length} visitor forecasts found on-chain, ${judged} already judged against CoinGecko closes.`
        : 'Looked for visitor forecasts on-chain.',
      src: ['Solana getSignaturesForAddress'],
    },
  ].filter(Boolean) as { what: string; text: string; src: string[]; sigs?: string[] }[];

  return (
    <div className="agent-log">
      <div className="al-head">
        <div>
          <span className="al-dot" />
          Last cycle {ago(data.generatedAt)}, at {fmtTime(data.generatedAt)}
        </div>
        <div className="al-next">{mins > 0 ? `Next in about ${mins} min` : 'Next cycle due now'}</div>
      </div>
      <ol className="al-steps">
        {steps.map((s, k) => (
          <li key={s.what} className="reveal" style={{ transitionDelay: `${k * 70}ms` }}>
            <span className="al-num">0{k + 1}</span>
            <div>
              <b>{s.what}</b>
              <p>{s.text}</p>
              <div className="al-src">
                {s.src.map((x) => (
                  <code key={x}>{x}</code>
                ))}
                {s.sigs?.map((sig) => (
                  <a key={sig} href={explorerTx(sig)} target="_blank" rel="noreferrer">
                    {shortSig(sig)}
                  </a>
                ))}
              </div>
            </div>
          </li>
        ))}
      </ol>
      <div className="al-hours">
        <div className="al-hours-label">
          Readings in {ranHours} of the last 24 hours. Dark: signed on Solana. Grey: computed, not signed.
        </div>
        <div className="al-strip">
          {hours.map((h) => (
            <i
              key={h.k}
              className={h.signed ? 'signed' : h.ran ? 'ran' : ''}
              title={h.at ? fmtTime(h.at) : 'No reading'}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
