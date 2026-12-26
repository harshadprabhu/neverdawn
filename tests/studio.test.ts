// npx tsx tests/studio.test.ts
// The Blender props load, merge and drive without errors, and the hands' touch points land on the new gear.
(globalThis as any).self = globalThis;
(globalThis as any).window = globalThis;
const ctx2d = new Proxy({}, { get: (_t, k) => (k === 'measureText' ? () => ({ width: 10 }) : () => ({ addColorStop() {} })) });
(globalThis as any).document = {
  createElementNS: () => ({ style: {}, addEventListener() {}, removeEventListener() {}, setAttribute() {} }),
  createElement: () => ({ getContext: () => ctx2d, width: 0, height: 0, style: {} }),
};
const THREE = await import('three');
const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
const { Show } = await import('../src/engine/show.ts');
const { Booth } = await import('../src/engine/Booth.ts');
const { Speakers } = await import('../src/engine/Speakers.ts');
async function load(file: string) {
  const { NodeIO } = await import('@gltf-transform/core');
  const { ALL_EXTENSIONS } = await import('@gltf-transform/extensions');
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read(file);
  for (const t of doc.getRoot().listTextures()) t.dispose();
  const b = Buffer.from(await io.writeBinary(doc));
  return new Promise<any>((res, rej) => new GLTFLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '', res, rej));
}
const show = new Show();
const booth = new Booth(show, 'TEST');
const before = booth.points.jog.map((v) => v.x.toFixed(2)).join(',');
booth.setStudio((await load('assets-src/models/studio/booth.glb')).scene);
const f = { bass: 0.8, level: 0.5, mid: 0.4, beatPulse: 1 } as any;
booth.controls.fader = [0.2, 0.9];
booth.controls.xfader = 0.5;
booth.update(0.016, f, new THREE.Color('red'), new THREE.Color('blue'));
const { lodReady } = await import('../src/engine/lod.ts');
await lodReady;
const sp = new Speakers();
const hang = (await load('assets-src/models/studio/line-array-hang.glb')).scene, sub = (await load('assets-src/models/studio/subwoofer-2x18.glb')).scene;
const boxes = Speakers.studio(hang, sub, 0.12);
sp.setStudio(boxes);
sp.update(0.9, 1);
sp.group.updateMatrixWorld();
let inst = 0;
sp.group.traverse((o: any) => { if (o.isInstancedMesh) inst++; });
const j = booth.points.jog, fd = booth.points.fader;
const ok = j[0].x < -0.2 && j[1].x > 0.2 && Math.abs(j[0].y - 3.23) < 0.1 && fd[0].x < fd[1].x && inst > 4;
console.log(`studio: jog x ${j.map((v) => v.x.toFixed(2))} (were ${before}), jog y ${j[0].y.toFixed(2)}, fader x ${fd.map((v) => v.x.toFixed(2))}, PA instanced draws ${inst} ${ok ? 'PASS' : 'FAIL'}`);
// a phone draws the same boxes with far fewer triangles
const tris = (b: typeof boxes) => [...b.hang, ...b.sub, ...b.cones].reduce((n, p) => n + p.geo.index!.count / 3, 0);
const full = tris(Speakers.studio(hang, sub, 1)), light = tris(boxes);
console.log(`studio: a phone's speaker boxes ${light} triangles of ${full} ${light < full * 0.3 && light > 200 ? 'PASS' : 'FAIL'}`);
// folding a prop's still parts together keeps its shape and leaves alone what somebody moves
const K = await import('../src/engine/bandKit.ts'), { fold, restsWhenHidden } = await import('../src/engine/studio.ts');
const mats = K.makeKitMaterials();
const size = (o: any) => new THREE.Box3().setFromObject(o), count = (o: any) => { let n = 0; o.traverse((x: any) => { if (x.isMesh) n++; }); return n; };
let same = true, held = true, fewer = true;
for (const make of [() => K.makeDrumKit(0.6, '#fff', mats), () => K.makeDjDesk(mats), () => K.makePiano(0.5, 0.8, mats), () => K.makeGuitar('guitar', '#111', mats), () => K.makeBigDrum(mats)]) {
  const rig: any = make(), was = size(rig.root), n = count(rig.root);
  fold(rig.root, rig);
  const now = size(rig.root);
  same &&= was.min.distanceTo(now.min) < 0.02 && was.max.distanceTo(now.max) < 0.02;
  fewer &&= count(rig.root) < n;
  const parts: any[] = [...(rig.platters ?? []), ...(rig.hits ?? []), ...Object.values(rig.pieces ?? {}).flatMap((p: any) => [p.obj, p.hit])];
  held &&= parts.every((x) => { let o = x; while (o.parent) o = o.parent; return o === rig.root; });
}
console.log(`studio: folded gear keeps its shape ${same ? 'PASS' : 'FAIL'}`);
console.log(`studio: and has fewer parts ${fewer ? 'PASS' : 'FAIL'}`);
console.log(`studio: and still has the parts that move ${held ? 'PASS' : 'FAIL'}`);
// a hidden group is left alone, and is right again when shown
const g = new THREE.Group(), inner = new THREE.Object3D();
g.add(inner); restsWhenHidden(g); g.updateMatrixWorld();
g.visible = false; g.position.x = 5; g.updateMatrixWorld();
const rested = inner.matrixWorld.elements[12] === 0;
g.visible = true; g.updateMatrixWorld();
console.log(`studio: what's hidden costs nothing and comes back in its place ${rested && inner.matrixWorld.elements[12] === 5 ? 'PASS' : 'FAIL'}`);
if (!ok || !same || !held || !fewer || !rested || !(light < full * 0.3)) process.exit(1);
