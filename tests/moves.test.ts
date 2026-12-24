/** Nobody on a stage does what somebody else there does, and nobody does the same thing twice running. */
import fs from 'node:fs';
import * as THREE from 'three';
import { BANDS } from '../src/config/bands';
import { SPOTIFY_ARTISTS } from '../src/config/spotify';
import { deckMoves, motionNames, movesFor } from '../src/engine/moves';
import { motionClip, type Motion } from '../src/engine/motions';

let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  ${detail}`}`);
  if (!ok) failed++;
};
const have = new Set(fs.readdirSync('assets-src/models/motions').map((f) => f.replace('.json', '')));

const shared: string[] = [], few: string[] = [], missing = new Set<string>();
for (const [act, spec] of Object.entries(BANDS)) {
  const sets = movesFor(spec), by = new Map<string, string>();
  spec.members.forEach((m, i) => {
    const s = sets[i];
    // (the dancers' routine is the same for all of them, and drummers sit)
    for (const name of new Set([...s.stand, ...s.groove, ...s.loud, ...s.talk])) {
      const other = by.get(name);
      if (other) shared.push(`${act}: ${other} and ${m.id} both ${name}`);
      by.set(name, m.id);
    }
    if (m.role !== 'drums' && (s.stand.length < 2 || (m.role !== 'dancer' && (s.groove.length < 3 || s.loud.length < 2)))) few.push(m.id);
  });
  for (const n of motionNames(sets)) if (!have.has(n)) missing.add(n);
}
check('no two people in an act have a move in common', !shared.length, `${shared.length}: ${shared.slice(0, 6).join('; ')}`);
check('everyone on their feet has several of each kind', !few.length, few.join(' '));
const decks = SPOTIFY_ARTISTS.filter((a) => !BANDS[a.name]).map((a) => deckMoves(a.look.accent, a.look.way?.groove));
decks.flat().forEach((n) => { if (!have.has(n.replace('~', ''))) missing.add(n); });
check('every recording that is asked for exists', !missing.size, [...missing].join(' '));
check('no two DJs move alike', new Set(decks.map((d) => d.join())).size === decks.length);

// ---- a mirrored recording is the same pose, seen in a mirror
const rest = JSON.parse(fs.readFileSync('src/performers/skeleton.json', 'utf8')) as Record<string, [string, number, number, number, number]>;
const swap = (b: string) => (b.startsWith('Left') ? b.replace('Left', 'Right') : b.startsWith('Right') ? b.replace('Right', 'Left') : b);
const turned = (clip: THREE.AnimationClip, at: number) => {
  const q = (b: string): THREE.Quaternion => {
    const t = clip.tracks.find((x) => x.name === `${b}.quaternion`)!, local = new THREE.Quaternion().fromArray(t.values, at * 4), up = rest[b][0];
    return up ? q(up).multiply(local) : local;
  };
  return (b: string) => q(b).multiply(new THREE.Quaternion(...(rest[b].slice(1) as [number, number, number, number])).normalize().invert());
};
let worst = 0;
for (const name of ['s-shift', 't-argue', 'g-boxer']) {
  const m = JSON.parse(fs.readFileSync(`assets-src/models/motions/${name}.json`, 'utf8')) as Motion, a = turned(motionClip(m, 0.9), 12), b = turned(motionClip(m, 0.9, undefined, true), 12);
  for (const bone of m.bones) {
    const q = a(bone);
    worst = Math.max(worst, new THREE.Quaternion(q.x, -q.y, -q.z, q.w).normalize().angleTo(b(swap(bone)).normalize()));
  }
}
check('the mirrored version turns the other side’s joints by the same amount', worst < 0.01, `${worst.toFixed(3)} rad`);
process.exit(failed ? 1 : 0);
