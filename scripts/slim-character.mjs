/**
 * Slim an ara3d character export for the web: weld the mesh (the export repeats every vertex per
 * triangle corner), drop the teeth and tongue (never seen with the mouth closed), and turn every
 * texture into WebP, at most 1024 px for skin and 512 px for the rest, then meshopt-compress it
 * (the page decodes it with three's MeshoptDecoder).
 *
 *   node scripts/slim-character.mjs in.glb out.glb
 *
 * Needs ImageMagick (`convert`) with WebP support.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, prune, dedup, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';

const [src, out] = process.argv.slice(2);
if (!src || !out) {
  console.error('usage: node scripts/slim-character.mjs in.glb out.glb');
  process.exit(1);
}
await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(src);
const root = doc.getRoot();

for (const mesh of root.listMeshes()) {
  for (const prim of mesh.listPrimitives()) {
    const name = prim.getMaterial()?.getName().toLowerCase() ?? '';
    if (name === 'teeth' || name === 'tongue') prim.dispose();
  }
}
// the motion file is for bodies of every size: only how the joints turn and how high the hips are, never how
// long the limbs are or where the parts of the face sit
if (!root.listMeshes().length) {
  for (const a of root.listAnimations()) {
    for (const c of a.listChannels()) {
      const n = c.getTargetNode()?.getName() ?? '', path = c.getTargetPath();
      if (/^(Face_|Jaw)/.test(n) || (path !== 'rotation' && !(n === 'Hips' && path === 'translation'))) c.dispose();
    }
  }
}
await doc.transform(weld(), dedup(), prune());

const dir = mkdtempSync(join(tmpdir(), 'slim-'));
const webp = doc.createExtension((await import('@gltf-transform/extensions')).EXTTextureWebP).setRequired(true);
void webp;
let i = 0;
for (const tex of root.listTextures()) {
  const img = tex.getImage();
  if (!img) continue;
  const name = (tex.getName() || tex.getURI() || '').toLowerCase();
  const isNormal = name.includes('normal') || name.endsWith('_n.png') || name.includes('_n.');
  const max = (name.startsWith('skin_') && !name.includes('roughness')) || /^(body|head|opacity)_/.test(name) ? 1024 : 512;
  // the people the cameras go close to keep the full face picture (CLOSEUP=1)
  const face = /^head_/.test(name), close = face && process.env.CLOSEUP === '1';
  const ext = tex.getMimeType() === 'image/png' ? 'png' : 'jpg';
  const a = join(dir, `${i}.${ext}`), b = join(dir, `${i}.webp`);
  i++;
  writeFileSync(a, img);
  execFileSync('convert', [a, '-resize', `${close ? 2048 : max}x${close ? 2048 : max}>`, '-quality', face ? '90' : isNormal ? '88' : '82', '-define', 'webp:alpha-quality=90', b]);
  tex.setImage(readFileSync(b)).setMimeType('image/webp');
}
rmSync(dir, { recursive: true, force: true });
// meshopt compression (EXT_meshopt_compression): quantised, packed geometry and animation, about half the size
await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(out, doc);
console.log(`${out}: ${(readFileSync(out).length / 1e6).toFixed(2)} MB`);
