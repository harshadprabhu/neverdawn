/**
 * Show "autopilot": the lighting clock used while an act's music plays.
 * The audio can't be analysed (it plays inside YouTube's own frame), so the show
 * follows the track's score instead (score.ts: its loudness, parts, beat and sung lines) at the
 * player's own position. Until a score arrives, or if there is none, it runs on a plain tempo grid:
 * the 16- and 32-bar phrases dance music is built on, with a big burst at every drop phrase.
 */
import type { AudioFeatures, MusicState, SongNow } from './Analyzer';
import { VOWEL, beatAt, loudLines, mouthCode, partsOf, unpackLevels, RAP, WRITTEN_EARLY, type Part, type Score } from './score';

const PLAN: [MusicState, number][] = [
  ['groove', 32],
  ['build', 16],
  ['drop', 32],
  ['breakdown', 16],
  ['build', 16],
  ['drop', 64],
];
const TOTAL = PLAN.reduce((n, p) => n + p[1], 0);

/** when the next sung line starts, seconds */
const coming = (v: number[], t: number) => { for (let i = 0; i < v.length; i += 3) if (v[i] > t) return v[i] / 10; return undefined; };

/**
 * Lyrics are timed to be read, a little ahead of the voice: how much was measured against the videos' own captions
 * and against where 136 records get louder. The rest is the phone's own sound delay.
 */
export const VOICE_LATE = WRITTEN_EARLY + 0.05;

export class AutoPilot {
  readonly features: AudioFeatures = {
    bass: 0, lowMid: 0, mid: 0, high: 0, level: 0.5, beat: false, beatPulse: 0, beatPhase: 0, beatCount: 0,
    bpm: 124, energy: 0.5, dropPulse: 0, buildUp: 0, state: 'groove', playing: false, spectrum: new Uint8Array(64),
  };
  /** position in the track, seconds */
  private t = 0;
  /** where the song is, seconds */
  get at() { return this.t; }
  private wall = 0;
  private lastBeat = -1;
  /** true while the player is playing; when nothing has reported yet the clock free-runs */
  private playing: boolean | null = null;
  private drops: number[] = [];
  /** where beat one falls in the track (seconds), set by tapping along */
  private offset = 0;
  private taps: number[] = [];
  private score: Score | null = null;
  private parts: Part[] = [];
  private levels: number[] = [];
  /** quietest and loudest of the song's levels, to judge the rest by */
  private range: [number, number] = [0, 1];
  /** the score's beats are followed (until the visitor taps their own), and how many of ours make one of its */
  private follow = false;
  private fold = 1;
  private mouths: string[] = [];
  private belts: number[] = [];
  /** the song's usual time for a syllable, seconds */
  private pace = 0.3;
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
    this.score = null;
    this.features.song = undefined;
    this.follow = false;
    this.offset = 0;
    this.t = 0;
    this.lastBeat = -1;
  }

  /** The score of the track that's playing: from now on the show follows the song itself. */
  setScore(s: Score) {
    this.score = s;
    this.lastBreak = { from: -1, lead: 'none' };
    this.parts = partsOf(s);
    this.levels = unpackLevels(s.w);
    const sorted = [...this.levels].sort((a, b) => a - b);
    const hi = sorted[Math.floor(sorted.length * 0.9)];
    this.range = [Math.min(sorted[Math.floor(sorted.length * 0.1)], hi - 0.12), hi];
    if (s.b) {
      let bpm = s.b[0];
      while (bpm < 80) bpm *= 2;
      while (bpm > 180) bpm /= 2;
      this.features.bpm = bpm;
      this.fold = bpm / s.b[0];
      this.follow = s.b[1] !== undefined;
      this.offset = s.b[1] ?? 0;
    }
    this.mouths = s.m?.split(' ') ?? [];
    this.belts = s.v ? loudLines(s.v, this.levels, s.d, this.mouths) : [];
    const each = this.mouths.map((m, i) => s.v![i * 3 + 1] / 10 / (m.length + 1)).sort((a, b) => a - b);
    this.pace = each[Math.floor(each.length / 2)] ?? 0.3;
    const n = Math.floor(this.beats());
    this.lastBeat = this.features.beatCount = n;
  }

  /** beats since the first bar line, at time t: a band's own, where the score has followed them */
  private beats(t = this.t) {
    return Math.max(0, this.follow ? beatAt(this.score!, t) * this.fold : (t - this.offset) / (60 / this.features.bpm));
  }
  private readonly hit = (beat: number) => {
    const a = this.follow ? this.score?.a : undefined;
    return a ? +(a[Math.round((beat / this.fold) * 2)] ?? 0) / 9 : 0.5;
  };

  /** which syllable of a sung line it is, how far through, and how long it's held: they go at the song's pace, and the last one takes the time that's left */
  private syllable(line: number, at: number, len: number): [number, number, number] {
    const m = this.mouths[line];
    if (!m) return [-1, 0, 0];
    const step = m.length > 1 ? Math.min(len / (m.length + 1), this.pace * 1.15) : len, code = Array.from(m, mouthCode);
    // an unstressed syllable goes by quicker than the one beside it; all of them together take as long as before
    const long = code.map((c) => (c % 7 === VOWEL.WEAK ? 0.7 : 1.15)), even = m.length / long.reduce((a, b) => a + b, 0);
    let k = 0, from = 0;
    while (k < m.length - 1 && at >= from + long[k] * even * step) from += long[k++] * even * step;
    const hold = k === m.length - 1 ? len - from : long[k] * even * step;
    return [code[k], Math.min(1, (at - from) / hold), hold];
  }

  /** the song's loudness now, against its own quietest and loudest */
  private loudness(at = this.t) {
    const x = Math.max(0, Math.min(this.levels.length - 1.001, (at / this.score!.d) * this.levels.length - 0.5));
    const i = Math.floor(x), v = this.levels[i] + ((this.levels[i + 1] ?? this.levels[i]) - this.levels[i]) * (x - i);
    return Math.max(0, Math.min(1, (v - this.range[0]) / (this.range[1] - this.range[0])));
  }

  private lastBreak: { from: number; lead: SongNow['lead'] } = { from: -1, lead: 'none' };
  /** who has a break between the sung lines: the guitar if the band plays through it, nobody if it's quiet */
  private breakLead(from: number, to: number) {
    // a long one ends on the drummer, who brings the singer back in
    if (this.lastBreak.from === from && this.lastBreak.lead === 'guitar' && to - from > 11 && to < this.score!.d - 1 && this.t > to - 2.5 - Math.max(5, (to - from) * 0.3)) return 'drums';
    if (this.lastBreak.from !== from) {
      let sum = 0;
      const n = 24;
      for (let i = 0; i < n; i++) sum += this.loudness(from + ((to - from) * (i + 0.5)) / n);
      this.lastBreak = { from, lead: sum / n > 0.4 ? 'guitar' : 'none' };
    }
    return this.lastBreak.lead;
  }

  /** who's singing or leading at this moment */
  private songNow(): SongNow {
    const s = this.score!, t = Math.max(0, this.t - VOICE_LATE) * 10, v = s.v;
    const loud = this.loudness();
    let voice = -1, turn = 0, next = Infinity, since = Infinity, shape = -1, through = 0, hold = 0, end = 0, belt = 0;
    if (v) {
      let prev = -1, ahead = -1;
      for (let i = 0; i < v.length; i += 3) {
        if (v[i] > t) { ahead = i; break; }
        prev = i;
      }
      if (prev >= 0) {
        since = (t - v[prev] - v[prev + 1]) / 10;
        end = (v[prev] + v[prev + 1]) / 10;
        if (since < 0) {
          voice = v[prev + 2];
          [shape, through, hold] = this.syllable(prev / 3, (t - v[prev]) / 10, v[prev + 1] / 10);
        }
      }
      if (ahead >= 0) next = (v[ahead] - t) / 10;
      // they get ready just before a loud line, and don't start walking off between two of them
      const was = prev >= 0 ? this.belts[prev / 3] : 0, soon = ahead >= 0 ? this.belts[ahead / 3] : 0;
      belt = voice >= 0 ? Math.max(was, next < 0.5 ? soon : 0) : next < 0.7 ? soon : next + since < 3 ? Math.min(was, soon) : since < 0.4 ? was : 0;
      turn = voice >= 0 ? voice : ahead >= 0 && (next < 2.5 || prev < 0) ? v[ahead + 2] : prev >= 0 ? v[prev + 2] : 0;
    }
    const up = voice >= 0 ? belt * (0.15 + 0.85 * Math.max(0, Math.min(1, (hold - 0.45) / 0.35))) * Math.max(0, Math.min(1, (loud - 0.3) / 0.3)) : 0;
    let lead: SongNow['lead'] = turn === RAP ? 'rap' : 'voice';
    if (s.s) lead = s.s;
    else if (v?.length && voice < 0 && next > 2.5) {
      // between the lines: a short breath stays with the singer, a longer break belongs to the band
      const gap = Math.min(since, this.t) + next;
      if (gap > 6.5 && since > 0.8) lead = this.breakLead(end, coming(v, t) ?? s.d);
    } else if (v && !v.length) {
      // no words at all: the guitar and the drums take turns
      const k = this.parts.findIndex((x) => this.t < x.to);
      lead = loud < 0.3 ? 'none' : k % 2 ? 'drums' : 'guitar';
    }
    const part = this.parts.find((x) => this.t < x.to);
    return { timed: !!v?.length, voice, turn, next, since, lead, loud, belt, up, shape, through, hold, toPart: part ? this.beats(part.to) - this.beats() : Infinity, hit: this.hit };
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
      const n = Math.floor(this.beats());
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
    this.follow = false;
    this.offset = ((this.t % beatLen) + beatLen) % beatLen;
    this.lastBeat = Math.floor((this.t - this.offset) / beatLen);
    return this.features.bpm;
  }

  private sectionAt(beats: number): { state: MusicState; inSec: number; len: number } {
    const beatLen = 60 / this.features.bpm;
    if (this.score) {
      const p = this.parts.find((x) => this.t < x.to) ?? this.parts[this.parts.length - 1];
      if (p && this.t < this.score.d) return { state: p.state, inSec: Math.max(0, beats - this.beats(p.from)), len: Math.max(0.1, this.beats(p.to) - this.beats(p.from)) };
      return { state: 'calm', inSec: 0, len: 1 };
    }
    // known drop times win over the phrase plan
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
    const beats = this.beats();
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
    if (state === 'drop' && (f.state !== 'drop' || (f.beat && (this.score ? Math.floor(sec.inSec) > 0 && Math.floor(sec.inSec) % 32 === 0 : n % 32 === 0)))) f.dropPulse = 1;
    f.dropPulse *= Math.exp(-dt * 0.55);
    f.state = state;
    // only once the player says it's playing (before the first tap, or paused, nobody dances)
    f.playing = this.playing === true;
    f.song = this.score ? this.songNow() : undefined;
    const loud = f.song?.loud ?? 1;
    f.buildUp = state === 'build' ? Math.min(1, this.score ? sec.inSec / sec.len : (sec.inSec + f.beatPhase) / sec.len) : 0;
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
    // no kick where the song has no weight
    if (f.song) kick *= 0.35 + 0.65 * loud;
    f.bass = (paused ? 0.05 : 0.12) + (state === 'drop' ? 1 : 0.85) * kick;
    f.lowMid = f.bass * 0.7;
    f.mid = (paused ? 0.15 : 0.4) + 0.2 * Math.sin(this.wall * 0.7);
    f.high = state === 'build' ? 0.3 + 0.6 * f.buildUp : state === 'drop' ? 0.7 : paused ? 0.1 : 0.4;
    f.level = paused ? 0.1 : f.song ? 0.2 + 0.6 * loud : state === 'breakdown' ? 0.35 : 0.7;
    const target = this.boost > 0 ? 1 : paused ? 0.08 : state === 'drop' ? 1 : state === 'build' ? 0.3 + 0.6 * f.buildUp : state === 'breakdown' ? 0.2 : f.song ? 0.45 + 0.35 * loud : 0.68;
    f.energy += (target - f.energy) * (1 - Math.exp(-dt * (state === 'drop' ? 3 : 0.8)));
    for (let i = 0; i < 64; i++) {
      const fall = 1 - i / 64;
      f.spectrum[i] = Math.max(0, Math.min(255, 255 * (fall * f.bass * 0.8 + (i > 40 ? f.high * 0.5 : 0.25 * f.mid)) * (0.85 + 0.15 * Math.sin(this.wall * 9 + i))));
    }
    return f;
  }
}
