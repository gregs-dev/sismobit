import { useEffect, useRef } from 'react';
import type { SectorOutput } from '../shared/types.ts';
import { windowOf } from './lib.ts';

type RGB = [number, number, number];

interface Props {
  sector: SectorOutput | null;
  /** Index into `sector.points` of the last day shown. */
  end: number;
  windowSize: number;
  dark?: boolean;
  mesh?: boolean;
  /** Zoom relative to the box. */
  zoom?: number;
}

const MESH_DIST = 0.62;

/**
 * The real point cloud of a 40-day window, in a box: each dot is a day,
 * slowly turning in 3D, with the strongest loops drawn on top. It glides to
 * the new window when `end` changes.
 */
export function CloudCanvas({ sector, end, windowSize, dark = true, mesh = false, zoom = 1 }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const props = useRef({ sector, end, dark, mesh, zoom });
  props.current = { sector, end, dark, mesh, zoom };

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const N = windowSize;
    const seed = Array.from({ length: N }, (_, i) => {
      const t = (i / N) * Math.PI * 2 * 3.1;
      const z = (i / N) * 2 - 1;
      const r = Math.sqrt(1 - z * z) * 0.6;
      return [Math.cos(t) * r, Math.sin(t) * r, z * 0.6];
    });
    const cur = seed.map((p) => [...p]);
    let w = 0;
    let h = 0;
    let dpr = 1;
    let angle = 0.6;
    let raf = 0;
    let prev = performance.now();
    let loopAlpha = 0;
    let lastKey = '';
    let visible = true;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(canvas);

    const rgba = (c: RGB, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${Math.max(0, Math.min(1, a))})`;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(64, now - prev);
      prev = now;
      if (!visible) return;
      const p = props.current;
      const fg: RGB = p.dark ? [246, 246, 242] : [17, 17, 17];
      const accent: RGB = p.dark ? [200, 245, 58] : [31, 63, 174];
      const k = 1 - Math.pow(0.9, dt / 16.7);

      let targets = seed;
      let loops: { edges: [number, number][] }[] = [];
      let first = 0;
      if (p.sector && p.sector.points.length >= N) {
        const win = windowOf(p.sector, p.end, N);
        if (win.pts.length === N) targets = win.pts;
        loops = win.loops;
        first = win.first;
      }
      const key = `${p.sector?.id}:${p.end}`;
      if (key !== lastKey) {
        lastKey = key;
        loopAlpha = 0;
      }
      loopAlpha += (1 - loopAlpha) * k * 0.4;
      for (let i = 0; i < N; i++) for (let d = 0; d < 3; d++) cur[i][d] += (targets[i][d] - cur[i][d]) * k;
      if (!reduce) angle += dt * 0.00012;

      const cy = Math.cos(angle);
      const sy = Math.sin(angle);
      const ax = 0.42;
      const cx = Math.cos(ax);
      const sx = Math.sin(ax);
      const scale = Math.min(w, h) * 0.32 * p.zoom;
      const ox = w / 2;
      const oy = h / 2;
      const proj = cur.map(([x, y, z]) => {
        const x1 = x * cy + z * sy;
        const z1 = -x * sy + z * cy;
        const y1 = y * cx - z1 * sx;
        const z2 = y * sx + z1 * cx;
        const f = 3.6 / (3.6 - z2);
        return [ox + x1 * scale * f, oy + y1 * scale * f, z2, f];
      });

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const newest = proj[N - 1];
      if (!reduce) {
        for (let r = 0; r < 3; r++) {
          const phase = (now / 3200 + r / 3) % 1;
          ctx.beginPath();
          ctx.arc(newest[0], newest[1], 6 + phase * scale * 0.9, 0, Math.PI * 2);
          ctx.strokeStyle = rgba(accent, (1 - phase) * 0.25);
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }
      if (p.mesh) {
        ctx.lineWidth = 0.7;
        for (let i = 0; i < N; i++)
          for (let j = i + 1; j < N; j++) {
            const d = Math.hypot(cur[i][0] - cur[j][0], cur[i][1] - cur[j][1], cur[i][2] - cur[j][2]);
            if (d > MESH_DIST) continue;
            ctx.strokeStyle = rgba(fg, (1 - d / MESH_DIST) * 0.18);
            ctx.beginPath();
            ctx.moveTo(proj[i][0], proj[i][1]);
            ctx.lineTo(proj[j][0], proj[j][1]);
            ctx.stroke();
          }
      }
      ctx.beginPath();
      for (let i = 0; i < N; i++) (i ? ctx.lineTo : ctx.moveTo).call(ctx, proj[i][0], proj[i][1]);
      ctx.strokeStyle = rgba(fg, 0.16);
      ctx.lineWidth = 1;
      ctx.stroke();

      loops.slice(0, 2).forEach((loop, li) => {
        ctx.beginPath();
        for (const [a, b] of loop.edges) {
          const pa = proj[a - first];
          const pb = proj[b - first];
          if (!pa || !pb) continue;
          ctx.moveTo(pa[0], pa[1]);
          ctx.lineTo(pb[0], pb[1]);
        }
        ctx.strokeStyle = rgba(accent, (li === 0 ? 0.95 : 0.5) * loopAlpha);
        ctx.lineWidth = li === 0 ? 2.4 : 1.4;
        ctx.lineCap = 'round';
        ctx.stroke();
      });

      for (let i = 0; i < N; i++) {
        const [px, py, pz, f] = proj[i];
        const depth = (pz + 1.6) / 3.2;
        ctx.beginPath();
        ctx.arc(px, py, (1.2 + depth * 1.8) * f, 0, Math.PI * 2);
        ctx.fillStyle = rgba(fg, 0.35 + depth * 0.6);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(newest[0], newest[1], 5, 0, Math.PI * 2);
      ctx.fillStyle = rgba(accent, 1);
      ctx.fill();
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
    };
  }, [windowSize]);

  return <canvas ref={ref} className="cloud-canvas" aria-hidden="true" />;
}
