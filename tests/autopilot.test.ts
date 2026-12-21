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
