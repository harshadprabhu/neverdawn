import { startHeroCanvas } from './heroCanvas';

import { SPOTIFY_ARTISTS } from '../config/spotify';

export function renderHome(root: HTMLElement, opts: { onEnter: (id?: string) => void; onPreload: () => void }) {
  root.innerHTML = `
  <div class="home nd">
    <section class="nd-hero">
      <canvas class="hero-canvas" aria-hidden="true"></canvas>
      <header class="nd-top">
        <span class="nd-mark">Neverdawn</span>
        <nav><a href="#lineup">Lineup</a><a href="#views">Views</a></nav>
      </header>
      <div class="nd-copy">
        <p class="nd-kicker">A festival in your browser</p>
        <h1 class="nd-word" aria-label="Neverdawn">NEVER<span>DAWN</span></h1>
        <p class="nd-lede">The sun never comes up here. Pick a DJ, step into a crowd of thousands, and dance until you close the tab.</p>
        <div class="nd-actions">
          <button class="nd-enter" data-enter>Enter the festival</button>
          <a class="nd-pick" href="#lineup">Or choose who plays first</a>
        </div>
        <p class="nd-fine">Free · no sign-up · works on phones, laptops and TVs · sound on</p>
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
      <span>Neverdawn · free</span>
      <span>Music from each DJ's own SoundCloud · original 3D performers · unbranded sound system</span>
      <span class="credits">Crowd people: <a href="https://github.com/microsoft/Microsoft-Rocketbox" target="_blank" rel="noopener">Microsoft Rocketbox</a> (© 2020 Microsoft, <a href="licenses/rocketbox.txt" target="_blank" rel="noopener">MIT licence</a>) · Performers: ara3d and MakeHuman (CC0) · Engine: three.js</span>
    </footer>
  </div>`;

  const stopCanvas = startHeroCanvas(root.querySelector('.hero-canvas') as HTMLCanvasElement);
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
    stopCanvas();
    root.innerHTML = '';
  };
}
