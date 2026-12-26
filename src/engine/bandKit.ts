/**
 * Stage gear for live bands, built from code (no outside meshes): guitars and basses, a drum kit,
 * amps, mic stands, keyboards, a grand piano, a DJ desk, a throne, a big drum, risers, hanging
 * screen boxes and confetti. Everything is in metres; the player's spot is the local origin and
 * they face +Z (the audience), so their left hand is on +X.
 */
import * as THREE from 'three';

export interface KitMaterials {
  black: THREE.MeshStandardMaterial;
  chrome: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  head: THREE.MeshStandardMaterial;
  shell: THREE.MeshStandardMaterial;
  tolex: THREE.MeshStandardMaterial;
  grille: THREE.MeshStandardMaterial;
  gloss: THREE.MeshStandardMaterial;
  ivory: THREE.MeshStandardMaterial;
  velvet: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  carpet: THREE.MeshStandardMaterial;
  strap: THREE.MeshStandardMaterial;
  glow: THREE.MeshBasicMaterial;
  glow2: THREE.MeshBasicMaterial;
  keys: THREE.MeshStandardMaterial;
}

export function makeKitMaterials(): KitMaterials {
  const std = (color: string, roughness: number, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  return {
    black: std('#0f0f12', 0.5, 0.2),
    chrome: std('#cfd3da', 0.22, 1),
    brass: std('#c9a24c', 0.3, 1),
    head: std('#ebe6da', 0.75),
    shell: std('#191a20', 0.25, 0.4),
    tolex: std('#141416', 0.85),
    grille: std('#2a2a2e', 1),
    gloss: std('#060608', 0.12, 0.1),
    ivory: std('#f1eee6', 0.35),
    velvet: std('#4a0d16', 0.9),
    gold: std('#b8923a', 0.35, 1),
    carpet: std('#141418', 0.95),
    strap: new THREE.MeshStandardMaterial({ color: '#201a17', roughness: 0.75, side: THREE.DoubleSide }),
    glow: new THREE.MeshBasicMaterial({ color: '#ff2fb3', toneMapped: false }),
    glow2: new THREE.MeshBasicMaterial({ color: '#38e8ff', toneMapped: false }),
    keys: new THREE.MeshStandardMaterial({ map: keyboardTexture(), roughness: 0.4 }),
  };
}

let keyTex: THREE.CanvasTexture | null = null;
/** A five-octave keyboard, white keys with black keys, as a texture (shared). */
function keyboardTexture() {
  if (keyTex) return keyTex;
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f4f1ea';
  g.fillRect(0, 0, 1024, 128);
  const whites = 36, w = 1024 / whites;
  g.strokeStyle = '#9a968e';
  for (let i = 0; i <= whites; i++) {
    g.beginPath();
    g.moveTo(i * w, 0);
    g.lineTo(i * w, 128);
    g.stroke();
  }
  g.fillStyle = '#0b0b0d';
  for (let i = 0; i < whites - 1; i++) {
    const n = i % 7;
    if (n === 2 || n === 6) continue; // no black key between E-F and B-C
    g.fillRect((i + 1) * w - w * 0.3, 0, w * 0.6, 78);
  }
  keyTex = new THREE.CanvasTexture(c);
  keyTex.colorSpace = THREE.SRGBColorSpace;
  keyTex.anisotropy = 4;
  return keyTex;
}

const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
};
const marker = (parent: THREE.Object3D, x: number, y: number, z: number) => {
  const o = new THREE.Object3D();
  o.position.set(x, y, z);
  parent.add(o);
  return o;
};

// ---------------------------------------------------------------------------------------------
// Guitars

export interface Guitar {
  root: THREE.Group;
  /** the end of the neck at the headstock (fret 0) */
  nut: THREE.Object3D;
  /** about the 12th fret: the fretting hand moves between nut and here */
  twelfth: THREE.Object3D;
  /** where the strumming or plucking hand works */
  strum: THREE.Object3D;
  /** strap buttons */
  horn: THREE.Object3D;
  tail: THREE.Object3D;
  /** local axes: x along the neck, y across the strings, z out of the face */
}

/**
 * An electric guitar or bass. Local frame: the neck runs along +X, the face looks along +Z, the
 * body centre is the origin.
 */
export function makeGuitar(kind: 'guitar' | 'bass', finish: string, mats: KitMaterials): Guitar {
  const root = new THREE.Group();
  const bass = kind === 'bass';
  const k = bass ? 1.1 : 1;
  const s = new THREE.Shape();
  s.moveTo(-0.23 * k, 0);
  s.bezierCurveTo(-0.23 * k, 0.13 * k, -0.15 * k, 0.19 * k, -0.06 * k, 0.16 * k);
  s.bezierCurveTo(0, 0.14 * k, 0.04 * k, 0.11 * k, 0.1 * k, 0.15 * k);
  s.bezierCurveTo(0.17 * k, 0.19 * k, 0.23 * k, 0.15 * k, 0.17 * k, 0.08 * k);
  s.bezierCurveTo(0.14 * k, 0.045 * k, 0.12 * k, 0.035 * k, 0.13 * k, 0.03 * k);
  s.lineTo(0.13 * k, -0.03 * k);
  s.bezierCurveTo(0.15 * k, -0.05 * k, 0.17 * k, -0.08 * k, 0.13 * k, -0.12 * k);
  s.bezierCurveTo(0.09 * k, -0.15 * k, 0.04 * k, -0.12 * k, -0.02 * k, -0.15 * k);
  s.bezierCurveTo(-0.12 * k, -0.2 * k, -0.23 * k, -0.14 * k, -0.23 * k, 0);
  const bodyGeo = new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2, curveSegments: 10 });
  bodyGeo.translate(0, 0, -0.02);
  const paint = new THREE.MeshStandardMaterial({ color: finish, roughness: 0.18, metalness: 0.15 });
  root.add(mesh(bodyGeo, paint));
  const L = bass ? 0.86 : 0.62, W = bass ? 0.058 : 0.05;
  const x0 = 0.11 * k;
  root.add(mesh(new THREE.BoxGeometry(L, W, 0.024), mats.black, x0 + L / 2, 0, 0.03));
  root.add(mesh(new THREE.BoxGeometry(L, W * 0.98, 0.006), mats.gloss, x0 + L / 2, 0, 0.045));
  // frets, closer together towards the body, with dots between some of them; the pale nut at the end
  const fretGeo = new THREE.BoxGeometry(0.0018, W * 0.97, 0.0016);
  const scaleLen = (L - 0) / (1 - Math.pow(2, -20 / 12));
  const fretX = (i: number) => x0 + L - scaleLen * (1 - Math.pow(2, -i / 12));
  const frets = new THREE.InstancedMesh(fretGeo, mats.chrome, 20);
  const dots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.0038, 10), mats.head, 6);
  const at = new THREE.Matrix4();
  for (let i = 1; i <= 20; i++) frets.setMatrixAt(i - 1, at.makeTranslation(fretX(i), 0, 0.0485));
  [3, 5, 7, 9, 12, 15].forEach((i, k2) => dots.setMatrixAt(k2, at.makeTranslation((fretX(i) + fretX(i - 1)) / 2, 0, 0.0484)));
  frets.frustumCulled = dots.frustumCulled = false;
  root.add(frets, dots, mesh(new THREE.BoxGeometry(0.004, W, 0.007), mats.head, x0 + L, 0, 0.0465));
  // headstock: one long curved edge, with a row of tuning pegs
  const h = new THREE.Shape();
  const hl = bass ? 0.2 : 0.17;
  h.moveTo(-0.005, -W * 0.48);
  h.bezierCurveTo(0.03, -W * 0.5, 0.04, -W * 0.75, 0.07, -W * 0.6);
  h.lineTo(hl * 0.92, -W * 0.15);
  h.bezierCurveTo(hl * 1.05, 0, hl * 1.03, W * 0.75, hl * 0.86, W * 0.86);
  h.bezierCurveTo(hl * 0.6, W * 0.8, 0.05, W * 0.75, -0.005, W * 0.48);
  const headGeo = new THREE.ExtrudeGeometry(h, { depth: 0.014, bevelEnabled: false, curveSegments: 8 });
  root.add(mesh(headGeo, paint, x0 + L, 0, 0.022));
  const pegs = bass ? 4 : 6;
  const peg = new THREE.CylinderGeometry(0.0045, 0.0045, 0.016, 8).rotateX(Math.PI / 2), key = new THREE.BoxGeometry(0.012, 0.018, 0.007);
  for (let i = 0; i < pegs; i++) {
    const t = (i + 0.7) / pegs;
    root.add(mesh(peg, mats.chrome, x0 + L + 0.02 + t * (hl - 0.045), W * (0.42 + 0.1 * t), 0.04));
    root.add(mesh(key, mats.chrome, x0 + L + 0.02 + t * (hl - 0.045), W * 0.86 + 0.008, 0.028));
  }
  // pickups, bridge, knobs
  for (const px of bass ? [-0.02] : [-0.07, 0.02]) root.add(mesh(new THREE.BoxGeometry(0.03, W * 1.25, 0.012), mats.black, px * k, 0, 0.032));
  root.add(mesh(new THREE.BoxGeometry(0.035, W * 1.2, 0.012), mats.chrome, -0.13 * k, 0, 0.032));
  for (let i = 0; i < 3; i++) root.add(mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.016, 10).rotateX(Math.PI / 2), mats.chrome, (-0.17 + i * 0.045) * k, -0.1 * k, 0.03));
  // strings
  const n = bass ? 4 : 6;
  const len = x0 + L + 0.13 * k;
  const strGeo = new THREE.BoxGeometry(len, 0.0014, 0.0014);
  for (let i = 0; i < n; i++) {
    const y = (i / (n - 1) - 0.5) * W * 0.72;
    root.add(mesh(strGeo, mats.chrome, -0.13 * k + len / 2, y, 0.05));
  }
  // where the strap buttons are: the upper horn and the end of the body
  const horn = marker(root, 0.12 * k, 0.15 * k, -0.02), tail = marker(root, -0.235 * k, 0, 0);
  const nut = marker(root, x0 + L, 0, 0.05);
  const twelfth = marker(root, x0 + L * 0.42, 0, 0.05);
  const strum = marker(root, bass ? -0.01 : -0.03 * k, 0, 0.05);
  root.traverse((o) => ((o as THREE.Mesh).castShadow = false));
  return { root, nut, twelfth, strum, horn, tail };
}

// ---------------------------------------------------------------------------------------------
// Drum kit

export interface DrumPiece {
  obj: THREE.Object3D;
  /** where the stick lands */
  hit: THREE.Object3D;
  /** cymbals wobble when hit */
  cymbal: boolean;
  wobble: number;
}
export interface DrumKit {
  root: THREE.Group;
  pieces: Record<'snare' | 'hihat' | 'tom1' | 'tom2' | 'floor' | 'crash' | 'ride' | 'kick', DrumPiece>;
}

/** A five-piece kit with hi-hat, crash and ride, around a stool at the origin. `hip` = the seated drummer's hip height. */
export function makeDrumKit(hip: number, accent: string, mats: KitMaterials): DrumKit {
  const root = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.22, metalness: 0.45 });
  const pieces = {} as DrumKit['pieces'];
  const stand = (x: number, z: number, h: number) => {
    if (h <= 0.05) return;
    root.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, h, 8), mats.chrome, x, h / 2, z));
    root.add(mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.015, 12), mats.black, x, 0.008, z));
  };
  const drum = (name: keyof DrumKit['pieces'], r: number, depth: number, x: number, y: number, z: number, tilt: number) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.x = tilt;
    g.add(mesh(new THREE.CylinderGeometry(r, r, depth, 28, 1, true), shell));
    g.add(mesh(new THREE.CylinderGeometry(r * 1.01, r * 1.01, 0.012, 28), mats.chrome, 0, depth / 2, 0));
    g.add(mesh(new THREE.CircleGeometry(r * 0.99, 28).rotateX(-Math.PI / 2), mats.head, 0, depth / 2 + 0.007, 0));
    g.add(mesh(new THREE.CylinderGeometry(r * 1.01, r * 1.01, 0.012, 28), mats.chrome, 0, -depth / 2, 0));
    root.add(g);
    const hit = marker(g, 0, depth / 2 + 0.01, -r * 0.25);
    pieces[name] = { obj: g, hit, cymbal: false, wobble: 0 };
    stand(x, z, y - depth / 2 - 0.02);
  };
  const cymbal = (name: keyof DrumKit['pieces'], r: number, x: number, y: number, z: number, tilt: number) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.x = tilt;
    const geo = new THREE.ConeGeometry(r, 0.035, 32, 1, true);
    geo.translate(0, -0.017, 0);
    const m = mesh(geo, mats.brass);
    g.add(m);
    if (name === 'hihat') g.add(mesh(geo, mats.brass, 0, -0.03, 0).rotateX(Math.PI));
    root.add(g);
    const hit = marker(g, 0, 0.01, -r * 0.62);
    pieces[name] = { obj: g, hit, cymbal: true, wobble: 0 };
    stand(x, z, y - 0.02);
  };
  // (all of it where hands get to with the elbows hanging: a forearm and a stick away, between the lap and the chest)
  drum('snare', 0.18, 0.14, 0.12, hip + 0.06, 0.54, -0.14);
  drum('tom1', 0.14, 0.2, 0.16, hip + 0.2, 0.76, -0.5);
  drum('tom2', 0.16, 0.22, -0.17, hip + 0.2, 0.76, -0.5);
  drum('floor', 0.21, 0.4, -0.48, hip - 0.06, 0.5, -0.08);
  cymbal('hihat', 0.18, 0.48, hip + 0.24, 0.48, -0.08);
  cymbal('crash', 0.23, 0.58, hip + 0.56, 0.74, -0.34);
  cymbal('ride', 0.27, -0.5, hip + 0.35, 0.8, -0.28);
  // bass drum on its side, front head towards the audience with the band's colour ring
  const kick = new THREE.Group();
  kick.position.set(0, 0.29, 0.72);
  kick.add(mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.42, 32, 1, true).rotateX(Math.PI / 2), shell));
  kick.add(mesh(new THREE.CircleGeometry(0.275, 32), mats.gloss, 0, 0, 0.212));
  kick.add(mesh(new THREE.RingGeometry(0.18, 0.21, 40), mats.glow, 0, 0, 0.214));
  kick.add(mesh(new THREE.TorusGeometry(0.28, 0.012, 6, 32), mats.chrome, 0, 0, 0.21));
  kick.add(mesh(new THREE.TorusGeometry(0.28, 0.012, 6, 32), mats.chrome, 0, 0, -0.21));
  root.add(kick);
  pieces.kick = { obj: kick, hit: marker(kick, 0, 0, -0.21), cymbal: false, wobble: 0 };
  // stool
  root.add(mesh(new THREE.CylinderGeometry(0.19, 0.17, 0.08, 18), mats.black, 0, hip - 0.13, 0));
  root.add(mesh(new THREE.CylinderGeometry(0.025, 0.03, hip - 0.17, 8), mats.chrome, 0, (hip - 0.17) / 2, 0));
  return { root, pieces };
}

// ---------------------------------------------------------------------------------------------
// Back line, mics, keys, piano, DJ desk, throne, big drum

/** Guitar half-stack (two cabinets and a head) or a tall bass cabinet with a head. Front faces +Z. */
export function makeAmp(kind: 'guitar' | 'bass', mats: KitMaterials) {
  const g = new THREE.Group();
  const w = kind === 'bass' ? 0.66 : 0.76;
  const cabs = kind === 'bass' ? [[1.25, 0]] : [[0.76, 0], [0.76, 0.76]];
  let top = 0;
  for (const [h, y] of cabs) {
    g.add(mesh(new THREE.BoxGeometry(w, h - 0.02, 0.36), mats.tolex, 0, y + h / 2, 0));
    g.add(mesh(new THREE.PlaneGeometry(w - 0.08, h - 0.1), mats.grille, 0, y + h / 2, 0.181));
    top = y + h;
  }
  g.add(mesh(new THREE.BoxGeometry(w, 0.26, 0.3), mats.tolex, 0, top + 0.13, -0.02));
  g.add(mesh(new THREE.BoxGeometry(w - 0.06, 0.07, 0.01), mats.brass, 0, top + 0.13, 0.131));
  g.add(mesh(new THREE.SphereGeometry(0.012, 8, 6), mats.glow, w / 2 - 0.06, top + 0.13, 0.14));
  return g;
}

/** A floor monitor wedge, slanted face towards -Z (the band). */
export function makeWedge(mats: KitMaterials) {
  const g = new THREE.Group();
  const s = new THREE.Shape();
  s.moveTo(-0.22, 0);
  s.lineTo(0.22, 0);
  s.lineTo(0.22, 0.12);
  s.lineTo(-0.08, 0.34);
  s.lineTo(-0.22, 0.34);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.6, bevelEnabled: false });
  geo.translate(0, 0, -0.3);
  geo.rotateY(Math.PI / 2);
  g.add(mesh(geo, mats.tolex));
  return g;
}

/** Handheld mic: grille on +Y, origin at the handle's middle. */
export function makeHandMic(mats: KitMaterials, stick = false) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.017, 0.012, 0.17, 12), mats.black, 0, 0, 0));
  g.add(mesh(new THREE.SphereGeometry(0.027, 14, 10), mats.chrome, 0, 0.1, 0));
  // a stripped-down mic stand (no base), carried with the mic
  if (stick) g.add(mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.62, 8), mats.chrome, 0, -0.38, 0));
  return g;
}

/**
 * A guitar strap: a flat band through `path`, facing out from the body (`out` at each point). It goes with the chest, and
 * with whatever carries the guitar as far as `held` says (0..1 at each point); all of it in world space, as they are now.
 * With `body` (points on what they wear) it lies on that, instead of where a body would usually be.
 */
export function makeStrap(path: THREE.Vector3[], out: THREE.Vector3[], held: number[], guitar: THREE.Bone, chest: THREE.Bone, mats: KitMaterials, body?: Float32Array) {
  const curve = new THREE.CatmullRomCurve3(path, false, 'centripetal');
  const n = 40, half = 0.024;
  const pos: number[] = [], idx: number[] = [], bones: number[] = [], shares: number[] = [];
  const outAt = new THREE.CatmullRomCurve3(out, false, 'centripetal');
  const lay: number[] = [];
  if (body) {
    for (let i = 0; i <= n; i++) {
      const p = curve.getPoint(i / n), o = outAt.getPoint(i / n).normalize();
      let far = -Infinity;
      for (let j = 0; j < body.length; j += 3) {
        const x = body[j] - p.x, y = body[j + 1] - p.y, z = body[j + 2] - p.z, along = x * o.x + y * o.y + z * o.z;
        if (along > far && along > -0.2 && along < 0.12 && x * x + y * y + z * z - along * along < 0.0016) far = along;
      }
      const on = THREE.MathUtils.smoothstep(Math.min(i, n - i) / n, 0.02, 0.12);
      lay.push(far > -1 ? (far + 0.011) * on : 0);
    }
    for (let k = 0; k < 3; k++) for (let i = 1; i < n; i++) lay[i] = Math.max(lay[i], (lay[i - 1] + lay[i + 1]) / 2);
  }
  for (let i = 0; i <= n; i++) {
    const t = i / n, p = curve.getPoint(t);
    if (lay.length) p.addScaledVector(outAt.getPoint(t).normalize(), lay[i]);
    const side = curve.getTangent(t).cross(outAt.getPoint(t)).normalize().multiplyScalar(half * (0.35 + 0.65 * THREE.MathUtils.smoothstep(Math.min(t, 1 - t), 0, 0.07)));
    pos.push(p.x - side.x, p.y - side.y, p.z - side.z, p.x + side.x, p.y + side.y, p.z + side.z);
    if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    const at = t * (held.length - 1), k = Math.min(held.length - 2, Math.floor(at)), w = held[k] + (held[k + 1] - held[k]) * (at - k);
    for (let e = 0; e < 2; e++) { bones.push(0, 1, 0, 0); shares.push(w, 1 - w, 0, 0); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(bones, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(shares, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  const strap = new THREE.SkinnedMesh(g, mats.strap);
  strap.frustumCulled = false;
  strap.bind(new THREE.Skeleton([guitar, chest]), new THREE.Matrix4());
  return strap;
}

/** a mic on a stand: `ball` is where its grille is, in the stand's own axes (the singer is at -Z); `set` puts the pole, the arm and the mic to it */
export interface MicStand { root: THREE.Group; ball: THREE.Vector3; parts: THREE.Object3D[]; set(): void }

/** A mic stand, its mic pointing at the singer's mouth from a little below. One whose foot stands to the side has an arm across. */
export function makeMicStand(mats: KitMaterials, ball: THREE.Vector3): MicStand {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const leg = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.32, 6), mats.black, 0, 0.06, 0);
    leg.rotation.z = 1.25;
    const holder = new THREE.Group();
    holder.rotation.y = (i / 3) * Math.PI * 2;
    leg.position.x = 0.14;
    holder.add(leg);
    g.add(holder);
  }
  const rod = (r: number) => mesh(new THREE.CylinderGeometry(r, r, 1, 8), mats.chrome), pole = rod(0.011), arm = rod(0.008), mic = makeHandMic(mats);
  g.add(pole, arm, mic);
  const from = new THREE.Vector3(), way = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const stand: MicStand = {
    root: g, ball: ball.clone(), parts: [pole, arm, mic],
    set() {
      const b = stand.ball, across = Math.hypot(b.x, b.z) > 0.3;
      from.set(0, b.y - (across ? 0.02 : 0.075), 0);
      pole.scale.y = from.y;
      pole.position.y = from.y / 2;
      way.copy(b).sub(from).normalize();
      if (across) way.addScaledVector(Y, 0.35).normalize();
      mic.quaternion.setFromUnitVectors(Y, way);
      mic.position.copy(b).addScaledVector(way, -0.1);
      way.multiplyScalar(-0.18).add(b).sub(from); // (to the mic's tail)
      const long = way.length();
      arm.visible = across;
      arm.scale.y = Math.max(0.01, long);
      arm.position.copy(from).addScaledVector(way, 0.5);
      arm.quaternion.setFromUnitVectors(Y, way.divideScalar(Math.max(0.01, long)));
    },
  };
  stand.set();
  return stand;
}

export interface KeysRig {
  root: THREE.Group;
  /** left and right ends of the playable keys (the player stands at -Z of them) */
  low: THREE.Object3D;
  high: THREE.Object3D;
}

/** A stage keyboard on an X stand, keys at `h`; the player stands at the origin. */
export function makeKeyboard(h: number, mats: KitMaterials): KeysRig {
  const root = new THREE.Group();
  const z = 0.42;
  root.add(mesh(new THREE.BoxGeometry(1.18, 0.09, 0.34), mats.black, 0, h - 0.04, z + 0.04));
  const keys = mesh(new THREE.PlaneGeometry(1.06, 0.15).rotateX(-Math.PI / 2), mats.keys, 0, h + 0.006, z - 0.04);
  root.add(keys);
  for (const s of [-1, 1]) {
    const a = mesh(new THREE.BoxGeometry(0.03, h * 1.15, 0.03), mats.chrome, 0.32 * s, h / 2 - 0.05, z + 0.04);
    a.rotation.z = 0.55;
    const b = a.clone();
    b.rotation.z = -0.55;
    root.add(a, b);
  }
  return { root, low: marker(root, 0.45, h + 0.01, z - 0.06), high: marker(root, -0.45, h + 0.01, z - 0.06) };
}

/** A grand piano with an open lid and a bench at the origin (seat at `seat`), keys at `h`. */
export function makePiano(seat: number, h: number, mats: KitMaterials): KeysRig {
  const root = new THREE.Group();
  const kz = 0.42;
  // case outline seen from above: straight left side, curved right side, keyboard edge at kz
  const s = new THREE.Shape();
  s.moveTo(-0.74, 0);
  s.lineTo(0.74, 0);
  s.lineTo(0.74, 0.5);
  s.bezierCurveTo(0.74, 1.0, 0.2, 1.0, 0.05, 1.45);
  s.bezierCurveTo(-0.08, 1.85, -0.5, 1.95, -0.74, 1.8);
  s.closePath();
  const caseGeo = new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 1, curveSegments: 16 });
  caseGeo.rotateX(Math.PI / 2);
  caseGeo.translate(0, h + 0.27, kz + 0.16);
  root.add(mesh(caseGeo, mats.gloss));
  const lid = mesh(new THREE.ShapeGeometry(s, 16).rotateX(Math.PI / 2), mats.gloss);
  const lidHolder = new THREE.Group();
  lidHolder.position.set(-0.74, h + 0.28, kz + 0.16);
  lid.position.set(0.74, 0, 0);
  lidHolder.add(lid);
  lidHolder.rotation.z = -0.55;
  root.add(lidHolder);
  for (const [x, z] of [[-0.62, kz + 0.25], [0.62, kz + 0.25], [-0.55, kz + 1.75]]) root.add(mesh(new THREE.CylinderGeometry(0.04, 0.03, h - 0.02, 10), mats.gloss, x, (h - 0.02) / 2, z));
  root.add(mesh(new THREE.BoxGeometry(1.48, 0.06, 0.22), mats.gloss, 0, h - 0.03, kz + 0.05));
  root.add(mesh(new THREE.PlaneGeometry(1.3, 0.15).rotateX(-Math.PI / 2), mats.keys, 0, h + 0.004, kz));
  // bench
  root.add(mesh(new THREE.BoxGeometry(0.85, 0.07, 0.36), mats.gloss, 0, seat - 0.035, 0));
  for (const [x, z] of [[-0.36, -0.14], [0.36, -0.14], [-0.36, 0.14], [0.36, 0.14]]) root.add(mesh(new THREE.BoxGeometry(0.04, seat - 0.07, 0.04), mats.gloss, x, (seat - 0.07) / 2, z));
  return { root, low: marker(root, 0.5, h + 0.01, kz - 0.03), high: marker(root, -0.5, h + 0.01, kz - 0.03) };
}

export interface DjDesk {
  root: THREE.Group;
  platters: THREE.Object3D[];
  /** hand points on the two decks */
  decks: THREE.Object3D[];
  /** riser height the DJ stands on */
  riser: number;
}

/** Two turntables and a mixer on a table, on a low riser; the DJ stands at the origin. */
export function makeDjDesk(mats: KitMaterials): DjDesk {
  const root = new THREE.Group();
  const riser = 0.4, top = riser + 0.95;
  root.add(mesh(new THREE.BoxGeometry(2.4, riser, 1.8), mats.carpet, 0, riser / 2, 0.2));
  root.add(mesh(new THREE.BoxGeometry(2.4, 0.03, 0.02), mats.glow, 0, riser - 0.02, 1.11));
  root.add(mesh(new THREE.BoxGeometry(1.5, 0.05, 0.62), mats.black, 0, top - 0.025, 0.45));
  root.add(mesh(new THREE.BoxGeometry(1.46, 0.9, 0.04), mats.tolex, 0, riser + 0.45, 0.75));
  const platters: THREE.Object3D[] = [], decks: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    root.add(mesh(new THREE.BoxGeometry(0.45, 0.1, 0.36), mats.shell, 0.48 * s, top + 0.05, 0.45));
    const p = mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.015, 32), mats.gloss, 0.48 * s, top + 0.108, 0.45);
    p.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.002, 16), mats.glow2, 0, 0.009, 0));
    root.add(p);
    platters.push(p);
    decks.push(marker(root, 0.48 * s, top + 0.12, 0.42));
  }
  root.add(mesh(new THREE.BoxGeometry(0.3, 0.09, 0.36), mats.shell, 0, top + 0.045, 0.45));
  return { root, platters, decks, riser };
}

/** A high-backed throne; seat top at `seat`, the sitter at the origin. */
export function makeThrone(seat: number, mats: KitMaterials) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.BoxGeometry(0.7, 0.12, 0.62), mats.velvet, 0, seat - 0.06, 0.02));
  g.add(mesh(new THREE.BoxGeometry(0.76, seat - 0.12, 0.66), mats.gloss, 0, (seat - 0.12) / 2, 0.02));
  g.add(mesh(new THREE.BoxGeometry(0.78, 1.55, 0.1), mats.velvet, 0, seat + 0.7, -0.3));
  g.add(mesh(new THREE.BoxGeometry(0.86, 0.08, 0.14), mats.gold, 0, seat + 1.5, -0.3));
  for (const s of [-1, 1]) {
    g.add(mesh(new THREE.BoxGeometry(0.06, 1.62, 0.14), mats.gold, 0.42 * s, seat + 0.72, -0.3));
    g.add(mesh(new THREE.BoxGeometry(0.1, 0.06, 0.6), mats.gold, 0.4 * s, seat + 0.26, 0.0));
    g.add(mesh(new THREE.SphereGeometry(0.05, 12, 8), mats.gold, 0.42 * s, seat + 1.6, -0.3));
  }
  return g;
}

export interface BigDrum {
  root: THREE.Group;
  /** the two places the mallets land; the player stands at the origin */
  hits: THREE.Object3D[];
  obj: THREE.Object3D;
}

/** A big drum on a stand, its head tilted up towards the player standing at the origin. */
export function makeBigDrum(mats: KitMaterials): BigDrum {
  const root = new THREE.Group();
  const drum = new THREE.Group();
  drum.position.set(0, 1.0, 0.72);
  drum.rotation.x = -0.95;
  const shell = new THREE.MeshStandardMaterial({ color: '#3a2214', roughness: 0.45, metalness: 0.1 });
  drum.add(mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.5, 40, 1, true), shell));
  drum.add(mesh(new THREE.CircleGeometry(0.49, 40).rotateX(-Math.PI / 2), mats.head, 0, 0.252, 0));
  drum.add(mesh(new THREE.TorusGeometry(0.5, 0.018, 8, 48).rotateX(Math.PI / 2), mats.gold, 0, 0.25, 0));
  drum.add(mesh(new THREE.TorusGeometry(0.5, 0.018, 8, 48).rotateX(Math.PI / 2), mats.gold, 0, -0.25, 0));
  root.add(drum);
  for (const s of [-1, 1]) {
    const leg = mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.15, 8), mats.black, 0.42 * s, 0.55, 0.85);
    leg.rotation.z = 0.12 * s;
    root.add(leg);
  }
  const hits = [-1, 1].map((s) => marker(drum, 0.17 * s, 0.26, -0.05));
  return { root, hits, obj: drum };
}

/** Drum riser: carpeted platform with a light strip along its front edge. */
export function makeRiser(w: number, d: number, h: number, mats: KitMaterials) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.BoxGeometry(w, h, d), mats.carpet, 0, h / 2, 0));
  g.add(mesh(new THREE.BoxGeometry(w, 0.035, 0.02), mats.glow, 0, h - 0.03, d / 2 + 0.005));
  g.add(mesh(new THREE.BoxGeometry(w, 0.035, 0.02), mats.glow, 0, 0.05, d / 2 + 0.005));
  return g;
}

/** Rows of round white lamps facing the crowd: [width, height, z] of each row. */
export function makeLamps(rows: [number, number, number][]) {
  const geo = new THREE.CircleGeometry(0.075, 14), mat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff4e2').multiplyScalar(2.2), toneMapped: false });
  const at = rows.flatMap(([w, y, z]) => Array.from({ length: Math.round(w / 0.21) }, (_, i, n = Math.round(w / 0.21)) => [((i + 0.5) / n - 0.5) * w, y, z]));
  const obj = new THREE.InstancedMesh(geo, mat, at.length), m = new THREE.Matrix4();
  at.forEach(([x, y, z], i) => obj.setMatrixAt(i, m.makeTranslation(x, y, z)));
  return { obj, dispose: () => { geo.dispose(); mat.dispose(); obj.dispose(); } };
}

/** Simple stick: a thin cylinder along +Y from the origin. */
export function makeStick(len: number, mats: KitMaterials, ball = false) {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: '#d9c49a', roughness: 0.6 });
  g.add(mesh(new THREE.CylinderGeometry(0.007, 0.009, len, 6), wood, 0, len / 2, 0));
  if (ball) g.add(mesh(new THREE.SphereGeometry(0.045, 12, 8), mats.head, 0, len, 0));
  return { obj: g, dispose: () => wood.dispose() };
}

// ---------------------------------------------------------------------------------------------
// Confetti

/** Paper confetti over the crowd, fired on the big moments. */
export class Confetti {
  readonly mesh: THREE.InstancedMesh;
  private readonly n: number;
  private readonly p: Float32Array;
  private readonly v: Float32Array;
  private readonly spin: Float32Array;
  private alive = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly s = new THREE.Vector3(1, 1, 1);
  private readonly t = new THREE.Vector3();

  constructor(n = 1400) {
    this.n = n;
    const geo = new THREE.PlaneGeometry(0.05, 0.03);
    const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, n);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.p = new Float32Array(n * 3);
    this.v = new Float32Array(n * 3);
    this.spin = new Float32Array(n * 3);
    const c = new THREE.Color();
    const cols = ['#ff2fb3', '#38e8ff', '#ffd23f', '#7b5cff', '#ffffff', '#4dff8a', '#ff7a2f'];
    for (let i = 0; i < n; i++) this.mesh.setColorAt(i, c.set(cols[i % cols.length]));
  }

  fire() {
    for (let i = 0; i < this.n; i++) {
      this.p[i * 3] = (Math.random() * 2 - 1) * 24;
      this.p[i * 3 + 1] = 14 + Math.random() * 14;
      this.p[i * 3 + 2] = -8 + Math.random() * 46;
      this.v[i * 3] = (Math.random() - 0.5) * 0.6;
      this.v[i * 3 + 1] = -(0.7 + Math.random() * 0.8);
      this.v[i * 3 + 2] = (Math.random() - 0.5) * 0.6;
      for (let k = 0; k < 3; k++) this.spin[i * 3 + k] = Math.random() * 6;
    }
    this.alive = 1;
    this.mesh.count = this.n;
  }

  update(dt: number, time: number) {
    if (!this.alive) return;
    let any = false;
    for (let i = 0; i < this.n; i++) {
      const j = i * 3;
      if (this.p[j + 1] < 0.2) {
        this.m.makeScale(0, 0, 0);
        this.mesh.setMatrixAt(i, this.m);
        continue;
      }
      any = true;
      this.p[j] += (this.v[j] + Math.sin(time * 1.3 + i) * 0.35) * dt;
      this.p[j + 1] += this.v[j + 1] * dt;
      this.p[j + 2] += (this.v[j + 2] + Math.cos(time * 1.1 + i * 0.7) * 0.35) * dt;
      this.e.set(this.spin[j] * time, this.spin[j + 1] * time, this.spin[j + 2] * time);
      this.m.compose(this.t.set(this.p[j], this.p[j + 1], this.p[j + 2]), this.q.setFromEuler(this.e), this.s);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (!any) {
      this.alive = 0;
      this.mesh.count = 0;
    }
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}

/** Dispose every geometry and material under `root` (except the shared ones in `keep`). */
export function disposeTree(root: THREE.Object3D, keep: Set<THREE.Material>) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    (m as THREE.SkinnedMesh).skeleton?.dispose();
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) if (!keep.has(mat)) mat.dispose();
  });
}
