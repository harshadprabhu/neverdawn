// Run: node --experimental-strip-types tests/analyzer.test.ts
// Feeds the Analyzer a synthetic festival arrangement (same section plan as the generative set)
// through a fake AnalyserNode, and checks beat/BPM/section detection.
import { Analyzer } from '../src/audio/Analyzer.ts';

const BPM = 126, beat = 60 / BPM, bar = beat * 4;
const plan: [string, number][] = [['intro', 16], ['build1', 8], ['drop', 16], ['breakdown', 8], ['build2', 8], ['drop', 16], ['groove', 8]];
function sectionAt(t: number) {
  let b = t / bar;
  for (const [n, len] of plan) { if (b < len) return { n, barIn: Math.floor(b) }; b -= len; }
  return { n: 'end', barIn: 0 };
}
let now = 0;
const sr = 48000, fft = 2048;
const fake: any = {
  frequencyBinCount: fft / 2, fftSize: fft, context: { sampleRate: sr },
  getByteFrequencyData(a: Uint8Array) {
    const { n, barIn } = sectionAt(now);
    const kickOn = n === 'intro' || n === 'drop' || n === 'groove' || (n === 'build1' && barIn < 4);
    const ph = (now % beat);
    const kick = kickOn ? Math.exp(-ph / 0.09) : 0;
    const bass = (n === 'drop' || n === 'groove' || (n === 'intro' && barIn >= 8)) ? 0.45 : 0;
    const build = n.startsWith('build') ? Math.min(1, (barIn + (now % bar) / bar) / 8) : 0;
    const hats = (n === 'drop' || n === 'groove' || (n === 'intro' && barIn >= 4)) ? 0.35 * Math.exp(-((now % (beat / 2))) / 0.05) : 0;
    const pads = n === 'breakdown' ? 0.5 : 0.25;
    for (let i = 0; i < a.length; i++) {
      const f = i * sr / fft;
      let v = 0;
      if (f < 140) v = 230 * kick + 150 * bass + Math.random() * 5;
      else if (f < 500) v = 90 * bass + 60 * kick + 70 * pads;
      else if (f < 2500) v = 110 * pads + 40 * build;
      else if (f < 14000) v = 160 * hats + 170 * build * build + 30 * pads;
      a[i] = Math.max(0, Math.min(255, v));
    }
  },
  getFloatTimeDomainData(a: Float32Array) {
    const { n } = sectionAt(now);
    const lvl = n === 'breakdown' ? 0.08 : n.startsWith('build') ? 0.12 : 0.25;
    for (let i = 0; i < a.length; i++) a[i] = (Math.random() * 2 - 1) * lvl;
  },
};
const an = new Analyzer(fake);
const dt = 1 / 60;
let beats = 0, lastBar = -1, line: string[] = [];
const states: Record<string, Record<string, number>> = {};
let drops: number[] = [];
let prevDrop = 0;
for (now = 0; now < 80 * bar; now += dt) {
  const f = an.update(dt);
  if (f.beat) beats++;
  const sec = sectionAt(now).n;
  states[sec] ??= {};
  states[sec][f.state] = (states[sec][f.state] ?? 0) + 1;
  if (f.dropPulse > 0.95 && prevDrop <= 0.95) drops.push(+(now / bar).toFixed(1));
  prevDrop = f.dropPulse;
  const b = Math.floor(now / bar);
  if (b !== lastBar && b % 4 === 0) { lastBar = b; line.push(`bar ${b} ${sec}: ${f.state} bpm=${f.bpm} e=${f.energy.toFixed(2)} bu=${f.buildUp.toFixed(2)}`); }
}
console.log(line.join('\n'));
console.log('beats detected', beats, 'expected about', Math.round(80 * 4 * (60/80)));
console.log('drops fired at bars', drops.join(', '), ' (drops start at bars 24 and 56)');
for (const [s, m] of Object.entries(states)) {
  const tot = Object.values(m).reduce((a, b) => a + b, 0);
  console.log(s.padEnd(10), Object.entries(m).map(([k, v]) => `${k} ${Math.round(100 * v / tot)}%`).join('  '));
}
