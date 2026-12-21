import './styles.css';
import { getAudioEngine } from './audio/AudioEngine';
import { PERFORMERS } from './config/performers';
import { renderHome } from './ui/home';
import { loadPrefs } from './ui/prefs';
import { isPhone } from './ui/device';

const root = document.getElementById('root')!;
let disposeView: (() => void) | null = null;
const loadExperience = () => import('./ui/experience');

function showHome() {
  disposeView?.();
  window.scrollTo(0, 0);
  disposeView = renderHome(root, { onEnter: enter, onPreload: () => void loadExperience() });
}

let entering = false;
async function enter(performerId?: string) {
  // one show at a time: a second tap (Enter, then a DJ row) while the first is starting is ignored
  if (entering) return;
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
  // without a tap (a TV opening the #tv link) the browser may hold audio back forever: don't wait on it
  await Promise.race([resumed, new Promise((r) => window.setTimeout(r, 800))]);
  disposeView?.();
  disposeView = null;
  root.innerHTML = '<div class="loading" aria-label="Loading"><div class="loading-ring"></div></div>';
  try {
    const { mountExperience } = await loadExperience();
    disposeView = mountExperience(root, performer, exit);
  } catch {
    root.innerHTML =
      '<div class="loading"><p>The 3D stage could not load. Check your connection and try again.</p><button class="ghost" id="back">Back</button></div>';
    root.querySelector('#back')!.addEventListener('click', exit);
  }
}

function exit() {
  getAudioEngine().stopAll();
  showHome();
}

// a TV that the show was cast to opens straight into the festival in TV mode
if (location.hash === '#tv') void enter();
else showHome();

// ---- build tag and stale-copy check ---------------------------------------------------
// A small corner tag shows which build this is. If the live site has a newer build than the
// one this page loaded (a phone holding an old cached copy), reload once to pick it up.
{
  const tag = document.createElement('div');
  tag.className = 'build-tag';
  tag.textContent = `build ${__BUILD_ID__}`;
  document.body.append(tag);
  const KEY = 'neverdawn-reloaded-for';
  fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((v: { build?: string } | null) => {
      if (!v?.build || v.build === __BUILD_ID__) return;
      if (sessionStorage.getItem(KEY) === v.build) return;
      sessionStorage.setItem(KEY, v.build);
      location.reload();
    })
    .catch(() => undefined);
}
