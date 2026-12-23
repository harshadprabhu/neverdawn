// singers walk round the piano, whichever way they go
import { around } from '../src/engine/around';
import { BANDS } from '../src/config/bands';
const check = (name: string, ok: boolean, info = '') => { console.log(`around: ${name} ${ok ? 'PASS' : 'FAIL'} ${info}`); if (!ok) process.exitCode = 1; };
for (const [act, band] of Object.entries(BANDS)) {
  if (!band.piano) continue;
  const [sx, sz] = band.piano.at, seat = { x: sx, z: sz }, f = band.piano.facing, c = Math.cos(f), s = Math.sin(f);
  let through = 0, lost = 0, walks = 0, longest = 0;
  const goals = [{ x: 0, z: -11.6 }, { x: 4, z: -12 }, { x: -4, z: -12 }, { x: 0, z: -14.5 }, { x: -8.5, z: -12 }, { x: 8.5, z: -12 }];
  for (const other of goals) for (const [from, to] of [[seat, other], [other, seat]]) {
    const p = { ...from };
    let way = 0;
    walks++;
    for (let i = 0; i < 4000 && Math.hypot(to.x - p.x, to.z - p.z) > 0.12; i++) {
      const n = around(p, to, seat, f), d = Math.hypot(n.x - p.x, n.z - p.z), step = Math.min(d, 0.03);
      if (d > 1e-6) { p.x += ((n.x - p.x) / d) * step; p.z += ((n.z - p.z) / d) * step; way += step; }
      const x = (p.x - sx) * c - (p.z - sz) * s, z = (p.x - sx) * s + (p.z - sz) * c;
      if (Math.abs(x) < 0.95 && z > 0.2 && z < 2.8) through++;
    }
    if (Math.hypot(to.x - p.x, to.z - p.z) > 0.12) lost++;
    longest = Math.max(longest, way - Math.hypot(to.x - from.x, to.z - from.z));
  }
  check(`${act}: everyone arrives, nobody goes through`, !through && !lost, `${walks} walks, ${through} steps inside, ${lost} stuck, at most ${longest.toFixed(1)} m longer`);
}
