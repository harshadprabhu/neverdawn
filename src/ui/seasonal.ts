/**
 * The seasonal layer on top of the homepage and the festival (dates and preview switches are in
 * ../season.ts): a small greeting or countdown pill, snow at Christmas, and on New Year's Eve the
 * final ten seconds counted out big on screen and on the stage screens, then Happy New Year.
 */
import { currentSeason, newYearCountdown, newYearJustBegun, seasonNow } from '../season';

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const pad = (n: number) => String(n).padStart(2, '0');
function clock(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

/** The year a New Year greeting is about: the one just begun, or the one about to begin. */
function greetingYear(): number {
  const d = seasonNow();
  return newYearJustBegun(d) ?? d.getFullYear() + (d.getMonth() === 11 ? 1 : 0);
}

interface Hooks {
  /** text on the stage screens, null puts the DJ's name back */
  screens?: (text: string | null) => void;
  /** midnight: fireworks and the crowd's roar */
  celebrate?: () => void;
  snow?: (on: boolean) => void;
  /** where the 2D snow goes when there is no `snow` hook (default: host) */
  snowHost?: HTMLElement;
}

/**
 * Mount into `host` (the homepage or the festival screen). Returns a cleanup function.
 * `big` adds the full-screen final countdown and Happy New Year (the festival only).
 */
export function mountSeason(host: HTMLElement, hooks: Hooks = {}, big = false): () => void {
  const season = currentSeason();
  if (!season) return () => undefined;
  const timers: number[] = [];
  const pill = document.createElement('div');
  pill.className = `season-pill glass is-${season}`;
  pill.setAttribute('role', 'status');
  host.appendChild(pill);
  let overlay: HTMLDivElement | null = null;
  let stopSnow: (() => void) | null = null;

  // the greeting takes over the stage screens for a few seconds, first shortly after arriving
  // (the show may still be loading at mount) and then once a minute
  let greetIv = 0;
  const greet = (screenText: string, secs: number) => {
    if (!hooks.screens) return;
    const once = () => {
      hooks.screens!(screenText);
      timers.push(window.setTimeout(() => hooks.screens!(null), secs * 1000));
    };
    timers.push(window.setTimeout(once, 6000));
    greetIv = window.setInterval(once, 60000);
  };

  if (season === 'christmas') {
    pill.innerHTML = '<span class="sp-flake" aria-hidden="true">✻</span><span>Merry Christmas</span>';
    if (!reduced()) {
      if (hooks.snow) hooks.snow(true);
      else stopSnow = snow2d(hooks.snowHost ?? host);
    }
    greet('MERRY CHRISTMAS', 10);
    return () => {
      window.clearInterval(greetIv);
      timers.forEach((t) => window.clearTimeout(t));
      hooks.snow?.(false);
      stopSnow?.();
      pill.remove();
    };
  }

  // ---- New Year -------------------------------------------------------------------
  let target = 0; // local midnight, in ms on the seasonNow() clock
  let year = greetingYear();
  let lastShown = -1;
  let celebrated = false;
  const happy = () => {
    pill.classList.remove('is-counting');
    pill.innerHTML = `<span class="sp-flake" aria-hidden="true">✦</span><span>Happy New Year ${year}</span>`;
  };
  const showBig = (html: string, cls: string) => {
    if (!big) return;
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.className = 'ny-big';
      overlay.setAttribute('aria-live', 'assertive');
      host.appendChild(overlay);
    }
    overlay.className = `ny-big ${cls}`;
    overlay.innerHTML = html;
    // restart the pop animation for each new number
    void overlay.offsetWidth;
    overlay.classList.add('go');
  };
  const midnight = () => {
    celebrated = true;
    happy();
    hooks.celebrate?.();
    hooks.screens?.(`HAPPY ${year}`);
    timers.push(window.setTimeout(() => hooks.screens?.(null), 40000));
    showBig(`<small>Happy New Year</small><b>${year}</b>`, 'is-happy');
    timers.push(window.setTimeout(() => overlay?.classList.add('out'), 9000));
    timers.push(window.setTimeout(() => { overlay?.remove(); overlay = null; }, 10500));
  };

  const tick = () => {
    const now = seasonNow().getTime();
    if (!target) {
      const c = newYearCountdown();
      if (c) { target = now + c.ms; year = c.year; }
    }
    if (!target) return;
    const left = target - now;
    if (left <= 0) {
      if (!celebrated) midnight();
      return;
    }
    const secs = Math.ceil(left / 1000);
    if (secs === lastShown) return;
    lastShown = secs;
    pill.classList.add('is-counting');
    pill.innerHTML = `<span>Countdown to ${year}</span><b>${clock(left)}</b>`;
    if (secs <= 10) {
      showBig(`<b>${secs}</b>`, 'is-count');
      hooks.screens?.(String(secs));
    }
  };
  if (newYearCountdown()) tick();
  else {
    happy();
    greet(`HAPPY ${year}`, 10);
  }
  const iv = window.setInterval(tick, 100);
  return () => {
    window.clearInterval(iv);
    window.clearInterval(greetIv);
    timers.forEach((t) => window.clearTimeout(t));
    overlay?.remove();
    pill.remove();
  };
}

/** Light 2D snowfall for the homepage (the festival has its own, in 3D). */
function snow2d(host: HTMLElement): () => void {
  const c = document.createElement('canvas');
  c.className = 'season-snow';
  c.setAttribute('aria-hidden', 'true');
  host.appendChild(c);
  const g = c.getContext('2d');
  if (!g) { c.remove(); return () => undefined; }
  const flakes = Array.from({ length: 140 }, () => ({ x: Math.random(), y: Math.random(), r: 0.6 + Math.random() * 2.2, s: 0.25 + Math.random() * 0.6, p: Math.random() * 6.28 }));
  let raf = 0, last = performance.now();
  const frame = (t: number) => {
    const dt = Math.min(0.05, (t - last) / 1000);
    last = t;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(235, 242, 255, 0.85)';
    for (const f of flakes) {
      f.y += (f.s * 60 * dt * (0.6 + f.r * 0.25)) / Math.max(h, 1);
      f.p += dt * 0.9;
      if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
      const x = (f.x + Math.sin(f.p) * 0.008) * w;
      g.globalAlpha = 0.35 + f.r * 0.22;
      g.beginPath();
      g.arc(x, f.y * h, f.r, 0, 6.283);
      g.fill();
    }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => { cancelAnimationFrame(raf); c.remove(); };
}
