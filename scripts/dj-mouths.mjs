/**
 * Give the DJs their mouths back, so they can sing along. The models in assets-src/models/acts are ara3d
 * exports (recipes: docs/acts/act-*.json) simplified without the shapes of the face. Their points are a
 * part of the full export's points, so each one's movement is copied over exactly; the inside of the mouth
 * comes along too. Nothing else about them changes.
 *
 *   DATA=$(mktemp -d) node scripts/dj-mouths.mjs [name ...]     (exports with npx ara3d@0.30)
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, simplifyPrimitive, weldPrimitive } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const tmp = process.env.DATA;
if (!tmp) throw new Error('set DATA to an empty folder for the exports');
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
/** what the page moves (engine/Face.ts), and the export's shapes each is made of */
const SHAPES = { open: ['viseme_aa'], wide: ['viseme_I'], round: ['viseme_U'], shut: ['viseme_PP'], bite: ['viseme_FF'], blink: ['eyeBlinkLeft', 'eyeBlinkRight'] };
const MOVES = /^(Skin|Skin details|Eyelashes|Beard)$/, INSIDE = /^(Mouth|Teeth|Tongue)$/;

const all = ['armin', 'avicii', 'fred', 'garrix', 'gou', 'guetta', 'harris', 'mello', 'skrillex', 'tiesto', 'witte'];
for (const name of process.argv.length > 2 ? process.argv.slice(2) : all) {
  const file = `assets-src/models/acts/${name}.glb`;
  const recipe = JSON.parse(readFileSync(`docs/acts/act-${name}.json`, 'utf8'));
  recipe.params.detail = 'high';
  mkdirSync(tmp, { recursive: true });
  writeFileSync(`${tmp}/act-${name}.json`, JSON.stringify(recipe));
  execFileSync('npx', ['-y', 'ara3d@0.30', 'export', '--params', `act-${name}.json`, '--animations', 'idle', '--out', '.'], { cwd: tmp, stdio: 'ignore' });
  const doc = await io.read(file), full = await io.read(`${tmp}/act-${name}.glb`);
  const root = doc.getRoot(), node = root.listNodes().find((n) => n.getMesh()), mesh = node.getMesh();
  if (root.listMeshes().some((m) => m.listPrimitives().some((p) => p.listTargets().length))) { console.log(name, 'has a mouth already'); continue; }
  const from = full.getRoot().listNodes().find((n) => n.getMesh()), names = from.getMesh().getExtras().targetNames;
  const buffer = root.listBuffers()[0], joints = node.getSkin().listJoints().map((j) => j.getName()), theirs = from.getSkin().listJoints().map((j) => j.getName());

  const prims = from.getMesh().listPrimitives(), P = prims[0].getAttribute('POSITION').getArray();
  const T = Object.values(SHAPES).map((parts) => {
    const out = new Float32Array(P.length);
    for (const s of parts) { const a = prims[0].listTargets()[names.indexOf(s)].getAttribute('POSITION'); const v = [0, 0, 0]; for (let i = 0; i < out.length / 3; i++) { a.getElement(i, v); out[i * 3] += v[0]; out[i * 3 + 1] += v[1]; out[i * 3 + 2] += v[2]; } }
    return out;
  });
  const cell = (x, y, z) => `${Math.round(x * 500)},${Math.round(y * 500)},${Math.round(z * 500)}`, grid = new Map();
  for (let i = 0; i < P.length / 3; i++) { const k = cell(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); grid.get(k)?.push(i) ?? grid.set(k, [i]); }
  const nearest = ([x, y, z]) => {
    let best = -1, far = Infinity;
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++)
      for (const i of grid.get(cell(x + a / 500, y + b / 500, z + c / 500)) ?? []) { const d = Math.hypot(P[i * 3] - x, P[i * 3 + 1] - y, P[i * 3 + 2] - z); if (d < far) { far = d; best = i; } }
    return [best, far];
  };

  const face = doc.createMesh('face').setExtras({ targetNames: Object.keys(SHAPES) });
  let off = 0, missing = 0, n = 0;
  for (const p of mesh.listPrimitives()) {
    if (!MOVES.test(p.getMaterial().getName())) continue;
    const pos = p.getAttribute('POSITION'), v = [0, 0, 0], arrays = T.map(() => new Float32Array(pos.getCount() * 3));
    for (let i = 0; i < pos.getCount(); i++) {
      const [k, d] = nearest(pos.getElement(i, v));
      n++;
      if (k < 0 || d > 0.0015) { missing++; continue; }
      off = Math.max(off, d);
      T.forEach((t, j) => { for (let c = 0; c < 3; c++) arrays[j][i * 3 + c] = t[k * 3 + c]; });
    }
    for (const [j, a] of arrays.entries()) p.addTarget(doc.createPrimitiveTarget(Object.keys(SHAPES)[j]).setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(a).setBuffer(buffer)));
    mesh.removePrimitive(p);
    face.addPrimitive(p);
  }
  // the inside of the mouth, thinned out: only what its own triangles use
  for (const src of prims.filter((p) => INSIDE.test(p.getMaterial().getName()))) {
    const idx = src.getIndices().getArray(), used = [...new Set(idx)], at = new Map(used.map((x, i) => [x, i]));
    const p = doc.createPrimitive().setIndices(doc.createAccessor().setType('SCALAR').setArray(Uint32Array.from(idx, (x) => at.get(x))).setBuffer(buffer));
    for (const s of ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0']) {
      const a = src.getAttribute(s), size = a.getElementSize(), arr = s === 'JOINTS_0' ? new Uint16Array(used.length * size) : new Float32Array(used.length * size), v = [];
      used.forEach((x, i) => { a.getElement(x, v); for (let c = 0; c < size; c++) arr[i * size + c] = s === 'JOINTS_0' ? Math.max(0, joints.indexOf(theirs[v[c]])) : v[c]; });
      p.setAttribute(s, doc.createAccessor().setType(a.getType()).setArray(arr).setBuffer(buffer));
    }
    for (const [j, t] of T.entries()) p.addTarget(doc.createPrimitiveTarget(Object.keys(SHAPES)[j]).setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(Float32Array.from({ length: used.length * 3 }, (_, i) => t[used[(i / 3) | 0] * 3 + (i % 3)])).setBuffer(buffer)));
    const m = src.getMaterial(), tex = m.getBaseColorTexture(), mat = doc.createMaterial(m.getName()).setBaseColorFactor(m.getBaseColorFactor()).setRoughnessFactor(m.getRoughnessFactor()).setMetallicFactor(0);
    if (tex) {
      doc.createExtension(EXTTextureWebP).setRequired(true);
      const a = `${tmp}/${name}-${m.getName()}.${tex.getMimeType() === 'image/png' ? 'png' : 'jpg'}`, b = `${a}.webp`;
      writeFileSync(a, tex.getImage());
      execFileSync('convert', [a, '-resize', '256x256>', '-quality', '82', b]);
      mat.setBaseColorTexture(doc.createTexture(`mouth ${m.getName()}`).setImage(readFileSync(b)).setMimeType('image/webp'));
    }
    p.setMaterial(mat);
    weldPrimitive(p);
    simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: m.getName() === 'Teeth' ? 0.12 : 0.5, error: 0.01 });
    face.addPrimitive(p);
  }
  const at = doc.createNode('face').setMesh(face).setSkin(node.getSkin());
  (node.getParentNode() ?? root.listScenes()[0]).addChild(at);
  await doc.transform(dedup(), prune({ keepExtras: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const before = readFileSync(file).length;
  await io.write(file, doc);
  console.log(`${name}: ${n} points, ${missing} not found, furthest ${(off * 1000).toFixed(2)} mm, ${(before / 1e6).toFixed(2)} -> ${(readFileSync(file).length / 1e6).toFixed(2)} MB`);
}
