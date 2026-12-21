// Packs each .glb in assets-src/models into a JSON file (base64) under public/models, because the
// page host serves .json but not .glb. The page decodes it back to the same bytes before parsing.
import fs from 'fs';
import path from 'path';
const src = 'assets-src/models', out = 'public/models';
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
for (const f of walk(src).filter((f) => f.endsWith('.glb'))) {
  const rel = path.relative(src, f).replace(/\.glb$/, '.json');
  const dest = path.join(out, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, JSON.stringify({ format: 'glb-base64', bytes: fs.statSync(f).size, glb: fs.readFileSync(f).toString('base64') }));
  console.log(dest, (fs.statSync(dest).size / 1e6).toFixed(2), 'MB');
}
