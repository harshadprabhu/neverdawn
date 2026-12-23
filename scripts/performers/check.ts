/**
 * Checks a delivered performer package (docs/performers/README.md) and says what to put right.
 *   npm run performer:check -- FOLDER        (a folder with performer.json and its three .glb files)
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { LIMITS, PROFILES, type PerformerManifest } from '../../src/performer/contract';
import { checkHead, checkManifest, waitingFor, type Finding, type HeadFile } from '../../src/performer/check';
import { readHead } from './read-head';

export async function checkPackage(dir: string, today = new Date().toISOString().slice(0, 10)) {
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'performer.json'), 'utf8')) as PerformerManifest;
  const found: (Finding & { where: string })[] = checkManifest(manifest, today).map((f) => ({ ...f, where: 'performer.json' }));
  let full: HeadFile | undefined;
  for (const p of PROFILES) {
    const file = path.join(dir, manifest.files?.[p] ?? '-');
    if (!fs.existsSync(file)) { found.push({ level: 'error', code: 'file-missing', text: `${manifest.files?.[p] ?? p} isn't there`, where: p }); continue; }
    try {
      const h = await readHead(file);
      if (p === 'full') full = h;
      found.push(...checkHead(h, p, p === 'full' ? undefined : full).map((f) => ({ ...f, where: p })));
    } catch (e) {
      found.push({ level: 'error', code: 'unreadable', text: `could not be opened: ${(e as Error).message}`, where: p });
    }
  }
  return { manifest, found, waiting: waitingFor(manifest) };
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const dir = process.argv[2];
  if (!dir) { console.error('usage: npm run performer:check -- FOLDER'); process.exit(2); }
  const { manifest, found, waiting } = await checkPackage(dir);
  console.log(`${manifest.artist ?? '?'} (${manifest.id ?? '?'})`);
  for (const p of ['performer.json', ...PROFILES]) {
    const list = found.filter((f) => f.where === p);
    console.log(`\n${p}${p in LIMITS ? ` (up to ${LIMITS[p as keyof typeof LIMITS].skin} skin triangles)` : ''}: ${list.length ? '' : 'fine'}`);
    for (const f of list) console.log(`  ${f.level === 'error' ? 'FIX  ' : 'look '} ${f.text}  [${f.code}]`);
  }
  const errors = found.filter((f) => f.level === 'error').length;
  console.log(errors ? `\n${errors} to fix.` : waiting.length ? `\nTechnically right. Still waiting for ${waiting.join(' and ')}.` : '\nReady to go live.');
  process.exit(errors ? 1 : 0);
}
