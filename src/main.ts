import './styles.css';
import { getAudioEngine } from './audio/AudioEngine';
import { PERFORMERS } from './config/performers';
import { renderHome } from './ui/home';
import { loadPrefs } from './ui/prefs';

const root = document.getElementById('root')!;
let disposeView: (() => void) | null = null;
const loadExperience = () => import('./ui/experience');

function showHome() {
  disposeView?.();
  window.scrollTo(0, 0);
  disposeView = renderHome(root, { onEnter: enter, onPreload: () => void loadExperience() });
}

async function enter(performerId?: string) {
  const performer = PERFORMERS.find((p) => p.id === performerId) ?? PERFORMERS[0];
  // Audio must start inside the click (browser autoplay rules)
  const audio = getAudioEngine();
  const prefs = loadPrefs();
  audio.applyPreset(prefs.preset);
  audio.setVolume(prefs.volume);
  const resumed = audio.resume();
  void audio.ctx.resume(); // unlock audio inside the Enter tap, for your own tracks later
  await resumed;
  disposeView?.();
  disposeView = null;
  root.innerHTML = '<div class="loading"><div class="loading-ring"></div><p>Building the stage…</p></div>';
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

showHome();
