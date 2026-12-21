/**
 * Homepage background: the last hour of a night that never ends. An indigo sky with stars,
 * a horizon that glows amber and rose as if the sun were about to rise (it never does),
 * searchlights sweeping up from the stage below the horizon, and a crowd's raised hands
 * in silhouette, all pulsing at 124 BPM. 2D canvas, so the page opens instantly on phones;
 * the 3D festival loads only after Enter.
 */
export function startHeroCanvas(c: HTMLCanvasElement) {
  const g = c.getContext('2d')!;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0;
  let w = 0, h = 0, dpr = 1;
  const stars = Array.from({ length: 160 }, () => ({ x: Math.random(), y: Math.random() * 0.62, r: 0.4 + Math.random() * 1.1, tw: Math.random() * 6.28 }));
  const people = Array.from({ length: 90 }, (_, i) => ({ x: (i + Math.random() * 0.7) / 90, s: 0.7 + Math.random() * 0.6, ph: Math.random(), up: Math.random() }));
  const beams = Array.from({ length: 9 }, (_, i) => ({ x: 0.18 + (i / 8) * 0.64, sp: 0.15 + Math.random() * 0.25, off: Math.random() * 6.28, col: i % 3 }));
  const COLS = ['255,179,92', '255,93,143', '236,233,255'];
  const resize = () => {
    dpr = Math.min(devicePixelRatio || 1, 2);
    w = c.clientWidth;
    h = c.clientHeight;
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
  };
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(c);
  const beatLen = 60 / 124;

  const draw = (now: number) => {
    const t = reduce ? 0 : now / 1000;
    const beat = (t / beatLen) % 1;
    const kick = reduce ? 0.3 : Math.pow(1 - beat, 4);
    const hy = h * 0.74; // the horizon
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalCompositeOperation = 'source-over';

    // sky: ink overhead, ultramarine lower down, a warm bruise just above the horizon
    const sky = g.createLinearGradient(0, 0, 0, hy);
    sky.addColorStop(0, '#07061a');
    sky.addColorStop(0.55, '#16154a');
    sky.addColorStop(0.86, '#3a1b4f');
    sky.addColorStop(1, '#7a2c55');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, hy + 1);

    // stars, twinkling slowly
    for (const s of stars) {
      const a = 0.35 + 0.35 * Math.sin(t * 0.8 + s.tw);
      g.fillStyle = `rgba(236,233,255,${a * (1 - s.y)})`;
      g.fillRect(s.x * w, s.y * h, s.r, s.r);
    }

    // the dawn that never comes: a glow from below the horizon that breathes with the kick
    g.globalCompositeOperation = 'lighter';
    const sun = g.createRadialGradient(w * 0.5, hy + h * 0.08, 0, w * 0.5, hy + h * 0.08, Math.max(w, h) * 0.75);
    sun.addColorStop(0, `rgba(255,179,92,${0.55 + 0.2 * kick})`);
    sun.addColorStop(0.18, `rgba(255,93,143,${0.28 + 0.12 * kick})`);
    sun.addColorStop(0.5, 'rgba(90,40,140,0.12)');
    sun.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = sun;
    g.fillRect(0, 0, w, h);

    // searchlights rising from the stage behind the horizon
    for (const b of beams) {
      const ang = Math.sin(t * b.sp + b.off) * 0.55;
      const len = h * 1.1;
      const x0 = b.x * w, y0 = hy + 8;
      const x1 = x0 + Math.sin(ang) * len, y1 = y0 - Math.cos(ang) * len;
      const spread = 26 + 10 * kick;
      const grd = g.createLinearGradient(x0, y0, x1, y1);
      grd.addColorStop(0, `rgba(${COLS[b.col]},${0.22 + 0.25 * kick})`);
      grd.addColorStop(1, `rgba(${COLS[b.col]},0)`);
      g.fillStyle = grd;
      g.beginPath();
      g.moveTo(x0 - 2, y0);
      g.lineTo(x1 - spread * 2, y1);
      g.lineTo(x1 + spread * 2, y1);
      g.lineTo(x0 + 2, y0);
      g.fill();
    }

    // a thin bright horizon line
    g.globalCompositeOperation = 'source-over';
    const line = g.createLinearGradient(0, 0, w, 0);
    line.addColorStop(0, 'rgba(255,93,143,0)');
    line.addColorStop(0.5, `rgba(255,210,150,${0.75 + 0.25 * kick})`);
    line.addColorStop(1, 'rgba(255,93,143,0)');
    g.fillStyle = line;
    g.fillRect(0, hy, w, 1.5);

    // ground and the crowd's raised hands, bouncing on the beat
    g.fillStyle = '#050412';
    g.fillRect(0, hy + 1.5, w, h - hy);
    g.beginPath();
    for (const p of people) {
      const bounce = reduce ? 0 : Math.max(0, Math.sin((t / beatLen + p.ph) * Math.PI)) * 6 * p.s;
      const x = p.x * w, base = h - 2, head = h - (38 + 30 * p.s) - bounce;
      g.moveTo(x - 9 * p.s, base);
      g.quadraticCurveTo(x - 10 * p.s, head + 18 * p.s, x, head + 9 * p.s);
      g.quadraticCurveTo(x + 10 * p.s, head + 18 * p.s, x + 9 * p.s, base);
      g.moveTo(x + 5 * p.s, head);
      g.arc(x, head, 5 * p.s, 0, Math.PI * 2);
      if (p.up > 0.55) {
        const lift = 18 + 8 * kick * p.s;
        g.moveTo(x + 4 * p.s, head + 12 * p.s);
        g.lineTo(x + 9 * p.s, head - lift);
        g.lineTo(x + 12 * p.s, head - lift + 2);
        g.lineTo(x + 7 * p.s, head + 14 * p.s);
      }
    }
    g.fill();
    if (!reduce) raf = requestAnimationFrame(draw);
  };
  raf = requestAnimationFrame(draw);
  return () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
  };
}
