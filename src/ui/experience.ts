/**
 * The in-festival interface: a minimal glass HUD over the 3D stage. Controls hide themselves
 * after a few idle seconds (good for TVs and cinematic mode) and come back on any movement.
 */
import { loadScores, scoreFor } from '../audio/scores';
import { getAudioEngine } from '../audio/AudioEngine';
import { PRESETS } from '../audio/presets';
import type { PerformerConfig } from '../config/performers';
import { detectQuality, type QualityLevel } from '../config/quality';
import type { CameraMode } from '../engine/CameraRig';
import { mountSeason } from './seasonal';
import { FestivalEngine } from '../engine/FestivalEngine';
import { holdParsing } from '../engine/characters';
import { dropWarm, loadScApi } from './scWarm';
import { mountPerfHud, wantsPerfHud } from './perfHud';
import { loadPrefs, savePrefs } from './prefs';
import { isPhone, isTablet } from './device';
import { lineupCards } from './lineup';
import { CATEGORIES, SPOTIFY_ARTISTS, categoryOf, soundcloudEmbedUrl, type Category, type SpotifyArtist } from '../config/spotify';
import { indexesIn, pickAct, saveCategory, stepAct } from './category';

const STATE_LABEL: Record<string, string> = { silent: 'Waiting', calm: 'Calm', groove: 'Groove', build: 'Build-up', drop: 'Drop', breakdown: 'Breakdown' };
const SHOUTS: [string, string][] = [['cheer', 'Cheer'], ['scream', 'Scream'], ['clap', 'Clap along'], ['countdown', 'Countdown']];
const CAMS: [CameraMode, string, string][] = [
  ['free', 'Free look', 'Free'],
  ['cinematic', 'Cinematic', 'Cinema'],
  ['eagle', 'Eagle view', 'Eagle'],
  ['booth', 'Booth', 'Booth'],
];
const CAM_ICON: Record<CameraMode, string> = {
  free: '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.6"/></svg>',
  cinematic: '<svg viewBox="0 0 24 24"><rect x="3" y="9" width="18" height="11" rx="1.5"/><path d="M3 9l2-5 16 0-2 5M9 4l-2 5M15 4l-2 5"/></svg>',
  eagle: '<svg viewBox="0 0 24 24"><path d="M2 10c3-1 6 0 8 2l2-3 2 3c2-2 5-3 8-2-2 1-4 3-5 5l-5 1-5-1c-1-2-3-4-5-5z"/></svg>',
  booth: '<svg viewBox="0 0 24 24"><path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/></svg>',
};
const QUALS: (QualityLevel | 'auto')[] = ['auto', 'low', 'medium', 'high', 'ultra'];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

const ICON = {
  full: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M7 5l12 7-12 7z"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
  music: '<svg viewBox="0 0 24 24"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>',
  cast: '<svg viewBox="0 0 24 24"><path d="M3 8V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-5"/><path d="M3 12a8 8 0 0 1 8 8M3 16a4 4 0 0 1 4 4M3 20h.01"/></svg>',
  menu: '<svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  vol: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9c1.5 1.5 1.5 4.5 0 6"/></svg>',
};

export interface MountOptions {
  /** settles when the entrance animation is over */
  entrance?: Promise<void>;
  /** the crowd, the DJ and the booth are ready to show (or gave up): nothing heavy is left to do */
  onShowReady?: () => void;
  /** the first frame of the show is on screen (or it failed to start) */
  onFirstFrame?: () => void;
  /** the music has started, or it is waiting for a tap (or could not load) */
  onMusic?: () => void;
}

export function mountExperience(root: HTMLElement, performer: PerformerConfig, onExit: () => void, opts: MountOptions = {}) {
  let musicTold = false;
  const musicReady = () => {
    if (musicTold) return;
    musicTold = true;
    opts.onMusic?.();
  };
  const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
  const audio = getAudioEngine();
  const prefs = loadPrefs();
  root.innerHTML = `
  <div class="experience">
    <div class="stage-holder"></div>
    <div class="hud-top">
      <div class="now glass">
        <div class="now-dj"><span class="live-dot"></span><b></b><span class="muted dj-genre-hud"></span></div>
        <div class="now-track"><span class="title"></span><span class="muted artist"></span></div>
        <div class="now-meta"><span class="state"></span><span class="muted bpm"></span></div>
      </div>
      <div class="top-actions">
        <button class="icon glass" data-act="cast" aria-label="Cast to TV" title="Cast to TV">${ICON.cast}</button>
        <button class="icon glass" data-act="full" aria-label="Full screen" title="Full screen (F)">${ICON.full}</button>
        <button class="icon glass" data-act="music" aria-label="Music" title="Music">${ICON.music}</button>
        <button class="icon glass" data-act="settings" aria-label="Settings" title="Settings">${ICON.gear}</button>
        <button class="icon glass" data-act="exit" aria-label="Leave the festival" title="Leave">${ICON.close}</button>
        <button class="icon glass menu-btn" data-act="menu" aria-label="Menu" title="Menu">${ICON.menu}</button>
      </div>
    </div>
    <nav class="view-rail glass" aria-label="Camera view">
      ${CAMS.map(([m, l, s]) => `<button data-cam="${m}" aria-label="${l}" title="${l} (C cycles)">${CAM_ICON[m]}<span>${s}</span></button>`).join('')}
    </nav>
    <div class="phone-sheet glass" role="dialog" aria-label="Menu" hidden>
      <div class="sheet-grip" aria-hidden="true"></div>
      <div class="panel-head"><h4>Crowd shout-out</h4><button class="close-btn" data-close aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg><span>Close</span></button></div>
      <div class="shout-row">${SHOUTS.map(([k, l]) => `<button class="shout-btn" data-shout="${k}">${l}</button>`).join('')}</div>
      <button class="sheet-row" data-proxy="music">${ICON.music}<span>Lineup</span></button>
      <button class="sheet-row" data-proxy="cast">${ICON.cast}<span>Cast to TV</span></button>
      <button class="sheet-row" data-proxy="full">${ICON.full}<span>Full screen</span></button>
      <button class="sheet-row" data-proxy="settings">${ICON.gear}<span>Sound and graphics</span></button>
      <button class="sheet-row" data-proxy="exit">${ICON.close}<span>Leave the festival</span></button>
    </div>
    <div class="hint glass">${isPhone() ? 'Cameras are on the right. In Free, swipe to look around.' : 'Cameras are on the right. In Free, drag to look around and scroll to zoom.'}</div>
    <div class="toast glass" hidden></div>
    <button class="tap-start" hidden><span class="tap-ring"></span><b>Tap for sound</b><small>Browsers keep pages quiet until you tap.</small></button>
    <div class="scrim" hidden></div>
    <div class="panel glass cast-panel" role="dialog" aria-label="Cast to TV" hidden>
      <div class="sheet-grip" aria-hidden="true"></div>
      <div class="panel-head"><h4>Cast to TV</h4><button class="close-btn" data-close aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg><span>Close</span></button></div>
      <button class="cast-main" data-cast="tv">Start TV mode</button>
      <p class="fine">Mirroring sends the picture and the music together. Turn on TV mode, then mirror to a TV on the same Wi-Fi:</p>
      <ul class="cast-steps">
        <li><b>Android phone:</b> pull down quick settings, tap <b>Cast</b>, <b>Screen cast</b> or <b>Smart View</b>, then pick your TV.</li>
        <li><b>Chrome on a computer:</b> menu ⋮, then <b>Cast, save and share</b>, then <b>Cast</b>; under Sources choose <b>Cast tab</b> so the sound goes too, then pick your TV.</li>
        <li><b>iPhone or iPad:</b> Control Centre, then <b>Screen Mirroring</b>, and pick your Apple TV or AirPlay TV.</li>
        <li><b>Smart TV with a browser:</b> open this site on the TV itself and press Enter.</li>
      </ul>
      <button class="ghost small cast-direct" data-cast="direct" hidden>Send straight to a Cast device</button>
    </div>
    <div class="tv-third" aria-live="polite"><span class="tv-live">Live</span><b class="tv-dj"></b><span class="tv-track"></span><span class="tv-brand">Neverdawn</span></div>
    <button class="tv-exit" hidden>Exit TV mode</button>
    <div class="panel glass settings-panel" role="dialog" aria-label="Settings" hidden>
      <div class="sheet-grip" aria-hidden="true"></div>
      <div class="panel-head"><h4 class="shout-title">Crowd shout-out</h4><button class="close-btn" data-close aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg><span>Close</span></button></div>
      <div class="shout-row">${SHOUTS.map(([k, l]) => `<button class="shout-btn" data-shout="${k}">${l}</button>`).join('')}</div>
      <h4>Sound</h4>
      <div class="presets">${PRESETS.map((p) => `<button data-preset="${p.id}"><b>${p.label}</b><span>${p.blurb}</span></button>`).join('')}</div>
      <p class="fine">Stereo processing in your browser. Not Dolby Atmos or certified surround.</p>
      <h4>Graphics</h4>
      <div class="seg wide quals">${QUALS.map((q) => `<button data-q="${q}">${cap(q)}</button>`).join('')}</div>
      <p class="fine perf"></p>
      <label class="check"><input type="checkbox" id="reduce-flash"> Reduce flashing lights</label>
      <p class="fine">Keyboard: Space play or pause · C camera · F full screen · H hide controls</p>
    </div>
    <div class="panel glass music-panel" role="dialog" aria-label="Tonight's lineup" hidden>
      <div class="sheet-grip" aria-hidden="true"></div>
      <div class="lineup-head">
        <div class="nd-kinds" role="group" aria-label="Show in the lineup">${CATEGORIES.map((c) => `<button type="button" data-kind="${c.id}">${c.label}</button>`).join('')}</div>
        <div class="lineup-btns"><button class="lineup-shuffle" data-lineup="shuffle" aria-label="Shuffle"><svg viewBox="0 0 24 24"><path d="M10.59 9.17 5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z"/></svg><span>Shuffle</span></button><button class="close-btn" data-close aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg><span>Close</span></button></div>
      </div>
      <div class="lineup" role="listbox" aria-label="Acts">${lineupCards()}
      </div>
    </div>
    <div class="spotify-dock" hidden>
      <div class="dock-main">
      <img class="dock-art" alt="" hidden>
      <div class="dock-info">
        <b class="dock-title">Loading…</b>
        <span class="dock-artist"></span>
        <div class="dock-seek"><input type="range" min="0" max="1000" value="0" aria-label="Seek"><span class="dock-time">0:00 / 0:00</span></div>
      </div>
      <div class="dock-ctl">
        <button data-mc="prev" aria-label="Previous track" title="Previous track"><svg viewBox="0 0 24 24"><path d="M6 5v14M19 5 9 12l10 7z"/></svg></button>
        <button data-mc="play" class="mc-play" aria-label="Play or pause" title="Play or pause"><svg viewBox="0 0 24 24"><path class="i-play" d="M7 5v14l12-7z"/><path class="i-pause" d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg></button>
        <button data-mc="next" aria-label="Next track" title="Next track"><svg viewBox="0 0 24 24"><path d="M18 5v14M5 5l10 7-10 7z"/></svg></button>
        <button data-mc="tap" class="mc-tap" aria-label="Tap along to the beat" title="Tap along to the beat">TAP</button>
        <button data-mc="shuffle" aria-label="Shuffle" title="Shuffle"><svg viewBox="0 0 24 24"><path d="M10.59 9.17 5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z"/></svg></button>
      </div>
      <button class="dock-close" data-act="spotify-close" aria-label="Stop the music" title="Stop">✕</button>
      </div>
      <span class="dock-label" hidden></span>
      <div class="dock-frame"></div>
    </div>
    <div class="loader" hidden aria-label="Bringing in the crowd"><div class="bar"><i></i></div></div>
    <div class="hud-bottom glass" hidden>
      <button class="play" aria-label="Pause"></button>
      <label class="vol"><span class="sr">Volume</span>${ICON.vol}<input type="range" min="0" max="1" step="0.01" id="volume"></label>
      <canvas class="spectrum" aria-hidden="true"></canvas>
      <button class="ghost small track-btn"></button>
      <input type="file" accept="audio/*" hidden id="track-file">
    </div>
  </div>`;

  const $ = <T extends Element>(sel: string) => root.querySelector(sel) as T;
  const exp = $<HTMLDivElement>('.experience');
  const holder = $<HTMLDivElement>('.stage-holder');
  const toast = $<HTMLDivElement>('.toast');
  const panel = $<HTMLDivElement>('.settings-panel');
  const hint = $<HTMLDivElement>('.hint');
  const playBtn = $<HTMLButtonElement>('.play');
  const trackBtn = $<HTMLButtonElement>('.track-btn');
  const fileInput = $<HTMLInputElement>('#track-file');
  const vol = $<HTMLInputElement>('#volume');
  const reduce = $<HTMLInputElement>('#reduce-flash');
  $<HTMLElement>('.now-dj b').textContent = performer.name;
  $<HTMLElement>('.dj-genre-hud').textContent = performer.genre;

  const showToast = (msg: string | null, ms = 4000) => {
    toast.hidden = !msg;
    toast.textContent = msg ?? '';
    if (msg && ms) window.setTimeout(() => (toast.hidden = true), ms);
  };

  // ---- engine: exactly one, fully disposed on exit ---------------------------------
  let engine: FestivalEngine;
  try {
    const q = prefs.quality === 'auto' ? detectQuality() : prefs.quality;
    engine = new FestivalEngine(holder, audio, performer, q);
    // dev server only: lets the browser tests reach the engine
    if (import.meta.env.DEV) (window as unknown as { __engine: unknown }).__engine = engine;
  } catch (e) {
    root.innerHTML = '<div class="loading"><p></p><p class="fine"></p><button class="ghost" id="back">Back</button></div>';
    root.querySelector('.loading p')!.textContent =
      'The 3D stage could not start. If this keeps happening, try another browser or turn on hardware acceleration.';
    root.querySelector('.loading .fine')!.textContent = String((e as Error)?.message ?? e);
    root.querySelector('#back')!.addEventListener('click', onExit);
    opts.onFirstFrame?.();
    return () => {
      root.innerHTML = '';
    };
  }
  engine.autoQuality = prefs.quality === 'auto';
  const startCam: CameraMode = prefs.cameraChosen ? prefs.camera : 'cinematic';
  engine.setCameraMode(startCam);
  engine.setReduceFlashing(prefs.reduceFlashing);
  engine.rig.onInteract = () => hint.remove();
  engine.onError = (msg) => showToast(msg, 0);
  engine.start();
  void engine.firstFrame.then(() => opts.onFirstFrame?.());
  // The crowd, the DJ and the booth get ready behind the doors (the entrance waits for them):
  // building their shaders takes a phone seconds, and built in view, each one froze the show.
  // Their models are unpacked as they arrive, once the stage's first frame is up.
  holdParsing(Promise.race([engine.firstFrame, sleep(10000)]));
  const disposeHud = wantsPerfHud() ? mountPerfHud(document.body, engine, () => isPlaying) : null;
  const hintTimer = window.setTimeout(() => hint.remove(), 9000);

  // ---- now playing / state ------------------------------------------------------
  const stateEl = $<HTMLSpanElement>('.state');
  const bpmEl = $<HTMLSpanElement>('.bpm');
  const perfEl = $<HTMLParagraphElement>('.perf');
  engine.setStatsListener((s) => {
    stateEl.textContent = STATE_LABEL[s.state];
    stateEl.className = `state state-${s.state}`;
    bpmEl.textContent = s.bpm > 0 ? `${s.bpm} BPM` : '';
    perfEl.textContent = `${s.fps} fps · ${s.crowd.toLocaleString()} dancers${s.realistic ? '' : ' (simple)'} · ${s.quality} quality`;
  });
  const syncAudio = () => {
    if (audio.sourceKind === 'file') {
      $<HTMLElement>('.now-track .title').textContent = audio.trackTitle;
      $<HTMLElement>('.now-track .artist').textContent = audio.trackArtist;
    }
    $<HTMLElement>('.hud-bottom').hidden = audio.sourceKind !== 'file';
    playBtn.innerHTML = audio.playing ? ICON.pause : ICON.play;
    playBtn.setAttribute('aria-label', audio.playing ? 'Pause' : 'Play');
    trackBtn.textContent = audio.sourceKind === 'file' ? 'Stop my track' : 'Play your own track';
    root.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((b) => b.classList.toggle('on', b.dataset.preset === audio.presetId));
  };
  const offAudio = audio.onChange(syncAudio);
  syncAudio();

  // ---- controls -------------------------------------------------------------------
  /** `chosen`: the visitor picked it, so it's remembered for next time (otherwise Cinema) */
  const setCam = (m: CameraMode, chosen = false) => {
    engine.setCameraMode(m);
    if (chosen) savePrefs({ camera: m, cameraChosen: true });
    root.querySelectorAll<HTMLButtonElement>('[data-cam]').forEach((b) => {
      b.classList.toggle('on', b.dataset.cam === m);
      b.setAttribute('aria-pressed', String(b.dataset.cam === m));
    });
  };
  setCam(startCam);
  const stopSeason = mountSeason(exp, {
    screens: (t) => engine.setScreenMessage(t),
    celebrate: () => engine.celebrate(),
    snow: (on) => engine.setSnow(on),
  }, true);
  root.querySelectorAll<HTMLButtonElement>('[data-cam]').forEach((b) => b.addEventListener('click', () => setCam(b.dataset.cam as CameraMode, true)));

  const togglePlay = async () => {
    if (audio.ctx.state === 'running') await audio.pause();
    else await audio.resume();
    syncAudio();
  };
  playBtn.addEventListener('click', () => void togglePlay());

  const toggleFull = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      showToast('Full screen is not allowed in this view. Open the page on its own to use it.');
    }
  };
  const togglePanel = (open: boolean = panel.hidden === true) => {
    panel.hidden = !open;
    if (open) { toggleMusic(false); toggleCast(false); }
    $<HTMLButtonElement>('[data-act="settings"]').classList.toggle('on', open);
  };
  $<HTMLButtonElement>('[data-act="full"]').addEventListener('click', () => void toggleFull());
  $<HTMLButtonElement>('[data-act="settings"]').addEventListener('click', () => togglePanel());
  $<HTMLButtonElement>('[data-act="exit"]').addEventListener('click', onExit);

  root.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((b) =>
    b.addEventListener('click', () => {
      const id = b.dataset.preset as (typeof PRESETS)[number]['id'];
      audio.applyPreset(id);
      savePrefs({ preset: id });
    }),
  );
  const setQualButtons = (q: QualityLevel | 'auto') =>
    root.querySelectorAll<HTMLButtonElement>('[data-q]').forEach((b) => b.classList.toggle('on', b.dataset.q === q));
  setQualButtons(prefs.quality);
  root.querySelectorAll<HTMLButtonElement>('[data-q]').forEach((b) =>
    b.addEventListener('click', () => {
      const q = b.dataset.q as QualityLevel | 'auto';
      savePrefs({ quality: q });
      setQualButtons(q);
      if (q === 'auto') engine.setQuality(detectQuality(), true);
      else engine.setQuality(q, false);
    }),
  );
  reduce.checked = prefs.reduceFlashing;
  reduce.addEventListener('change', () => {
    engine.setReduceFlashing(reduce.checked);
    savePrefs({ reduceFlashing: reduce.checked });
  });
  vol.value = String(prefs.volume);
  vol.addEventListener('input', () => {
    audio.setVolume(+vol.value);
    savePrefs({ volume: +vol.value });
  });
  trackBtn.addEventListener('click', () => {
    leaveSpotify();
    if (audio.sourceKind === 'file') {
      audio.stopAll();
      engine.featureSource = 'autopilot';
      syncAudio();
    } else fileInput.click();
  });
  fileInput.addEventListener('change', async () => {
    const f = fileInput.files?.[0];
    fileInput.value = '';
    if (!f) return;
    leaveSpotify();
    showToast(`Loading ${f.name}…`, 0);
    try {
      await audio.playFile(f);
      engine.featureSource = 'audio';
      showToast(null);
    } catch {
      showToast("That file couldn't be played. Try an MP3, WAV or OGG file.", 5000);
    }
  });

  // ---- music sources: live set, own file, Spotify ---------------------------------------
  const musicPanel = $<HTMLDivElement>('.music-panel');
  const dock = $<HTMLDivElement>('.spotify-dock');
  const dockFrame = $<HTMLDivElement>('.dock-frame');
  let spotifyOn = false;
  /** the act on stage is loaded and in place */
  let actReady: Promise<unknown> = Promise.resolve();
  let showOpen = false;
  const showKind = (c: Category) => {
    musicPanel.querySelectorAll<HTMLButtonElement>('[data-kind]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === c)));
    musicPanel.querySelectorAll<HTMLElement>('[data-of]').forEach((b) => (b.hidden = b.dataset.of !== c));
  };
  musicPanel.querySelectorAll<HTMLButtonElement>('[data-kind]').forEach((b) => b.addEventListener('click', () => showKind(b.dataset.kind as Category)));
  const toggleMusic = (open = musicPanel.hidden === true) => {
    musicPanel.hidden = !open;
    if (open) { togglePanel(false); toggleCast(false); }
    $<HTMLButtonElement>('[data-act="music"]').classList.toggle('on', open);
  };
  const leaveSpotify = () => {
    if (!spotifyOn) return;
    spotifyOn = false;
    dock.hidden = true;
    dockFrame.innerHTML = '';
    $<HTMLElement>('.now-track .title').textContent = 'Nothing playing. Open the lineup to pick an act.';
    $<HTMLElement>('.now-track .artist').textContent = '';
  };
  // the DJ's music plays in SoundCloud's slim audio player at the bottom; the show runs on its own beat
  const openSpotify = (a: SpotifyArtist) => {
    current = SPOTIFY_ARTISTS.indexOf(a);
    userPaused = false;
    previewSkips = 0;
    medley = false;
    root.querySelectorAll<HTMLButtonElement>('.lineup-card').forEach((c) => {
      const on = +c.dataset.artist! === current;
      c.classList.toggle('on', on);
      c.setAttribute('aria-selected', String(on));
    });
    audio.stopAll();
    spotifyOn = true;
    engine.featureSource = 'autopilot';
    saveCategory(categoryOf(a));
    showKind(categoryOf(a));
    // a band's members download the first time they're picked; say so once the show is running
    const settingUp = !!a.band && showOpen;
    if (settingUp) showToast(`${a.name} are setting up…`, 0);
    const ready = engine.setAct({ name: a.name, look: a.look, band: a.band, message: a.message });
    void loadScores(a.name);
    actReady = ready;
    void ready.finally(() => { if (settingUp && actReady === ready && toast.textContent === `${a.name} are setting up…`) showToast(null); });
    $<HTMLElement>('.now-dj b').textContent = a.name;
    $<HTMLElement>('.dj-genre-hud').textContent = a.genre;
    // the SoundCloud strip at the bottom already shows the track
    $<HTMLElement>('.now-track .title').textContent = '';
    $<HTMLElement>('.now-track .artist').textContent = '';
    $<HTMLElement>('.dock-label').textContent = a.name;
    dockFrame.innerHTML = '';
    const frame = document.createElement('iframe');
    frame.src = soundcloudEmbedUrl(a);
    frame.title = `${a.name} on SoundCloud`;
    frame.allow = 'autoplay; encrypted-media';
    frame.scrolling = 'no';
    frame.height = '20';
    dockFrame.append(frame);
    attachWidget(frame);
    dock.hidden = false;
    toggleMusic(false);
    syncAudio();
  };
  // ---- player buttons, through SoundCloud's own widget API ----------------------------
  type SCWidget = {
    bind(ev: string, fn: () => void): void;
    toggle(): void; play(): void; prev(): void; next(): void; skip(i: number): void;
    getCurrentSoundIndex(cb: (i: number) => void): void;
    getSounds(cb: (s: unknown[]) => void): void;
    getPosition(cb: (ms: number) => void): void;
    getCurrentSound(cb: (s: { id?: number; bpm?: number | null; policy?: string; waveform_url?: string; full_duration?: number; title?: string; user?: { username?: string }; artwork_url?: string | null; duration?: number } | null) => void): void;
    seekTo(ms: number): void;
  };
  const fmt = (ms: number) => { const t = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
  const seek = $<HTMLInputElement>('.dock-seek input');
  let duration = 0;
  let dragging = false;
  const showSound = (w: SCWidget) =>
    w.getCurrentSound((snd) => {
      if (!snd) return;
      $<HTMLElement>('.dock-title').textContent = snd.title ?? '';
      $<HTMLElement>('.dock-artist').textContent = snd.user?.username ?? '';
      duration = snd.duration ?? 0;
      // SoundCloud only lets some tracks play as 30-second previews in players like this one:
      // skip those, and move on to the next DJ if every track they have is a preview
      const preview = snd.policy === 'SNIP' || (!!snd.full_duration && !!snd.duration && snd.full_duration - snd.duration > 5000);
      if (preview && !medley) {
        previewSkips++;
        const a = SPOTIFY_ARTISTS[current];
        // a band whose label only allows previews here: rather than skip the band, play their
        // previews one after another, a medley of the songs
        const toMedley = () => {
          medley = true;
          showToast(`Most of ${a?.name ?? 'this band'}'s tracks are 30-second previews on SoundCloud, so you'll hear a medley.`, 6000);
          w.skip(0);
          w.play();
        };
        if (previewSkips > 30) {
          previewSkips = 0;
          if (a?.band) return toMedley();
          showToast(`${a?.name ?? 'This act'} only has previews on SoundCloud. Skipping to the next act.`, 4000);
          nextDj(1);
        } else w.getCurrentSoundIndex((i) => w.getSounds((all) => (i >= all.length - 1 ? (a?.band ? toMedley() : nextDj(1)) : (w.next(), w.play()))));
        return;
      }
      // the show's beat grid: the track's own tempo if SoundCloud lists one, else the DJ's usual tempo
      const a = SPOTIFY_ARTISTS[current];
      if (snd.id !== gridTrack) {
        gridTrack = snd.id;
        engine.autopilot.setTrack(snd.bpm || a?.bpm || 126, a?.drops?.[String(snd.id)] ?? []);
        // then the song's own score: its loud and quiet parts, its beat, and when each line is sung
        const id = snd.id;
        if (a) void scoreFor(a.name, a.bpm, snd).then((s) => { if (s && gridTrack === id) engine.autopilot.setScore(s); });
      }
      const art = $<HTMLImageElement>('.dock-art');
      if (snd.artwork_url) { art.src = snd.artwork_url; art.hidden = false; } else art.hidden = true;
    });
  seek.addEventListener('input', () => { dragging = true; $<HTMLElement>('.dock-time').textContent = `${fmt((+seek.value / 1000) * duration)} / ${fmt(duration)}`; });
  seek.addEventListener('change', () => { dragging = false; widget?.seekTo((+seek.value / 1000) * duration); });
  let widget: SCWidget | null = null;
  let gridTrack: number | undefined;
  let previewSkips = 0;
  /** playing a band's previews as a medley (their full songs aren't available here) */
  let medley = false;
  let current = -1;
  let closeMenusForShow = () => {};
  let isPlaying = false;
  let userPaused = false;
  const setPlaying = (on: boolean) => {
    isPlaying = on;
    dock.classList.toggle('playing', on);
    musicPanel.classList.toggle('is-playing', on);
    if (on) { tapStart.hidden = true; dock.classList.remove('nudge'); }
  };
  // Browsers only start sound after a tap. If the player hasn't started by itself, ask for
  // one tap and start it inside that tap; if the phone still holds it back, point to the
  // play button in SoundCloud's own strip, which always works.
  const tapStart = $<HTMLButtonElement>('.tap-start');
  const startFromTap = () => {
    tapStart.hidden = true;
    if (!widget || isPlaying) return;
    widget.play();
    window.setTimeout(() => {
      if (isPlaying || userPaused) return;
      dock.classList.add('nudge');
      showToast('Press play in the SoundCloud strip at the bottom.', 7000);
    }, 2000);
  };
  tapStart.addEventListener('click', (e) => { e.stopPropagation(); startFromTap(); });
  let firstTap = true;
  exp.addEventListener('pointerdown', () => {
    if (!firstTap) return;
    firstTap = false;
    if (widget && !isPlaying && !userPaused) widget.play();
  }, { capture: true });
  const attachWidget = (frame: HTMLIFrameElement) => {
    widget = null;
    setPlaying(false);
    $<HTMLElement>('.dock-title').textContent = 'Loading…';
    $<HTMLElement>('.dock-artist').textContent = '';
    $<HTMLElement>('.dock-time').textContent = '0:00 / 0:00';
    seek.value = '0';
    duration = 0;
    loadScApi()
      .then(() => {
        const SC = (window as unknown as { SC?: { Widget: ((f: HTMLIFrameElement) => SCWidget) & { Events: Record<string, string> } } }).SC;
        if (!SC || !frame.isConnected) return;
        const w = SC.Widget(frame);
        widget = w;
        w.bind(SC.Widget.Events.READY, () => {
          dropWarm();
          showSound(w);
          // the Enter tap already counts as the go-ahead for sound: start straight away
          if (!userPaused) w.play();
          window.setTimeout(() => {
            if (isPlaying || userPaused || widget !== w) return;
            tapStart.hidden = false;
            musicReady(); // the browser wants a tap first: don't hold the show for it
          }, 1800);
        });
        w.bind(SC.Widget.Events.PLAY, () => { setPlaying(true); musicReady(); showSound(w); w.getPosition((ms) => engine.autopilot.setPlayback(true, ms / 1000)); });
        w.bind(SC.Widget.Events.PLAY_PROGRESS, ((e: { currentPosition: number }) => {
          // a last progress report can arrive just after the pause: it must not restart the show
          if (isPlaying) engine.autopilot.setPlayback(true, e.currentPosition / 1000);
          if (dragging || !duration) return;
          seek.value = String(Math.round((e.currentPosition / duration) * 1000));
          $<HTMLElement>('.dock-time').textContent = `${fmt(e.currentPosition)} / ${fmt(duration)}`;
        }) as unknown as () => void);
        w.bind(SC.Widget.Events.PAUSE, () => { setPlaying(false); engine.autopilot.setPlayback(false); });
        // when the DJ's last track ends, carry on with the next DJ
        w.bind(SC.Widget.Events.FINISH, () => engine.autopilot.setPlayback(false));
        w.bind(SC.Widget.Events.FINISH, () => w.getCurrentSoundIndex((i) => w.getSounds((all) => { if (i >= all.length - 1) nextDj(1); })));
      })
      .catch(() => musicReady());
  };
  // next, previous and shuffle stay with the kind of act that's on
  const nextDj = (step: number) => openSpotify(SPOTIFY_ARTISTS[stepAct(current, step)]);
  const randomDj = () => {
    const others = indexesIn(categoryOf(SPOTIFY_ARTISTS[current])).filter((k) => k !== current);
    const i = others[Math.floor(Math.random() * others.length)];
    openSpotify(SPOTIFY_ARTISTS[i]);
  };
  root.querySelectorAll<HTMLButtonElement>('[data-mc]').forEach((b) =>
    b.addEventListener('click', () => {
      const act = b.dataset.mc;
      if (act === 'shuffle') return randomDj();
      if (act === 'tap') {
        const bpm = engine.autopilot.tap();
        b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit');
        if (bpm) showToast(`${Math.round(bpm)} BPM from your taps`, 1600);
        return;
      }
      if (!widget) return act === 'next' ? nextDj(1) : act === 'prev' ? nextDj(-1) : undefined;
      const w = widget;
      if (act === 'play') { if (isPlaying) userPaused = true; else userPaused = false; w.toggle(); }
      // within the DJ's tracks; past either end, move on to the next or previous DJ
      else w.getCurrentSoundIndex((i) =>
        w.getSounds((all) => {
          if (act === 'next') (i >= all.length - 1 ? nextDj(1) : (w.next(), w.play()));
          else (i <= 0 ? nextDj(-1) : (w.prev(), w.play()));
        }),
      );
    }),
  );

  // where a viewer blocks other sites' players, offer the music on SoundCloud instead
  const onCsp = (e: SecurityPolicyViolationEvent) => {
    if (spotifyOn && /soundcloud/.test(e.blockedURI)) {
      dockFrame.querySelector('iframe')?.remove();
      const a = SPOTIFY_ARTISTS.find((x) => x.name === $<HTMLElement>('.now-dj b').textContent);
      const link = document.createElement('a');
      link.className = 'dock-link';
      link.target = '_blank';
      link.rel = 'noopener';
      link.href = a ? a.soundcloud : 'https://soundcloud.com';
      link.textContent = `Listen to ${a ? a.name : 'the set'} on SoundCloud`;
      dockFrame.append(link);
    }
  };
  document.addEventListener('securitypolicyviolation', onCsp);
  $<HTMLButtonElement>('[data-act="music"]').addEventListener('click', () => toggleMusic());
  $<HTMLButtonElement>('[data-act="spotify-close"]').addEventListener('click', () => {
    leaveSpotify();
    toggleMusic(true);
  });
  root.querySelectorAll<HTMLButtonElement>('[data-src]').forEach((b) =>
    b.addEventListener('click', () => {
      leaveSpotify();
      toggleMusic(false);
      if (b.dataset.src === 'file') fileInput.click();
    }),
  );
  root.querySelectorAll<HTMLButtonElement>('[data-artist]').forEach((b) =>
    b.addEventListener('click', () => openSpotify(SPOTIFY_ARTISTS[+b.dataset.artist!])),
  );
  // the show opens with a random DJ from the list; the Enter tap lets their video start with sound
  engine.featureSource = 'autopilot';
  $<HTMLButtonElement>('[data-lineup="shuffle"]').addEventListener('click', () => randomDj());
  // the act picked on the homepage plays first; otherwise a random one of the chosen kind
  const first = pickAct();
  sessionStorage.removeItem('neverdawn-dj'); // used up: the next Enter picks afresh
  openSpotify(SPOTIFY_ARTISTS[first]);

  // ---- realistic characters: load after the stage is up and the first act is known -----
  // (an act with its own model stands in for the default DJ, which then never downloads)
  const loader = $<HTMLDivElement>('.loader');
  const bar = $<HTMLElement>('.loader .bar i');
  loader.hidden = false;
  const characters = engine
    .loadCharacters((done, total) => {
      bar.style.width = `${Math.round((done / total) * 100)}%`;
    })
    .then(() => (loader.hidden = true))
    .catch((e) => {
      loader.hidden = true;
      showToast(`Couldn't load the full crowd (${(e as Error)?.message ?? e}). Showing the simple one.`, 7000);
    });
  void Promise.all([characters, engine.studioReady, actReady]).then(() => { showOpen = true; opts.onShowReady?.(); });


  // ---- spectrum strip ---------------------------------------------------------------
  const spec = $<HTMLCanvasElement>('.spectrum');
  const sg = spec.getContext('2d')!;
  let specRaf = 0;
  const drawSpec = () => {
    specRaf = requestAnimationFrame(drawSpec);
    const w = (spec.width = spec.clientWidth * 2), h = (spec.height = spec.clientHeight * 2);
    const s = audio.analyzer.features.spectrum;
    const n = 32;
    for (let i = 0; i < n; i++) {
      const v = s[i * 2] / 255;
      const bh = Math.max(2, v * h);
      const grd = sg.createLinearGradient(0, h, 0, h - bh);
      grd.addColorStop(0, '#4f7dff');
      grd.addColorStop(1, '#ff3fbf');
      sg.fillStyle = grd;
      sg.fillRect((i * w) / n + 1, h - bh, w / n - 3, bh);
    }
  };
  drawSpec();

  // ---- cast to TV and TV mode ----------------------------------------------------------
  const castPanel = $<HTMLDivElement>('.cast-panel');
  const tvExit = $<HTMLButtonElement>('.tv-exit');
  const tvDj = $<HTMLElement>('.tv-dj');
  const tvTrack = $<HTMLElement>('.tv-track');
  const toggleCast = (open: boolean = castPanel.hidden === true) => {
    castPanel.hidden = !open;
    if (open) { togglePanel(false); toggleMusic(false); }
  };
  let tvCamBefore: CameraMode | null = null;
  const setTv = (on: boolean) => {
    exp.classList.toggle('tv', on);
    if (on) {
      tvCamBefore = engine.rig.mode;
      setCam('cinematic');
      if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => undefined);
    } else {
      if (tvCamBefore) setCam(tvCamBefore);
      tvExit.hidden = true;
    }
  };
  const updateThird = () => {
    tvDj.textContent = SPOTIFY_ARTISTS[current]?.name ?? '';
    const t = $<HTMLElement>('.dock-title').textContent ?? '';
    tvTrack.textContent = t && t !== 'Loading…' ? t : '';
  };
  window.setInterval(updateThird, 1500);
  let castReq: { start(): Promise<unknown> } | null = null;
  // one tap: open the browser's own device picker where it has one, else the how-to
  // The TV must get the sound as well as the picture. The music plays inside SoundCloud's own
  // player, which a page cannot copy into a video stream, so AirPlay or remote playback of the
  // 3D picture would arrive silent. Two routes keep the sound: a Cast device that runs its own
  // copy of the show (Chrome's picker), or mirroring the whole screen or tab.
  const tryCast = async () => {
    if (castReq) {
      try { await castReq.start(); showToast('Casting. The TV now plays the show and the music.', 4000); return; } catch { /* picker closed or no device */ }
    }
    toggleCast(true);
  };
  $<HTMLButtonElement>('[data-act="cast"]').addEventListener('click', () => { if (castPanel.hidden) void tryCast(); else toggleCast(false); });
  root.querySelector<HTMLButtonElement>('[data-cast="tv"]')!.addEventListener('click', () => { toggleCast(false); updateThird(); setTv(true); });
  // where the browser can talk to a Cast device itself, offer that too; the TV then runs its own copy
  const PR = (window as unknown as { PresentationRequest?: new (urls: string[]) => { start(): Promise<unknown>; getAvailability?(): Promise<{ value: boolean }> } }).PresentationRequest;
  const direct = root.querySelector<HTMLButtonElement>('[data-cast="direct"]')!;
  if (PR) {
    try {
      const req = new PR([location.href.split('#')[0] + '#tv']);
      // only jump to the device picker when a Cast device is actually reachable; otherwise the
      // Cast button would open an empty picker before showing the how-to
      req.getAvailability?.().then((a) => {
        const sync = () => { direct.hidden = !a.value; castReq = a.value ? req : null; };
        sync();
        (a as unknown as EventTarget).addEventListener?.('change', sync);
      }).catch(() => { castReq = req; }); // can't watch for devices here: let the picker decide
      direct.addEventListener('click', () => req.start().catch(() => showToast('That device did not accept the show. Use the screen-cast steps above instead.', 5000)));
    } catch { /* not supported */ }
  }
  exp.addEventListener('pointerdown', () => {
    if (!exp.classList.contains('tv')) return;
    tvExit.hidden = false;
    window.setTimeout(() => (tvExit.hidden = true), 3500);
  });
  tvExit.addEventListener('click', (e) => { e.stopPropagation(); setTv(false); });
  if (location.hash === '#tv') window.setTimeout(() => { updateThird(); setTv(true); }, 600);

  // ---- crowd shout-outs ----
  root.querySelectorAll<HTMLButtonElement>('[data-shout]').forEach((b) =>
    b.addEventListener('click', () => {
      engine.shout(b.dataset.shout as 'cheer' | 'scream' | 'clap' | 'countdown');
      closeMenusForShow();
    }));

  // ---- phone layout -------------------------------------------------------------------
  const sheet = $<HTMLDivElement>('.phone-sheet');
  const layout = () => {
    const phone = isPhone();
    exp.classList.toggle('phone', phone);
    exp.classList.toggle('tablet', isTablet());
    exp.classList.toggle('landscape', window.innerWidth > window.innerHeight);
    if (!phone) sheet.hidden = true;
  };
  layout();
  window.addEventListener('resize', layout);
  const openSheet = (open: boolean = sheet.hidden === true) => {
    sheet.hidden = !open;
    if (open) { togglePanel(false); toggleMusic(false); toggleCast(false); }
    $<HTMLButtonElement>('[data-act="menu"]').classList.toggle('on', open);
  };
  $<HTMLButtonElement>('[data-act="menu"]').addEventListener('click', () => openSheet());
  sheet.querySelectorAll<HTMLButtonElement>('[data-proxy]').forEach((b) =>
    b.addEventListener('click', () => { openSheet(false); root.querySelector<HTMLButtonElement>(`.top-actions [data-act="${b.dataset.proxy}"]`)?.click(); }));

  // ---- closing menus: Close button, tap outside, swipe down, Esc, and the phone's Back --
  const scrim = $<HTMLDivElement>('.scrim');
  const overlays = [panel, musicPanel, sheet, castPanel];
  const anyOpen = () => overlays.some((o) => !o.hidden);
  const closeAll = () => { togglePanel(false); toggleMusic(false); openSheet(false); toggleCast(false); };
  closeMenusForShow = closeAll;
  let backEntry = false;
  const syncOverlays = () => {
    const open = anyOpen();
    scrim.hidden = !open;
    if (open && !backEntry) {
      history.pushState({ neverdawnMenu: true }, '');
      backEntry = true;
    } else if (!open && backEntry) {
      backEntry = false;
      if ((history.state as { neverdawnMenu?: boolean } | null)?.neverdawnMenu) history.back();
    }
  };
  const watcher = new MutationObserver(syncOverlays);
  overlays.forEach((o) => watcher.observe(o, { attributes: true, attributeFilter: ['hidden'] }));
  const onPop = () => {
    if (!backEntry) return;
    backEntry = false;
    closeAll();
  };
  window.addEventListener('popstate', onPop);
  scrim.addEventListener('click', closeAll);
  root.querySelectorAll<HTMLButtonElement>('[data-close]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); closeAll(); }));
  overlays.forEach((o) => {
    let y0 = -1;
    o.addEventListener('pointerdown', (e) => {
      const r = o.getBoundingClientRect();
      y0 = e.clientY - r.top < 56 && exp.classList.contains('phone') ? e.clientY : -1;
    });
    o.addEventListener('pointerup', (e) => { if (y0 >= 0 && e.clientY - y0 > 60) closeAll(); y0 = -1; });
  });

  // ---- idle hiding + keyboard ---------------------------------------------------------
  let idleTimer = 0;
  const wake = () => {
    exp.classList.remove('idle');
    window.clearTimeout(idleTimer);
    idleTimer = window.setTimeout(() => {
      if (!anyOpen()) exp.classList.add('idle');
    }, 4500);
  };
  exp.addEventListener('pointermove', wake);
  exp.addEventListener('pointerdown', wake);
  wake();
  const onKey = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT') return;
    wake();
    if (e.key === 'Escape' && anyOpen()) { closeAll(); return; }
    if (e.key === 'Escape' && exp.classList.contains('tv')) { setTv(false); return; }
    const k = e.key.toLowerCase();
    if (e.key === ' ') {
      e.preventDefault();
      // with a DJ's SoundCloud set playing, Space pauses and plays that, like the dock's button
      const dockPlay = root.querySelector<HTMLButtonElement>('[data-mc="play"]');
      if (spotifyOn && dockPlay) dockPlay.click();
      else void togglePlay();
    } else if (k === 'c') {
      const order = CAMS.map((c) => c[0]);
      setCam(order[(order.indexOf(engine.rig.mode) + 1) % order.length], true);
    } else if (k === 'f') void toggleFull();
    else if (k === 'h') exp.classList.toggle('idle');
    else if (e.key === 'Escape') togglePanel(false);
  };
  window.addEventListener('keydown', onKey);

  return () => {
    disposeHud?.();
    window.removeEventListener("resize", layout);
    window.removeEventListener('popstate', onPop);
    watcher.disconnect();
  window.removeEventListener('keydown', onKey);
    document.removeEventListener('securitypolicyviolation', onCsp);
    window.clearTimeout(idleTimer);
    window.clearTimeout(hintTimer);
    cancelAnimationFrame(specRaf);
    offAudio();
    stopSeason();
    engine.dispose();
    root.innerHTML = '';
  };
}
