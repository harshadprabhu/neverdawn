import { startHeroCanvas } from './heroCanvas';
import { startHeroScene, type HeroScene } from './heroScene';

import { SPOTIFY_ARTISTS, type Category } from '../config/spotify';
import { chooseCategory, loadCategory } from './category';
import { homeMarkup } from './homeMarkup';
import { mountSeason } from './seasonal';
import { onCounts, startCounters } from './counters';
import { mountSupport } from './support';

export function renderHome(root: HTMLElement, opts: { onEnter: (id?: string, act?: number) => void; onPreload: () => void; act?: number | null }) {
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  // the page came with this very markup in it: it stays as it is, where the visitor has it and may be tapping it
  const act = opts.act ?? null, here = root.querySelector<HTMLElement>(':scope > .home');
  if (here && (here.dataset.act ?? '') === String(act ?? '')) here.querySelector('.nd-caption')!.textContent = today;
  else {
    root.innerHTML = homeMarkup(act, today);
    window.scrollTo(0, 0);
  }

  // the 3D gate; the 2D night sky stands in where WebGL isn't available
  const sky = root.querySelector<HTMLDivElement>('.nd-sky')!;
  startCounters();
  const countEl = root.querySelector<HTMLElement>('.nd-count')!;
  const fmt = new Intl.NumberFormat();
  const offCounts = onCounts(({ visits, online }) => {
    const on = countEl.querySelector<HTMLElement>('.nc-online')!, vi = countEl.querySelector<HTMLElement>('.nc-visits')!;
    on.hidden = online === null;
    vi.hidden = visits === null;
    if (online !== null) on.querySelector('b')!.textContent = fmt.format(online);
    if (visits !== null) vi.querySelector('b')!.textContent = fmt.format(visits);
    countEl.hidden = online === null && visits === null;
  });
  const stopSeason = mountSeason(root.querySelector<HTMLElement>('.nd-hero')!, { snowHost: sky });
  const gl = sky.querySelector<HTMLCanvasElement>('.nd-gl')!;
  let scene: HeroScene | null = null;
  let stop2d: (() => void) | null = null;
  let gone = false;
  const hero = root.querySelector<HTMLElement>('.nd-hero')!;
  void startHeroScene(gl, (f) => hero.style.setProperty('--hz', f.toFixed(4))).then((s) => {
    if (gone) return s?.dispose();
    if (s) { scene = s; sky.classList.add('is-on'); return; }
    gl.remove();
    const c = document.createElement('canvas');
    c.className = 'hero-canvas';
    sky.append(c);
    sky.classList.add('is-on');
    stop2d = startHeroCanvas(c);
  });
  // the page darkens over the gate as you scroll down to the lineup, so the names stay readable
  const onScroll = () => sky.style.setProperty('--scrim', String(Math.min(1, scrollY / innerHeight) * 0.5));
  addEventListener('scroll', onScroll, { passive: true });
  // hovering a DJ re-lights the gate in their stage colours
  const rows = root.querySelector<HTMLElement>('#lineup')!;
  const caption = root.querySelector<HTMLElement>('.nd-caption')!;
  const lightFor = (b: HTMLElement | null) => {
    const a = b?.dataset.dj !== undefined ? SPOTIFY_ARTISTS[+b.dataset.dj!] : null;
    scene?.setPalette(a ? (a.tribute ? ['#fff1d6', '#f5c26b', '#3fd0c9'] : a.look.palette) : null);
    // what you'd hear, under the poster
    caption.innerHTML = a ? `<b>${a.name}</b>: ${a.genre}. ${a.tribute ? `In memory of ${a.tributeTo}. ` : a.band ? `Line-up from ${a.band.basis}. ` : ''}Plays ${a.songs.slice(0, 3).map(([, t]) => t).join(', ')}${a.songs.length > 3 ? ` and ${a.songs.length - 3} more` : ''}.` : today;
  };
  // (only for a mouse or the keyboard: under a finger the caption grew, the names moved down, and the tap missed)
  rows.addEventListener('pointerover', (e) => { if (e.pointerType !== 'touch') lightFor((e.target as HTMLElement).closest<HTMLElement>('[data-dj]')); });
  rows.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') lightFor(null); });
  rows.addEventListener('focusin', (e) => { const t = e.target as HTMLElement; if (t.matches(':focus-visible')) lightFor(t.closest<HTMLElement>('[data-dj]')); });
  rows.addEventListener('focusout', (e) => { if ((e.target as HTMLElement).closest('[data-dj]')) lightFor(null); });
  // Enter: the page falls away and the camera flies through the gate
  leave = () => {
    root.querySelector('.nd')?.classList.add('is-leaving');
    return scene ? scene.dive() : new Promise<void>((r) => window.setTimeout(r, 350));
  };

  root.querySelectorAll<HTMLButtonElement>('[data-enter]').forEach((b) => {
    b.addEventListener('click', () => opts.onEnter(b.dataset.enter || undefined), { once: true });
  });
  const showKind = (c: Category) => {
    root.querySelectorAll<HTMLButtonElement>('[data-kind]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === c)));
    root.querySelectorAll<HTMLElement>('[data-bill]').forEach((u) => (u.hidden = u.dataset.bill !== c));
  };
  root.querySelectorAll<HTMLButtonElement>('[data-kind]').forEach((b) =>
    b.addEventListener('click', () => {
      const c = b.dataset.kind as Category;
      chooseCategory(c);
      showKind(c);
    }));
  const kind = loadCategory();
  chooseCategory(kind); // (it may have been picked before this code was there)
  showKind(kind);
  mountSupport(root.querySelector<HTMLElement>('.home')!, root.querySelector<HTMLElement>('.nd-support')!);
  // each name is a link to the act's own page; a plain click walks straight in
  root.querySelectorAll<HTMLAnchorElement>('[data-dj]').forEach((b) => {
    b.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      // the first name tapped is the one that opens, and it shows at once
      if (b.closest('.is-opening')) return;
      b.classList.add('is-picked');
      b.closest('.home')!.classList.add('is-opening');
      opts.onEnter(undefined, +b.dataset.dj!);
    });
    b.addEventListener('pointerenter', opts.onPreload, { once: true });
    b.addEventListener('focus', opts.onPreload, { once: true });
  });
  root.querySelectorAll<HTMLAnchorElement>('.nd-top nav a, .nd-pick').forEach((a) =>
    a.addEventListener('click', (e) => {
      e.preventDefault();
      root.querySelector(a.getAttribute('href')!)?.scrollIntoView({ behavior: 'smooth' });
    }),
  );
  return () => {
    gone = true;
    leave = null;
    removeEventListener('scroll', onScroll);
    stopSeason();
    offCounts();
    scene?.dispose();
    stop2d?.();
    root.innerHTML = '';
  };
}

let leave: (() => Promise<void>) | null = null;
/** Play the homepage's exit (the dive through the gate); resolves when it's done. */
export function leaveHome(): Promise<void> {
  return leave ? leave() : Promise.resolve();
}
