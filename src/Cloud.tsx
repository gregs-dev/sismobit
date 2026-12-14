import { useEffect, useRef, type MutableRefObject } from 'react';
import { windowOf, type Scene, type Theme } from './lib.ts';

type RGB = [number, number, number];

const PALETTE: Record<Theme, { fg: RGB; accent: RGB }> = {
  dark: { fg: [246, 246, 242], accent: [200, 245, 58] },
  navy: { fg: [246, 246, 242], accent: [200, 245, 58] },
  light: { fg: [10, 10, 10], accent: [31, 63, 174] },
};

const MESH_DIST = 0.62;

interface Props {
  scene: MutableRefObject<Scene>;
  windowSize: number;
}

/**
 * The animated wallpaper: the real point cloud of the current window,
 * projected to 3D, slowly turning, with its persistent loops drawn on top.
 */
export function Cloud({ scene, windowSize }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const N = windowSize;
    const cur = Array.from({ length: N }, () => [0, 0, 0] as number[]);
    const seed = Array.from({ length: N }, (_, i) => {
      // Placeholder positions before data arrives: a soft sphere.
      const t = (i / N) * Math.PI * 2 * 3.1;
      const z = (i / N) * 2 - 1;
      const r = Math.sqrt(1 - z * z) * 0.6;
      return [Math.cos(t) * r, Math.sin(t) * r, z * 0.6];
    });
    seed.forEach((p, i) => (cur[i] = [...p]));

    let loopAlpha = 0;
    let lastLoopKey = '';
    let w = 0;
    let h = 0;
    let dpr = 1;
    const view = { x: 0.68, y: 0.5, size: 1, opacity: 1 };
    const col = { fg: [...PALETTE.dark.fg], accent: [...PALETTE.dark.accent] };
    let mouseX = 0;
    let mouseY = 0;
    let angle = 0.6;
    let raf = 0;
    let prev = performance.now();

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    };
    resize();
    window.addEventListener('resize', resize);
    const onMove = (e: PointerEvent) => {
      mouseX = e.clientX / w - 0.5;
      mouseY = e.clientY / h - 0.5;
    };
    window.addEventListener('pointermove', onMove);

    const rgba = (c: number[], a: number) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${Math.max(0, Math.min(1, a))})`;

    const frame = (now: number) => {
      const dt = Math.min(64, now - prev);
      prev = now;
      const s = scene.current;
      const k = 1 - Math.pow(0.92, dt / 16.7);

      // Targets from the scene.
      let targets = seed;
      let loops: { edges: [number, number][] }[] = [];
      let first = 0;
      if (s.sector && s.sector.points.length >= N) {
        const win = windowOf(s.sector, s.end, N);
        targets = win.pts.length === N ? win.pts : seed;
        loops = win.loops;
        first = win.first;
      }
      const key = `${s.sector?.id}:${s.end}`;
      if (key !== lastLoopKey) {
        lastLoopKey = key;
        loopAlpha = 0;
      }
      loopAlpha += (1 - loopAlpha) * k * 0.35;

      for (let i = 0; i < N; i++) {
        const t = targets[i] ?? seed[i];
        for (let d = 0; d < 3; d++) cur[i][d] += (t[d] - cur[i][d]) * k * 0.9;
      }
      view.x += (s.anchorX - view.x) * k * 0.6;
      view.y += (s.anchorY - view.y) * k * 0.6;
      view.size += (s.size - view.size) * k * 0.6;
      view.opacity += (s.opacity - view.opacity) * k * 0.6;
      const pal = PALETTE[s.theme];
      for (let c = 0; c < 3; c++) {
        col.fg[c] += (pal.fg[c] - col.fg[c]) * k * 0.5;
        col.accent[c] += (pal.accent[c] - col.accent[c]) * k * 0.5;
      }
      if (!reduce) angle += dt * 0.00011;

      // Projection.
      const ay = angle + mouseX * 0.5;
      const ax = 0.42 + mouseY * 0.3;
      const cy = Math.cos(ay);
      const sy = Math.sin(ay);
      const cx = Math.cos(ax);
      const sx = Math.sin(ax);
      const scale = Math.min(w, h) * 0.3 * view.size;
      const ox = w * view.x;
      const oy = h * view.y;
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
      const O = view.opacity;

      // Seismic rings breathing out of the newest day.
      const newest = proj[N - 1];
      if (!reduce) {
        for (let r = 0; r < 3; r++) {
          const phase = ((now / 3200 + r / 3) % 1);
          ctx.beginPath();
          ctx.arc(newest[0], newest[1], 8 + phase * scale * 0.9, 0, Math.PI * 2);
          ctx.strokeStyle = rgba(col.accent, (1 - phase) * 0.22 * O);
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

      // Rips mesh: pairs closer than a fixed scale.
      if (s.mesh) {
        ctx.lineWidth = 0.7;
        for (let i = 0; i < N; i++) {
          for (let j = i + 1; j < N; j++) {
            const a = cur[i];
            const b = cur[j];
            const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
            if (d > MESH_DIST) continue;
            ctx.strokeStyle = rgba(col.fg, (1 - d / MESH_DIST) * 0.16 * O);
            ctx.beginPath();
            ctx.moveTo(proj[i][0], proj[i][1]);
            ctx.lineTo(proj[j][0], proj[j][1]);
            ctx.stroke();
          }
        }
      }

      // Path of the days, in order.
      ctx.beginPath();
      for (let i = 0; i < N; i++) {
        if (i === 0) ctx.moveTo(proj[i][0], proj[i][1]);
        else ctx.lineTo(proj[i][0], proj[i][1]);
      }
      ctx.strokeStyle = rgba(col.fg, 0.14 * O);
      ctx.lineWidth = 1;
      ctx.stroke();

      // Persistent loops.
      loops.slice(0, 2).forEach((loop, li) => {
        ctx.beginPath();
        for (const [a, b] of loop.edges) {
          const pa = proj[a - first];
          const pb = proj[b - first];
          if (!pa || !pb) continue;
          ctx.moveTo(pa[0], pa[1]);
          ctx.lineTo(pb[0], pb[1]);
        }
        ctx.strokeStyle = rgba(col.accent, (li === 0 ? 0.95 : 0.5) * loopAlpha * O);
        ctx.lineWidth = li === 0 ? 2.4 : 1.4;
        ctx.lineCap = 'round';
        ctx.stroke();
      });

      // Days as points, nearer ones brighter.
      for (let i = 0; i < N; i++) {
        const [px, py, pz, f] = proj[i];
        const depth = (pz + 1.6) / 3.2;
        ctx.beginPath();
        ctx.arc(px, py, (1.3 + depth * 1.9) * f, 0, Math.PI * 2);
        ctx.fillStyle = rgba(col.fg, (0.35 + depth * 0.6) * O);
        ctx.fill();
      }

      // Today.
      ctx.beginPath();
      ctx.arc(newest[0], newest[1], 5.5, 0, Math.PI * 2);
      ctx.fillStyle = rgba(col.accent, O);
      ctx.fill();

      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove);
    };
  }, [scene, windowSize]);

  return <canvas ref={ref} className="cloud" aria-hidden="true" />;
}
