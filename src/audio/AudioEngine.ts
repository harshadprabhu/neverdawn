/**
 * The one central audio engine. Every music source (the generative set, a visitor's own file,
 * and later Spotify or a licensed catalogue) feeds `input`, so analysis, presets and volume
 * work the same for all of them.
 *
 *   source ─▶ input ─┬─▶ analyser (tap: drives every visual)
 *                    └─▶ lowShelf ▶ mid ▶ presence ▶ highShelf ▶ compressor ▶ stereo width ─┬─▶ trim ▶ volume ▶ out
 *                                                                                           └─▶ ambience reverb ─┘
 *
 * The analyser taps the signal before the listening preset, so changing the preset changes
 * what you hear but not how the show reacts.
 */
import { Analyzer } from './Analyzer';
import { GenerativeSet } from './GenerativeSet';
import { presetById, type PresetId } from './presets';

export type SourceKind = 'generative' | 'file' | 'stream';

const dbToGain = (db: number) => Math.pow(10, db / 20);

class StereoWidth {
  readonly input: GainNode;
  readonly output: GainNode;
  private readonly sideGain: GainNode;
  constructor(ctx: AudioContext) {
    this.input = ctx.createGain();
    this.output = ctx.createGain();
    const split = ctx.createChannelSplitter(2);
    const merge = ctx.createChannelMerger(2);
    // mid = (L+R)/2, side = (L-R)/2 ; L' = mid + w*side ; R' = mid - w*side
    const lToMid = ctx.createGain(), rToMid = ctx.createGain();
    lToMid.gain.value = 0.5;
    rToMid.gain.value = 0.5;
    const lToSide = ctx.createGain(), rToSide = ctx.createGain();
    lToSide.gain.value = 0.5;
    rToSide.gain.value = -0.5;
    const mid = ctx.createGain(), side = ctx.createGain();
    this.sideGain = side;
    this.input.connect(split);
    split.connect(lToMid, 0);
    split.connect(rToMid, 1);
    split.connect(lToSide, 0);
    split.connect(rToSide, 1);
    lToMid.connect(mid);
    rToMid.connect(mid);
    lToSide.connect(side);
    rToSide.connect(side);
    const sideInv = ctx.createGain();
    sideInv.gain.value = -1;
    mid.connect(merge, 0, 0);
    mid.connect(merge, 0, 1);
    side.connect(merge, 0, 0);
    side.connect(sideInv).connect(merge, 0, 1);
    merge.connect(this.output);
  }
  set(width: number, t: number) {
    this.sideGain.gain.setTargetAtTime(width, t, 0.05);
  }
}

export class AudioEngine {
  readonly ctx: AudioContext;
  readonly input: GainNode;
  readonly analyser: AnalyserNode;
  readonly analyzer: Analyzer;
  private readonly low: BiquadFilterNode;
  private readonly mid: BiquadFilterNode;
  private readonly presence: BiquadFilterNode;
  private readonly high: BiquadFilterNode;
  private readonly comp: DynamicsCompressorNode;
  private readonly width: StereoWidth;
  private readonly ambienceSend: GainNode;
  private readonly trim: GainNode;
  private readonly volume: GainNode;
  private set: GenerativeSet | null = null;
  private fileNode: AudioBufferSourceNode | null = null;
  private fileBuffer: AudioBuffer | null = null;
  /** the last step before the loudspeaker */
  readonly speakers: GainNode;
  sourceKind: SourceKind = 'generative';
  trackTitle = '';
  trackArtist = '';
  presetId: PresetId = 'festival';
  private listeners = new Set<() => void>();

  constructor() {
    const AC: typeof AudioContext = window.AudioContext || (window as any).webkitAudioContext;
    this.ctx = new AC({ latencyHint: 'interactive' });
    const ctx = this.ctx;
    this.input = ctx.createGain();
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.55;
    this.input.connect(this.analyser);
    this.analyzer = new Analyzer(this.analyser);

    this.low = ctx.createBiquadFilter();
    this.low.type = 'lowshelf';
    this.mid = ctx.createBiquadFilter();
    this.mid.type = 'peaking';
    this.mid.Q.value = 0.8;
    this.presence = ctx.createBiquadFilter();
    this.presence.type = 'peaking';
    this.presence.Q.value = 0.9;
    this.high = ctx.createBiquadFilter();
    this.high.type = 'highshelf';
    this.comp = ctx.createDynamicsCompressor();
    this.comp.attack.value = 0.01;
    this.comp.release.value = 0.2;
    this.comp.knee.value = 8;
    this.width = new StereoWidth(ctx);
    this.trim = ctx.createGain();
    this.volume = ctx.createGain();
    this.volume.gain.value = 0.8;

    this.input.connect(this.low).connect(this.mid).connect(this.presence).connect(this.high).connect(this.comp);
    this.comp.connect(this.width.input);
    this.width.output.connect(this.trim);

    // ambience: a short generated room
    const conv = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 1.8);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    }
    conv.buffer = ir;
    this.ambienceSend = ctx.createGain();
    this.ambienceSend.gain.value = 0;
    this.width.output.connect(this.ambienceSend).connect(conv).connect(this.trim);

    this.speakers = ctx.createGain();
    this.trim.connect(this.volume).connect(this.speakers).connect(ctx.destination);
    this.applyPreset(this.presetId);
  }

  private tvOut: MediaStreamAudioDestinationNode | null = null;
  /** Send what this page itself plays (crowd shouts, your own track) to a TV instead of the speakers. */
  toTv(on: boolean): MediaStreamTrack | undefined {
    this.speakers.disconnect();
    if (on) this.speakers.connect((this.tvOut ??= this.ctx.createMediaStreamDestination()));
    else this.speakers.connect(this.ctx.destination);
    return this.tvOut?.stream.getAudioTracks()[0];
  }

  onChange(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit() {
    this.listeners.forEach((f) => f());
  }

  private sourceActive = false;
  get playing() {
    return this.ctx.state === 'running' && this.sourceActive;
  }

  async resume() {
    if (this.ctx.state !== 'running') await this.ctx.resume();
    this.emit();
  }
  async pause() {
    if (this.ctx.state === 'running') await this.ctx.suspend();
    this.emit();
  }

  setVolume(v: number) {
    this.volume.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03);
  }
  get volumeValue() {
    return this.volume.gain.value;
  }

  applyPreset(id: PresetId) {
    const p = presetById(id);
    const t = this.ctx.currentTime;
    const tc = 0.08;
    this.low.frequency.setTargetAtTime(p.lowShelfHz, t, tc);
    this.low.gain.setTargetAtTime(p.lowDb, t, tc);
    this.mid.frequency.setTargetAtTime(p.midHz, t, tc);
    this.mid.gain.setTargetAtTime(p.midDb, t, tc);
    this.presence.frequency.setTargetAtTime(p.presenceHz, t, tc);
    this.presence.gain.setTargetAtTime(p.presenceDb, t, tc);
    this.high.frequency.setTargetAtTime(p.highShelfHz, t, tc);
    this.high.gain.setTargetAtTime(p.highDb, t, tc);
    this.comp.threshold.setTargetAtTime(p.compThreshold, t, tc);
    this.comp.ratio.setTargetAtTime(p.compRatio, t, tc);
    this.width.set(p.width, t);
    this.ambienceSend.gain.setTargetAtTime(p.ambience, t, tc);
    this.trim.gain.setTargetAtTime(dbToGain(p.trimDb), t, tc);
    this.presetId = id;
    this.emit();
  }

  /** Play the original generative set (default source). */
  playGenerative() {
    this.stopFile();
    if (!this.set) {
      this.set = new GenerativeSet(this.ctx, { bpm: 126, title: 'Neon Horizon' });
      this.set.out.connect(this.input);
    }
    this.set.start();
    this.sourceActive = true;
    this.sourceKind = 'generative';
    this.trackTitle = this.set.info.title;
    this.trackArtist = 'Original live-generated set · 126 BPM';
    this.emit();
  }

  /** Play a visitor's own audio file through the same analysis and presets. */
  async playFile(file: File) {
    const data = await file.arrayBuffer();
    const buf = await this.ctx.decodeAudioData(data);
    this.set?.stop();
    this.stopFile();
    this.fileBuffer = buf;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(this.input);
    src.start();
    this.fileNode = src;
    this.sourceActive = true;
    this.sourceKind = 'file';
    this.trackTitle = file.name.replace(/\.[^.]+$/, '');
    this.trackArtist = 'Your file · played only on this device';
    await this.resume();
    this.emit();
  }

  private stopFile() {
    if (this.fileNode) {
      try {
        this.fileNode.stop();
      } catch {
        /* already stopped */
      }
      this.fileNode.disconnect();
      this.fileNode = null;
    }
  }

  stopAll() {
    this.set?.stop();
    this.stopFile();
    this.sourceActive = false;
    this.emit();
  }
}

let instance: AudioEngine | null = null;
/** Must be first called from a user gesture (browser autoplay rules). One engine per page. */
export function getAudioEngine() {
  if (!instance) instance = new AudioEngine();
  return instance;
}
export function peekAudioEngine() {
  return instance;
}
