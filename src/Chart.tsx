import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import type { SectorOutput } from '../shared/types.ts';
import { fmtDate, fmtPct, fmtScore } from './lib.ts';

interface Props {
  sector: SectorOutput;
  alertLine: number;
  onHover: (i: number | null) => void;
}

const PAD = { l: 34, r: 8, t: 16, b: 28 };

export function Chart({ sector, alertLine, onHover }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1000);
  const [height, setHeight] = useState(380);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setWidth(el.clientWidth);
      const svg = el.querySelector('svg');
      if (svg) setHeight(svg.clientHeight);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const days = sector.days;
  const n = days.length;
  const iw = Math.max(10, width - PAD.l - PAD.r);
  const ih = Math.max(10, height - PAD.t - PAD.b);
  const x = (i: number) => PAD.l + (i / Math.max(1, n - 1)) * iw;
  const y = (v: number) => PAD.t + (1 - v / 100) * ih;

  const paths = useMemo(() => {
    const line = (get: (i: number) => number | null) => {
      let d = '';
      let pen = false;
      for (let i = 0; i < n; i++) {
        const v = get(i);
        if (v === null) {
          pen = false;
          continue;
        }
        d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
        pen = true;
      }
      return d;
    };
    const idx = days.map((d) => Math.log(d.index));
    const lo = Math.min(...idx);
    const hi = Math.max(...idx);
    return {
      score: line((i) => days[i].score),
      vol: line((i) => days[i].volScore),
      net: line((i) => days[i].netScore ?? null),
      basket: line((i) => (hi > lo ? ((idx[i] - lo) / (hi - lo)) * 100 : 50)),
    };
  }, [sector, width, height]);

  const months = useMemo(() => {
    const out: { i: number; label: string }[] = [];
    let last = '';
    days.forEach((d, i) => {
      const m = d.date.slice(0, 7);
      if (m !== last && d.date.slice(8) <= '07') {
        out.push({ i, label: new Date(`${d.date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }) });
      }
      last = m;
    });
    return out.filter((_, k) => k % (width < 700 ? 2 : 1) === 0);
  }, [days, width]);

  const move = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left - PAD.l) / iw) * (n - 1));
    const c = Math.max(0, Math.min(n - 1, i));
    setHover(c);
    onHover(c);
  };
  const leave = () => {
    setHover(null);
    onHover(null);
  };

  const hd = hover !== null ? days[hover] : null;

  return (
    <div className="chart-wrap" ref={wrap}>
      <svg className="chart" onPointerMove={move} onPointerLeave={leave} role="img" aria-label={`Instability score of ${sector.name} over time`}>
        {sector.crashes.map((c) => (
          <rect key={c.date} x={x(c.i) - 2} y={PAD.t} width={Math.max(4, x(c.i + 4) - x(c.i))} height={ih} fill="rgba(31,63,174,0.16)" />
        ))}
        {[0, 50, alertLine, 100].map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={PAD.l + iw} y1={y(v)} y2={y(v)} stroke="currentColor" strokeOpacity={v === alertLine ? 0.35 : 0.08} strokeDasharray={v === alertLine ? '3 5' : undefined} />
            <text x={0} y={y(v) + 4}>{v}</text>
          </g>
        ))}
        {months.map((m) => (
          <text key={m.i} x={x(m.i)} y={height - 6}>
            {m.label}
          </text>
        ))}
        <path d={paths.basket} fill="none" stroke="currentColor" strokeOpacity={0.18} strokeWidth={1} />
        <path d={paths.vol} fill="none" stroke="currentColor" strokeOpacity={0.45} strokeWidth={1} strokeDasharray="2 4" />
        <path d={paths.net} fill="none" stroke="#1f3fae" strokeOpacity={0.75} strokeWidth={1.2} />
        <path d={paths.score} fill="none" stroke="currentColor" strokeWidth={1.6} />
        {sector.alerts.map((a) => (
          <circle key={a.date} cx={x(a.i)} cy={y(a.value)} r={5} fill="#c8f53a" stroke="#0a0a0a" strokeWidth={1} />
        ))}
        {hover !== null && (
          <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={PAD.t + ih} stroke="currentColor" strokeOpacity={0.5} />
        )}
      </svg>
      {hd && hover !== null && (
        <div className="tip" style={{ left: x(hover), top: y(hd.score ?? 50) }}>
          {fmtDate(hd.date)}
          <br />
          Shape {fmtScore(hd.score)} &nbsp; Network {fmtScore(hd.netScore ?? null)} &nbsp; Volatility {fmtScore(hd.volScore)}
          <br />
          Basket {fmtPct(hd.index - 1)} since start
        </div>
      )}
      <div className="chart-legend">
        <span className="key"><i />Shape instability</span>
        <span className="key"><i style={{ background: '#1f3fae' }} />Network coupling (Forman-Ricci)</span>
        <span className="key"><i className="dots" />Volatility baseline</span>
        <span className="key"><i className="crash-key" />Crash, basket {Math.round(sector.crashDrop * 100)}% below its 14-day high</span>
        <span className="key"><i className="alert" />Alert</span>
      </div>
      <p className="attribution">
        Prices: <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data provided by CoinGecko</a>
      </p>
    </div>
  );
}
