// npx tsx tests/characters.test.ts
// Checks (1) the baked crowd bone texture reproduces three.js skinning exactly, and
// (2) the realistic DJ's IK puts the hands on the decks.
import fs from 'fs';
(globalThis as any).self = globalThis;
(globalThis as any).window = globalThis;
(globalThis as any).document = { createElementNS: () => ({ style: {}, addEventListener() {}, removeEventListener() {}, setAttribute() {} }) };
const THREE = await import('three');
const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
const { bakeVariant, CLIPS } = await import('../src/engine/characters.ts');

async function load(file: string) {
  // strip textures (no image decoding in Node)
  const { NodeIO } = await import('@gltf-transform/core');
  const { ALL_EXTENSIONS } = await import('@gltf-transform/extensions');
  const { MeshoptDecoder } = await import('meshoptimizer');
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(file);
  for (const t of doc.getRoot().listTextures()) t.dispose();
  for (const x of doc.getRoot().listExtensionsUsed()) if (/meshopt/.test(x.extensionName)) x.dispose();
  const b = Buffer.from(await io.writeBinary(doc));
  return new Promise<any>((res, rej) => new GLTFLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '', res, rej));
}

// ---- 1. bake vs three.js skinning ----
const g = await load('assets-src/models/people/p3.glb');
const v = bakeVariant(g);
console.log('bone tex', v.boneTex.image.width, 'x', v.boneTex.image.height, 'frames', v.frameCount.join(','), 'durations', v.clipDuration.map((d) => d.toFixed(2)).join(','));
let body: any;
g.scene.traverse((o: any) => { if (o.isSkinnedMesh && !/hair/i.test(o.material.name)) body = o; });
const mixer = new THREE.AnimationMixer(g.scene);
const clipIdx = 3, frame = 5;
const clip = g.animations.find((a: any) => a.name === CLIPS[clipIdx]);
const act = mixer.clipAction(clip); act.play(); act.time = (frame / v.frameCount[clipIdx]) * clip.duration; mixer.update(0);
g.scene.updateMatrixWorld(true);
const data = v.boneTex.image.data as Float32Array;
const nb = v.boneCount, row = v.frameStart[clipIdx] + frame;
const pos = body.geometry.attributes.position, si = body.geometry.attributes.skinIndex, sw = body.geometry.attributes.skinWeight;
let maxErr = 0;
const a = new THREE.Vector3(), b = new THREE.Vector3(), m = new THREE.Matrix4(), acc = new THREE.Matrix4();
for (let i = 0; i < pos.count; i += 7) {
  a.fromBufferAttribute(pos, i); body.applyBoneTransform(i, a); a.applyMatrix4(body.matrixWorld);
  acc.set(0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0);
  for (let k = 0; k < 4; k++) {
    const w = sw.getComponent(i, k); if (!w) continue;
    m.fromArray(data, (row * nb + si.getComponent(i, k)) * 16);
    for (let e = 0; e < 16; e++) acc.elements[e] += m.elements[e] * w;
  }
  b.fromBufferAttribute(pos, i).applyMatrix4(acc);
  maxErr = Math.max(maxErr, a.distanceTo(b));
}
console.log('bake check: max vertex error (m) =', maxErr.toExponential(2), maxErr < 1e-3 ? 'PASS' : 'FAIL');

// every restyled crowd copy bakes, keeps its 6 clips and its own height
{
  const heights: string[] = [];
  let bad = 0;
  for (const f of fs.readdirSync('assets-src/models/studio/crowd').filter((n) => n.endsWith('.glb'))) {
    const rg = await load('assets-src/models/studio/crowd/' + f);
    const rv = bakeVariant(rg);
    rg.scene.updateMatrixWorld(true);
    const h = new THREE.Box3().setFromObject(rg.scene).max.y;
    heights.push(h.toFixed(2));
    if (rv.frameCount.length !== 6 || rv.frameCount.some((n) => !n) || h < 1.45 || h > 2.05) bad++;
  }
  console.log('restyled crowd:', heights.length, 'baked, heights', heights.join(' '), bad ? 'FAIL' : 'PASS');
  if (bad) process.exit(1);
}

// ---- 2. DJ IK ----
const { RealPerformer } = await import('../src/engine/RealPerformer.ts');
const { PERFORMERS } = await import('../src/config/performers.ts');
const { STAGE } = await import('../src/engine/Stage.ts');
const dj = await load('assets-src/models/studio/djs/studio-dj-01.glb');
const top = STAGE.floorY + 1.0;
const cz = STAGE.boothZ - 0.18;
const booth: any = {
  controls: { jogNudge: [0, 0], filter: [0, 0], eqLow: [0, 0], fader: [0.8, 0.8], xfader: 0 },
  points: {
    jog: [new THREE.Vector3(-0.37, top + 0.145, cz - 0.07), new THREE.Vector3(0.37, top + 0.145, cz - 0.07)],
    filter: [new THREE.Vector3(-0.065, top + 0.14, cz - 0.035), new THREE.Vector3(0.065, top + 0.14, cz - 0.035)],
    eqLow: [new THREE.Vector3(-0.065, top + 0.14, cz + 0.02), new THREE.Vector3(0.065, top + 0.14, cz + 0.02)],
    fader: [new THREE.Vector3(-0.065, top + 0.135, cz - 0.11), new THREE.Vector3(0.065, top + 0.135, cz - 0.11)],
    xfader: new THREE.Vector3(0, top + 0.135, cz - 0.18), top,
  },
};
const perf = new RealPerformer(dj, PERFORMERS[0], booth);
const feats: any = { bass: 0.5, lowMid: 0.5, mid: 0.5, high: 0.5, level: 0.5, beat: false, beatPulse: 0, beatPhase: 0, beatCount: 0, bpm: 126, energy: 0.6, dropPulse: 0, buildUp: 0, state: 'groove', playing: true, spectrum: new Uint8Array(64) };
for (let i = 0; i < 120; i++) { feats.beatPhase = (i % 28) / 28; perf.update(1 / 60, feats, i / 60); }
const hands = ['RightHand', 'LeftHand'].map((n) => dj.scene.getObjectByName(n).getWorldPosition(new THREE.Vector3()));
const anyPerf: any = perf;
anyPerf.arms.forEach((arm: any, i: number) => {
  const h = arm.hand.getWorldPosition(new THREE.Vector3());
  console.log(`hand ${i} (${arm.side < 0 ? 'right' : 'left'}) move=${anyPerf.moves[i]} weight=${arm.weight.toFixed(2)} target=${arm.target.toArray().map((x: number) => x.toFixed(2))} hand=${h.toArray().map((x) => x.toFixed(2))} miss=${h.distanceTo(arm.target).toFixed(3)} m  reach a+b=${(arm.a + arm.b).toFixed(2)}`);
});
const head = dj.scene.getObjectByName('Head').getWorldPosition(new THREE.Vector3());
console.log('DJ head at', head.toArray().map((x: number) => x.toFixed(2)).join(','), 'hands', hands.map((h) => h.toArray().map((x) => x.toFixed(2)).join(',')).join(' | '));

// ---- 3. every artist's act: body loads, hands reach the decks, accessory sits on the head ----
const { SPOTIFY_ARTISTS } = await import('../src/config/spotify.ts');
const crowdCache: Record<number, any> = {};
const moves = await load('assets-src/models/bands/moves.glb');
for (const a of SPOTIFY_ARTISTS) {
  const body = a.look.body === 'dj' ? dj : typeof a.look.body === 'string' ? await load(a.look.body.replace('models/', 'assets-src/models/').replace('.json', '.glb')) : (crowdCache[a.look.body] ??= await load(`assets-src/models/crowd/c${a.look.body}.glb`));
  if (!body.animations.length) body.animations = moves.animations;
  const p: any = new RealPerformer(body, PERFORMERS[0], booth, a.look);
  // (looked at once they have been at the same thing for a second: before that the hand is on its way there)
  let miss = [9, 9], since = 0, was = '';
  for (let i = 0; i < 900 && !(since > 1 && p.mode === 'decks'); i++) {
    feats.beatCount = Math.floor(i / 28); feats.beatPhase = (i % 28) / 28;
    p.update(1 / 60, feats, i / 60);
    const now = p.mode + p.moves;
    since = now === was ? since + 1 / 60 : 0;
    was = now;
  }
  p.group.updateMatrixWorld(true);
  // (a raised hand is aimed higher than the arm is long)
  miss = p.arms.map((arm: any, i: number) => p.moves[i] === 'up' ? 0 : arm.hand.getWorldPosition(new THREE.Vector3()).distanceTo(arm.target));
  const box = new THREE.Box3().setFromObject(p.group);
  const headObj = p.group.getObjectByName('Head');
  const accY = headObj && headObj.children.length ? headObj.children[headObj.children.length - 1].getWorldPosition(new THREE.Vector3()).y : NaN;
  const ok = miss.every((m: number) => m < 0.05);
  console.log(`${a.name.padEnd(19)} body=${String(a.look.body).padEnd(3)} height=${(box.max.y - box.min.y).toFixed(2)} m  hand miss=${miss.map((m: number) => m.toFixed(3)).join('/')}  accessory y=${accY.toFixed(2)}  ${ok ? 'PASS' : 'FAIL'}`);
}
