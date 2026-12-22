// No camera move may pass through people: every cinematic shot at head height keeps clear of the crowd.
import * as THREE from 'three';
import { SHOTS } from '../src/engine/CameraRig.ts';
import { layoutField } from '../src/engine/RealCrowd.ts';
import { layoutCrowd } from '../src/engine/Crowd.ts';

const REACH = 2.35; // the top of a tall dancer's head and shoulders, with room for the handheld sway
const CLEAR = 0.85;
const fields = { real: layoutField(11), simple: layoutCrowd(4000).positions };
const pos = new THREE.Vector3();
let bad = 0;
for (const [name, people] of Object.entries(fields)) {
  SHOTS.forEach((sh, i) => {
    let closest = Infinity;
    for (let t = 0; t <= 1; t += 0.01) {
      sh.pos(t, pos);
      if (pos.y > REACH) continue;
      for (const p of people) closest = Math.min(closest, Math.hypot(p.x - pos.x, p.z - pos.z));
    }
    if (closest < CLEAR) { bad++; console.log(`shot ${i} comes within ${closest.toFixed(2)} m of someone (${name} crowd)`); }
  });
}
console.log(`camera shots clear of the crowd: ${SHOTS.length} shots`, bad ? 'FAIL' : 'PASS');
if (bad) process.exit(1);
