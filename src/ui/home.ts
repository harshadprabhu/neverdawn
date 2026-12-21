import { startHeroCanvas } from './heroCanvas';
import { startHeroScene, type HeroScene } from './heroScene';

import { SPOTIFY_ARTISTS } from '../config/spotify';
import { mountSeason } from './seasonal';
import { onCounts, startCounters } from './counters';

const CREATOR_URL = 'https://www.linkedin.com/in/harshadprabhu';
const LI_LOGO = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="4" fill="#0a66c2"/><path fill="#fff" d="M7.1 9.6H4.7V19h2.4V9.6zM5.9 5.2a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8zM19.3 13.6c0-2.5-1.3-4.2-3.6-4.2-1.2 0-2.1.6-2.5 1.3V9.6h-2.3V19h2.4v-4.9c0-1.3.4-2.4 1.8-2.4 1.3 0 1.7 1.1 1.7 2.5V19h2.5v-5.4z"/></svg>';

export function renderHome(root: HTMLElement, opts: { onEnter: (id?: string) => void; onPreload: () => void }) {
  root.innerHTML = `
  <div class="home nd">
    <div class="nd-sky" aria-hidden="true"><canvas class="nd-gl"></canvas></div>
    <section class="nd-hero">
      <header class="nd-top">
        <span class="nd-mark">Neverdawn</span>
        <nav><a href="#lineup">Lineup</a><a href="#views">Views</a></nav>
      </header>
      <div class="nd-copy">
        <h1 class="nd-word" aria-label="Neverdawn">NEVER<span>DAWN</span></h1>
        <div class="nd-below">
          <p class="nd-lede">The sun never comes up here. Pick a DJ, step into a crowd of thousands, and dance until you close the tab.</p>
          <div class="nd-actions">
            <button class="nd-enter" data-enter>Enter the festival</button>
            <a class="nd-pick" href="#lineup">Or choose who plays first</a>
          </div>
          <p class="nd-fine">A festival in your browser · free · no sign&#8209;up · phones, laptops and TVs · sound on</p>
          <p class="nd-count" aria-live="polite" hidden><span class="nc-online" hidden><i aria-hidden="true"></i><b></b> here now</span><span class="nc-visits" hidden><b></b> visits so far</span></p>
          <a class="nd-creator" href="${CREATOR_URL}" target="_blank" rel="noopener" aria-label="Created by Harshad Prabhu, on LinkedIn">Created by ${LI_LOGO}<span>Harshad Prabhu</span></a>
        </div>
      </div>
    </section>

    <section id="lineup" class="nd-lineup" aria-label="Tonight's lineup">
      <header class="nd-head">
        <h2>Tonight</h2>
        <p>Tap a name to start the show with their set. Music plays from each DJ's own SoundCloud.</p>
      </header>
      <ol class="nd-rows">${SPOTIFY_ARTISTS.map((a, i) => `
        <li><button class="nd-row${a.tribute ? ' is-tribute' : ''}" data-dj="${i}" style="--c1:${a.look.palette[0]};--c2:${a.look.palette[1]};--c3:${a.look.palette[2]}">
          <span class="nd-name">${a.name}</span>
          <span class="nd-meta"><span class="nd-genre">${a.genre}</span><span class="nd-bpm">${a.bpm} BPM</span>${a.tribute ? '<span class="nd-trib">Tribute · Tim Bergling, 1989–2018</span>' : `<span class="nd-set">${a.set}</span>`}</span>
          <span class="nd-go" aria-hidden="true">Play</span>
        </button></li>`).join('')}
      </ol>
    </section>

    <section id="views" class="nd-views">
      <h2>Where you stand</h2>
      <dl>
        <div><dt>In the crowd</dt><dd>Your spot is twenty metres from the barrier, with forty kinds of people dancing around you.</dd></div>
        <div><dt>Behind the decks</dt><dd>The booth view puts you over the DJ's shoulder, looking out at the field.</dd></div>
        <div><dt>Eagle view</dt><dd>Rise over the whole festival: stage, speakers, sound desk, bars and the Ferris wheel.</dd></div>
        <div><dt>Cinematic</dt><dd>A camera crew cuts between wide shots, fly-overs and close-ups on the drop.</dd></div>
      </dl>
    </section>

    <footer class="foot nd-foot">
      <span>Neverdawn · free · created by <a href="${CREATOR_URL}" target="_blank" rel="noopener">Harshad Prabhu</a></span>
      <span>Music from each DJ's own SoundCloud · original 3D performers · unbranded sound system</span>
      <span class="credits">Crowd people: <a href="https://github.com/microsoft/Microsoft-Rocketbox" target="_blank" rel="noopener">Microsoft Rocketbox</a> (© 2020 Microsoft, <a href="licenses/rocketbox.txt" target="_blank" rel="noopener">MIT licence</a>) · Performers: ara3d and MakeHuman (CC0) · Engine: three.js</span>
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
  const rows = root.querySelector<HTMLOListElement>('.nd-rows')!;
  const lightFor = (b: HTMLElement | null) => {
    const a = b?.dataset.dj !== undefined ? SPOTIFY_ARTISTS[+b.dataset.dj!] : null;
    scene?.setPalette(a ? (a.tribute ? ['#fff1d6', '#f5c26b', '#3fd0c9'] : a.look.palette) : null);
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
  root.querySelectorAll<HTMLButtonElement>('[data-dj]').forEach((b) => {
    b.addEventListener('click', () => {
      sessionStorage.setItem('neverdawn-dj', b.dataset.dj!);
      opts.onEnter();
    }, { once: true });
    b.addEventListener('pointerenter', opts.onPreload, { once: true });
    b.addEventListener('focus', opts.onPreload, { once: true });
  });
  root.querySelectorAll<HTMLAnchorElement>('.nd-top a, .nd-pick').forEach((a) =>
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
