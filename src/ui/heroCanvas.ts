/**
 * Lightweight 2D homepage background: stage glow, sweeping beams, drifting haze and a crowd
 * silhouette bouncing at 126 BPM. Kept 2D so the homepage loads instantly on any phone;
 * the real 3D scene loads only after "Enter".
 */
export function startHeroCanvas(c: HTMLCanvasElement) {
  const g = c.getContext('2d')!;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0;
  let w = 0, h = 0, dpr = 1;
  const people = Array.from({ length: 70 }, (_, i) => ({ x: (i + Math.random() * 0.8) / 70, s: 0.75 + Math.random() * 0.5, ph: Math.random() * 0.25, arms: Math.random() }));
  const motes = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), r: 0.5 + Math.random() * 2, v: 0.002 + Math.random() * 0.006 }));
  const resize = () => {
    dpr = Math.min(devicePixelRatio || 1, 2);
    w = c.clientWidth;
    h = c.clientHeight;
    c.width = w * dpr;
    c.height = h * dpr;
  };
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(c);
  const beatLen = 60 / 126;
  const cols = ['79,125,255', '154,77,255', '255,63,191', '56,232,255'];
  const draw = (now: number) => {
    const t = now / 1000;
    const beat = (t / beatLen) % 1;
    const pulse = Math.pow(1 - beat, 3);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#05050a';
    g.fillRect(0, 0, w, h);
    const sx = w / 2, sy = h * 0.62;
    const glow = g.createRadialGradient(sx, sy, 0, sx, sy, Math.max(w, h) * 0.7);
    glow.addColorStop(0, `rgba(123,44,255,${0.35 + 0.15 * pulse})`);
    glow.addColorStop(0.35, 'rgba(31,107,255,0.12)');
    glow.addColorStop(1, 'rgba(5,5,10,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 10; i++) {
      const base = sx + (i - 4.5) * (w * 0.06);
      const a = Math.sin(t * 0.6 + i * 0.7) * 0.6 - Math.PI / 2;
      const len = h * 1.2, spread = 0.06;
      const grd = g.createLinearGradient(base, sy, base + Math.cos(a) * len, sy + Math.sin(a) * len);
      grd.addColorStop(0, `rgba(${cols[i % 4]},${0.28 + 0.25 * pulse})`);
      grd.addColorStop(1, `rgba(${cols[i % 4]},0)`);
      g.fillStyle = grd;
      g.beginPath();
      g.moveTo(base, sy);
      g.lineTo(base + Math.cos(a - spread) * len, sy + Math.sin(a - spread) * len);
      g.lineTo(base + Math.cos(a + spread) * len, sy + Math.sin(a + spread) * len);
      g.closePath();
      g.fill();
    }
    for (const m of motes) {
      if (!reduce) m.y -= m.v * 0.016;
      if (m.y < 0) m.y = 1;
      g.fillStyle = `rgba(190,170,255,${0.15 + 0.2 * pulse})`;
      g.beginPath();
      g.arc(m.x * w, m.y * h, m.r, 0, Math.PI * 2);
      g.fill();
    }
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#020204';
    g.strokeStyle = '#020204';
    g.lineCap = 'round';
    for (const p of people) {
      const b = Math.pow(Math.max(0, Math.cos(((t / beatLen + p.ph) % 1) * Math.PI * 2)), 2);
      const scale = (h / 900) * 70 * p.s;
      const x = p.x * w;
      const y = h - (reduce ? 0 : b * 6 * p.s);
      g.beginPath();
      g.ellipse(x, y - scale * 1.55, scale * 0.16, scale * 0.19, 0, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      if (g.roundRect) g.roundRect(x - scale * 0.28, y - scale * 1.35, scale * 0.56, scale * 1.4, scale * 0.18);
      else g.rect(x - scale * 0.28, y - scale * 1.35, scale * 0.56, scale * 1.4);
      g.fill();
      if (p.arms > 0.45) {
        g.lineWidth = scale * 0.13;
        const raise = p.arms > 0.75 ? 1 : 0.6 + 0.4 * b;
        g.beginPath();
        g.moveTo(x - scale * 0.22, y - scale * 1.25);
        g.lineTo(x - scale * 0.38, y - scale * (1.25 + 0.8 * raise));
        g.moveTo(x + scale * 0.22, y - scale * 1.25);
        g.lineTo(x + scale * (p.arms > 0.6 ? 0.38 : 0.3), y - scale * (p.arms > 0.6 ? 1.25 + 0.8 * raise : 0.7));
        g.stroke();
      }
    }
    if (!reduce) raf = requestAnimationFrame(draw);
  };
  raf = requestAnimationFrame(draw);
  return () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
  };
}
