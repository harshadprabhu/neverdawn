/**
 * Show "autopilot": a self-running beat and section clock used while music plays somewhere
 * we must not analyse (the Spotify player). Spotify's developer policy forbids analysing its
 * audio or synchronising its recordings with visuals, so during Spotify playback the lights
 * and crowd follow this generic clock instead, and the UI says so.
 */
import type { AudioFeatures, MusicState } from './Analyzer';

const PLAN: [MusicState, number][] = [
  ['groove', 32],
  ['build', 16],
  ['drop', 32],
  ['breakdown', 16],
  ['build', 16],
  ['drop', 32],
];
const TOTAL = PLAN.reduce((n, p) => n + p[1], 0);

export class AutoPilot {
  readonly features: AudioFeatures = {
    bass: 0, lowMid: 0, mid: 0, high: 0, level: 0.5, beat: false, beatPulse: 0, beatPhase: 0, beatCount: 0,
    bpm: 124, energy: 0.5, dropPulse: 0, buildUp: 0, state: 'groove', spectrum: new Uint8Array(64),
  };
  private t = 0;
  private lastBeat = -1;

  update(dt: number): AudioFeatures {
    const f = this.features;
    this.t += dt;
    const beatLen = 60 / f.bpm;
    const beats = this.t / beatLen;
    const n = Math.floor(beats);
    f.beatPhase = beats - n;
    f.beat = n !== this.lastBeat;
    if (f.beat) {
      this.lastBeat = n;
      f.beatCount = n;
      f.beatPulse = 1;
    }
    f.beatPulse *= Math.exp(-dt * 7);
    let pos = n % TOTAL;
    let state: MusicState = 'groove';
    let inSec = 0, len = 1;
    for (const [s, l] of PLAN) {
      if (pos < l) {
        state = s;
        inSec = pos + f.beatPhase;
        len = l;
        break;
      }
      pos -= l;
    }
    if (state === 'drop' && f.state !== 'drop') f.dropPulse = 1;
    f.dropPulse *= Math.exp(-dt * 0.55);
    f.state = state;
    f.buildUp = state === 'build' ? inSec / len : 0;
    const kick = state === 'drop' || state === 'groove' ? Math.exp(-f.beatPhase * 6) : 0;
    f.bass = 0.15 + 0.8 * kick;
    f.mid = 0.4 + 0.2 * Math.sin(this.t * 0.7);
    f.high = state === 'build' ? 0.3 + 0.6 * f.buildUp : state === 'drop' ? 0.7 : 0.4;
    f.level = state === 'breakdown' ? 0.35 : 0.7;
    const target = state === 'drop' ? 1 : state === 'build' ? 0.3 + 0.55 * f.buildUp : state === 'breakdown' ? 0.18 : 0.6;
    f.energy += (target - f.energy) * (1 - Math.exp(-dt * (state === 'drop' ? 3 : 0.8)));
    for (let i = 0; i < 64; i++) {
      const fall = 1 - i / 64;
      f.spectrum[i] = Math.max(0, Math.min(255, 255 * (fall * f.bass * 0.8 + (i > 40 ? f.high * 0.5 : 0.25 * f.mid)) * (0.85 + 0.15 * Math.sin(this.t * 9 + i))));
    }
    return f;
  }
}
