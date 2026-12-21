import { AutoPilot } from '../src/audio/AutoPilot';
const ap = new AutoPilot();
ap.setTrack(128);
ap.setPlayback(true, 0);
let beats = 0, drops = 0, last = '';
for (let i = 0; i < 60 * 300; i++) { const f = ap.update(1 / 60); if (f.beat) beats++; if (f.state === 'drop' && last !== 'drop') drops++; last = f.state; }
const ok1 = Math.abs(beats - 128 * 5) <= 2;
ap.setPlayback(false);
let pausedBeats = 0; for (let i = 0; i < 120; i++) { const f = ap.update(1 / 60); if (f.beat) pausedBeats++; last = f.state; }
const ok2 = pausedBeats === 0 && last === 'calm';
ap.setPlayback(true, 100);
const f = ap.update(1 / 60);
const ok3 = Math.abs(f.beatCount - Math.floor(100 / (60 / 128))) <= 1;
console.log(`autopilot: ${beats} beats in 5 min at 128 BPM ${ok1 ? 'PASS' : 'FAIL'}; drop phrases ${drops}; pause holds still ${ok2 ? 'PASS' : 'FAIL'}; seek resync ${ok3 ? 'PASS' : 'FAIL'}`);
if (!ok1 || !ok2 || !ok3) process.exit(1);

// a resync from the player must not fire a beat mid-beat, and small drift is eased out, not jumped
{
  const ap2 = new AutoPilot();
  ap2.setTrack(128);
  ap2.setPlayback(true, 0);
  const beatLen = 60 / 128;
  let offBeat = 0, beatsSeen = 0;
  for (let i = 0; i < 60 * 60; i++) {
    // the player reports a position a little off (±120 ms) four times a second, plus one seek
    if (i % 15 === 0) ap2.setPlayback(true, i / 60 + (i === 1800 ? 30.2 : 0.12 * Math.sin(i)));
    const f = ap2.update(1 / 60);
    if (f.beat) { beatsSeen++; if (f.beatPhase > 0.2) offBeat++; }
  }
  const ok4 = offBeat === 0 && beatsSeen > 100;
  // SoundCloud's half-time tempo is folded back into dance range
  ap2.setTrack(64);
  const ok5 = ap2.features.bpm === 128;
  console.log(`autopilot: beats fired mid-beat after resync ${offBeat} of ${beatsSeen} ${ok4 ? 'PASS' : 'FAIL'}; half-time 64 -> ${ap2.features.bpm} ${ok5 ? 'PASS' : 'FAIL'}`);
  void beatLen;
  if (!ok4 || !ok5) process.exit(1);
}
