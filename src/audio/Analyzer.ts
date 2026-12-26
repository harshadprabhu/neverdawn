/**
 * Real-time music analysis. Everything the visuals react to comes from here, and everything
 * here comes from the AnalyserNode's FFT and waveform — never from random numbers or from
 * knowing the arrangement in advance, so any track (including a visitor's own file) drives
 * the show the same way.
 *
 *  - Band levels (bass / low-mid / mid / high) with adaptive normalisation
 *  - Beat detection from bass onset strength (spectral flux against an adaptive threshold)
 *  - Tempo estimate from beat intervals, and a running beat phase for animation
 *  - Energy and section detection: calm, groove, build, drop, breakdown
 */

export type MusicState = 'silent' | 'calm' | 'groove' | 'build' | 'drop' | 'breakdown';

export interface SongNow {
  /** the times of the sung lines are known */
  timed: boolean;
  /** the line being sung: 0 lead voice, 1 rapped, 2 backing vocals; -1 nobody is singing */
  voice: number;
  /** whose line it is, was, or is about to be (the singers get ready before they come in) */
  turn: number;
  /** seconds to the next sung line (Infinity: none left) */
  next: number;
  /** seconds since the last one ended */
  since: number;
  /** who leads: a voice, an instrument in a break between the lines, or nobody in a quiet stretch */
  lead: 'voice' | 'rap' | 'guitar' | 'drums' | 'bass' | 'keys' | 'none';
  /** loudness now against the rest of the song, 0..1 */
  loud: number;
  /** the syllable being sung: how the mouth goes (score.ts, mouthShapes), -1 if not known or nobody sings */
  shape: number;
  /** how loud this line is sung against the song's other lines, 0..1, from just before it starts */
  belt: number;
  /** the head goes up, 0..1: on the long, loud notes, hardly at all on the rest of a loud line */
  up: number;
  /** how long that syllable is held, seconds */
  hold: number;
  /** how far through that syllable, 0..1 */
  through: number;
  /** beats until the next part of the song starts */
  toPart: number;
  /** how hard the eighth note at a beat lands in the recording, 0..1 (1/2 where that isn't known) */
  hit: (beat: number) => number;
}

export interface AudioFeatures {
  /** 0..1 normalised band levels, smoothed (fast attack, slower release) */
  bass: number;
  lowMid: number;
  mid: number;
  high: number;
  /** overall loudness 0..1 */
  level: number;
  /** true on the frame a beat is detected */
  beat: boolean;
  /** 1 at a beat, decays to 0 */
  beatPulse: number;
  /** 0..1 position within the current beat */
  beatPhase: number;
  /** running count of detected beats (for bar-aligned choreography) */
  beatCount: number;
  bpm: number;
  /** smoothed crowd/show energy 0..1 */
  energy: number;
  /** 1 when a drop lands, decays over a few seconds */
  dropPulse: number;
  /** 0..1 how far into a build-up we seem to be */
  buildUp: number;
  state: MusicState;
  /** music is actually playing (not paused, stopped or silent): everyone dances only then */
  playing: boolean;
  /** who the music puts out front right now, for tracks whose score is known (see score.ts) */
  song?: SongNow;
  /** 64 log-spaced spectrum bins 0..255 (40 Hz – 16 kHz) */
  spectrum: Uint8Array;
}

const SPEC_BINS = 64;

class Ema {
  v = 0;
  tau: number;
  constructor(tau: number) {
    this.tau = tau;
  }
  step(x: number, dt: number) {
    const a = 1 - Math.exp(-dt / this.tau);
    this.v += (x - this.v) * a;
    return this.v;
  }
}

export class Analyzer {
  readonly features: AudioFeatures;
  private readonly freq: Uint8Array<ArrayBuffer>;
  private readonly time: Float32Array<ArrayBuffer>;
  private readonly binHz: number;
  private readonly specMap: [number, number][] = [];
  // adaptive references
  private ref = { bass: 0.3, lowMid: 0.3, mid: 0.3, high: 0.2, level: 0.1 };
  private prevBassRaw = 0;
  private fluxHist: number[] = [];
  private lastBeatT = -10;
  private intervals: number[] = [];
  private beatInterval = 60 / 124;
  private t = 0;
  private bassSlow = new Ema(1.2);
  private bassLong = new Ema(10);
  private highSlow = new Ema(1.0);
  private highLong = new Ema(10);
  private levelSlow = new Ema(1.5);
  private lowBassSince = -1;
  private dropHold = 0;
  private energyEma = 0;
  private highAtLowBass = 0;

  private readonly analyser: AnalyserNode;

  constructor(analyser: AnalyserNode) {
    this.analyser = analyser;
    this.freq = new Uint8Array(analyser.frequencyBinCount);
    this.time = new Float32Array(analyser.fftSize);
    this.binHz = analyser.context.sampleRate / analyser.fftSize;
    const fMin = 40,
      fMax = 16000;
    for (let i = 0; i < SPEC_BINS; i++) {
      const f0 = fMin * Math.pow(fMax / fMin, i / SPEC_BINS);
      const f1 = fMin * Math.pow(fMax / fMin, (i + 1) / SPEC_BINS);
      const b0 = Math.max(1, Math.floor(f0 / this.binHz));
      const b1 = Math.max(b0 + 1, Math.ceil(f1 / this.binHz));
      this.specMap.push([b0, b1]);
    }
    this.features = {
      bass: 0, lowMid: 0, mid: 0, high: 0, level: 0, beat: false, beatPulse: 0, beatPhase: 0, beatCount: 0,
      bpm: 0, energy: 0, dropPulse: 0, buildUp: 0, state: 'silent', playing: false, spectrum: new Uint8Array(SPEC_BINS),
    };
  }

  private band(lo: number, hi: number) {
    const b0 = Math.max(1, Math.floor(lo / this.binHz));
    const b1 = Math.min(this.freq.length - 1, Math.ceil(hi / this.binHz));
    let s = 0;
    for (let i = b0; i <= b1; i++) s += this.freq[i];
    return s / ((b1 - b0 + 1) * 255);
  }

  /** A crowd shout-out: a few seconds of full drop energy, if music is on. */
  shout(seconds: number) {
    this.dropHold = Math.max(this.dropHold, seconds);
    this.features.dropPulse = 1;
  }

  /** somebody is holding the lights back, about to let go: how far it has built up (0: nobody is) */
  swell = 0;

  /** Call once per animation frame. */
  update(dt: number): AudioFeatures {
    dt = Math.min(Math.max(dt, 1 / 240), 0.1);
    this.t += dt;
    const f = this.features;
    this.analyser.getByteFrequencyData(this.freq);
    this.analyser.getFloatTimeDomainData(this.time);

    // RMS level
    let sum = 0;
    for (let i = 0; i < this.time.length; i++) sum += this.time[i] * this.time[i];
    const rms = Math.sqrt(sum / this.time.length);

    const raw = {
      bass: this.band(35, 140),
      lowMid: this.band(140, 500),
      mid: this.band(500, 2500),
      high: this.band(5000, 14000),
      level: rms,
    };

    // adaptive normalisation: references follow the loudest recent values and relax slowly
    const norm = {} as typeof raw;
    for (const k of Object.keys(raw) as (keyof typeof raw)[]) {
      const floor = k === 'level' ? 0.03 : 0.08;
      this.ref[k] = Math.max(raw[k], this.ref[k] - dt * 0.025 * this.ref[k], floor);
      norm[k] = Math.min(1, raw[k] / this.ref[k]);
    }
    const smooth = (cur: number, target: number, up: number, down: number) =>
      cur + (target - cur) * (1 - Math.exp(-dt * (target > cur ? up : down)));
    f.bass = smooth(f.bass, norm.bass, 40, 9);
    f.lowMid = smooth(f.lowMid, norm.lowMid, 30, 8);
    f.mid = smooth(f.mid, norm.mid, 30, 8);
    f.high = smooth(f.high, norm.high, 35, 10);
    f.level = smooth(f.level, norm.level, 20, 4);

    // spectrum for LED walls / meters
    for (let i = 0; i < SPEC_BINS; i++) {
      const [b0, b1] = this.specMap[i];
      let m = 0;
      for (let b = b0; b < b1 && b < this.freq.length; b++) m = Math.max(m, this.freq[b]);
      f.spectrum[i] = m;
    }

    // ---- beat detection: onset strength in the bass band -------------------
    const flux = Math.max(0, raw.bass - this.prevBassRaw);
    this.prevBassRaw = raw.bass;
    this.fluxHist.push(flux);
    const histLen = Math.round(1.2 / dt);
    while (this.fluxHist.length > histLen) this.fluxHist.shift();
    let mean = 0;
    for (const x of this.fluxHist) mean += x;
    mean /= this.fluxHist.length;
    let varc = 0;
    for (const x of this.fluxHist) varc += (x - mean) * (x - mean);
    const std = Math.sqrt(varc / this.fluxHist.length);
    const since = this.t - this.lastBeatT;
    const minGap = Math.max(0.24, this.beatInterval * 0.55);
    f.beat = false;
    if (rms > 0.004 && flux > mean + 1.4 * std && flux > 0.012 && since > minGap && raw.bass > this.ref.bass * 0.45) {
      f.beat = true;
      f.beatCount++;
      if (since < 1.5) {
        this.intervals.push(since);
        if (this.intervals.length > 24) this.intervals.shift();
        // trimmed mean of recent intervals (robust to missed or extra beats, no frame-rate bias)
        const sorted = [...this.intervals].sort((a, b) => a - b);
        const lo = Math.floor(sorted.length * 0.25), hi = Math.max(lo + 1, Math.ceil(sorted.length * 0.75));
        const mid = sorted.slice(lo, hi);
        let med = mid.reduce((a, b) => a + b, 0) / mid.length;
        // fold double/half-time detections into a 0.35..0.75 s beat (80–170 BPM)
        while (med < 0.35) med *= 2;
        while (med > 0.75) med /= 2;
        this.beatInterval += (med - this.beatInterval) * 0.3;
        f.bpm = Math.round(60 / this.beatInterval);
      }
      this.lastBeatT = this.t;
      f.beatPulse = 1;
      // a drop: the first strong kick after a long stretch without bass
      if (this.lowBassSince >= 0 && this.t - this.lowBassSince > 2.5 && norm.bass > 0.55) {
        f.dropPulse = 1;
        this.dropHold = 32;
        this.lowBassSince = -1;
      }
    }
    f.beatPulse *= Math.exp(-dt * 7);
    // phase keeps running between detections so motion stays on tempo through gaps
    f.beatPhase = (((this.t - this.lastBeatT) / this.beatInterval) % 1 + 1) % 1;

    // ---- energy and sections -----------------------------------------------
    const bs = this.bassSlow.step(norm.bass, dt);
    const bl = this.bassLong.step(norm.bass, dt);
    const hs = this.highSlow.step(norm.high, dt);
    const hl = this.highLong.step(norm.high, dt);
    const ls = this.levelSlow.step(norm.level, dt);

    const bassLow = bs < Math.max(0.12, bl * 0.42);
    if (bassLow) {
      if (this.lowBassSince < 0) {
        this.lowBassSince = this.t;
        this.highAtLowBass = hs;
      }
    }
    const lowFor = this.lowBassSince < 0 ? 0 : this.t - this.lowBassSince;
    const build = bassLow ? Math.min(1, Math.max(0, (hs - this.highAtLowBass) * 2.2 + (hs / Math.max(hl, 0.05) - 1) * 0.8)) : 0;
    f.buildUp = smooth(f.buildUp, build, 2, 1);

    if (!bassLow && this.lowBassSince >= 0) this.lowBassSince = -1;
    // a drop ends early if the bass drops out again
    if (bassLow && lowFor > 1.5) this.dropHold = 0;
    f.dropPulse *= Math.exp(-dt * 0.55);
    this.dropHold = Math.max(0, this.dropHold - dt);

    let state: MusicState;
    if (rms < 0.003) state = 'silent';
    else if (this.dropHold > 0) state = 'drop';
    else if (bassLow && lowFor > 0.8) state = f.buildUp > 0.3 ? 'build' : 'breakdown';
    else if (ls < 0.35 && bs < 0.45) state = 'calm';
    else state = 'groove';
    if (this.swell > 0 && this.dropHold <= 0) {
      state = 'build';
      f.buildUp = this.swell;
    }
    f.state = state;
    f.playing = state !== 'silent';

    const target =
      state === 'silent' ? 0
      : state === 'drop' ? 0.92 + 0.08 * f.bass
      : state === 'build' ? 0.3 + 0.55 * f.buildUp
      : state === 'breakdown' ? 0.16
      : state === 'calm' ? 0.3
      : 0.5 + 0.25 * bs;
    const rate = target > this.energyEma ? (state === 'drop' ? 3 : 0.8) : 0.5;
    this.energyEma += (target - this.energyEma) * (1 - Math.exp(-dt * rate));
    f.energy = this.energyEma;
    return f;
  }
}
