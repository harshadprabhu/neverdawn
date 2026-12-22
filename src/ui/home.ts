import { startHeroCanvas } from './heroCanvas';
import { startHeroScene, type HeroScene } from './heroScene';

import { CATEGORIES, SPOTIFY_ARTISTS, YOUTUBE, type Category } from '../config/spotify';
import { AUDIUS_LINKS } from '../audio/audius';
import { chooseAct, chooseCategory, indexesIn, loadCategory } from './category';
import { mountSeason } from './seasonal';
import { onCounts, startCounters } from './counters';

const CREATOR_URL = 'https://www.linkedin.com/in/harshadprabhu';

export function renderHome(root: HTMLElement, opts: { onEnter: (id?: string) => void; onPreload: () => void }) {
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  // DJs or bands: the same choice sits by Enter and over the lineup
  const kinds = (where: string) => CATEGORIES.length < 2 ? '' : `<div class="nd-kinds" role="group" aria-label="${where}">${CATEGORIES.map((c) => `<button type="button" data-kind="${c.id}">${c.label}</button>`).join('')}</div>`;
  root.innerHTML = `
  <div class="home nd">
    <div class="nd-sky" aria-hidden="true"><canvas class="nd-gl"></canvas></div>
    <section class="nd-hero">
      <header class="nd-top">
        <span class="nd-mark">Neverdawn <span>by <a href="${CREATOR_URL}" target="_blank" rel="noopener">Harshad Prabhu</a></span></span>
        <nav><a href="#lineup">Lineup</a></nav>
      </header>
      <div class="nd-copy">
        <h1 class="nd-word" aria-label="Neverdawn">NEVER<span>DAWN</span></h1>
        <div class="nd-below">
          <p class="nd-lede">An open-air festival in your browser, and the night doesn't end. Pick who's on and walk in.</p>
          ${kinds("Who's on")}
          <div class="nd-actions">
            <button class="nd-enter" data-enter>Enter the festival</button>
            <a class="nd-pick" href="#lineup">See the lineup</a>
          </div>
          <p class="nd-count" aria-live="polite" hidden><span class="nc-visits" hidden><b></b> visits</span><span class="nc-online" hidden><b></b> here now</span></p>
        </div>
      </div>
    </section>

    <section id="lineup" class="nd-lineup" aria-label="Tonight's lineup">
      <header class="nd-head"><h2>Tonight</h2><p class="nd-caption" aria-live="polite">${today}</p>${kinds("Show in the lineup")}</header>
      ${CATEGORIES.map((c) => `<ul class="nd-poster" data-bill="${c.id}">${indexesIn(c.id).map((i) => `
        <li><button class="nd-act${SPOTIFY_ARTISTS[i].tribute ? ' is-tribute' : ''}" data-dj="${i}">${SPOTIFY_ARTISTS[i].name}</button></li>`).join('')}
      </ul>`).join('')}
    </section>

    <footer class="foot nd-foot">
      <p>Made by <a href="${CREATOR_URL}" target="_blank" rel="noopener">Harshad Prabhu</a>. Songs stream from Audius, where artists upload their own music, with no adverts${YOUTUBE ? "; the DJs' and bands' songs play from official YouTube uploads, which can carry them" : ''}. The people on stage are made up, not likenesses.</p>
      <p class="credits">Crowd and bands: <a href="https://github.com/microsoft/Microsoft-Rocketbox" target="_blank" rel="noopener">Microsoft Rocketbox</a> (© 2020 Microsoft, <a href="licenses/rocketbox.txt" target="_blank" rel="noopener">MIT licence</a>). DJs: ara3d and MakeHuman (CC0). Open Decks: <a href="${AUDIUS_LINKS.site}" target="_blank" rel="noopener">Audius</a> (<a href="${AUDIUS_LINKS.licence}" target="_blank" rel="noopener">Open Music License</a>, <a href="${AUDIUS_LINKS.terms}" target="_blank" rel="noopener">API terms</a>, <a href="${AUDIUS_LINKS.privacy}" target="_blank" rel="noopener">privacy</a>). House DJ and House Band: <a href="https://incompetech.com" target="_blank" rel="noopener">Kevin MacLeod, incompetech.com</a> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>). Song timing: <a href="https://lrclib.net" target="_blank" rel="noopener">LRCLIB</a>. Built with three.js.</p>
    </footer>
  </div>`;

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
  const rows = root.querySelector<HTMLElement>('.nd-lineup')!;
  const caption = root.querySelector<HTMLElement>('.nd-caption')!;
  const lightFor = (b: HTMLElement | null) => {
    const a = b?.dataset.dj !== undefined ? SPOTIFY_ARTISTS[+b.dataset.dj!] : null;
    scene?.setPalette(a ? (a.tribute ? ['#fff1d6', '#f5c26b', '#3fd0c9'] : a.look.palette) : null);
    // what you'd hear, under the poster
    caption.innerHTML = a?.audius ? `<b>${a.name}</b>: search Audius for a song, or play what's trending. No adverts, no login.` : a ? `<b>${a.name}</b>: ${a.genre}, ${a.bpm} BPM. ${a.free ? 'No adverts. ' : a.tribute ? `In memory of ${a.tributeTo}. ` : a.band ? `Line-up from ${a.band.basis}. ` : ''}Plays ${a.songs.slice(0, 3).map(([, t]) => t).join(', ')} and ${a.songs.length - 3} more.` : today;
  };
  rows.addEventListener('pointerover', (e) => lightFor((e.target as HTMLElement).closest<HTMLElement>('[data-dj]')));
  rows.addEventListener('pointerleave', () => lightFor(null));
  rows.addEventListener('focusin', (e) => lightFor((e.target as HTMLElement).closest<HTMLElement>('[data-dj]')));
  rows.addEventListener('focusout', () => lightFor(null));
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
  showKind(loadCategory());
  root.querySelectorAll<HTMLButtonElement>('[data-dj]').forEach((b) => {
    b.addEventListener('click', () => {
      chooseAct(+b.dataset.dj!);
      opts.onEnter();
    }, { once: true });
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
