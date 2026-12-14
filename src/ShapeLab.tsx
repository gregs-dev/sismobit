import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { landscapeL1, ripsH1 } from '../shared/tda.ts';
import type { SectorOutput } from '../shared/types.ts';

type P = [number, number];

// Deterministic noise so every preset looks the same on every visit.
function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}
function gauss(r: () => number) {
  return Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
}

const PRESETS: Record<string, { label: string; make: () => P[] }> = {
  calm: {
    label: 'Calm',
    make: () => {
      const r = rng(7);
      return Array.from({ length: 30 }, () => [gauss(r) * 0.12, gauss(r) * 0.12] as P);
    },
  },
  swing: {
    label: 'Swinging',
    make: () => {
      const r = rng(11);
      return Array.from({ length: 30 }, (_, i) => {
        const a = (i / 30) * Math.PI * 2;
        return [Math.cos(a) * 0.6 + gauss(r) * 0.06, Math.sin(a) * 0.45 + gauss(r) * 0.06] as P;
      });
    },
  },
  panic: {
    label: 'Panic',
    make: () => {
      const r = rng(5);
      const pts = Array.from({ length: 24 }, () => [gauss(r) * 0.1, gauss(r) * 0.1] as P);
      for (let i = 0; i < 7; i++) {
        const a = -2.2 + i * 0.35;
        pts.push([Math.cos(a) * (0.55 + r() * 0.35), Math.sin(a) * (0.55 + r() * 0.35)]);
      }
      return pts;
    },
  },
};

/** H0 bars: every point is born at 0 and dies when it merges (Kruskal). */
function h0Deaths(pts: P[]): number[] {
  const n = pts.length;
  const edges: [number, number, number][] = [];
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) edges.push([Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]), i, j]);
  edges.sort((a, b) => a[0] - b[0]);
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  const deaths: number[] = [];
  for (const [d, i, j] of edges) {
    const a = find(i);
    const b = find(j);
    if (a !== b) {
      parent[a] = b;
      deaths.push(d);
    }
  }
  return deaths;
}

interface Props {
  sector: SectorOutput | null;
}

/**
 * A hands-on version of what the agent does: days are points in a plane,
 * each point grows a bubble of radius r/2, touching bubbles connect, closed
 * rings are loops, and the barcode records when each loop is born and filled.
 */
export function ShapeLab({ sector }: Props) {
  const [pts, setPts] = useState<P[]>(() => PRESETS.swing.make());
  const [preset, setPreset] = useState('swing');
  const [r, setR] = useState(0.35);
  const [playing, setPlaying] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 600, h: 520 });

  const pairs = useMemo(() => ripsH1(pts), [pts]);
  const h0 = useMemo(() => h0Deaths(pts), [pts]);
  const l1 = landscapeL1(pairs);
  const maxScale = useMemo(() => {
    const m = Math.max(0.4, ...pairs.map((p) => p.death), ...h0);
    return Math.min(2, m * 1.1);
  }, [pairs, h0]);
  const alive = pairs.filter((p) => p.birth <= r && r < p.death);
  const pieces = h0.filter((d) => d > r).length + (pts.length ? 1 : 0);

  // Real preset: the basket's last days on its two main axes.
  const loadReal = () => {
    if (!sector) return;
    const last = sector.points.slice(-40);
    setPts(last.map((p) => [p[0] * 0.55, p[1] * 0.55] as P));
    setPreset('real');
  };

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let t0 = performance.now();
    const start = 0.02;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / 6000);
      setR(start + (maxScale - start) * k);
      if (k < 1) raf = requestAnimationFrame(step);
      else setPlaying(false);
    };
    t0 = performance.now();
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, maxScale]);

  // Drawing.
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    el.width = size.w * dpr;
    el.height = size.h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.w, size.h);
    const S = Math.min(size.w, size.h) / 2.4;
    const X = (x: number) => size.w / 2 + x * S;
    const Y = (y: number) => size.h / 2 - y * S;

    // Axes.
    ctx.strokeStyle = 'rgba(246,246,242,0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, Y(0));
    ctx.lineTo(size.w, Y(0));
    ctx.moveTo(X(0), 0);
    ctx.lineTo(X(0), size.h);
    ctx.stroke();

    const n = pts.length;
    const d = (i: number, j: number) => Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]);

    // Bubbles.
    for (const p of pts) {
      ctx.beginPath();
      ctx.arc(X(p[0]), Y(p[1]), (r / 2) * S, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(200,245,58,0.045)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(200,245,58,0.18)';
      ctx.stroke();
    }
    // Filled triangles: three days all within r of each other.
    ctx.fillStyle = 'rgba(246,246,242,0.05)';
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        if (d(i, j) > r) continue;
        for (let k = j + 1; k < n; k++) {
          if (d(i, k) > r || d(j, k) > r) continue;
          ctx.beginPath();
          ctx.moveTo(X(pts[i][0]), Y(pts[i][1]));
          ctx.lineTo(X(pts[j][0]), Y(pts[j][1]));
          ctx.lineTo(X(pts[k][0]), Y(pts[k][1]));
          ctx.closePath();
          ctx.fill();
        }
      }
    // Edges.
    ctx.strokeStyle = 'rgba(246,246,242,0.32)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        if (d(i, j) > r) continue;
        ctx.moveTo(X(pts[i][0]), Y(pts[i][1]));
        ctx.lineTo(X(pts[j][0]), Y(pts[j][1]));
      }
    ctx.stroke();
    // Loops alive at this scale.
    alive.forEach((loop, li) => {
      ctx.beginPath();
      for (const [a, b] of loop.cycle) {
        ctx.moveTo(X(pts[a][0]), Y(pts[a][1]));
        ctx.lineTo(X(pts[b][0]), Y(pts[b][1]));
      }
      ctx.strokeStyle = li === 0 ? '#c8f53a' : 'rgba(200,245,58,0.6)';
      ctx.lineWidth = li === 0 ? 3 : 2;
      ctx.lineCap = 'round';
      ctx.stroke();
    });
    // Days.
    for (const p of pts) {
      ctx.beginPath();
      ctx.arc(X(p[0]), Y(p[1]), 3.4, 0, Math.PI * 2);
      ctx.fillStyle = '#f6f6f2';
      ctx.fill();
    }
  }, [pts, r, size, alive]);

  const add = (e: PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const S = Math.min(rect.width, rect.height) / 2.4;
    const x = (e.clientX - rect.left - rect.width / 2) / S;
    const y = -(e.clientY - rect.top - rect.height / 2) / S;
    setPts((p) => [...p.slice(-59), [x, y]]);
    setPreset('custom');
  };

  // Barcode.
  const bars = [
    ...h0.map((death) => ({ kind: 'piece' as const, birth: 0, death })),
    ...pairs.map((p) => ({ kind: 'loop' as const, birth: p.birth, death: p.death })),
  ];
  const loopsBars = bars.filter((b) => b.kind === 'loop');
  const pieceBars = bars.filter((b) => b.kind === 'piece').sort((a, b) => b.death - a.death).slice(0, 14);
  const bx = (v: number) => `${Math.min(100, (v / maxScale) * 100)}%`;

  return (
    <div className="lab">
      <div className="lab-stage">
        <canvas ref={canvas} className="lab-canvas" onPointerDown={add} aria-label="Click to add a day" />
        <div className="lab-axis-x">Move of token A</div>
        <div className="lab-axis-y">Move of token B</div>
      </div>

      <div className="lab-side">
        <div className="lab-presets">
          {Object.entries(PRESETS).map(([k, v]) => (
            <button
              key={k}
              className="btn"
              aria-pressed={preset === k}
              onClick={() => {
                setPts(v.make());
                setPreset(k);
              }}
            >
              {v.label}
            </button>
          ))}
          <button className="btn" aria-pressed={preset === 'real'} onClick={loadReal} disabled={!sector}>
            Real basket
          </button>
          <button
            className="btn"
            onClick={() => {
              setPts([]);
              setPreset('custom');
            }}
          >
            Clear
          </button>
        </div>

        <div className="lab-scale">
          <div className="lab-scale-top">
            <span className="fact-label">Scale</span>
            <button className="btn solid" onClick={() => setPlaying((p) => !p)}>
              {playing ? 'Pause' : 'Grow the bubbles'}
            </button>
          </div>
          <input
            className="range"
            type="range"
            min={0.01}
            max={maxScale}
            step={0.005}
            value={r}
            onChange={(e) => {
              setPlaying(false);
              setR(Number(e.target.value));
            }}
            aria-label="Scale"
          />
        </div>

        <div className="lab-stats">
          <div>
            <div className="fact-label">Days</div>
            <div className="fact-value">{pts.length}</div>
          </div>
          <div>
            <div className="fact-label">Pieces</div>
            <div className="fact-value">{pieces}</div>
          </div>
          <div>
            <div className="fact-label">Loops now</div>
            <div className="fact-value">{alive.length}</div>
          </div>
          <div>
            <div className="fact-label">Total persistence (L1)</div>
            <div className="fact-value">{(l1 * 100).toFixed(2)}</div>
          </div>
        </div>

        <div className="barcode" aria-label="Persistence barcode">
          <div className="fact-label">Barcode: loops</div>
          {loopsBars.length === 0 && <div className="bar-empty">No loop in this cloud.</div>}
          {loopsBars.slice(0, 8).map((b, i) => (
            <div className="bar-row" key={`l${i}`}>
              <i
                className={`bar loop ${b.birth <= r && r < b.death ? 'on' : ''}`}
                style={{ left: bx(b.birth), width: `calc(${bx(b.death)} - ${bx(b.birth)})` }}
              />
            </div>
          ))}
          <div className="fact-label" style={{ marginTop: 14 }}>
            Barcode: pieces
          </div>
          {pieceBars.map((b, i) => (
            <div className="bar-row thin" key={`p${i}`}>
              <i className={`bar piece ${r < b.death ? 'on' : ''}`} style={{ left: 0, width: bx(b.death) }} />
            </div>
          ))}
          <div className="bar-cursor" style={{ left: bx(r) }} />
        </div>
      </div>
    </div>
  );
}
