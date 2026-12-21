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
    for (const side of [-1, 1]) {
      const arr = new THREE.Group();
      arr.position.set(side * 18.3, 15.2, -11.8);
      arr.rotation.y = side * -0.22;
      let y = 0, tilt = 0;
      for (let i = 0; i < 11; i++) {
        const box = new THREE.Group();
        tilt += i < 5 ? 0.012 : 0.05;
        y -= 0.44;
        box.position.set(0, y, Math.sin(tilt) * 0.6);
        box.rotation.x = tilt;
        const b = new THREE.Mesh(lineBody, body);
        const f = new THREE.Mesh(lineFace, grilleMat);
        f.position.z = 0.376;
        box.add(b, f);
        arr.add(box);
      }
      for (const cx of [-0.6, 0.6]) {
        const c = new THREE.Mesh(chain, rigMat);
        c.scale.y = 1.2;
        c.position.set(cx, 0.6, 0);
        arr.add(c);
      }
      this.group.add(arr);
    }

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
