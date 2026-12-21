/**
 * The festival grounds around the crowd: a sound desk tower in the middle of the field,
 * bar tents along both sides, a row of food stalls at the back with warm string lights, and
 * a Ferris wheel glowing in the distance. All original, unbranded, built from simple shapes
 * and merged per material so the whole lot costs a handful of draw calls.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const FOH = { x: 0, z: 40, w: 9, d: 7 };

type Bucket = THREE.BufferGeometry[];
const put = (b: Bucket, geo: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1) => {
  const g = geo.clone();
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(sx, sy, sz)));
  b.push(g);
};

export class Grounds {
  readonly group = new THREE.Group();
  private readonly wheel = new THREE.Group();
  private readonly bulbs: THREE.InstancedMesh;
  private readonly disposables: { dispose(): void }[] = [];
  private t = 0;

  constructor() {
    const box = new THREE.BoxGeometry(1, 1, 1);
    const metal: Bucket = [], canvasB: Bucket = [], wood: Bucket = [], warm: Bucket = [], dark: Bucket = [], glow: Bucket = [];

    // ---- sound desk tower (FOH): scaffold, deck, roof, the desk's glow --------------
    const { x: fx, z: fz, w: fw, d: fd } = FOH;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) put(metal, box, fx + sx * fw / 2, 3.2, fz + sz * fd / 2, 0, 0.12, 6.4, 0.12);
    for (const y of [0.6, 3.0, 6.3]) {
      put(metal, box, fx, y, fz - fd / 2, 0, fw, 0.08, 0.08);
      put(metal, box, fx, y, fz + fd / 2, 0, fw, 0.08, 0.08);
      put(metal, box, fx - fw / 2, y, fz, 0, 0.08, 0.08, fd);
      put(metal, box, fx + fw / 2, y, fz, 0, 0.08, 0.08, fd);
    }
    put(dark, box, fx, 3.0, fz, 0, fw, 0.15, fd); // deck
    put(dark, box, fx, 6.55, fz, 0, fw + 0.6, 0.12, fd + 0.6); // roof
    put(canvasB, box, fx, 4.7, fz + fd / 2, 0, fw, 3.3, 0.04); // back scrim
    put(dark, box, fx, 3.6, fz - fd / 2 + 0.9, 0, fw * 0.8, 0.9, 0.9); // the consoles
    put(glow, box, fx, 4.08, fz - fd / 2 + 0.8, 0, fw * 0.75, 0.04, 0.6); // their screens and faders
    put(dark, box, fx, 1.4, fz - fd / 2 - 0.4, 0, fw + 1, 1.2, 0.08); // barrier around the tower

    // ---- bar tents along both sides of the field -------------------------------
    for (const side of [-1, 1])
      for (const z of [18, 58, 98]) {
        const half = 22 + Math.max(0, z + 8) * 0.55;
        const x = side * (half + 9);
        const ry = side < 0 ? Math.PI / 2 : -Math.PI / 2;
        // pagoda-style canvas roof on four legs
        for (const a of [-1, 1]) for (const b of [-1, 1]) put(metal, box, x + a * 3, 1.6, z + b * 4, 0, 0.1, 3.2, 0.1);
        const roof = new THREE.ConeGeometry(5.6, 2.6, 4, 1, true);
        roof.rotateY(Math.PI / 4);
        put(canvasB, roof, x, 4.5, z, 0, 1.1, 1, 1.45);
        put(canvasB, box, x, 3.25, z, 0, 6.2, 0.3, 8.2); // valance
        put(wood, box, x - side * 2.6, 0.55, z, ry, 7.2, 1.1, 0.7); // counter
        put(warm, box, x - side * 2.95, 1.12, z, ry, 7.2, 0.04, 0.5); // lit counter top
        put(glow, box, x - side * 3.05, 2.85, z, ry, 4, 0.5, 0.06); // glowing sign strip (no lettering)
        put(dark, box, x + side * 1.2, 1.0, z, ry, 6.5, 2, 1.2); // fridges and kegs behind
      }

    // ---- food stalls at the back, under a run of string lights ------------------------
    const stallsZ = 158;
    for (let i = -6; i <= 6; i++) {
      const x = i * 11;
      put(wood, box, x, 1.3, stallsZ, 0, 6, 2.6, 3.2);
      put(canvasB, box, x, 3.1, stallsZ - 0.6, 0, 6.4, 0.25, 4.4);
      put(warm, box, x, 1.6, stallsZ - 1.62, 0, 5, 1.0, 0.04); // the serving hatch, lit from inside
      put(dark, box, x, 0.5, stallsZ - 2.1, 0, 5.4, 1.0, 0.5); // counter shelf
    }

    // ---- merge into a few meshes ------------------------------------------------------
    const mats: [Bucket, THREE.Material][] = [
      [metal, new THREE.MeshStandardMaterial({ color: '#8b8f98', metalness: 0.85, roughness: 0.35 })],
      [canvasB, new THREE.MeshStandardMaterial({ color: '#d9d4c8', roughness: 0.92, side: THREE.DoubleSide })],
      [wood, new THREE.MeshStandardMaterial({ color: '#3a2a1e', roughness: 0.85 })],
      [warm, new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb46a').multiplyScalar(1.6), toneMapped: false })],
      [dark, new THREE.MeshStandardMaterial({ color: '#16161b', roughness: 0.7, metalness: 0.2 })],
      [glow, new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff3fa0').multiplyScalar(1.3), toneMapped: false })],
    ];
    for (const [b, m] of mats) {
      if (!b.length) continue;
      const geo = mergeGeometries(b.map((g) => (g.index ? g.toNonIndexed() : g)));
      b.forEach((g) => g.dispose());
      const mesh = new THREE.Mesh(geo, m);
      this.group.add(mesh);
      this.disposables.push(geo, m);
    }

    // ---- string lights over the food stalls ---------------------------------------------
    const bulbGeo = new THREE.SphereGeometry(0.09, 6, 4);
    const bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd28a').multiplyScalar(2), toneMapped: false });
    const runs = 3, per = 70;
    const bulbsN = runs * per + 24;
    this.bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, bulbsN);
    const m = new THREE.Matrix4();
    let k = 0;
    for (let r = 0; r < runs; r++)
      for (let i = 0; i < per; i++) {
        const t = i / (per - 1);
        const x = -70 + 140 * t;
        const sag = Math.sin(((t * 13) % 1) * Math.PI) * 0.9;
        this.bulbs.setMatrixAt(k++, m.makeTranslation(x, 4.6 - sag + r * 0.0, stallsZ - 4 - r * 3));
      }
    // ---- Ferris wheel in the distance ---------------------------------------------------
    const R = 18;
    this.wheel.position.set(-118, R + 3, 132);
    this.wheel.rotation.y = 0.6;
    const ring = new THREE.TorusGeometry(R, 0.25, 6, 64);
    const spoke = new THREE.BoxGeometry(0.15, R * 2, 0.15);
    const wheelMat = new THREE.MeshStandardMaterial({ color: '#c9ccd6', metalness: 0.8, roughness: 0.35 });
    const ringMesh = new THREE.Mesh(ring, wheelMat);
    this.wheel.add(ringMesh);
    for (let i = 0; i < 12; i++) {
      const s = new THREE.Mesh(spoke, wheelMat);
      s.rotation.z = (i / 12) * Math.PI;
      this.wheel.add(s);
    }
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      this.bulbs.setMatrixAt(k++, m.makeTranslation(0, 0, 0)); // placed every frame (they ride the wheel)
      this.wheel.userData.bulbAngles = [...(this.wheel.userData.bulbAngles ?? []), a];
    }
    this.bulbs.instanceMatrix.needsUpdate = true;
    this.bulbs.frustumCulled = false;
    const legs = new THREE.BoxGeometry(0.4, R + 4, 0.4);
    for (const sx of [-1, 1]) {
      const leg = new THREE.Mesh(legs, wheelMat);
      leg.position.set(-118 + sx * 6, (R + 4) / 2, 132);
      leg.rotation.z = sx * 0.28;
      leg.rotation.y = 0.6;
      this.group.add(leg);
    }
    this.group.add(this.wheel, this.bulbs);
    this.disposables.push(box, bulbGeo, bulbMat, ring, spoke, wheelMat, legs);
  }

  update(dt: number, beatPulse: number) {
    this.t += dt;
    this.wheel.rotation.z = this.t * 0.05;
    // the wheel's lights ride round with it
    const angles: number[] = this.wheel.userData.bulbAngles ?? [];
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const base = this.bulbs.count - angles.length;
    this.wheel.updateMatrixWorld();
    angles.forEach((a, i) => {
      const r = 18;
      p.set(Math.cos(a) * r, Math.sin(a) * r, 0).applyMatrix4(this.wheel.matrixWorld);
      const s = 2.2 + beatPulse * 0.8;
      this.bulbs.setMatrixAt(base + i, m.makeScale(s, s, s).setPosition(p));
    });
    this.bulbs.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.disposables.forEach((d) => d.dispose());
  }
}
