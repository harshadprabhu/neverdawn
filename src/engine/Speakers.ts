/**
 * Original, unbranded festival PA: hanging line arrays, ground subwoofer stacks, side fills.
 * No real manufacturer's name, logo or product design is used. Woofer cones physically pump
 * with the analysed bass level.
 *
 * The cabinet builder takes a `badge` texture so an authorised brand mark could later be
 * printed onto the cabinet face (as a decal on the grille), if a licence is ever obtained.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { grilleTexture } from './textures';

export class Speakers {
  readonly group = new THREE.Group();
  private readonly cones: THREE.Mesh[] = [];
  private readonly disposables: { dispose(): void }[] = [];

  constructor() {
    const body = new THREE.MeshStandardMaterial({ color: '#111116', metalness: 0.2, roughness: 0.7 });
    const grille = grilleTexture();
    const grilleMat = new THREE.MeshStandardMaterial({ map: grille, metalness: 0.7, roughness: 0.45, color: '#9a9aa8' });
    const coneMat = new THREE.MeshStandardMaterial({ color: '#0a0a0c', roughness: 0.9, metalness: 0 });
    const rimMat = new THREE.MeshStandardMaterial({ color: '#2c2c33', metalness: 0.8, roughness: 0.3 });
    const rigMat = new THREE.MeshStandardMaterial({ color: '#3a3a44', metalness: 0.9, roughness: 0.3 });
    this.disposables.push(body, grille, grilleMat, coneMat, rimMat, rigMat);

    const lineBody = new RoundedBoxGeometry(1.5, 0.42, 0.75, 2, 0.04);
    const lineFace = new THREE.PlaneGeometry(1.42, 0.34);
    const subBody = new RoundedBoxGeometry(1.4, 0.75, 1.0, 2, 0.05);
    const coneGeo = new THREE.ConeGeometry(0.28, 0.12, 32, 1, true);
    coneGeo.rotateX(Math.PI / 2);
    const capGeo = new THREE.SphereGeometry(0.07, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    capGeo.rotateX(Math.PI / 2);
    const rimGeo = new THREE.TorusGeometry(0.3, 0.025, 8, 32);
    const chain = new THREE.CylinderGeometry(0.02, 0.02, 1, 6);
    this.disposables.push(lineBody, lineFace, subBody, coneGeo, capGeo, rimGeo, chain);

    // Hanging line arrays, curved (J-shape) toward the audience
    // [x, top y, z, turn toward the crowd, boxes, scale]: main hangs, then two festival-size outer hangs
    const HANGS: [number, number, number, number, number, number][] = [
      [18.6, 17.5, -11.8, 0.22, 16, 1.35],
      [30.5, 31, -14, 0.34, 16, 2.05],
      [44, 37, -19, 0.45, 18, 2.25],
    ];
    // line-array boxes are drawn as instances: hundreds of cabinets for a handful of draws
    const staticRig = new THREE.Group();
    const mastParts: THREE.Mesh[] = [];
    for (const [hx, hy, hz, turn, boxes, sc] of HANGS)
    for (const side of [-1, 1]) {
      const arr = new THREE.Group();
      arr.position.set(side * hx, hy, hz);
      arr.rotation.y = side * -turn;
      arr.scale.setScalar(sc);
      if (sc > 1) {
        // steel mast and boom the outer arrays hang from
        const mast = new THREE.Mesh(chain, rigMat);
        mast.scale.set(14, hy + 2, 14);
        mast.position.set(side * (hx + 2.6 * sc), (hy + 2) / 2, hz - 1.2);
        const boom = new THREE.Mesh(chain, rigMat);
        boom.scale.set(10, 3.4 * sc, 10);
        boom.rotation.z = Math.PI / 2;
        boom.position.set(side * (hx + 1.0 * sc), hy + 1.2, hz - 1.2);
        mastParts.push(mast, boom);
      }
      let y = 0, tilt = 0;
      for (let i = 0; i < boxes; i++) {
        const box = new THREE.Group();
        tilt += i < boxes * 0.45 ? 0.012 : 0.05;
        y -= 0.44;
        box.position.set(0, y, Math.sin(tilt) * 0.6);
        box.rotation.x = tilt;
        const b = new THREE.Mesh(lineBody, body);
        const f = new THREE.Mesh(lineFace, grilleMat);
        f.position.z = 0.376;
        box.add(b, f);
        arr.add(box);
      }
      arr.userData.instanced = true;
      for (const cx of [-0.6, 0.6]) {
        const c = new THREE.Mesh(chain, rigMat);
        c.scale.y = 1.2;
        c.position.set(cx, 0.6, 0);
        arr.add(c);
      }
      staticRig.add(arr);
    }
    for (const m of mastParts) this.group.add(m);

    // a long front row of subwoofers across the whole stage front, three high
    const subFaceTex = subFaceTexture();
    const subFaceMat = new THREE.MeshStandardMaterial({ map: subFaceTex, roughness: 0.75, metalness: 0.2 });
    const subFace = new THREE.PlaneGeometry(1.36, 0.71);
    this.disposables.push(subFaceTex, subFaceMat, subFace);
    for (let x = -21.7; x <= 21.8; x += 1.45) {
      if (Math.abs(x) < 6) continue; // leave the centre open for the view of the DJ
      for (let h = 0; h < 3; h++) {
        const g = new THREE.Group();
        g.position.set(x, 0.38 + h * 0.76, -8.9);
        const f = new THREE.Mesh(subFace, subFaceMat);
        f.position.z = 0.505;
        g.add(new THREE.Mesh(subBody, body), f);
        staticRig.add(g);
      }
    }

    // delay towers out in the crowd, so the back of the field gets the sound too
    const truss = new THREE.BoxGeometry(0.7, 1, 0.7);
    this.disposables.push(truss);
    for (const [tx, tz] of [[-24, 42], [24, 42], [-30, 92], [30, 92]] as [number, number][]) {
      const tower = new THREE.Group();
      tower.position.set(tx, 0, tz);
      const pole = new THREE.Mesh(truss, rigMat);
      pole.scale.y = 17;
      pole.position.y = 8.5;
      const base = new THREE.Mesh(truss, body);
      base.scale.set(3.2, 1.2, 3.2);
      base.position.y = 0.6;
      const arm = new THREE.Mesh(truss, rigMat);
      arm.scale.set(0.5, 0.5, 3);
      arm.position.set(0, 16.8, 1.2);
      tower.add(pole, base, arm);
      const arr = new THREE.Group();
      arr.position.set(0, 16.4, 2.6);
      arr.scale.setScalar(1.5);
      let y = 0, tilt = 0;
      for (let i = 0; i < 10; i++) {
        tilt += i < 4 ? 0.015 : 0.06;
        y -= 0.44;
        const box = new THREE.Group();
        box.position.set(0, y, Math.sin(tilt) * 0.6);
        box.rotation.x = tilt;
        const f = new THREE.Mesh(lineFace, grilleMat);
        f.position.z = 0.376;
        box.add(new THREE.Mesh(lineBody, body), f);
        arr.add(box);
      }
      tower.add(arr);
      staticRig.add(tower);
    }
    this.group.add(instancify(staticRig));

    // Ground subwoofer stacks in front of the stage, behind the barrier
    const cab = (w: THREE.Vector3, rotY: number) => {
      const g = new THREE.Group();
      g.position.copy(w);
      g.rotation.y = rotY;
      g.add(new THREE.Mesh(subBody, body));
      for (const dx of [-0.33, 0.33]) {
        const cone = new THREE.Mesh(coneGeo, coneMat);
        cone.position.set(dx, 0, 0.46);
        const cap = new THREE.Mesh(capGeo, rimMat);
        cap.position.set(0, 0, 0.0);
        cone.add(cap);
        const rim = new THREE.Mesh(rimGeo, rimMat);
        rim.position.set(dx, 0, 0.51);
        g.add(cone, rim);
        this.cones.push(cone);
      }
      this.group.add(g);
    };
    for (const x of [-14, -9.5, 9.5, 14]) {
      for (let s = 0; s < 2; s++) cab(new THREE.Vector3(x, 0.38 + s * 0.76, -9.6), 0);
    }
    // a wall of subwoofers along both sides of the stage front, two high
    for (const side of [-1, 1]) {
      for (let k = 0; k < 4; k++)
        for (let s = 0; s < 2; s++) cab(new THREE.Vector3(side * (24 + k * 1.45), 0.38 + s * 0.76, -10.2 - k * 0.35), side * -0.15);
    }
    // Side fills on the stage deck, angled toward the DJ booth and front rows
    for (const side of [-1, 1]) {
      for (let s = 0; s < 2; s++) cab(new THREE.Vector3(side * 15.5, 2.2 + 0.38 + s * 0.76, -13), side * -0.5);
    }
  }

  update(bass: number, beatPulse: number) {
    // driver excursion follows the bass level (a few cm, like a real sub)
    const ex = 0.02 + bass * 0.06 + beatPulse * 0.03;
    for (let i = 0; i < this.cones.length; i++) this.cones[i].scale.z = 1 + ex * 8 * (i % 2 ? 0.94 : 1);
  }

  dispose() {
    this.disposables.forEach((d) => d.dispose());
  }
}

/** Merge every mesh in a static group into one instanced mesh per geometry and material. */
function instancify(src: THREE.Group): THREE.Group {
  src.updateMatrixWorld(true);
  const buckets = new Map<string, { geo: THREE.BufferGeometry; mat: THREE.Material; list: THREE.Matrix4[] }>();
  src.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.Material;
    const key = m.geometry.uuid + mat.uuid;
    const b = buckets.get(key) ?? { geo: m.geometry, mat, list: [] };
    b.list.push(m.matrixWorld.clone());
    buckets.set(key, b);
  });
  const out = new THREE.Group();
  for (const { geo, mat, list } of buckets.values()) {
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((mx, i) => im.setMatrixAt(i, mx));
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    out.add(im);
  }
  return out;
}

/** Subwoofer front: two black cones behind a dark mesh grille, drawn once into a texture. */
function subFaceTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 134;
  const g = c.getContext('2d')!;
  g.fillStyle = '#121216';
  g.fillRect(0, 0, 256, 134);
  for (const cx of [68, 188]) {
    const grd = g.createRadialGradient(cx, 67, 6, cx, 67, 58);
    grd.addColorStop(0, '#3a3a42');
    grd.addColorStop(0.18, '#0b0b0d');
    grd.addColorStop(0.85, '#18181c');
    grd.addColorStop(0.92, '#4a4a52');
    grd.addColorStop(1, '#121216');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(cx, 67, 58, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = 'rgba(0,0,0,0.35)';
  for (let y = 0; y < 134; y += 4) for (let x = (y / 4) % 2 ? 2 : 0; x < 256; x += 4) g.fillRect(x, y, 2, 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
