/**
 * The in-festival interface: a minimal glass HUD over the 3D stage. Controls hide themselves
 * after a few idle seconds (good for TVs and cinematic mode) and come back on any movement.
 */
import { loadScores, scoreFor } from '../audio/scores';
import { getAudioEngine } from '../audio/AudioEngine';
import { PRESETS } from '../audio/presets';
import type { PerformerConfig } from '../config/performers';
import { detectQuality, type QualityLevel } from '../config/quality';
import { keepAwake } from './awake';
import type { CameraMode } from '../engine/CameraRig';
import { mountSeason } from './seasonal';
import { FestivalEngine } from '../engine/FestivalEngine';
import { holdParsing } from '../engine/characters';
import { songOn, youtubePlayer, type MusicPlayer, type NowPlaying, type PlayerEvents } from './player';
import { SoundCloudPlayer } from './soundcloudPlayer';
import { mountPerfHud, wantsPerfHud } from './perfHud';
import { loadPrefs, savePrefs } from './prefs';
import { isPhone, isTablet } from './device';
import { lineupCards } from './lineup';
import { SingAlong } from './singAlong';
import { mountPhoto, PHOTO_CARD, sizeOf } from './photo';
import { CATEGORIES, SPARE, SPOTIFY_ARTISTS, categoryOf, onSoundCloud, scoreId, watchUrl, type Category, type SpotifyArtist } from '../config/spotify';
import { indexesIn, pickAct, saveCategory, stepAct } from './category';

const STATE_LABEL: Record<string, string> = { silent: 'Waiting', calm: 'Calm', groove: 'Groove', build: 'Build-up', drop: 'Drop', breakdown: 'Breakdown' };
const SHOUTS: [string, string][] = [['cheer', 'Cheer'], ['scream', 'Scream'], ['clap', 'Clap along'], ['countdown', 'Countdown']];
const CAMS: [CameraMode, string, string][] = [
  ['free', 'Free look', 'Free'],
  ['cinematic', 'Cinematic', 'Cinema'],
  ['eagle', 'Eagle view', 'Eagle'],
  ['front', 'Front row', 'Front'],
  ['booth', 'Booth', 'Booth'],
];
const CAM_ICON: Record<CameraMode, string> = {
  free: '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.6"/></svg>',
  cinematic: '<svg viewBox="0 0 24 24"><rect x="3" y="9" width="18" height="11" rx="1.5"/><path d="M3 9l2-5 16 0-2 5M9 4l-2 5M15 4l-2 5"/></svg>',
  eagle: '<svg viewBox="0 0 24 24"><path d="M2 10c3-1 6 0 8 2l2-3 2 3c2-2 5-3 8-2-2 1-4 3-5 5l-5 1-5-1c-1-2-3-4-5-5z"/></svg>',
  front: '<svg viewBox="0 0 24 24"><path d="M4 4h16v7H4z"/><circle cx="6.5" cy="16" r="1.8"/><circle cx="12" cy="16" r="1.8"/><circle cx="17.5" cy="16" r="1.8"/><path d="M3.5 21c.4-1.6 1.5-2.4 3-2.4s2.6.8 3 2.4M9 21c.4-1.6 1.5-2.4 3-2.4s2.6.8 3 2.4M14.5 21c.4-1.6 1.5-2.4 3-2.4s2.6.8 3 2.4"/></svg>',
  booth: '<svg viewBox="0 0 24 24"><path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/></svg>',
};
const QUALS: (QualityLevel | 'auto')[] = ['auto', 'low', 'medium', 'high', 'ultra'];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

const ICON = {
  photo: '<svg viewBox="0 0 24 24"><path d="M3 8.5h4L8.6 6h6.8L17 8.5h4V19H3z"/><circle cx="12" cy="13.4" r="3.3"/></svg>',
  full: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M7 5l12 7-12 7z"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
  music: '<svg viewBox="0 0 24 24"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>',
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

/** "Queen are setting up", but "Eminem is" */
const settingText = (a: SpotifyArtist) => `${a.name} ${a.band && !a.band.rap ? 'are' : 'is'} setting up…`;

export function mountExperience(root: HTMLElement, performer: PerformerConfig, onExit: () => void, opts: MountOptions = {}) {
  let musicTold = false;
  let gone = false;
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
      <button class="now glass" data-act="change" aria-haspopup="dialog" title="Change the song, the act or the kind of music">
        <span class="now-dj"><span class="live-dot"></span><b></b><span class="muted dj-genre-hud"></span><svg class="now-more" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></span>
        <span class="now-track"><span class="title"></span><span class="muted artist"></span></span>
        <span class="now-meta"><span class="state"></span></span>
      </button>
      <div class="top-actions">
        <button class="icon glass" data-act="full" aria-label="Full screen" title="Full screen (F)">${ICON.full}</button>
        <button class="icon glass" data-act="music" aria-label="Music" title="Music">${ICON.music}</button>
        <button class="icon glass" data-act="settings" aria-label="Settings" title="Settings">${ICON.gear}</button>
        <button class="icon glass" data-act="exit" aria-label="Leave the festival" title="Leave">${ICON.close}</button>
        <button class="icon glass menu-btn" data-act="menu" aria-label="Menu" title="Menu">${ICON.menu}</button>
      </div>
    </div>
    <nav class="view-rail glass" aria-label="Camera view">
      ${CAMS.map(([m, l, s]) => `<button data-cam="${m}" aria-label="${l}" title="${l} (C cycles)">${CAM_ICON[m]}<span>${s}</span></button>`).join('')}
      <button class="photo-btn" data-act="photo" aria-label="Take a photo" title="Take a photo (P)">${ICON.photo}<span>Photo</span></button>
    </nav>
    <div class="phone-sheet glass" role="dialog" aria-label="Menu" hidden>
      <div class="sheet-grip" aria-hidden="true"></div>
      <div class="panel-head"><h4>Crowd shout-out</h4><button class="close-btn" data-close aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg><span>Close</span></button></div>
      <div class="shout-row">${SHOUTS.map(([k, l]) => `<button class="shout-btn" data-shout="${k}">${l}</button>`).join('')}</div>
      <button class="sheet-row" data-proxy="music">${ICON.music}<span>Lineup</span></button>
      <button class="sheet-row" data-proxy="full">${ICON.full}<span>Full screen</span></button>
      <button class="sheet-row" data-proxy="settings">${ICON.gear}<span>Sound and graphics</span></button>
      <button class="sheet-row" data-proxy="exit">${ICON.close}<span>Leave the festival</span></button>
    </div>
    <div class="hint glass">${isPhone() ? 'Tap the stage or a performer. Hold and let go for more.' : 'Click the stage or a performer. Hold and let go for more.'}</div>
    <div class="toast glass" hidden></div>
    <div class="scrim" hidden></div>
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
      <p class="fine">Keyboard: Space play or pause · C camera · P photo · F full screen · H hide controls</p>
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
    ${PHOTO_CARD}
    <div class="shutter" aria-hidden="true"></div>
    <div class="sing-along" aria-live="off" hidden></div>
    <div class="player slim" hidden>
      <button class="pl-sing" role="switch" aria-checked="false">Sing along<i aria-hidden="true"></i></button>
      <div class="pl-video" hidden></div>
      <div class="pl-bar">
        <input class="pl-seek" type="range" min="0" max="1000" value="0" aria-label="Seek">
        <div class="pl-info"><b class="pl-title"></b><span class="pl-by"></span></div>
        <span class="pl-time"></span>
        <div class="pl-ctl">
          <button data-mc="shuffle" aria-label="Shuffle" title="Shuffle" aria-pressed="false"><svg viewBox="0 0 24 24"><path d="M3 7h3.2c1.3 0 2.5.7 3.2 1.8l4.2 6.4c.7 1.1 1.9 1.8 3.2 1.8H21M3 17h3.2c1.3 0 2.5-.7 3.2-1.8l.7-1.1M13 9.9l.6-1.1C14.3 7.7 15.5 7 16.8 7H21M18 4l3 3-3 3M18 14l3 3-3 3"/></svg></button>
          <button data-mc="prev" aria-label="Previous song" title="Previous song"><svg viewBox="0 0 24 24"><path d="M6 5v14M19 5 9 12l10 7z"/></svg></button>
          <button data-mc="play" aria-label="Play or pause" title="Play or pause"><svg viewBox="0 0 24 24"><path class="i-play" d="M7 5v14l12-7z"/><path class="i-pause" d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg></button>
          <button data-mc="next" aria-label="Next song" title="Next song"><svg viewBox="0 0 24 24"><path d="M18 5v14M5 5l10 7-10 7z"/></svg></button>
          <button data-mc="tap" class="mc-tap" aria-label="Tap along to the beat" title="Tap along to the beat">TAP</button>
          <button data-mc="hide" aria-label="Hide the player" title="Hide the player"><svg viewBox="0 0 24 24" class="line"><path d="M6 9l6 6 6-6"/></svg></button>
        </div>
      </div>
      <button class="pl-show" data-mc="show" aria-label="Show the player" title="Show the player"><svg viewBox="0 0 24 24"><path class="i-play" d="M7 5v14l12-7z"/><path class="i-pause" d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg></button>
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

  let toastOff = 0;
  const showToast = (msg: string | null, ms = 4000) => {
    window.clearTimeout(toastOff);
    toast.hidden = !msg;
    toast.textContent = msg ?? '';
    if (msg && ms) toastOff = window.setTimeout(() => (toast.hidden = true), ms);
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
  // the phone took the graphics back (short of memory, most often): the music goes on while the stage is set up again
  const cover = document.createElement('div');
  cover.className = 'loading stage-lost';
  cover.setAttribute('role', 'status');
  engine.onPicture = (now) => {
    if (now === 'back') return cover.remove();
    cover.innerHTML = now === 'lost' ? '<div class="loading-ring"></div><p>Setting the stage up again</p>'
      : '<p>This device ran out of graphics memory, so the stage can\'t come back. The music keeps playing.</p><button class="ghost">Back to the lineup</button>';
    cover.querySelector('button')?.addEventListener('click', onExit);
    holder.append(cover);
  };
  engine.start();
  void engine.firstFrame.then(() => opts.onFirstFrame?.());
  // The crowd, the DJ and the booth get ready behind the doors (the entrance waits for them):
  // building their shaders takes a phone seconds, and built in view, each one froze the show.
  // Their models are unpacked as they arrive, once the stage's first frame is up.
  holdParsing(Promise.race([engine.firstFrame, sleep(10000)]));
  const disposeHud = wantsPerfHud() ? mountPerfHud(document.body, engine, () => isPlaying) : null;
  // (counted from when there is something to see)
  let hintTimer = 0;

  // ---- now playing / state ------------------------------------------------------
  const stateEl = $<HTMLSpanElement>('.state');
  const perfEl = $<HTMLParagraphElement>('.perf');
  engine.setStatsListener((s) => {
    stateEl.textContent = STATE_LABEL[s.state];
    stateEl.className = `state state-${s.state}`;
    perfEl.textContent = `${s.fps} fps · ${s.crowd.toLocaleString()} dancers${s.realistic ? '' : ' (simple)'} · ${s.quality} quality`;
  });
  const awake = keepAwake();
  const stayAwake = () => awake.set(!!root.querySelector('.player.playing') || (audio.sourceKind === 'file' && audio.playing));
  const syncAudio = () => {
    stayAwake();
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
    if (open) { toggleMusic(false); }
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
  const player = $<HTMLDivElement>('.player');
  const video = $<HTMLDivElement>('.pl-video');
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
    if (open) { togglePanel(false); }
    $<HTMLButtonElement>('[data-act="music"]').classList.toggle('on', open);
    if (open && current >= 0) {
      // open at the act that's on, its songs right below
      showKind(categoryOf(SPOTIFY_ARTISTS[current]));
      const card = musicPanel.querySelector<HTMLElement>(`.lineup-card[data-artist="${current}"]`);
      if (card) musicPanel.scrollTop += card.getBoundingClientRect().top - musicPanel.getBoundingClientRect().top - 96;
    }
  };
  const leaveSpotify = () => {
    if (!spotifyOn) return;
    spotifyOn = false;
    player.hidden = true;
    music?.destroy();
    music = null;
    $<HTMLElement>('.now-track .title').textContent = 'Nothing playing. Open the lineup to pick an act.';
    $<HTMLElement>('.now-track .artist').textContent = '';
  };
  // the act takes the stage and their song goes to the player (player.ts); the show follows the song's score
  const openSpotify = (a: SpotifyArtist, song = 0) => {
    // the act's next song: they're already on stage, only the music changes
    const onStage = spotifyOn && SPOTIFY_ARTISTS[current] === a;
    current = SPOTIFY_ARTISTS.indexOf(a);
    songIndex = song;
    userPaused = false;
    if (onStage) return void loadSong(a);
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
    if (settingUp) showToast(settingText(a), 0);
    const ready = engine.setAct({ name: a.name, look: a.look, band: a.band, message: a.message });
    void loadScores(a.name);
    actReady = ready;
    void ready.finally(() => { if (settingUp && actReady === ready && toast.textContent === settingText(a)) showToast(null); });
    $<HTMLElement>('.now-dj b').textContent = a.name;
    $<HTMLElement>('.dj-genre-hud').textContent = a.genre;
    // the player's bar already shows the song
    $<HTMLElement>('.now-track .title').textContent = '';
    $<HTMLElement>('.now-track .artist').textContent = '';
    loadSong(a);
    player.hidden = false;
    toggleMusic(false);
    syncAudio();
  };

  // ---- the player: our own controls over SoundCloud or YouTube --------------------------
  const title = $<HTMLElement>('.pl-title'), by = $<HTMLElement>('.pl-by'), time = $<HTMLElement>('.pl-time');
  const seek = $<HTMLInputElement>('.pl-seek');
  const fmt = (s: number) => { const t = Math.max(0, Math.floor(s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
  let music: MusicPlayer | null = null;
  let current = -1;
  /** which of the act's songs is on */
  let songIndex = 0;
  /** what SoundCloud says is on: a playlist moves on by itself */
  let onNow: NowPlaying | null = null;
  let site = 'SoundCloud';
  let duration = 0, dragging = false, isPlaying = false, userPaused = false;
  /** songs in a row that wouldn't play here */
  let blocked = 0;
  let slow = 0;
  let closeMenusForShow = () => {};
  const setPlaying = (on: boolean) => {
    isPlaying = on;
    player.classList.toggle('playing', on);
    stayAwake();
    musicPanel.classList.toggle('is-playing', on);
    if (on) { starting(false); heardOnce = true; if (toast.textContent === TAP) showToast(null); }
  };
  /** the song has been asked for and is on its way: the play button waits with it instead of asking to be pressed */
  const starting = (on: boolean) => player.classList.toggle('starting', on);
  /** this visit has heard music: the browser no longer holds sound back */
  let heardOnce = false;
  const TAP = 'Tap anywhere to hear the music';
  /** where the song is, by the player's own clock */
  let heard = 0, heardAt = 0;
  const songAt = () => (isPlaying && heardAt ? heard + Math.min(1, (performance.now() - heardAt) / 1000) : engine.autopilot.at);
  const events: PlayerEvents = {
    onPlaying(on, waiting) {
      setPlaying(on);
      if (on) { window.clearTimeout(slow); blocked = 0; showBy(); musicReady(); }
      else { engine.autopilot.setPlayback(false); if (waiting && !userPaused) starting(true); }
    },
    onTime(at, length) {
      if (isPlaying) engine.autopilot.setPlayback(true, at);
      heard = at;
      heardAt = performance.now();
      duration = length;
      if (dragging || !duration) return;
      seek.value = String(Math.round((at / duration) * 1000));
      seek.style.setProperty('--at', `${(at / duration) * 100}%`);
      time.textContent = `${fmt(at)} / ${fmt(duration)}`;
    },
    onEnded: () => step(1),
    onTrack(t) {
      const a = SPOTIFY_ARTISTS[current], moved = !!onNow;
      onNow = t;
      title.textContent = t.title;
      // the one-line player cuts long names short, so the song is named in full at the top too
      $<HTMLElement>('.dj-genre-hud').textContent = `${a.songs[songIndex][1]}${t.preview ? ' (preview)' : ''}`;
      showBy();
      // a playlist went on to its next track: the score was for the one before
      if (moved) engine.autopilot.setTrack(a.bpm);
    },
    onNeedsTap() {
      if (isPlaying || userPaused) return;
      showToast(TAP, 0); // (any tap does it: see below)
      musicReady(); // don't hold the show for it
    },
    // labels block some videos in some countries: go to the next song, and stop trying if none will play
    onBlocked() {
      const spare = SPARE.get(loaded);
      if (spare) return loadSong(SPOTIFY_ARTISTS[current], spare);
      if (++blocked < 10) return step(1);
      musicReady();
      starting(false);
      blocked = 0;
      by.textContent = "These songs won't play here";
      showToast(`${site} is not letting these songs play here. Try another act.`, 8000);
    },
    onDead() {
      musicReady();
      starting(false);
      by.textContent = `${site} didn't load`;
      offerLink();
      showToast(`${site} didn't load. Check your connection, or whether something is blocking it.`, 8000);
    },
  };
  /** where a viewer blocks other sites' players, offer the song on its own site instead */
  const offerLink = () => {
    const link = Object.assign(document.createElement('a'), { className: 'pl-link', target: '_blank', rel: 'noopener', href: watchUrl(SPOTIFY_ARTISTS[current].songs[songIndex][0]), textContent: `Listen on ${site}` });
    video.replaceChildren(link);
  };
  const showBy = () => {
    if (!onNow) { by.textContent = SPOTIFY_ARTISTS[current].name; return; }
    by.replaceChildren(Object.assign(document.createElement('a'), { href: onNow.link, target: '_blank', rel: 'noopener', textContent: `${onNow.artist} on SoundCloud` }), onNow.preview ? ' (preview)' : '');
  };
  const sing = new SingAlong($<HTMLElement>('.sing-along'), $<HTMLElement>('.pl-sing'), songAt, (m) => showToast(m));
  /** the video or track in the player: the song's own, or its spare */
  let loaded = '';
  const loadSong = (a: SpotifyArtist, id = a.songs[songIndex][0]) => {
    // the upload that plays here (another one than the first may be on already, if that was refused on the way in)
    if (!onSoundCloud(id)) id = youtubePlayer().pick(id);
    const name = a.songs[songIndex][1];
    const book = scoreId(a.name, [id, name]);
    loaded = id;
    engine.autopilot.setPlayback(false);
    engine.autopilot.setTrack(a.bpm);
    setPlaying(false);
    starting(true);
    heardAt = 0;
    title.textContent = name;
    onNow = null;
    showBy();
    time.textContent = '';
    seek.value = '0';
    seek.style.setProperty('--at', '0%');
    duration = 0;
    markSong();
    const sc = onSoundCloud(id);
    site = sc ? 'SoundCloud' : 'YouTube';
    if (music && music instanceof SoundCloudPlayer !== sc) { music.destroy(); music = null; }
    player.classList.toggle('yt', !sc);
    if (!music) {
      if (sc) music = new SoundCloudPlayer(video, events);
      else { music = youtubePlayer(); music.listen!(events); }
    }
    $<HTMLElement>('.dj-genre-hud').textContent = name;
    video.hidden = false;
    player.classList.add('has-video');
    engine.featureSource = 'autopilot';
    music.load(id);
    sing.song(book ? undefined : null);
    if (book) void scoreFor(a.name, book).then((s) => {
      // another recording of the song, by its length: its timing wouldn't fit
      const secs = a.songs[songIndex]?.[2];
      if (SPOTIFY_ARTISTS[current] !== a || loaded !== id) return;
      const fits = !!s && !(secs && Math.abs(secs - s.d) > 2.5);
      sing.song(fits ? s : null);
      if (!fits) return;
      if (s.w) engine.autopilot.setScore(s);
      else if (s.b) engine.autopilot.setTrack(s.b[0]);
    });
    // still nothing after a while: usually an advert first
    window.clearTimeout(slow);
    slow = window.setTimeout(() => {
      if (isPlaying || userPaused || !spotifyOn) return;
      musicReady();
      by.textContent = `${a.name}. Starting…`;
    }, 5000);
  };
  seek.addEventListener('input', () => { dragging = true; seek.style.setProperty('--at', `${+seek.value / 10}%`); time.textContent = `${fmt((+seek.value / 1000) * duration)} / ${fmt(duration)}`; });
  seek.addEventListener('change', () => { dragging = false; music?.seek((+seek.value / 1000) * duration); });
  // The song starts inside the tap that entered the show. Should a browser hold it back even so, whatever
  // is touched next starts it, the doors included: there's no second button to find.
  const anyTap = (e: Event) => {
    if (heardOnce || isPlaying || userPaused || (e.target as Element | null)?.closest?.('.pl-ctl')) return;
    music?.play();
  };
  document.addEventListener('pointerup', anyTap, true);
  document.addEventListener('keydown', anyTap, true);
  // the controls fold away to one small button; YouTube's video has to stay in view
  const HIDE = 'neverdawn.player';
  const fold = (on: boolean) => {
    player.classList.toggle('folded', on);
    try { localStorage.setItem(HIDE, on ? 'folded' : ''); } catch { /* storage unavailable */ }
  };
  try { player.classList.toggle('folded', localStorage.getItem(HIDE) === 'folded'); } catch { /* storage unavailable */ }
  /** the lineup shows the songs of the act that's on, to pick from */
  const songList = document.createElement('ol');
  songList.className = 'lineup-songs';
  songList.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-song]');
    if (b) { openSpotify(SPOTIFY_ARTISTS[current], +b.dataset.song!); toggleMusic(false); }
  });
  const markSong = () => {
    const a = SPOTIFY_ARTISTS[current];
    if (songList.dataset.act !== a.name) {
      songList.dataset.act = a.name;
      songList.dataset.of = categoryOf(a);
      songList.innerHTML = a.songs.map(([, t], i) => `<li><button data-song="${i}">${t}</button></li>`).join('');
      root.querySelector(`.lineup-card[data-artist="${current}"]`)?.after(songList);
    }
    songList.querySelectorAll('button').forEach((b, i) => (i === songIndex ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')));
  };

  // next, previous and shuffle stay with the kind of act that's on
  const nextDj = (by: number, last = false) => {
    const a = SPOTIFY_ARTISTS[stepAct(current, by)];
    openSpotify(a, last ? Math.max(0, a.songs.length - 1) : 0);
  };
  /** the act's next or previous song; past either end, the next or previous act */
  let ytShuffle = false, deck: number[] = [], dealt = 0;
  /** a new order, starting from the song that's on */
  const deal = (songs: number[]) => {
    const rest = songs.filter((i) => i !== songIndex);
    for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
    deck = [songIndex, ...rest];
    dealt = 0;
  };
  const step = (by: 1 | -1) => {
    const a = SPOTIFY_ARTISTS[current];
    // the small YouTube player goes round its own songs, in order or shuffled
    if (!onSoundCloud(a.songs[songIndex][0])) {
      const on = a.songs.flatMap(([id], i) => (onSoundCloud(id) ? [] : [i])), at = on.indexOf(songIndex);
      if (!ytShuffle) return openSpotify(a, on[(at + by + on.length) % on.length]);
      // shuffled: every song once before any comes round again; back goes to the one before
      if (deck[dealt] !== songIndex || deck.length !== on.length) deal(on);
      dealt += by;
      if (dealt >= deck.length) { deal(on); dealt = 1 % deck.length; }
      return openSpotify(a, deck[(dealt = Math.max(0, dealt))]);
    }
    if (music?.skip?.(by)) return;
    if (a.songs[songIndex + by]) openSpotify(a, songIndex + by);
    else nextDj(by, by < 0);
  };
  const randomDj = () => {
    const others = indexesIn(categoryOf(SPOTIFY_ARTISTS[current])).filter((k) => k !== current);
    if (!others.length) return step(1);
    const i = others[Math.floor(Math.random() * others.length)];
    openSpotify(SPOTIFY_ARTISTS[i]);
  };
  const playPause = () => { userPaused = isPlaying; starting(!isPlaying); if (isPlaying) music?.pause(); else music?.play(); };
  root.querySelectorAll<HTMLButtonElement>('[data-mc]').forEach((b) =>
    b.addEventListener('click', () => {
      const act = b.dataset.mc;
      if (act === 'tap') {
        const bpm = engine.autopilot.tap();
        b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit');
        if (bpm) showToast(`${Math.round(bpm)} BPM from your taps`, 1600);
        return;
      }
      if (act === 'hide' || act === 'show') return fold(act === 'hide');
      if (act === 'shuffle') {
        ytShuffle = !ytShuffle;
        deck = [];
        return b.setAttribute('aria-pressed', String(ytShuffle));
      }
      if (act === 'play') playPause();
      else step(act === 'next' ? 1 : -1);
    }),
  );

  const onCsp = (e: SecurityPolicyViolationEvent) => { if (spotifyOn && /youtube|soundcloud/.test(e.blockedURI)) events.onDead(); };
  document.addEventListener('securitypolicyviolation', onCsp);
  $<HTMLButtonElement>('[data-act="music"]').addEventListener('click', () => toggleMusic());
  $<HTMLButtonElement>('[data-act="change"]').addEventListener('click', () => toggleMusic());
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
  openSpotify(SPOTIFY_ARTISTS[first], songOn(SPOTIFY_ARTISTS[first].songs.map(([id]) => id)));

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
  void Promise.all([characters, engine.studioReady, actReady]).then(() => { showOpen = true; hintTimer = window.setTimeout(() => hint.remove(), 10000); opts.onShowReady?.(); });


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

  // ---- crowd shout-outs ----
  root.querySelectorAll<HTMLButtonElement>('[data-shout]').forEach((b) =>
    b.addEventListener('click', () => {
      engine.shout(b.dataset.shout as 'cheer' | 'scream' | 'clap' | 'countdown');
      closeMenusForShow();
    }));

  // ---- a photo of the show ----
  const photoCard = $<HTMLDivElement>('.photo-card'), photo = mountPhoto(photoCard), shutter = $<HTMLDivElement>('.shutter');
  let taking = false;
  const takePhoto = async () => {
    if (taking || !showOpen) return;
    taking = true;
    try {
      const a = SPOTIFY_ARTISTS[current], own = audio.sourceKind === 'file', size = sizeOf(holder.clientWidth, holder.clientHeight, isPhone());
      const pic = engine.photo(size.w, size.h);
      if (!reduce.checked) shutter.animate([{ opacity: 0.75 }, { opacity: 0 }], { duration: 320, easing: 'ease-out' });
      closeAll();
      await photo.show(pic, { artist: a.name, song: own ? audio.trackTitle : a.songs[songIndex]?.[1] ?? '' });
    } catch {
      showToast("The photo didn't work this time. Try once more.");
    } finally {
      taking = false;
    }
  };
  $<HTMLButtonElement>('[data-act="photo"]').addEventListener('click', () => void takePhoto());

  // ---- touching the stage ----
  // (a phone gives a small knock back)
  engine.onTouch = (what, much) => {
    hint.remove();
    try { navigator.vibrate?.(what === 'fire' ? 20 + Math.round(60 * much) : what === 'hold' ? 6 : 10); } catch { /* not on this one */ }
  };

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
    if (open) { togglePanel(false); toggleMusic(false); }
    $<HTMLButtonElement>('[data-act="menu"]').classList.toggle('on', open);
  };
  $<HTMLButtonElement>('[data-act="menu"]').addEventListener('click', () => openSheet());
  sheet.querySelectorAll<HTMLButtonElement>('[data-proxy]').forEach((b) =>
    b.addEventListener('click', () => { openSheet(false); root.querySelector<HTMLButtonElement>(`.top-actions [data-act="${b.dataset.proxy}"]`)?.click(); }));

  // ---- closing menus: Close button, tap outside, swipe down, Esc, and the phone's Back --
  const scrim = $<HTMLDivElement>('.scrim');
  const overlays = [panel, musicPanel, sheet, photoCard];
  const anyOpen = () => overlays.some((o) => !o.hidden);
  const closeAll = () => { togglePanel(false); toggleMusic(false); openSheet(false); photoCard.hidden = true; };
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

    const k = e.key.toLowerCase();
    if (e.key === ' ') {
      e.preventDefault();
      // with an act playing, Space pauses and plays their song, like the player's button
      const dockPlay = root.querySelector<HTMLButtonElement>('[data-mc="play"]');
      if (spotifyOn && dockPlay) dockPlay.click();
      else void togglePlay();
    } else if (k === 'c') {
      const order = CAMS.map((c) => c[0]);
      setCam(order[(order.indexOf(engine.rig.mode) + 1) % order.length], true);
    } else if (k === 'f') void toggleFull();
    else if (k === 'p') void takePhoto();
    else if (k === 'h') exp.classList.toggle('idle');
    else if (e.key === 'Escape') togglePanel(false);
  };
  window.addEventListener('keydown', onKey);

  return () => {
    gone = true;
    photo.forget();
    music?.destroy();
    awake.stop();
    window.clearTimeout(slow);
    disposeHud?.();
    window.removeEventListener("resize", layout);
    window.removeEventListener('popstate', onPop);
    watcher.disconnect();
  window.removeEventListener('keydown', onKey);
    document.removeEventListener('pointerup', anyTap, true);
    document.removeEventListener('keydown', anyTap, true);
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
