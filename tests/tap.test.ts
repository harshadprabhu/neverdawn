import { AutoPilot } from '../src/audio/AutoPilot';
const ap = new AutoPilot();
ap.setTrack(124);
ap.setPlayback(true, 10);
// the song is really at 130 BPM with beat one at 10.2 s: tap four times on its beats
let t = 0, bpm: number | null = null;
for (let k = 0; k < 4; k++) {
  const at = 10.2 + k * (60 / 130);
  while (10 + t < at) { ap.update(1 / 120); t += 1 / 120; }
  bpm = ap.tap(100 + at);
}
// one beat later the grid should say "beat" within a frame of the true beat
let hitAt = -1;
const next = 10.2 + 4 * (60 / 130);
while (10 + t < next + 0.1) { const f = ap.update(1 / 120); t += 1 / 120; if (f.beat && hitAt < 0 && 10 + t > next - 0.1) hitAt = 10 + t; }
const ok = bpm !== null && Math.abs(bpm - 130) < 1 && Math.abs(hitAt - next) < 0.02;
console.log(`tap sync: ${bpm} BPM, next beat at ${hitAt.toFixed(3)} s vs ${next.toFixed(3)} s ${ok ? 'PASS' : 'FAIL'}`);
if (!ok) process.exit(1);
