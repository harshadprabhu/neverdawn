/**
 * Crowd shout-outs, synthesised in the browser (no recordings, nothing to license):
 * a roar of many voices made from filtered noise and gliding "woo" voices, spread across
 * the stereo field, plus rhythmic claps and a countdown.
 */
export type ShoutKind = 'cheer' | 'scream' | 'clap' | 'countdown';

let noiseBuf: AudioBuffer | null = null;
function noise(ctx: AudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
  const len = ctx.sampleRate * 2;
  const b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    // pink-ish noise (Paul Kellet's filter)
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + w * 0.029591;
      b1 = 0.985 * b1 + w * 0.032534;
      b2 = 0.95 * b2 + w * 0.048056;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.35;
    }
  }
  return (noiseBuf = b);
}

function roar(ctx: AudioContext, out: AudioNode, t0: number, dur: number, level: number, bright: number) {
  // wash of the crowd: noise through two voice-band filters with a slow swell
  for (const [f, q] of [[700, 0.7], [1900 * bright, 1.1]] as [number, number][]) {
    const src = ctx.createBufferSource();
    src.buffer = noise(ctx);
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = f;
    bp.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(level, t0 + 0.25);
    g.gain.setTargetAtTime(level * 0.7, t0 + 0.6, 0.6);
    g.gain.setTargetAtTime(0, t0 + dur - 0.9, 0.45);
    src.connect(bp).connect(g).connect(out);
    src.start(t0, Math.random());
    src.stop(t0 + dur + 0.5);
  }
  // individual voices: "woo"s that glide up, each placed somewhere in the crowd
  const voices = 28;
  for (let i = 0; i < voices; i++) {
    const start = t0 + Math.random() * 0.5;
    const len = 0.8 + Math.random() * (dur * 0.6);
    const base = (Math.random() < 0.5 ? 190 : 330) * bright * (0.85 + Math.random() * 0.4);
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(base, start);
    o.frequency.exponentialRampToValueAtTime(base * (1.25 + Math.random() * 0.35), start + 0.35);
    o.frequency.exponentialRampToValueAtTime(base * 0.9, start + len);
    const vib = ctx.createOscillator();
    vib.frequency.value = 5 + Math.random() * 2;
    const vg = ctx.createGain();
    vg.gain.value = base * 0.02;
    vib.connect(vg).connect(o.frequency);
    // vowel formants for "oo" / "ah"
    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.value = Math.random() < 0.5 ? 420 : 800;
    f1.Q.value = 4;
    const f2 = ctx.createBiquadFilter();
    f2.type = 'lowpass';
    f2.frequency.value = 2400 * bright;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(level * 0.08, start + 0.08);
    g.gain.setTargetAtTime(0, start + len * 0.7, len * 0.15);
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.8 - 0.9;
    o.connect(f1).connect(f2).connect(g).connect(pan).connect(out);
    o.start(start);
    vib.start(start);
    o.stop(start + len + 0.6);
    vib.stop(start + len + 0.6);
  }
}

function claps(ctx: AudioContext, out: AudioNode, t0: number, count: number, beat: number) {
  for (let k = 0; k < count; k++) {
    // each clap is many hands slightly out of time
    for (let h = 0; h < 18; h++) {
      const t = t0 + k * beat + Math.random() * 0.035;
      const src = ctx.createBufferSource();
      src.buffer = noise(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1100 + Math.random() * 900;
      bp.Q.value = 1.4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.16, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      const pan = ctx.createStereoPanner();
      pan.pan.value = Math.random() * 1.6 - 0.8;
      src.connect(bp).connect(g).connect(pan).connect(out);
      src.start(t, Math.random() * 1.5);
      src.stop(t + 0.12);
    }
  }
}

/** Play a shout-out. Returns how long the moment lasts, in seconds. */
export function playShout(ctx: AudioContext, kind: ShoutKind, bpm: number, to: AudioNode = ctx.destination, volume = 0.9): number {
  void ctx.resume();
  const out = ctx.createGain();
  out.gain.value = volume;
  const comp = ctx.createDynamicsCompressor();
  out.connect(comp).connect(to);
  const t0 = ctx.currentTime + 0.03;
  const beat = 60 / Math.max(80, bpm || 126);
  switch (kind) {
    case 'cheer':
      roar(ctx, out, t0, 4.5, 0.55, 1);
      return 4.5;
    case 'scream':
      roar(ctx, out, t0, 4, 0.7, 1.45);
      return 4;
    case 'clap':
      claps(ctx, out, t0, 8, beat);
      roar(ctx, out, t0 + 8 * beat, 3, 0.45, 1.1);
      return 8 * beat + 3;
    case 'countdown':
      // the crowd counts down on three beats, then erupts
      for (let k = 0; k < 3; k++) roar(ctx, out, t0 + k * beat * 2, 0.55, 0.32, 1.1);
      roar(ctx, out, t0 + 6 * beat, 4.5, 0.75, 1.3);
      return 6 * beat + 4.5;
  }
}
