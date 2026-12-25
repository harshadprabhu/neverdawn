/**
 * Make a person built by human/human.py small enough for the web: small parts of the clothes and the body simplified,
 * pictures as WebP, everything meshopt-packed.
 *
 *   node scripts/people/slim-human.mjs in.glb out.glb [lead|lite]
 *
 * A lead keeps a sharp face; everyone else, seen from further away, is about half as heavy. `lite`: for phones,
 * a third of that again. Needs ImageMagick with WebP.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { weld, prune, dedup, meshopt, simplifyPrimitive, compactPrimitive } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';

const [src, out, kind] = process.argv.slice(2), lead = kind === 'lead', lite = kind === 'lite';
if (!src || !out) { console.error('usage: node scripts/people/slim-human.mjs in.glb out.glb [lead|lite]'); process.exit(1); }
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(src), root = doc.getRoot();
await doc.transform(weld());
/** hair and beards are flat strips, two points wide. A light copy has under half of them, each wider and with every other bend */
function thinHair(prim) {
  const idx = prim.getIndices().getArray(), uv = prim.getAttribute('TEXCOORD_0'), at = prim.getAttribute('POSITION'), n = uv.getCount();
  const up = Int32Array.from({ length: n }, (_, k) => k), root = (x) => { while (up[x] !== x) x = up[x] = up[up[x]]; return x; };
  for (let k = 0; k < idx.length; k += 3) { up[root(idx[k])] = root(idx[k + 1]); up[root(idx[k + 1])] = root(idx[k + 2]); }
  const pieces = new Map(), rest = [], out = [];
  for (let k = 0; k < n; k++) { const r = root(k); (pieces.get(r) ?? pieces.set(r, []).get(r)).push(k); }
  const strips = new Map([...pieces].filter(([, v]) => v.length % 2 === 0 && new Set(v.map((k) => uv.getElement(k, [])[0].toFixed(4))).size === 2 && new Set(v.map((k) => uv.getElement(k, [])[1].toFixed(4))).size === v.length / 2));
  for (let k = 0; k < idx.length; k += 3) if (!strips.has(root(idx[k]))) rest.push(idx[k], idx[k + 1], idx[k + 2]);
  let c = 0;
  for (const v of strips.values()) {
    if ((c++ * 0.6180339887) % 1 > 0.45) continue;
    const rows = new Map();
    for (const k of v) { const [u, w] = uv.getElement(k, []), key = w.toFixed(4); (rows.get(key) ?? rows.set(key, []).get(key)).push([u, k]); }
    let line = [...rows].sort((a, b) => a[0] - b[0]).map(([, two]) => two.sort((a, b) => a[0] - b[0]).map((x) => x[1]));
    if (line.length > 4) line = line.filter((_, i) => i % 2 === 0 || i === line.length - 1);
    for (const [a, b] of line) {
      const A = at.getElement(a, []), B = at.getElement(b, []);
      at.setElement(a, A.map((x, i) => (x + B[i]) / 2 + (x - B[i]) * 0.85));
      at.setElement(b, B.map((x, i) => (x + A[i]) / 2 + (x - A[i]) * 0.85));
    }
    for (let i = 1; i < line.length; i++) out.push(line[i - 1][0], line[i - 1][1], line[i][0], line[i - 1][1], line[i][1], line[i][0]);
  }
  prim.getIndices().setArray(new Uint32Array([...rest, ...out]));
  compactPrimitive(prim);
}
/** hats are thin and seen up close: what sits on the head is kept as it is, the rest of the clothes give way */
function thinClothes(prim, ratio, error) {
  const head = root.listSkins()[0].listJoints().findIndex((j) => j.getName() === 'Head'), idx = prim.getIndices().getArray(), at = prim.getAttribute('POSITION'), J = prim.getAttribute('JOINTS_0'), W = prim.getAttribute('WEIGHTS_0'), n = at.getCount();
  const on = Uint8Array.from({ length: n }, (_, k) => { const w = W.getElement(k, []); return J.getElement(k, []).reduce((t, j, i) => t + (j === head ? w[i] : 0), 0) > 0.5 ? 1 : 0; });
  const hat = [], rest = [];
  for (let k = 0; k < idx.length; k += 3) (on[idx[k]] && on[idx[k + 1]] && on[idx[k + 2]] ? hat : rest).push(idx[k], idx[k + 1], idx[k + 2]);
  const P = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) P.set(at.getElement(k, []), k * 3);
  const [less] = MeshoptSimplifier.simplify(new Uint32Array(rest), P, 3, Math.floor((rest.length * ratio) / 3) * 3, error, ['LockBorder']);
  prim.getIndices().setArray(new Uint32Array([...hat, ...less]));
  compactPrimitive(prim);
}
/** how much of each part's triangles stays */
const KEEP = lite ? { Skin: 0.22, Eyes: 0.14, Face: 0.42, Clothes: 0.36 } : lead ? { Skin: 0.6, Eyes: 0.5 } : { Skin: 0.4, Eyes: 0.3, Face: 0.72, Clothes: 0.8 };
for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
  const name = prim.getMaterial()?.getName(), ratio = KEEP[name];
  if (name === 'Clothes' && ratio) thinClothes(prim, ratio, lite ? 0.006 : 0.002);
  else if (ratio) simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio, error: lite ? 0.006 : 0.002, lockBorder: true });
  if (lite && name?.startsWith('Hair')) thinHair(prim);
}
await doc.transform(dedup(), prune());
/** the longer side of each picture, and how carefully it is kept */
const PICTURE = lite
  ? { face_colour: [768, 82], face_normal: [512, 76], skin_colour: [384, 78], skin_normal: [256, 74], hair_colour: [384, 76], hairface_colour: [256, 74], clothes_colour: [768, 80], clothes_normal: [512, 74], eyes_colour: [256, 78] }
  : lead
  ? { face_colour: [2048, 88], face_normal: [2048, 82], skin_colour: [768, 82], skin_normal: [768, 80], hair_colour: [1024, 80], hairface_colour: [512, 80], clothes_colour: [1536, 84], clothes_normal: [1536, 80], eyes_colour: [768, 86] }
  : { face_colour: [1024, 84], face_normal: [1024, 78], skin_colour: [512, 80], skin_normal: [512, 78], hair_colour: [512, 78], hairface_colour: [512, 78], clothes_colour: [1024, 82], clothes_normal: [1024, 78], eyes_colour: [512, 82] };
const dir = mkdtempSync(join(tmpdir(), 'slim-'));
doc.createExtension(EXTTextureWebP).setRequired(true);
for (const [i, tex] of root.listTextures().entries()) {
  const [size, q] = PICTURE[tex.getName()] ?? [512, 80], a = join(dir, `${i}.png`), b = join(dir, `${i}.webp`);
  writeFileSync(a, tex.getImage());
  execFileSync('convert', [a, '-resize', `${size}x${size}>`, '-quality', String(q), '-define', 'webp:alpha-quality=85', '-define', 'webp:method=6', b]);
  tex.setImage(readFileSync(b)).setMimeType('image/webp');
}
rmSync(dir, { recursive: true, force: true });
await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high' }));
await io.write(out, doc);
const tris = root.listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + p.getIndices().getCount() / 3, 0);
console.log(`${out}: ${(readFileSync(out).length / 1e6).toFixed(2)} MB, ${Math.round(tris / 1000)}k triangles`);
