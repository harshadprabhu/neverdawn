/**
 * Show "autopilot": the lighting clock used while music plays in the SoundCloud player.
 * The player's audio can't be analysed (it plays inside SoundCloud's own frame), so the show
 * runs on a beat grid instead: the track's tempo (from the track info when SoundCloud gives it,
 * otherwise a typical tempo for the DJ's style) and the player's own position, start, pause and
 * end. Sections follow the 16- and 32-bar phrases dance music is built on, with a big burst at
 * every drop phrase. This is a tempo grid, not beat detection.
 */
import type { AudioFeatures, MusicState } from './Analyzer';

const PLAN: [MusicState, number][] = [
  ['groove', 32],
  ['build', 16],
  ['drop', 32],
  ['breakdown', 16],
  ['build', 16],
  ['drop', 64],
];
const TOTAL = PLAN.reduce((n, p) => n + p[1], 0);

export class AutoPilot {
  readonly features: AudioFeatures = {
    bass: 0, lowMid: 0, mid: 0, high: 0, level: 0.5, beat: false, beatPulse: 0, beatPhase: 0, beatCount: 0,
    bpm: 124, energy: 0.5, dropPulse: 0, buildUp: 0, state: 'groove', playing: false, spectrum: new Uint8Array(64),
  };
  /** position in the track, seconds */
  private t = 0;
  private wall = 0;
  private lastBeat = -1;
  /** true while the player is playing; when nothing has reported yet the clock free-runs */
  private playing: boolean | null = null;
  private drops: number[] = [];
  /** where beat one falls in the track (seconds), set by tapping along */
  private offset = 0;
  private taps: number[] = [];
  /** set briefly by a crowd shout-out: a full drop-style burst */
  boost = 0;

  /** Tempo for the current track, and optional known drop times (seconds). */
  setTrack(bpm: number, drops: number[] = []) {
    // track info often lists half- or double-time tempos (64 for a 128 track): fold them into dance range
    let b = bpm > 0 && Number.isFinite(bpm) ? bpm : 124;
    while (b < 85) b *= 2;
    while (b > 180) b /= 2;
    this.features.bpm = b;
    this.drops = drops;
    this.offset = 0;
    this.t = 0;
    this.lastBeat = -1;
  }

  /** A crowd shout-out: a few seconds of full drop energy with a burst at the start. */
  shout(seconds = 4) {
    this.boost = seconds;
    this.features.dropPulse = 1;
  }

  /** Called from the player: playing or paused, and where it is (seconds). */
  setPlayback(playing: boolean, position?: number) {
    this.playing = playing;
    if (position === undefined) return;
    const err = position - this.t;
    if (Math.abs(err) > 1) {
      // a seek or a long stall: jump straight there. The beat count follows, but no beat fires
      // until the next real beat boundary (firing one here would flash the lights off the beat).
      this.t = position;
      const n = Math.floor(Math.max(0, position - this.offset) / (60 / this.features.bpm));
      this.lastBeat = n;
      this.features.beatCount = n;
    } else {
      // small drift (frame hitches, message delay): ease toward the player's clock instead of
      // jumping, so the beat grid never lurches
      this.t += err * 0.35;
    }
  }

  /**
   * Tap along with the music: after three or more steady taps the tempo is taken from the
   * taps and beat one is moved onto the last tap, so lights and dancers land on the real beat.
   * Returns the tempo once it is set.
   */
  tap(now = performance.now() / 1000): number | null {
    if (this.taps.length && now - this.taps[this.taps.length - 1] > 2) this.taps = [];
    this.taps.push(now);
    if (this.taps.length > 8) this.taps.shift();
    if (this.taps.length < 3) return null;
    const gaps = this.taps.slice(1).map((t, i) => t - this.taps[i]);
    const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    let bpm = 60 / avg;
    while (bpm < 85) bpm *= 2;
    while (bpm > 175) bpm /= 2;
    this.features.bpm = Math.round(bpm * 10) / 10;
    const beatLen = 60 / this.features.bpm;
    this.offset = ((this.t % beatLen) + beatLen) % beatLen;
    this.lastBeat = Math.floor((this.t - this.offset) / beatLen);
    return this.features.bpm;
  }

  private sectionAt(beats: number): { state: MusicState; inSec: number; len: number } {
    // known drop times win over the phrase plan
    const beatLen = 60 / this.features.bpm;
    for (const d of this.drops) {
      const db = d / beatLen;
      if (beats >= db - 32 && beats < db) return { state: 'build', inSec: beats - (db - 32), len: 32 };
      if (beats >= db && beats < db + 64) return { state: 'drop', inSec: beats - db, len: 64 };
    }
    let pos = beats % TOTAL;
    for (const [s, l] of PLAN) {
      if (pos < l) return { state: s, inSec: pos, len: l };
      pos -= l;
    }
    return { state: 'groove', inSec: 0, len: 1 };
  }

  update(dt: number): AudioFeatures {
    const f = this.features;
    this.wall += dt;
    const paused = this.playing === false;
    if (!paused) this.t += dt;
    const beatLen = 60 / f.bpm;
    const beats = Math.max(0, this.t - this.offset) / beatLen;
    const n = Math.floor(beats);
    f.beatPhase = beats - n;
    // only forward: a small backward clock correction must not re-fire the beat just played
    f.beat = !paused && n > this.lastBeat;
    if (f.beat) {
      this.lastBeat = n;
      f.beatCount = n;
      f.beatPulse = 1;
    }
    f.beatPulse *= Math.exp(-dt * 7);
    const sec = this.sectionAt(beats);
    const state: MusicState = this.boost > 0 ? 'drop' : paused ? 'calm' : sec.state;
    // a burst as each drop lands, and again every 16 bars inside a drop
    if (state === 'drop' && (f.state !== 'drop' || (f.beat && n % 32 === 0))) f.dropPulse = 1;
    f.dropPulse *= Math.exp(-dt * 0.55);
    f.state = state;
    // only once the player says it's playing (before the first tap, or paused, nobody dances)
    f.playing = this.playing === true;
    f.buildUp = state === 'build' ? (sec.inSec + f.beatPhase) / sec.len : 0;
    // a hard kick on every beat; build-ups roll faster (8ths, then 16ths) into the drop
    let kick = !paused && (state === 'drop' || state === 'groove') ? Math.exp(-f.beatPhase * 7) : 0;
    if (!paused && state === 'build') {
      const sub = f.buildUp > 0.75 ? 4 : f.buildUp > 0.5 ? 2 : 1;
      kick = Math.exp(-((f.beatPhase * sub) % 1) * 8) * (0.35 + 0.6 * f.buildUp);
    }
    if (this.boost > 0) {
      this.boost = Math.max(0, this.boost - dt);
      kick = Math.max(kick, Math.exp(-f.beatPhase * 5));
    }
    f.bass = (paused ? 0.05 : 0.12) + (state === 'drop' ? 1 : 0.85) * kick;
    f.lowMid = f.bass * 0.7;
    f.mid = (paused ? 0.15 : 0.4) + 0.2 * Math.sin(this.wall * 0.7);
    f.high = state === 'build' ? 0.3 + 0.6 * f.buildUp : state === 'drop' ? 0.7 : paused ? 0.1 : 0.4;
    f.level = paused ? 0.1 : state === 'breakdown' ? 0.35 : 0.7;
    const target = this.boost > 0 ? 1 : paused ? 0.08 : state === 'drop' ? 1 : state === 'build' ? 0.3 + 0.6 * f.buildUp : state === 'breakdown' ? 0.2 : 0.68;
    f.energy += (target - f.energy) * (1 - Math.exp(-dt * (state === 'drop' ? 3 : 0.8)));
    for (let i = 0; i < 64; i++) {
      const fall = 1 - i / 64;
      f.spectrum[i] = Math.max(0, Math.min(255, 255 * (fall * f.bass * 0.8 + (i > 40 ? f.high * 0.5 : 0.25 * f.mid)) * (0.85 + 0.15 * Math.sin(this.wall * 9 + i))));
    }
    return f;
  }
}
