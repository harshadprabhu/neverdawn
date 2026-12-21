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
  ['groove', 64],
  ['build', 32],
  ['drop', 64],
  ['breakdown', 32],
  ['build', 32],
  ['drop', 128],
];
const TOTAL = PLAN.reduce((n, p) => n + p[1], 0);

export class AutoPilot {
  readonly features: AudioFeatures = {
    bass: 0, lowMid: 0, mid: 0, high: 0, level: 0.5, beat: false, beatPulse: 0, beatPhase: 0, beatCount: 0,
    bpm: 124, energy: 0.5, dropPulse: 0, buildUp: 0, state: 'groove', spectrum: new Uint8Array(64),
  };
  /** position in the track, seconds */
  private t = 0;
  private wall = 0;
  private lastBeat = -1;
  /** true while the player is playing; when nothing has reported yet the clock free-runs */
  private playing: boolean | null = null;
  private drops: number[] = [];

  /** Tempo for the current track, and optional known drop times (seconds). */
  setTrack(bpm: number, drops: number[] = []) {
    this.features.bpm = Math.min(180, Math.max(70, bpm || 124));
    this.drops = drops;
    this.t = 0;
    this.lastBeat = -1;
  }

  /** Called from the player: playing or paused, and where it is (seconds). */
  setPlayback(playing: boolean, position?: number) {
    this.playing = playing;
    if (position !== undefined && Math.abs(position - this.t) > 0.25) {
      this.t = position;
      this.lastBeat = Math.floor(position / (60 / this.features.bpm)) - 1;
    }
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
    const beats = this.t / beatLen;
    const n = Math.floor(beats);
    f.beatPhase = beats - n;
    f.beat = !paused && n !== this.lastBeat;
    if (f.beat) {
      this.lastBeat = n;
      f.beatCount = n;
      f.beatPulse = 1;
    }
    f.beatPulse *= Math.exp(-dt * 7);
    const sec = this.sectionAt(beats);
    const state: MusicState = paused ? 'calm' : sec.state;
    // a burst as each drop lands, and again every 16 bars inside a drop
    if (state === 'drop' && (f.state !== 'drop' || (f.beat && n % 64 === 0))) f.dropPulse = 1;
    f.dropPulse *= Math.exp(-dt * 0.55);
    f.state = state;
    f.buildUp = state === 'build' ? (sec.inSec + f.beatPhase) / sec.len : 0;
    const kick = !paused && (state === 'drop' || state === 'groove') ? Math.exp(-f.beatPhase * 6) : 0;
    f.bass = (paused ? 0.05 : 0.15) + 0.8 * kick;
    f.mid = (paused ? 0.15 : 0.4) + 0.2 * Math.sin(this.wall * 0.7);
    f.high = state === 'build' ? 0.3 + 0.6 * f.buildUp : state === 'drop' ? 0.7 : paused ? 0.1 : 0.4;
    f.level = paused ? 0.1 : state === 'breakdown' ? 0.35 : 0.7;
    const target = paused ? 0.08 : state === 'drop' ? 1 : state === 'build' ? 0.3 + 0.55 * f.buildUp : state === 'breakdown' ? 0.18 : 0.6;
    f.energy += (target - f.energy) * (1 - Math.exp(-dt * (state === 'drop' ? 3 : 0.8)));
    for (let i = 0; i < 64; i++) {
      const fall = 1 - i / 64;
      f.spectrum[i] = Math.max(0, Math.min(255, 255 * (fall * f.bass * 0.8 + (i > 40 ? f.high * 0.5 : 0.25 * f.mid)) * (0.85 + 0.15 * Math.sin(this.wall * 9 + i))));
    }
    return f;
  }
}
