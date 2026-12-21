/**
 * DJ booth with working-looking equipment: two media players with spinning jog wheels and
 * waveform screens, a two-channel mixer with knobs, channel faders, a crossfader and level
 * meters driven by the real signal. The performer's hands write to `controls`; the booth
 * moves the matching parts so knobs turn and faders slide under the hands.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { makeLedMaterial, STAGE } from './Stage';
import type { Show } from './show';
import type { AudioFeatures } from '../audio/Analyzer';

const TOP = STAGE.floorY + 1.0; // booth table height

export interface BoothControls {
  /** extra jog rotation added by the hands (radians) */
  jogNudge: [number, number];
  /** filter knob per channel, -1..1 */
  filter: [number, number];
  /** low EQ per channel, -1..1 */
  eqLow: [number, number];
  /** channel faders 0..1 */
  fader: [number, number];
  /** crossfader -1..1 */
  xfader: number;
}

export class Booth {
  readonly group = new THREE.Group();
  readonly controls: BoothControls = { jogNudge: [0, 0], filter: [0, 0], eqLow: [0, 0], fader: [0.85, 0.85], xfader: 0 };
  /** world-space touch points for the performer's hands */
  readonly points = {
    jog: [new THREE.Vector3(), new THREE.Vector3()] as [THREE.Vector3, THREE.Vector3],
    filter: [new THREE.Vector3(), new THREE.Vector3()] as [THREE.Vector3, THREE.Vector3],
    eqLow: [new THREE.Vector3(), new THREE.Vector3()] as [THREE.Vector3, THREE.Vector3],
    fader: [new THREE.Vector3(), new THREE.Vector3()] as [THREE.Vector3, THREE.Vector3],
    xfader: new THREE.Vector3(),
    top: TOP,
  };
  private readonly jogs: THREE.Object3D[] = [];
  private jogAngle = [0, 0];
  private readonly knobs: { filter: THREE.Object3D[]; eqLow: THREE.Object3D[]; others: THREE.Object3D[] } = { filter: [], eqLow: [], others: [] };
  private readonly faders: THREE.Object3D[] = [];
  private xfaderCap!: THREE.Object3D;
  private readonly meters: THREE.InstancedMesh;
  private readonly meterColor = new THREE.Color();
  private readonly screenMats: THREE.ShaderMaterial[] = [];
  private readonly ringMats: THREE.MeshStandardMaterial[] = [];
  private readonly disposables: { dispose(): void }[] = [];
  readonly facade: THREE.ShaderMaterial;

  constructor(show: Show, ledText: string) {
    const g = this.group;
    const cz = STAGE.boothZ;
    const shell = new THREE.MeshStandardMaterial({ color: '#0b0b10', metalness: 0.5, roughness: 0.35 });
    const gear = new THREE.MeshStandardMaterial({ color: '#17171d', metalness: 0.6, roughness: 0.4 });
    const gearTop = new THREE.MeshStandardMaterial({ color: '#232329', metalness: 0.75, roughness: 0.3 });
    const knobMat = new THREE.MeshStandardMaterial({ color: '#0d0d10', metalness: 0.3, roughness: 0.5 });
    const capMat = new THREE.MeshStandardMaterial({ color: '#d9d9e2', metalness: 0.4, roughness: 0.35 });
    this.disposables.push(shell, gear, gearTop, knobMat, capMat);

    // Booth body and LED front
    const body = new THREE.Mesh(new RoundedBoxGeometry(2.6, 1.0, 0.75, 3, 0.05), shell);
    body.position.set(0, STAGE.floorY + 0.5, cz - 0.05);
    g.add(body);
    this.facade = makeLedMaterial(show, { cols: 104, rows: 36, aspect: 2.6 / 0.9, text: ledText, brightness: 1.1 });
    this.facade.uniforms.uMix.value.set(0.2, 0.9, 0.3, 0);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 0.88), this.facade);
    front.position.set(0, STAGE.floorY + 0.5, cz + 0.335);
    g.add(front);
    this.disposables.push(body.geometry, front.geometry);

    // Media players
    const playerBody = new RoundedBoxGeometry(0.33, 0.1, 0.42, 2, 0.015);
    const jogGeo = new THREE.CylinderGeometry(0.105, 0.11, 0.03, 40);
    const jogRing = new THREE.TorusGeometry(0.112, 0.006, 6, 40);
    jogRing.rotateX(Math.PI / 2);
    const marker = new THREE.BoxGeometry(0.012, 0.006, 0.07);
    const btn = new THREE.CylinderGeometry(0.018, 0.018, 0.01, 16);
    const screenGeo = new THREE.PlaneGeometry(0.2, 0.11);
    this.disposables.push(playerBody, jogGeo, jogRing, marker, btn, screenGeo);
    for (let i = 0; i < 2; i++) {
      const x = i === 0 ? -0.37 : 0.37;
      const p = new THREE.Group();
      p.position.set(x, TOP + 0.05, cz - 0.18);
      p.add(new THREE.Mesh(playerBody, gear));
      // jog wheel
      const jog = new THREE.Group();
      jog.position.set(0, 0.065, -0.07);
      const disc = new THREE.Mesh(jogGeo, gearTop);
      const ringMat = new THREE.MeshStandardMaterial({ color: '#000', emissive: '#4f7dff', emissiveIntensity: 2 });
      this.ringMats.push(ringMat);
      const ring = new THREE.Mesh(jogRing, ringMat);
      ring.position.y = 0.012;
      const mk = new THREE.Mesh(marker, capMat);
      mk.position.set(0, 0.018, 0.06);
      jog.add(disc, ring, mk);
      p.add(jog);
      this.jogs.push(jog);
      // play / cue
      const playMat = new THREE.MeshStandardMaterial({ color: '#000', emissive: '#29ff8a', emissiveIntensity: 1.5 });
      const cueMat = new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ffae29', emissiveIntensity: 1.5 });
      const play = new THREE.Mesh(btn, playMat);
      play.position.set(-0.12, 0.055, -0.17);
      const cue = new THREE.Mesh(btn, cueMat);
      cue.position.set(-0.12, 0.055, -0.12);
      p.add(play, cue);
      this.disposables.push(ringMat, playMat, cueMat);
      // screen (faces the DJ, tilted)
      const sm = new THREE.ShaderMaterial({
        uniforms: { ...show.u, uSide: { value: i } },
        vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
        fragmentShader: /* glsl */ `
          uniform sampler2D uSpec; uniform float uTime,uSide,uBeat; uniform vec3 uColB,uColC; varying vec2 vUv;
          void main(){
            float x = fract(vUv.x*0.5 + uTime*0.08 + uSide*0.37);
            float s = texture2D(uSpec, vec2(0.05+0.6*abs(sin(x*37.0)), 0.5)).r;
            float w = step(abs(vUv.y-0.5)*2.0, s*0.9);
            float head = step(abs(vUv.x-0.5), 0.004);
            vec3 c = mix(uColB, uColC, vUv.x)*w*0.9 + vec3(1.0,0.2,0.2)*head + vec3(0.02,0.03,0.06);
            gl_FragColor = vec4(c*1.6, 1.0);
          }`,
      });
      this.screenMats.push(sm);
      const scr = new THREE.Mesh(screenGeo, sm);
      scr.position.set(0, 0.075, 0.13);
      scr.rotation.x = -Math.PI / 2 + 0.6;
      scr.rotation.y = Math.PI; // readable from the DJ side
      scr.rotation.z = Math.PI;
      p.add(scr);
      g.add(p);
      p.updateMatrixWorld(true);
      this.points.jog[i] = jog.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.03, 0));
    }

    // Mixer
    const mixer = new THREE.Group();
    mixer.position.set(0, TOP + 0.05, cz - 0.18);
    mixer.add(new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.1, 0.42, 2, 0.015), gear));
    const knobGeo = new THREE.CylinderGeometry(0.014, 0.016, 0.025, 20);
    const knobLine = new THREE.BoxGeometry(0.003, 0.003, 0.012);
    const faderTrack = new THREE.BoxGeometry(0.006, 0.002, 0.1);
    const faderCap = new RoundedBoxGeometry(0.03, 0.022, 0.014, 2, 0.004);
    this.disposables.push(knobGeo, knobLine, faderTrack, faderCap);
    const trackMat = new THREE.MeshBasicMaterial({ color: '#000' });
    this.disposables.push(trackMat);
    const mkKnob = (x: number, z: number, colored = false) => {
      const k = new THREE.Group();
      k.position.set(x, 0.062, z);
      k.add(new THREE.Mesh(knobGeo, knobMat));
      const l = new THREE.Mesh(knobLine, colored ? new THREE.MeshBasicMaterial({ color: '#ff3fbf' }) : capMat);
      l.position.set(0, 0.013, -0.006);
      k.add(l);
      mixer.add(k);
      return k;
    };
    for (let ch = 0; ch < 2; ch++) {
      const x = ch === 0 ? -0.065 : 0.065;
      // gain, hi, mid (others) ; low (eqLow) ; filter
      for (const z of [0.17, 0.12, 0.07]) this.knobs.others.push(mkKnob(x, z));
      this.knobs.eqLow.push(mkKnob(x, 0.02));
      this.knobs.filter.push(mkKnob(x, -0.035, true));
      const tr = new THREE.Mesh(faderTrack, trackMat);
      tr.position.set(x, 0.051, -0.11);
      mixer.add(tr);
      const cap = new THREE.Mesh(faderCap, capMat);
      cap.position.set(x, 0.06, -0.11);
      mixer.add(cap);
      this.faders.push(cap);
    }
    const xt = new THREE.Mesh(faderTrack, trackMat);
    xt.rotation.y = Math.PI / 2;
    xt.position.set(0, 0.051, -0.18);
    mixer.add(xt);
    this.xfaderCap = new THREE.Mesh(faderCap, capMat);
    this.xfaderCap.rotation.y = Math.PI / 2;
    this.xfaderCap.position.set(0, 0.06, -0.18);
    mixer.add(this.xfaderCap);

    // Level meters: 2 x 12 LEDs, coloured green → amber → red
    const ledGeo = new THREE.BoxGeometry(0.008, 0.004, 0.006);
    const ledMat = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
    this.meters = new THREE.InstancedMesh(ledGeo, ledMat, 24);
    const m = new THREE.Matrix4();
    for (let ch = 0; ch < 2; ch++)
      for (let i = 0; i < 12; i++) {
        m.makeTranslation(ch === 0 ? -0.012 : 0.012, 0.052, -0.06 + i * 0.01 + 0.12);
        this.meters.setMatrixAt(ch * 12 + i, m);
        this.meters.setColorAt(ch * 12 + i, new THREE.Color(0, 0, 0));
      }
    mixer.add(this.meters);
    this.disposables.push(ledGeo, ledMat);
    g.add(mixer);
    mixer.updateMatrixWorld(true);
    for (let ch = 0; ch < 2; ch++) {
      this.points.filter[ch] = this.knobs.filter[ch].getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.03, 0));
      this.points.eqLow[ch] = this.knobs.eqLow[ch].getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.03, 0));
      this.points.fader[ch] = this.faders[ch].getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.025, 0));
    }
    this.points.xfader = this.xfaderCap.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.025, 0));

    // Booth monitors (original, unbranded) angled at the DJ
    const monBody = new RoundedBoxGeometry(0.5, 0.36, 0.42, 2, 0.03);
    const monMat = new THREE.MeshStandardMaterial({ color: '#121217', roughness: 0.6, metalness: 0.2 });
    this.disposables.push(monBody, monMat);
    for (const side of [-1, 1]) {
      const mon = new THREE.Mesh(monBody, monMat);
      mon.position.set(side * 1.65, STAGE.floorY + 1.18, cz - 0.2);
      mon.rotation.y = side * 2.6;
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 1.0, 8), gearTop);
      stand.position.set(side * 1.65, STAGE.floorY + 0.5, cz - 0.2);
      mon.userData.keep = stand.userData.keep = true;
      g.add(mon, stand);
      this.disposables.push(stand.geometry);
    }
  }

  private studio: {
    root: THREE.Object3D;
    jogs: THREE.Object3D[];
    filter: THREE.Object3D[];
    low: THREE.Object3D[];
    faders: THREE.Object3D[];
    faderZ: number[];
    xfader: THREE.Object3D | null;
    xfaderX: number;
    meters: THREE.Object3D[][];
    rings: THREE.MeshStandardMaterial[];
  } | null = null;
  private readonly legacy: THREE.Object3D[] = [];

  /**
   * Swap in the Blender-built booth (road case, two players, four-channel mixer). The hands
   * keep working: the touch points move onto the new jog wheels, filter knobs and faders.
   */
  setStudio(scene: THREE.Object3D) {
    const root = scene.clone(true);
    root.position.set(0, STAGE.floorY, STAGE.boothZ - 0.05);
    for (const o of this.group.children) if (!o.userData.keep) { o.visible = false; this.legacy.push(o); }
    this.group.add(root);
    root.updateMatrixWorld(true);
    const byName = (n: string) => root.getObjectByName(n) ?? null;
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      if (o.name === 'Facade' || (m.material as THREE.Material).name === 'LED_Facade') m.material = this.facade;
    });
    const worldX = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3()).x;
    // order every pair by position along the table, matching the original layout (index 0 at -x)
    const pair = (a: string, b: string) => [byName(a), byName(b)].filter((o): o is THREE.Object3D => !!o).sort((p, q) => worldX(p) - worldX(q));
    const jogs = pair('Player_L_Jog', 'Player_R_Jog');
    const filter = pair('Ch1_Filter', 'Ch4_Filter');
    const low = pair('Ch1_Low', 'Ch4_Low');
    const faders = pair('Ch1_Fader', 'Ch4_Fader');
    const rings: THREE.MeshStandardMaterial[] = [];
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && /LED_JogRing|LED_FilterRing/.test((m.material as THREE.Material).name)) {
        const mat = (m.material as THREE.MeshStandardMaterial).clone();
        m.material = mat;
        rings.push(mat);
        this.disposables.push(mat);
      }
    });
    const meters: THREE.Object3D[][] = [[], []];
    for (let i = 0; i < 15; i++) {
      const l = byName(`Meter_L_${String(i).padStart(2, '0')}`), r = byName(`Meter_R_${String(i).padStart(2, '0')}`);
      if (l) meters[0].push(l);
      if (r) meters[1].push(r);
    }
    const xfader = byName('XFader');
    this.studio = { root, jogs, filter, low, faders, faderZ: faders.map((f) => f.position.z), xfader, xfaderX: xfader?.position.x ?? 0, meters, rings };
    const up = (o: THREE.Object3D | undefined, dy: number, v: THREE.Vector3) => { if (o) v.copy(o.getWorldPosition(new THREE.Vector3())).y += dy; };
    for (let ch = 0; ch < 2; ch++) {
      up(jogs[ch], 0.03, this.points.jog[ch]);
      up(filter[ch], 0.03, this.points.filter[ch]);
      up(low[ch], 0.03, this.points.eqLow[ch]);
      up(faders[ch], 0.025, this.points.fader[ch]);
    }
    if (xfader) up(xfader, 0.025, this.points.xfader);
  }

  update(dt: number, f: AudioFeatures, colA: THREE.Color, colC: THREE.Color) {
    const c = this.controls;
    // players spin at ~33 rpm while music plays; hands add nudges and scratches
    const spin = f.level > 0.02 ? 3.5 : 0;
    for (let i = 0; i < 2; i++) {
      this.jogAngle[i] += spin * dt + c.jogNudge[i];
      c.jogNudge[i] = 0;
      this.jogs[i].rotation.y = -this.jogAngle[i];
      this.ringMats[i].emissive.copy(i === 0 ? colA : colC);
      this.ringMats[i].emissiveIntensity = 1.2 + f.beatPulse * 2.5;
      this.knobs.filter[i].rotation.y = -c.filter[i] * 2.3;
      this.knobs.eqLow[i].rotation.y = -c.eqLow[i] * 2.3;
      this.faders[i].position.z = -0.11 + (c.fader[i] - 0.5) * 0.08;
    }
    this.xfaderCap.position.x = c.xfader * 0.04;
    // meters from the actual signal
    const lv = [Math.min(1, f.bass * 0.6 + f.level * 0.6), Math.min(1, f.mid * 0.5 + f.level * 0.6)];
    for (let ch = 0; ch < 2; ch++) {
      const lit = Math.round(lv[ch] * 12);
      for (let i = 0; i < 12; i++) {
        if (i < lit) this.meterColor.setRGB(i > 9 ? 3 : i > 7 ? 3 : 0.3, i > 9 ? 0.2 : 2.2, 0.15);
        else this.meterColor.setRGB(0.02, 0.02, 0.02);
        this.meters.setColorAt(ch * 12 + i, this.meterColor);
      }
    }
    if (this.meters.instanceColor) this.meters.instanceColor.needsUpdate = true;
    const st = this.studio;
    if (st) {
      st.jogs.forEach((j, i) => (j.rotation.y = -this.jogAngle[i]));
      st.filter.forEach((k, i) => (k.rotation.y = -c.filter[i] * 2.3));
      st.low.forEach((k, i) => (k.rotation.y = -c.eqLow[i] * 2.3));
      st.faders.forEach((fd, i) => (fd.position.z = st.faderZ[i] + (0.5 - c.fader[i]) * 0.07));
      if (st.xfader) st.xfader.position.x = st.xfaderX + c.xfader * 0.04;
      st.meters.forEach((list, ch) => {
        const lit = Math.round(lv[ch] * list.length);
        list.forEach((o, i) => (o.visible = i < lit));
      });
      st.rings.forEach((m, i) => {
        m.emissive.copy(i % 2 ? colC : colA);
        m.emissiveIntensity = 1.2 + f.beatPulse * 2.5;
      });
    }
  }

  dispose() {
    this.disposables.forEach((d) => d.dispose());
    this.screenMats.forEach((m) => m.dispose());
    (this.facade.uniforms.uText.value as THREE.Texture).dispose();
    this.facade.dispose();
  }
}
