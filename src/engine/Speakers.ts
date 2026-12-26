/**
 * Original, unbranded festival PA: hanging line arrays, ground subwoofer stacks, side fills.
 * No real manufacturer's name, logo or product design is used. Woofer cones physically pump
 * with the analysed bass level.
 *
 * The cabinet builder takes a `badge` texture so an authorised brand mark could later be
 * printed onto the cabinet face (as a decal on the grille), if a licence is ever obtained.
 */
import * as THREE from 'three';
import { lighter } from './lod';
import { instancesOf, mergeByMaterial, place, standsStill, type MergedPart } from './studio';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { grilleTexture } from './textures';

export interface StudioBoxes { hang: MergedPart[]; sub: MergedPart[]; cones: MergedPart[] }

const _m = new THREE.Matrix4(), _out = new THREE.Matrix4();

export class Speakers {
  readonly group = new THREE.Group();
  private readonly cones: { mesh: THREE.InstancedMesh; at: THREE.Matrix4[] }[] = [];
  private readonly disposables: { dispose(): void }[] = [];
  private readonly hangPlaces: THREE.Matrix4[] = [];
  private readonly subPlaces: THREE.Matrix4[] = [];
  private hangGroup!: THREE.Group;
  private subGroup!: THREE.Group;
  private studioCones: THREE.InstancedMesh[] = [];
  /** everything here stands still but the cones, which are placed one by one below */
  private readonly moved: () => void;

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
    const hangRig = new THREE.Group();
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
      this.hangPlaces.push(place(side * hx, hy, hz, side * -turn, sc * 1.32));
      for (const cx of [-0.6, 0.6]) {
        const c = new THREE.Mesh(chain, rigMat);
        c.scale.y = 1.2;
        c.position.set(cx, 0.6, 0);
        arr.add(c);
      }
      hangRig.add(arr);
    }
    for (const m of mastParts) this.group.add(m);

    // a long front row of subwoofers across the whole stage front, three high
    const subRig = new THREE.Group();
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
        subRig.add(g);
        this.subPlaces.push(place(x, h * 0.64, -8.9 + 0.5));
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
      hangRig.add(arr);
      arr.position.set(tx, 16.4, tz + 2.6);
      this.hangPlaces.push(place(tx, 16.6, tz + 2.2, 0, 1.45));
      staticRig.add(tower);
    }
    this.group.add(instancify(staticRig));
    this.hangGroup = instancify(hangRig);
    this.subGroup = instancify(subRig);
    this.group.add(this.hangGroup, this.subGroup);

    // Ground subwoofer stacks in front of the stage, behind the barrier
    const cabRig = new THREE.Group(), coneAt: THREE.Matrix4[] = [];
    const cab = (w: THREE.Vector3, rotY: number) => {
      const g = new THREE.Group();
      g.position.copy(w);
      g.rotation.y = rotY;
      g.add(new THREE.Mesh(subBody, body));
      for (const dx of [-0.33, 0.33]) {
        const rim = new THREE.Mesh(rimGeo, rimMat);
        rim.position.set(dx, 0, 0.51);
        g.add(rim);
        g.updateMatrix();
        coneAt.push(new THREE.Matrix4().makeTranslation(dx, 0, 0.46).premultiply(g.matrix));
      }
      cabRig.add(g);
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
    this.group.add(instancify(cabRig));
    for (const [geo, mat] of [[coneGeo, coneMat], [capGeo, rimMat]] as const) {
      const mesh = new THREE.InstancedMesh(geo, mat, coneAt.length);
      coneAt.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.computeBoundingSphere();
      this.cones.push({ mesh, at: coneAt });
      this.group.add(mesh);
    }
    this.moved = standsStill(this.group);
  }

  /** the Blender-built line-array hang and double-18 sub, ready to be drawn many times with `share` of their triangles */
  static studio(hang: THREE.Object3D, sub: THREE.Object3D, share: number): StudioBoxes {
    const isCone = (m: THREE.Mesh) => /^Cone_[LR]$/.test(m.name) || /^Cone_[LR]$/.test(m.parent?.name ?? '');
    // (bolts and pins nobody sees from the field are most of them)
    const drawn = (parts: MergedPart[]) => {
      if (share < 1) for (const { geo } of parts) geo.setIndex(lighter(geo, share, 0.03));
      return parts;
    };
    return { hang: drawn(mergeByMaterial(hang)), sub: drawn(mergeByMaterial(sub, (m) => !isCone(m))), cones: drawn(mergeByMaterial(sub, isCone)) };
  }

  /** Swap the simple boxes for those. */
  setStudio(boxes: StudioBoxes) {
    this.group.remove(this.hangGroup, this.subGroup);
    // the cones move on their own: one instance per cone, pushed out with the bass
    this.studioCones = instancesOf(boxes.cones, this.subPlaces);
    // (a cone's parts move together: one list of places for all of them)
    for (const im of this.studioCones) im.instanceMatrix = this.studioCones[0].instanceMatrix;
    for (const im of [...instancesOf(boxes.hang, this.hangPlaces), ...instancesOf(boxes.sub, this.subPlaces), ...this.studioCones]) {
      this.group.add(im);
      this.disposables.push(im.geometry);
    }
    this.moved();
  }

  update(bass: number, beatPulse: number) {
    const m = _m;
    if (this.studioCones.length) {
      const push = 0.004 + bass * 0.02 + beatPulse * 0.012, im = this.studioCones[0];
      for (let i = 0; i < this.subPlaces.length; i++) im.setMatrixAt(i, m.copy(this.subPlaces[i]).multiply(_out.makeTranslation(0, 0, push * (i % 3 === 1 ? 0.92 : 1))));
      im.instanceMatrix.needsUpdate = true;
    }
    // driver excursion follows the bass level (a few cm, like a real sub)
    const ex = 0.02 + bass * 0.06 + beatPulse * 0.03;
    for (const { mesh, at } of this.cones) {
      for (let i = 0; i < at.length; i++) mesh.setMatrixAt(i, m.copy(at[i]).multiply(_out.makeScale(1, 1, 1 + ex * 8 * (i % 2 ? 0.94 : 1))));
      mesh.instanceMatrix.needsUpdate = true;
    }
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
