/**
 * Compresses the heads that may be shown into public/models/performers and lists them in src/performer/roster.json.
 *   npm run performer:pack
 * A package goes in only when every check passes, the licence holds, the artist's side has approved the likeness and
 * Neverdawn's owner has approved it to go live. Anything else is left out, and said so.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { LIMITS, PROFILES, type RosterEntry } from '../../src/performer/contract';
import { driftOf, lipsOf } from '../../src/performer/check';
import { checkPackage } from './check';
import { headJoint, io, measure, readHead } from './read-head';

export async function pack(src: string, out: string, rosterFile: string) {
  const roster: Record<string, RosterEntry> = {}, notes: string[] = [];
  const folders = fs.existsSync(src) ? fs.readdirSync(src).filter((d) => fs.existsSync(path.join(src, d, 'performer.json'))).sort() : [];
  for (const d of folders) {
    const dir = path.join(src, d), { manifest: m, found, waiting } = await checkPackage(dir);
    const errors = found.filter((f) => f.level === 'error');
    if (errors.length) { notes.push(`${d}: left out, ${errors.length} to fix (npm run performer:check -- ${dir})`); continue; }
    if (waiting.length) { notes.push(`${d}: left out, waiting for ${waiting.join(' and ')}`); continue; }
    if (roster[m.id]) throw new Error(`two packages for ${m.id}`);
    fs.mkdirSync(path.join(out, m.id), { recursive: true });
    const files = {} as RosterEntry['files'];
    let mouth: [number, number, number] = [0, 0, 0];
    for (const p of PROFILES) {
      const tool = await io(), doc = await tool.read(path.join(dir, m.files[p])), before = measure(doc, 0).meshes.find((x) => x.role === 'skin')!;
      if (p === 'full') { const at = headJoint(doc), lips = lipsOf(before)!; mouth = lips.map((x, i) => +(x - at[i]).toFixed(5)) as typeof mouth; }
      await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 16, quantizeNormal: 12, quantizeTexcoord: 14 }));
      files[p] = `${p}.glb`;
      const to = path.join(out, m.id, files[p]);
      await tool.write(to, doc);
      // compressing may not change the face
      const after = await readHead(to), [, worst] = driftOf(before, after.meshes.find((x) => x.role === 'skin')!);
      if (worst > 0.0001) throw new Error(`${d}: packing ${p} moved the face by ${(worst * 1000).toFixed(2)} mm`);
      if (after.bytes > LIMITS[p].bytes) throw new Error(`${d}: ${p} is ${(after.bytes / 1e6).toFixed(1)} MB packed, ${(LIMITS[p].bytes / 1e6).toFixed(0)} MB at most: smaller pictures, please`);
      notes.push(`${d}: ${p} ${(after.bytes / 1e6).toFixed(2)} MB`);
    }
    roster[m.id] = { artist: m.artist, files, until: m.rights.until, keep: m.keep ?? [], mouth };
  }
  fs.writeFileSync(rosterFile, JSON.stringify(roster, null, 1) + '\n');
  return { roster, notes };
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { roster, notes } = await pack('assets-src/performers', 'public/models/performers', 'src/performer/roster.json');
  for (const n of notes) console.log(n);
  console.log(`${Object.keys(roster).length} head(s) on the site`);
}
