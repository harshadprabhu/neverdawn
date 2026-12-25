// Packs each .glb in assets-src/models into a JSON file (base64) under public/models, because the
// page host serves .json but not .glb. The page decodes it back to the same bytes before parsing.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
const src = 'assets-src/models', out = 'public/models';
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
// a fingerprint of each model's bytes: the page asks for models/x.json?h=<fingerprint>, so a browser
// keeps a model until it really changes (see characters.ts)
const manifest = {};
for (const f of walk(src).filter((f) => f.endsWith('.glb'))) {
  const rel = path.relative(src, f).replace(/\.glb$/, '.json');
  const dest = path.join(out, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, JSON.stringify({ format: 'glb-base64', bytes: fs.statSync(f).size, glb: fs.readFileSync(f).toString('base64') }));
  manifest[rel.split(path.sep).join('/')] = crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex').slice(0, 12);
  console.log(dest, (fs.statSync(dest).size / 1e6).toFixed(2), 'MB');
}
// everyone's own way of moving (scripts/people/motions.py): a file each, so an act only fetches what its people do
fs.rmSync(path.join(out, 'motions.json'), { force: true });
// and the long ones they go through instead of loops (scripts/people/library.py)
for (const kind of ['motions', 'takes']) {
  fs.mkdirSync(path.join(out, kind), { recursive: true });
  const files = fs.readdirSync(path.join(src, kind)).filter((f) => f.endsWith('.json')).sort();
  // (only what is gone is deleted: a running dev server loses sight of a folder that is emptied and filled again)
  for (const f of fs.readdirSync(path.join(out, kind))) if (!files.includes(f)) fs.rmSync(path.join(out, kind, f));
  for (const f of files) {
    const bytes = fs.readFileSync(path.join(src, kind, f));
    fs.writeFileSync(path.join(out, kind, f), bytes);
    manifest[`${kind}/${f}`] = crypto.createHash('sha1').update(bytes).digest('hex').slice(0, 12);
  }
}
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 1));
