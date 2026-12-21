import { PERFORMERS, type PerformerConfig } from '../config/performers';
import { startHeroCanvas } from './heroCanvas';

/** Illustrated portrait of the original performer (an illustration, not a real person). */
function portrait(p: PerformerConfig) {
  const w = p.wardrobe;
  return `
  <svg viewBox="0 0 320 240" class="portrait" role="img" aria-label="Illustration of ${p.name}">
    <defs>
      <radialGradient id="pg-${p.id}" cx="50%" cy="30%" r="80%">
        <stop offset="0" stop-color="${p.palette.primary}" stop-opacity="0.9"/>
        <stop offset="0.6" stop-color="${p.palette.secondary}" stop-opacity="0.25"/>
        <stop offset="1" stop-color="#05050a"/>
      </radialGradient>
      <linearGradient id="bm-${p.id}" x1="0" y1="1" x2="0" y2="0">
        <stop offset="0" stop-color="${p.palette.accent}" stop-opacity="0.7"/>
        <stop offset="1" stop-color="${p.palette.accent}" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <rect width="320" height="240" fill="url(#pg-${p.id})"/>
    <polygon points="60,240 20,0 50,0" fill="url(#bm-${p.id})" opacity="0.5"/>
    <polygon points="260,240 300,0 270,0" fill="url(#bm-${p.id})" opacity="0.5"/>
    <path d="M62 240 C 70 172, 116 158, 160 156 C 204 158, 250 172, 258 240 Z" fill="${w.jacket}"/>
    <path d="M124 166 Q160 214 196 166" stroke="${w.jacketTrim}" stroke-width="4" fill="none"/>
    <rect x="146" y="128" width="28" height="34" rx="10" fill="${w.skin}"/>
    <path d="M114 150 C 122 176, 198 176, 206 150" stroke="#0b0b0e" stroke-width="9" fill="none"/>
    <circle cx="114" cy="146" r="14" fill="#0b0b0e"/>
    <circle cx="206" cy="146" r="14" fill="#0b0b0e"/>
    <circle cx="160" cy="80" r="52" fill="${w.hair}"/>
    <ellipse cx="160" cy="102" rx="33" ry="40" fill="${w.skin}"/>
    <path d="M128 84 C 140 62, 182 62, 192 84 C 178 74, 142 74, 128 84 Z" fill="${w.hair}"/>
    <ellipse cx="147" cy="102" rx="4" ry="3" fill="#120c08"/>
    <ellipse cx="173" cy="102" rx="4" ry="3" fill="#120c08"/>
    <path d="M150 124 Q160 130 170 124" stroke="#3a2016" stroke-width="2.5" fill="none"/>
  </svg>`;
}

const MODES = [
  { name: 'Concert', status: 'Live now', live: true, text: 'Stand in the crowd in front of the main stage. Lights, lasers, LED walls and dancers all move with the music.' },
  { name: 'DJ booth', status: 'Booth view live', live: true, text: 'Watch from just behind the decks. The full DJ mode, with closer equipment interaction, comes in phase 2.' },
  { name: 'Music', status: 'Phase 2', live: false, text: 'Abstract 3D visualisers without the club around you, with themes you can switch mid-track.' },
];

export function renderHome(root: HTMLElement, opts: { onEnter: (id?: string) => void; onPreload: () => void }) {
  root.innerHTML = `
  <div class="home">
    <section class="hero">
      <canvas class="hero-canvas" aria-hidden="true"></canvas>
      <header class="topbar">
        <div class="logo">NEVERDAWN<span>virtual festival</span></div>
        <nav><a href="#lineup">Lineup</a><a href="#modes">Experiences</a><a href="#sound">Sound</a></nav>
      </header>
      <div class="hero-copy">
        <h1>Feel the music.<br>Live the moment.</h1>
        <p>A free festival in your browser. No app and no sign-up: step into a crowd of thousands.</p>
        <button class="cta" data-enter>Enter the experience</button>
        <small>Sound on, headphones for the best experience. Works on phones, laptops and TV browsers.</small>
      </div>
    </section>

    <section id="lineup" class="band">
      <h2>Tonight's headliner</h2>
      <div class="lineup">
        ${PERFORMERS.map(
          (p) => `
          <article class="dj-card">
            ${portrait(p)}
            <div class="dj-body">
              <div class="dj-genre">${p.genre}</div>
              <h3>${p.name}</h3>
              <p>${p.description}</p>
              <button class="ghost" data-enter="${p.id}">Select DJ</button>
            </div>
          </article>`,
        ).join('')}
        <aside class="lineup-note"><p>${PERFORMERS[0].name} is an original, fictional performer created for this festival. More original performers, each with their own look, moves and stage show, join the lineup in phase 2.</p></aside>
      </div>
    </section>

    <section id="modes" class="band">
      <h2>Three ways in</h2>
      <div class="modes">
        ${MODES.map((m) => `<div class="mode ${m.live ? 'live' : ''}"><span class="chip">${m.status}</span><h3>${m.name}</h3><p>${m.text}</p></div>`).join('')}
      </div>
    </section>

    <section id="sound" class="band sound">
      <div>
        <h2>The music</h2>
        <p>The set you hear, <b>Neon Horizon</b>, is original music generated live in your browser, so it's free to play anywhere. It builds, drops and breaks down like a real festival set, and the whole show reacts to what's actually playing.</p>
        <p>Inside, you can also play your own audio file. It stays on your device and drives the same lights and crowd.</p><p>Or pick one of eleven top DJs to listen to on Spotify. Spotify's rules don't allow the lights to follow its songs, so the show runs on its own beat while Spotify plays.</p>
      </div>
      <div>
        <h2>The sound</h2>
        <p>Six listening presets (Festival, Club, Deep Bass, Crystal Clear, Cinematic, Original) really change the EQ, compression, stereo width and ambience. This is standard stereo through your device, not Dolby Atmos or a certified surround format.</p>
      </div>
    </section>

    <footer class="foot">
      <span>NEVERDAWN · free preview</span>
      <span>Fictional performer · original music · unbranded sound system</span>
    </footer>
  </div>`;

  const stopCanvas = startHeroCanvas(root.querySelector('.hero-canvas') as HTMLCanvasElement);
  root.querySelectorAll<HTMLButtonElement>('[data-enter]').forEach((b) => {
    b.addEventListener('click', () => opts.onEnter(b.dataset.enter || undefined), { once: true });
    b.addEventListener('pointerenter', opts.onPreload, { once: true });
    b.addEventListener('focus', opts.onPreload, { once: true });
  });
  root.querySelectorAll<HTMLAnchorElement>('.topbar a').forEach((a) =>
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
