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
  const { NodeIO } = await import('/home/user/tools/node_modules/@gltf-transform/core/dist/index.js' as any);
  const { ALL_EXTENSIONS } = await import('/home/user/tools/node_modules/@gltf-transform/extensions/dist/index.js' as any);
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
const sp = new Speakers();
sp.setStudio((await load('assets-src/models/studio/line-array-hang.glb')).scene, (await load('assets-src/models/studio/subwoofer-2x18.glb')).scene);
sp.update(0.9, 1);
let inst = 0;
sp.group.traverse((o: any) => { if (o.isInstancedMesh) inst++; });
const j = booth.points.jog, fd = booth.points.fader;
const ok = j[0].x < -0.2 && j[1].x > 0.2 && Math.abs(j[0].y - 3.23) < 0.1 && fd[0].x < fd[1].x && inst > 4;
console.log(`studio: jog x ${j.map((v) => v.x.toFixed(2))} (were ${before}), jog y ${j[0].y.toFixed(2)}, fader x ${fd.map((v) => v.x.toFixed(2))}, PA instanced draws ${inst} ${ok ? 'PASS' : 'FAIL'}`);
if (!ok) process.exit(1);
