import { chooseAct, pickAct } from './ui/category';
import { actAt } from './ui/homeMarkup';
import './styles.css';
import { getAudioEngine } from './audio/AudioEngine';
import { PERFORMERS } from './config/performers';
import { leaveHome, renderHome } from './ui/home';
import { SPOTIFY_ARTISTS } from './config/spotify';
import { loadPrefs } from './ui/prefs';
import { isPhone } from './ui/device';
import { startMusic, stopMusic, warmMusic } from './ui/player';
import { TITLE } from './config/site';

const root = document.getElementById('root')!;
let disposeView: (() => void) | null = null;
const loadExperience = () => import('./ui/experience');

// an act's own page (like /eminem) is the same homepage with that act on
let pageAct = actAt(location.pathname);
if (pageAct !== null) chooseAct(pageAct);

function showHome() {
  disposeView?.();
  disposeView = renderHome(root, { onEnter: enter, onPreload: preload, act: pageAct });
  // once the page has settled, the first song stands by in the player, so Enter starts it at once
  window.clearTimeout(settled);
  settled = window.setTimeout(() => { if (!entering) warmMusic(firstPick().songs[0][0]); }, 1200);
}
let settled = 0;

/** Who plays first: the DJ picked on the homepage, else a random one (the show reads the same pick). */
function firstPick() {
  return SPOTIFY_ARTISTS[pickAct()];
}

/** A pointer reached Enter: fetch the show's code and get ready to play the first act's music. */
function preload() {
  void loadExperience();
  warmMusic(firstPick().songs[0][0]);
}

let entering = false;
async function enter(performerId?: string, act?: number) {
  // the first tap counts: on a slow phone people tap again, and the next name over isn't who they asked for
  if (entering) return;
  if (act !== undefined) chooseAct(act);
  // the song starts inside the tap, before anything else: the stage joins in when it's there
  startMusic(firstPick().songs.map(([id]) => id));
  entering = true;
  try {
    await enterShow(performerId);
  } finally {
    entering = false;
  }
}

async function enterShow(performerId?: string) {
  const performer = PERFORMERS.find((p) => p.id === performerId) ?? PERFORMERS[0];
  // on phones, go full screen inside the Enter tap so the show gets the whole screen
  if (isPhone() && !document.fullscreenElement) {
    document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => undefined);
  }
  // Audio must start inside the click (browser autoplay rules)
  const audio = getAudioEngine();
  const prefs = loadPrefs();
  audio.applyPreset(prefs.preset);
  audio.setVolume(prefs.volume);
  const resumed = audio.resume().catch(() => undefined);
  void audio.ctx.resume().catch(() => undefined); // unlock audio inside the Enter tap, for your own tracks later
  const experience = loadExperience();
  // the homepage flies through the gate while the show's code arrives
  const dived = leaveHome();
  // without a tap the browser may hold audio back forever: don't wait on it
  await Promise.race([resumed, new Promise((r) => window.setTimeout(r, 800))]);
  await dived;
  disposeView?.();
  disposeView = null;
  window.scrollTo(0, 0);
  root.innerHTML = doorsMarkup(firstPick());
  const doors = root.querySelector<HTMLDivElement>('.nd-doors')!;
  const shownAt = performance.now();
  // the crowd's models download meanwhile but are only unpacked once the doors are gone
  let entered!: () => void;
  const entrance = new Promise<void>((r) => (entered = r));
  void nextFrames(2).then(() => doors.classList.add('is-rising'));
  try {
    const { mountExperience } = await experience;
    // let the sunrise climb for a moment, even when the code was already here
    await wait(Math.max(0, 1500 - (performance.now() - shownAt)));
    doors.classList.add('is-ready'); // the two halves meet at the top
    await wait(reduceMotion() ? 0 : 450);
    // keep the doors on top while the stage starts under them, then open them as an iris
    document.body.append(doors);
    let firstFrame!: () => void;
    const shown = new Promise<void>((r) => (firstFrame = r));
    let musicOn!: () => void;
    const music = new Promise<void>((r) => (musicOn = r));
    let showReady!: () => void;
    const ready = new Promise<void>((r) => (showReady = r));
    disposeView = mountExperience(root, performer, exit, { entrance, onFirstFrame: firstFrame, onMusic: musicOn, onShowReady: showReady });
    // open onto a real picture: wait for the stage's first frame (its shaders compile in the
    // background meanwhile, and the doors show a buffering animation), capped for slow phones
    await Promise.race([shown.then(() => nextFrames(2)), wait(10000)]);
    // and with nothing heavy left to do: the crowd, the DJ and the booth get ready behind the doors
    // (on a phone, building their shaders in view froze the show for seconds), capped so a slow
    // connection still gets in, with the simple crowd until the real one arrives
    await Promise.race([ready.then(() => nextFrames(2)), wait(12000)]);
    // and open with the music: give the music a moment to start, but never hold the doors for long
    await Promise.race([music, wait(3000)]);
    doors.classList.add('is-open');
    await wait(reduceMotion() ? 300 : 1400);
    doors.remove();
    entered();
  } catch {
    entered();
    doors.remove();
    stopMusic();
    root.innerHTML =
      '<div class="loading"><p>The 3D stage could not load. Check your connection and try again.</p><button class="ghost" id="back">Back</button></div>';
    root.querySelector('#back')!.addEventListener('click', exit);
  }
}

const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
const nextFrames = (n: number) => new Promise<void>((r) => { const f = () => (--n <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/**
 * The doors: the gate's sunrise arc fills from both ends of the horizon while the stage loads.
 * The halves meet at the top only when the show is ready, then the ring opens into the festival.
 */
function doorsMarkup(dj: (typeof SPOTIFY_ARTISTS)[number]) {
  const [c1, c2, c3] = dj.tribute ? ['#fff1d6', '#f5c26b', '#3fd0c9'] : dj.look.palette;
  // a half circle, each side drawn from the horizon up to the top
  const L = 'M 20 150 A 130 130 0 0 1 150 20', R = 'M 280 150 A 130 130 0 0 0 150 20';
  return `
  <div class="nd nd-doors" role="status" aria-live="polite" style="--c1:${c1};--c2:${c2};--c3:${c3}">
    <svg class="nd-sun" viewBox="0 0 300 160" aria-hidden="true">
      <defs>
        <mask id="ndL" maskUnits="userSpaceOnUse"><path class="nd-fill" d="${L}" pathLength="100"/></mask>
        <mask id="ndR" maskUnits="userSpaceOnUse"><path class="nd-fill" d="${R}" pathLength="100"/></mask>
        <linearGradient id="ndG" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient>
      </defs>
      <path class="nd-dots" d="${L}"/><path class="nd-dots" d="${R}"/>
      <path class="nd-dots nd-lit" d="${L}" mask="url(#ndL)"/><path class="nd-dots nd-lit" d="${R}" mask="url(#ndR)"/>
    </svg>
    <div class="nd-horizon" aria-hidden="true"></div>
    <div class="nd-doors-text">
      <p class="nd-next"><span>On now</span> ${esc(dj.name)}</p>
      <p class="nd-fine">${esc(dj.genre)}</p>
    </div>
    <div class="nd-buffer" aria-hidden="true">
      <div class="nd-buf-arc"><i></i></div>
    </div>
    <div class="nd-iris-ring" aria-hidden="true"></div>
  </div>`;
}

function exit() {
  getAudioEngine().stopAll();
  stopMusic();
  if (pageAct !== null) {
    // back out of the show: the main page
    pageAct = null;
    history.replaceState(null, '', './');
    document.title = TITLE;
  }
  showHome();
}

showHome();
// Enter or a name was tapped before this code had arrived (index.html notes which)
const early = window as unknown as { ndReady?: boolean; ndEarly?: string };
early.ndReady = true;
if (early.ndEarly) void enter(undefined, early.ndEarly === 'enter' ? undefined : +early.ndEarly);

// ---- stale-copy check -------------------------------------------------------------------
// If the live site has a newer build than the one this page loaded (a phone holding an old
// cached copy), reload once to pick it up.
{
  const KEY = 'neverdawn-reloaded-for';
  fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((v: { build?: string } | null) => {
      if (!v?.build || v.build === __BUILD_ID__) return;
      if (sessionStorage.getItem(KEY) === v.build) return;
      if (entering || !root.querySelector('.home')) return; // someone is on their way in: next time
      sessionStorage.setItem(KEY, v.build);
      location.reload();
    })
    .catch(() => undefined);
}
