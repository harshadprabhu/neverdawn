/**
 * GenerativeSet — an original electronic music set synthesised live with the Web Audio API.
 *
 * Nothing here is sampled or licensed from anyone: every kick, hat, bass note and pad is
 * generated from oscillators and noise, so the music is legally ours to play to anyone.
 * The set follows a real festival arrangement (intro → build → drop → breakdown → build →
 * drop → groove, looping with new chord progressions), which gives the analysis pipeline
 * genuine musical structure to react to.
 *
 * Scheduling is sample-accurate: a short look-ahead loop queues notes on the audio clock.
 * `scheduleUntil()` is public so an OfflineAudioContext can render the set for tests.
 */

export interface SetInfo {
  title: string;
  bpm: number;
  key: string;
}

type SectionName = 'intro' | 'build' | 'drop' | 'breakdown' | 'groove';
interface Section {
  name: SectionName;
  bars: number;
}

const INTRO: Section = { name: 'intro', bars: 16 };
const CYCLE: Section[] = [
  { name: 'build', bars: 8 },
  { name: 'drop', bars: 16 },
  { name: 'breakdown', bars: 8 },
  { name: 'build', bars: 8 },
  { name: 'drop', bars: 16 },
  { name: 'groove', bars: 8 },
];
const CYCLE_BARS = CYCLE.reduce((n, s) => n + s.bars, 0);

// Chords: [bass root midi, [voicing midi notes]]
type Chord = [number, number[]];
const PROGRESSIONS: Chord[][] = [
  // Am – F – C – G
  [[45, [57, 60, 64]], [41, [57, 60, 65]], [48, [55, 60, 64]], [43, [55, 59, 62]]],
  // Am – Em – F – G
  [[45, [57, 60, 64]], [40, [55, 59, 64]], [41, [57, 60, 65]], [43, [55, 59, 62]]],
  // F – G – Am – Am(add9)
  [[41, [57, 60, 65]], [43, [55, 59, 62]], [45, [57, 60, 64]], [45, [59, 60, 64]]],
];

const ARP_PATTERN = [0, 1, 2, 4, 1, 2, 3, 2, 0, 2, 1, 4, 2, 1, 3, 1];

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

export class GenerativeSet {
  readonly info: SetInfo;
  readonly out: GainNode;
  private readonly ctx: BaseAudioContext;
  private readonly bpm: number;
  private readonly sp16: number; // seconds per sixteenth
  private readonly drums: GainNode;
  private readonly synths: GainNode; // side-chained by the kick
  private readonly pads: GainNode;
  private readonly fx: GainNode;
  private readonly reverbIn: GainNode;
  private readonly delayIn: GainNode;
  private readonly noise: AudioBuffer;
  private startTime = 0;
  private nextStep = 0;
  private timer: number | null = null;
  private running = false;

  constructor(ctx: BaseAudioContext, opts: { bpm?: number; title?: string } = {}) {
    this.ctx = ctx;
    this.bpm = opts.bpm ?? 126;
    this.sp16 = 60 / this.bpm / 4;
    this.info = { title: opts.title ?? 'Neon Horizon', bpm: this.bpm, key: 'A minor' };

    // Bus structure ---------------------------------------------------------
    this.out = ctx.createGain();
    this.out.gain.value = 0.9;
    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -12;
    glue.ratio.value = 3;
    glue.attack.value = 0.005;
    glue.release.value = 0.12;
    glue.connect(this.out);

    this.drums = ctx.createGain();
    this.drums.gain.value = 0.95;
    this.synths = ctx.createGain();
    this.synths.gain.value = 1;
    this.pads = ctx.createGain();
    this.pads.gain.value = 1;
    this.fx = ctx.createGain();
    this.fx.gain.value = 0.9;
    for (const b of [this.drums, this.synths, this.pads, this.fx]) b.connect(glue);

    // Shared reverb (generated impulse response) and tempo-synced delay
    const reverb = ctx.createConvolver();
    reverb.buffer = this.makeImpulse(2.8, 3);
    const reverbOut = ctx.createGain();
    reverbOut.gain.value = 0.55;
    this.reverbIn = ctx.createGain();
    this.reverbIn.connect(reverb).connect(reverbOut).connect(glue);

    const delay = ctx.createDelay(2);
    delay.delayTime.value = (60 / this.bpm) * 0.75; // dotted eighth
    const fb = ctx.createGain();
    fb.gain.value = 0.38;
    const dTone = ctx.createBiquadFilter();
    dTone.type = 'lowpass';
    dTone.frequency.value = 3200;
    this.delayIn = ctx.createGain();
    this.delayIn.connect(delay);
    delay.connect(dTone).connect(fb).connect(delay);
    dTone.connect(this.synths);
    dTone.connect(this.reverbIn);

    // Shared white-noise buffer
    const len = Math.floor(ctx.sampleRate * 2);
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    let seed = 1234567;
    for (let i = 0; i < len; i++) {
      seed = (seed * 16807) % 2147483647;
      d[i] = (seed / 2147483647) * 2 - 1;
    }
  }

  // ---------------------------------------------------------------------------
  // Transport

  /** Start real-time playback on an AudioContext. */
  start() {
    if (this.running) return;
    const ctx = this.ctx as AudioContext;
    this.running = true;
    this.out.gain.cancelScheduledValues(ctx.currentTime);
    this.out.gain.setValueAtTime(0.9, ctx.currentTime);
    this.startTime = ctx.currentTime + 0.12;
    this.nextStep = 0;
    // look further ahead when the tab is hidden (browsers throttle timers to ~1 s there)
    const tick = () => this.scheduleUntil(ctx.currentTime + (document.hidden ? 1.6 : 0.25));
    tick();
    this.timer = window.setInterval(tick, 30);
  }

  /** Stop scheduling and fade out what is already sounding. */
  stop() {
    if (!this.running) return;
    this.running = false;
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setValueAtTime(this.out.gain.value, t);
    this.out.gain.linearRampToValueAtTime(0, t + 0.25);
  }

  /** For OfflineAudioContext tests: begin at t=0. */
  prepareOffline() {
    this.startTime = 0.05;
    this.nextStep = 0;
  }

  /** Queue every sixteenth-note step whose start time is before `until` (audio clock). */
  scheduleUntil(until: number) {
    while (this.startTime + this.nextStep * this.sp16 < until) {
      this.scheduleStep(this.nextStep, this.startTime + this.nextStep * this.sp16);
      this.nextStep++;
    }
  }

  // ---------------------------------------------------------------------------
  // Arrangement

  private sectionAt(bar: number): { s: Section; barIn: number; cycle: number; idx: number } {
    if (bar < INTRO.bars) return { s: INTRO, barIn: bar, cycle: 0, idx: -1 };
    const b = bar - INTRO.bars;
    const cycle = Math.floor(b / CYCLE_BARS);
    let pos = b % CYCLE_BARS;
    for (let idx = 0; idx < CYCLE.length; idx++) {
      const s = CYCLE[idx];
      if (pos < s.bars) return { s, barIn: pos, cycle, idx };
      pos -= s.bars;
    }
    return { s: CYCLE[0], barIn: 0, cycle, idx: 0 };
  }

  private scheduleStep(step: number, t: number) {
    const bar = Math.floor(step / 16);
    const s16 = step % 16; // sixteenth within bar
    const beat = Math.floor(s16 / 4);
    const onBeat = s16 % 4 === 0;
    const { s, barIn, cycle, idx } = this.sectionAt(bar);
    // the build that follows a breakdown has no kick at all; the first build keeps it for 4 bars
    const drumBuild = idx === 0;
    const prog = PROGRESSIONS[cycle % PROGRESSIONS.length];
    const chord = prog[Math.floor(bar / 2) % prog.length];
    const chordStart = bar % 2 === 0 && s16 === 0;
    const sec = s.name;

    // ---- Drums -------------------------------------------------------------
    let kickOn = false;
    if (sec === 'intro') kickOn = onBeat;
    else if (sec === 'drop' || sec === 'groove') kickOn = onBeat;
    else if (sec === 'build' && drumBuild) kickOn = barIn < 4 ? onBeat : barIn < 6 ? s16 === 0 : false;
    if (kickOn) this.kick(t, 1);

    const clapOn =
      ((sec === 'drop' || sec === 'groove') && (beat === 1 || beat === 3) && onBeat) ||
      (sec === 'intro' && barIn >= 12 && (beat === 1 || beat === 3) && onBeat);
    if (clapOn) this.clap(t, 0.7);

    // closed hats
    const hatsOn =
      (sec === 'intro' && barIn >= 4) ||
      sec === 'drop' ||
      sec === 'groove' ||
      (sec === 'build' && (drumBuild ? barIn < 6 : barIn >= 2)) ||
      (sec === 'breakdown' && barIn >= 4 && s16 % 4 === 2);
    if (hatsOn) {
      if (sec === 'drop') this.hat(t, s16 % 4 === 2 ? 0.32 : 0.14, 0.035);
      else if (s16 % 2 === 0) this.hat(t, s16 % 4 === 2 ? 0.26 : 0.1, 0.03);
    }
    // open hat on the off-beat
    if ((sec === 'drop' || sec === 'groove' || (sec === 'intro' && barIn >= 8)) && s16 % 4 === 2) {
      this.hat(t, sec === 'drop' ? 0.22 : 0.15, 0.22);
    }

    // snare roll through the second half of a build
    if (sec === 'build' && barIn >= 4) {
      const rate = barIn < 6 ? 4 : barIn < 7 ? 2 : 1;
      if (s16 % rate === 0) {
        const prog01 = ((barIn - 4) * 16 + s16) / 64;
        this.snare(t, 0.12 + prog01 * 0.45);
      }
    }

    // ---- Bass ---------------------------------------------------------------
    const bassOn =
      (sec === 'intro' && barIn >= 8) || sec === 'drop' || sec === 'groove' || (sec === 'build' && drumBuild && barIn < 4);
    if (bassOn && s16 % 4 !== 0) {
      // rolling bass on the three sixteenths between kicks
      const accent = s16 % 4 === 2 ? 1 : 0.75;
      this.bass(t, chord[0], accent * (sec === 'drop' ? 1 : 0.85), sec === 'drop' ? 1100 : 750);
    }

    // ---- Arp ---------------------------------------------------------------
    let arpCut = 0;
    if (sec === 'intro') arpCut = 500 + (barIn / 16) * 1300;
    else if (sec === 'build') arpCut = 900 + Math.pow(barIn / 8 + s16 / 128, 2) * 6500;
    else if (sec === 'drop') arpCut = 4200;
    else if (sec === 'breakdown') arpCut = 1300;
    else if (sec === 'groove') arpCut = 2600;
    if (arpCut > 0 && (sec !== 'breakdown' || s16 % 2 === 0)) {
      const notes = chord[1];
      const idx = ARP_PATTERN[s16];
      const n = idx < 3 ? notes[idx] + 12 : notes[idx - 3] + 24;
      this.arp(t, n, arpCut, sec === 'breakdown' ? 0.09 : 0.11);
    }

    // ---- Pads ---------------------------------------------------------------
    if (chordStart && (sec === 'breakdown' || sec === 'build' || sec === 'drop' || (sec === 'intro' && barIn >= 8))) {
      const lvl = sec === 'breakdown' ? 0.2 : sec === 'drop' ? 0.1 : 0.13;
      this.pad(t, chord[1], this.sp16 * 32, sec === 'breakdown' ? 1800 : 1100, lvl);
    }

    // ---- Lead stabs (drop) --------------------------------------------------
    if (sec === 'drop' && (s16 === 0 || s16 === 6 || s16 === 10) && barIn % 2 === 0) {
      this.stab(t, chord[1], s16 === 0 ? 0.16 : 0.1);
    }
    // breakdown bell melody
    if (sec === 'breakdown' && (s16 === 0 || s16 === 6 || s16 === 12)) {
      const m = chord[1][(barIn + s16 / 6) % 3 | 0] + 24;
      this.bell(t, m, 0.09);
    }

    // ---- FX -----------------------------------------------------------------
    if (sec === 'build' && barIn === 0 && s16 === 0) this.riser(t, this.sp16 * 16 * 8);
    if (sec === 'drop' && barIn === 0 && s16 === 0) this.impact(t);
    if (sec === 'breakdown' && barIn === 0 && s16 === 0) this.downlifter(t);
  }

  // ---------------------------------------------------------------------------
  // Instruments

  private env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  private noiseSrc(t: number, dur: number) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const offset = ((t * 7.31) % 1.5) + 0.01;
    src.start(t, offset, dur + 0.05);
    return src;
  }

  private duck(t: number) {
    const g = this.synths.gain;
    g.setValueAtTime(1, t);
    g.linearRampToValueAtTime(0.28, t + 0.012);
    g.linearRampToValueAtTime(1, t + this.sp16 * 3.2);
  }

  private kick(t: number, v: number) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(170, t);
    o.frequency.exponentialRampToValueAtTime(52, t + 0.07);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.35);
    this.env(g, t, v * 1.1, 0.002, 0.42);
    const sh = ctx.createWaveShaper();
    sh.curve = this.softClip;
    o.connect(sh).connect(g).connect(this.drums);
    o.start(t);
    o.stop(t + 0.5);
    // beater click
    const n = this.noiseSrc(t, 0.02);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2500;
    const cg = ctx.createGain();
    this.env(cg, t, 0.18 * v, 0.001, 0.012);
    n.connect(hp).connect(cg).connect(this.drums);
    this.duck(t);
  }

  private _softClip: Float32Array<ArrayBuffer> | null = null;
  private get softClip(): Float32Array<ArrayBuffer> {
    if (!this._softClip) {
      const c = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) {
        const x = (i / 1023) * 2 - 1;
        c[i] = Math.tanh(x * 1.8) / Math.tanh(1.8);
      }
      this._softClip = c;
    }
    return this._softClip;
  }

  private clap(t: number, v: number) {
    const ctx = this.ctx;
    const n = this.noiseSrc(t, 0.3);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1300;
    bp.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    for (let i = 0; i < 3; i++) {
      g.gain.setValueAtTime(v, t + i * 0.011);
      g.gain.exponentialRampToValueAtTime(v * 0.25, t + i * 0.011 + 0.009);
    }
    g.gain.setValueAtTime(v * 0.8, t + 0.033);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    n.connect(bp).connect(g);
    g.connect(this.drums);
    const send = ctx.createGain();
    send.gain.value = 0.35;
    g.connect(send).connect(this.reverbIn);
  }

  private hat(t: number, v: number, decay: number) {
    const ctx = this.ctx;
    const n = this.noiseSrc(t, decay + 0.02);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7500;
    const pk = ctx.createBiquadFilter();
    pk.type = 'peaking';
    pk.frequency.value = 10500;
    pk.gain.value = 6;
    const g = ctx.createGain();
    this.env(g, t, v, 0.001, decay);
    n.connect(hp).connect(pk).connect(g).connect(this.drums);
  }

  private snare(t: number, v: number) {
    const ctx = this.ctx;
    const n = this.noiseSrc(t, 0.16);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1900;
    bp.Q.value = 0.7;
    const g = ctx.createGain();
    this.env(g, t, v, 0.001, 0.13);
    n.connect(bp).connect(g).connect(this.drums);
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(220, t);
    o.frequency.exponentialRampToValueAtTime(160, t + 0.06);
    const og = ctx.createGain();
    this.env(og, t, v * 0.6, 0.001, 0.08);
    o.connect(og).connect(this.drums);
    o.start(t);
    o.stop(t + 0.12);
    const send = ctx.createGain();
    send.gain.value = 0.25;
    g.connect(send).connect(this.reverbIn);
  }

  private bass(t: number, root: number, v: number, cutoff: number) {
    const ctx = this.ctx;
    const dur = this.sp16 * 0.9;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = mtof(root);
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = mtof(root - 12);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 7;
    f.frequency.setValueAtTime(cutoff * 0.25, t);
    f.frequency.exponentialRampToValueAtTime(cutoff, t + 0.012);
    f.frequency.exponentialRampToValueAtTime(cutoff * 0.22, t + dur);
    const g = ctx.createGain();
    this.env(g, t, 0.34 * v, 0.004, dur);
    const sg = ctx.createGain();
    this.env(sg, t, 0.42 * v, 0.004, dur);
    o.connect(f).connect(g).connect(this.synths);
    sub.connect(sg).connect(this.synths);
    o.start(t);
    sub.start(t);
    o.stop(t + dur + 0.05);
    sub.stop(t + dur + 0.05);
  }

  private arp(t: number, midi: number, cutoff: number, v: number) {
    const ctx = this.ctx;
    const dur = this.sp16 * 1.6;
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o2.type = 'square';
    o1.frequency.value = mtof(midi);
    o2.frequency.value = mtof(midi);
    o2.detune.value = 7;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 5;
    f.frequency.setValueAtTime(cutoff * 1.6, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(200, cutoff * 0.4), t + dur);
    const g = ctx.createGain();
    this.env(g, t, v, 0.004, dur);
    const mix = ctx.createGain();
    mix.gain.value = 0.5;
    o1.connect(mix);
    o2.connect(mix);
    mix.connect(f).connect(g);
    g.connect(this.synths);
    const ds = ctx.createGain();
    ds.gain.value = 0.32;
    g.connect(ds).connect(this.delayIn);
    o1.start(t);
    o2.start(t);
    o1.stop(t + dur + 0.05);
    o2.stop(t + dur + 0.05);
  }

  private pad(t: number, notes: number[], dur: number, cutoff: number, v: number) {
    const ctx = this.ctx;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    f.Q.value = 0.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + 0.7);
    g.gain.setValueAtTime(v, t + dur - 0.4);
    g.gain.linearRampToValueAtTime(0.0001, t + dur + 1.2);
    f.connect(g);
    g.connect(this.pads);
    const send = ctx.createGain();
    send.gain.value = 0.7;
    g.connect(send).connect(this.reverbIn);
    for (const n of notes) {
      for (const det of [-9, 9]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = mtof(n);
        o.detune.value = det;
        const og = ctx.createGain();
        og.gain.value = 0.16;
        o.connect(og).connect(f);
        o.start(t);
        o.stop(t + dur + 1.3);
      }
    }
  }

  private stab(t: number, notes: number[], v: number) {
    const ctx = this.ctx;
    const dur = 0.28;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 2;
    f.frequency.setValueAtTime(5200, t);
    f.frequency.exponentialRampToValueAtTime(900, t + dur);
    const g = ctx.createGain();
    this.env(g, t, v, 0.004, dur);
    f.connect(g).connect(this.synths);
    const ds = ctx.createGain();
    ds.gain.value = 0.25;
    g.connect(ds).connect(this.delayIn);
    const rs = ctx.createGain();
    rs.gain.value = 0.3;
    g.connect(rs).connect(this.reverbIn);
    for (const n of notes) {
      for (const det of [-14, 0, 14]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = mtof(n + 12);
        o.detune.value = det;
        const og = ctx.createGain();
        og.gain.value = 0.12;
        o.connect(og).connect(f);
        o.start(t);
        o.stop(t + dur + 0.05);
      }
    }
  }

  private bell(t: number, midi: number, v: number) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = mtof(midi);
    const m = ctx.createOscillator();
    m.type = 'sine';
    m.frequency.value = mtof(midi) * 3.5;
    const mg = ctx.createGain();
    mg.gain.setValueAtTime(mtof(midi) * 1.2, t);
    mg.gain.exponentialRampToValueAtTime(1, t + 1.2);
    m.connect(mg).connect(o.frequency);
    const g = ctx.createGain();
    this.env(g, t, v, 0.003, 1.6);
    o.connect(g).connect(this.pads);
    const send = ctx.createGain();
    send.gain.value = 0.6;
    g.connect(send).connect(this.reverbIn);
    const ds = ctx.createGain();
    ds.gain.value = 0.4;
    g.connect(ds).connect(this.delayIn);
    o.start(t);
    m.start(t);
    o.stop(t + 1.8);
    m.stop(t + 1.8);
  }

  private riser(t: number, dur: number) {
    const ctx = this.ctx;
    const n = this.ctx.createBufferSource();
    n.buffer = this.noise;
    n.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.6;
    bp.frequency.setValueAtTime(350, t);
    bp.frequency.exponentialRampToValueAtTime(9000, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + dur);
    g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.05);
    n.connect(bp).connect(g).connect(this.fx);
    const send = ctx.createGain();
    send.gain.value = 0.4;
    g.connect(send).connect(this.reverbIn);
    n.start(t);
    n.stop(t + dur + 0.1);
  }

  private impact(t: number) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(28, t + 1.4);
    const g = ctx.createGain();
    this.env(g, t, 0.55, 0.003, 1.5);
    o.connect(g).connect(this.fx);
    o.start(t);
    o.stop(t + 1.6);
    const n = this.noiseSrc(t, 2.6);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3500;
    const ng = ctx.createGain();
    this.env(ng, t, 0.2, 0.002, 2.5);
    n.connect(hp).connect(ng).connect(this.fx);
    const send = ctx.createGain();
    send.gain.value = 0.5;
    ng.connect(send).connect(this.reverbIn);
  }

  private downlifter(t: number) {
    const ctx = this.ctx;
    const n = this.noiseSrc(t, 3);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(7000, t);
    bp.frequency.exponentialRampToValueAtTime(250, t + 3);
    const g = ctx.createGain();
    this.env(g, t, 0.16, 0.01, 3);
    n.connect(bp).connect(g).connect(this.fx);
    const send = ctx.createGain();
    send.gain.value = 0.5;
    g.connect(send).connect(this.reverbIn);
  }

  private makeImpulse(seconds: number, decay: number) {
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buf = this.ctx.createBuffer(2, len, rate);
    let seed = 42;
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        seed = (seed * 16807) % 2147483647;
        const r = (seed / 2147483647) * 2 - 1;
        d[i] = r * Math.pow(1 - i / len, decay);
      }
    }
    return buf;
  }
}
