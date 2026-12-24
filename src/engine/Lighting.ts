/**
 * Show lighting: moving-head fixtures with volumetric beams, lasers, light pools on the
 * floor and crowd, and a few real scene lights for the stage and performer.
 *
 * Every look is chosen and driven by the analysis: sweeps in the groove, accelerating fans in
 * a build, converging beams with flashes on a drop, slow sky beams in a breakdown. Laser
 * intensity follows the high band (hats, risers); beam intensity follows bass and beats.
 */
import * as THREE from 'three';
import type { AudioFeatures } from '../audio/Analyzer';
import { MAX_POOLS, type Show } from './show';
import { FOCUS, STAGE } from './Stage';

const WHITE = new THREE.Color(1, 1, 1);
const LASER_GREEN = new THREE.Color('#2bff88');
const LASER_PINK = new THREE.Color('#ff3fbf');
const LASER_CYAN = new THREE.Color('#38e8ff');

const BEAM_LEN = 46;

function beamMaterial(show: Show) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color() }, uIntensity: { value: 0 }, uLen: { value: BEAM_LEN }, uTime: show.u.uTime },
    vertexShader: /* glsl */ `
      varying float vD; varying vec3 vN; varying vec3 vV; varying vec3 vW;
      uniform float uLen;
      void main(){
        vD = length(position) / uLen;
        vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - w.xyz);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uIntensity, uTime; varying float vD; varying vec3 vN; varying vec3 vV; varying vec3 vW;
      void main(){
        float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
        float fall = pow(1.0 - clamp(vD,0.0,1.0), 1.4);
        float haze = 0.75 + 0.25*sin(vW.y*0.9 + vW.x*0.4 + uTime*0.7);
        float nearFade = smoothstep(0.0, 0.02, vD);
        float a = uIntensity * edge * fall * haze * nearFade;
        // fade beams where they cross the ground so they never look like they pierce the floor
        a *= smoothstep(-0.2, 1.2, vW.y);
        gl_FragColor = vec4(uColor * a, a);
      }`,
  });
}

interface Fixture {
  group: THREE.Group; // positioned base
  head: THREE.Object3D; // aims
  beam: THREE.Mesh;
  lens: THREE.MeshStandardMaterial;
  mat: THREE.ShaderMaterial;
  kind: 'truss' | 'floor' | 'tower' | 'sky';
  index: number;
  dir: THREE.Vector3; // current aim (smoothed)
  color: THREE.Color;
  intensity: number;
  halfAngle: number;
}

interface Laser {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  origin: THREE.Vector3;
  index: number;
  dir: THREE.Vector3;
}

export class Lighting {
  readonly group = new THREE.Group();
  private readonly fixtures: Fixture[] = [];
  private readonly lasers: Laser[] = [];
  private readonly stageLights: THREE.PointLight[] = [];
  private readonly keyLight: THREE.SpotLight;
  private readonly hemi: THREE.HemisphereLight;
  private readonly disposables: { dispose(): void }[] = [];
  private pattern = 0;
  private lastBlock = -1;
  private sweepT = 0;
  private readonly tmp = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private bandOn = false;
  /** the follow spot on whoever leads, and the coloured lamp behind them that draws the edge of hair and shoulders */
  private readonly follow = new THREE.SpotLight('#fff1e2', 0, 46, 0.085, 0.55, 1);
  private readonly back = new THREE.SpotLight('#ffffff', 0, 26, 0.5, 0.7, 1);
  private readonly shaft: THREE.Mesh<THREE.ConeGeometry, THREE.ShaderMaterial>;
  readonly star = new THREE.Vector3(0, STAGE.floorY + 1.5, -15);
  /** how bright the follow spot is now, 0 to 1 (the floor shows its pool) */
  spot = 0;
  /** the picture shows the whole stage: more light from the front, so that the ones who don't lead are seen from there too */
  wide = false;
  private wash = 0;

  constructor(private readonly show: Show, beamCount: number, laserCount: number, shadows = false) {
    // ---- real lights (few, so mobile GPUs cope) --------------------------------
    this.hemi = new THREE.HemisphereLight('#3a3560', '#050308', 0.6);
    this.group.add(this.hemi);
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight('#7b2cff', 40, 40, 1.6);
      l.position.set((i - 1) * 9, 7, -19.5);
      this.group.add(l);
      this.stageLights.push(l);
    }
    this.keyLight = new THREE.SpotLight('#e8e4ff', 220, 30, 0.22, 0.6, 1.4);
    this.keyLight.position.set(0, 12, -6);
    this.keyLight.target.position.set(0, STAGE.floorY + 1.4, STAGE.djZ);
    this.group.add(this.keyLight, this.keyLight.target);
    this.follow.position.set(-9, 15.2, 7);
    this.group.add(this.follow, this.follow.target, this.back, this.back.target);
    if (shadows) {
      this.keyLight.castShadow = true;
      this.keyLight.shadow.mapSize.set(1024, 1024);
      this.keyLight.shadow.camera.near = 4;
      this.keyLight.shadow.normalBias = 0.03;
      this.keyLight.shadow.radius = 5;
    }
    // the follow spot's beam in the haze
    const shaftGeo = new THREE.ConeGeometry(1, 1, 32, 1, true).translate(0, -0.5, 0).rotateX(-Math.PI / 2);
    this.shaft = new THREE.Mesh(shaftGeo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uOn: { value: 0 }, uTime: show.u.uTime },
      vertexShader: 'varying float vZ; varying vec3 vN, vV, vW; void main(){ vZ = position.z; vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; vec4 m = viewMatrix*w; vN = normalize(normalMatrix*normal); vV = normalize(-m.xyz); gl_Position = projectionMatrix*m; }',
      fragmentShader: 'uniform float uOn, uTime; varying float vZ; varying vec3 vN, vV, vW; void main(){ float soft = pow(abs(dot(normalize(vN), normalize(vV))), 2.2); float smoke = 0.7 + 0.3*sin(vW.x*1.3 + vW.y*0.9 + uTime*0.6)*sin(vW.z*0.8 - uTime*0.4); gl_FragColor = vec4(vec3(1.0,0.95,0.88)*uOn*soft*smoke*(1.0-0.75*vZ), 1.0); }',
    }));
    this.shaft.frustumCulled = false;
    this.group.add(this.shaft);
    this.disposables.push(shaftGeo, this.shaft.material);

    // ---- moving heads -----------------------------------------------------------
    const yokeGeo = new THREE.BoxGeometry(0.38, 0.08, 0.2);
    const armGeo = new THREE.BoxGeometry(0.05, 0.32, 0.12);
    const headGeo = new THREE.CylinderGeometry(0.15, 0.18, 0.42, 16);
    headGeo.rotateX(Math.PI / 2);
    const lensGeo = new THREE.CircleGeometry(0.13, 20);
    const beamGeo = new THREE.ConeGeometry(1, BEAM_LEN, 24, 1, true);
    beamGeo.translate(0, -BEAM_LEN / 2, 0); // tip at origin, opens along -y
    beamGeo.rotateX(-Math.PI / 2); // now opens along +z
    const bodyMat = new THREE.MeshStandardMaterial({ color: '#1a1a20', metalness: 0.7, roughness: 0.35 });
    this.disposables.push(yokeGeo, armGeo, headGeo, lensGeo, beamGeo, bodyMat);

    const slots: { pos: THREE.Vector3; kind: Fixture['kind']; hang: boolean }[] = [];
    const trussN = Math.max(4, Math.round(beamCount * 0.45));
    for (let i = 0; i < trussN; i++) slots.push({ pos: new THREE.Vector3(-18 + (36 * i) / (trussN - 1), 15.55, -11.2), kind: 'truss', hang: true });
    const floorN = Math.max(2, Math.round(beamCount * 0.35));
    for (let i = 0; i < floorN; i++) slots.push({ pos: new THREE.Vector3(-14 + (28 * i) / Math.max(1, floorN - 1), STAGE.floorY + 0.2, -21.4), kind: 'floor', hang: false });
    const towerN = beamCount >= 12 ? 4 : 2;
    for (let i = 0; i < towerN; i++) slots.push({ pos: new THREE.Vector3(i % 2 ? 16 : -16, 9.3, 14 + (i >= 2 ? 0.6 : -0.6)), kind: 'tower', hang: false });
    // searchlights far behind the stage
    for (let i = 0; i < 2; i++) slots.push({ pos: new THREE.Vector3(i ? 30 : -30, 0.5, -40), kind: 'sky', hang: false });

    slots.forEach((sl, index) => {
      const group = new THREE.Group();
      group.position.copy(sl.pos);
      const yoke = new THREE.Mesh(yokeGeo, bodyMat);
      yoke.position.y = sl.hang ? 0.05 : -0.05;
      group.add(yoke);
      for (const s of [-1, 1]) {
        const arm = new THREE.Mesh(armGeo, bodyMat);
        arm.position.set(s * 0.2, sl.hang ? -0.12 : 0.12, 0);
        group.add(arm);
      }
      const head = new THREE.Object3D();
      head.position.y = sl.hang ? -0.25 : 0.25;
      head.add(new THREE.Mesh(headGeo, bodyMat));
      const lens = new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ffffff', emissiveIntensity: 0 });
      const lm = new THREE.Mesh(lensGeo, lens);
      lm.position.z = 0.215;
      head.add(lm);
      const mat = beamMaterial(show);
      const beam = new THREE.Mesh(beamGeo, mat);
      beam.position.z = 0.2;
      const half = sl.kind === 'sky' ? 0.035 : sl.kind === 'tower' ? 0.06 : 0.05;
      // cone geometry has radius 1 at length BEAM_LEN, so scale the opening to the beam angle
      beam.scale.set(Math.tan(half) * BEAM_LEN, Math.tan(half) * BEAM_LEN, sl.kind === 'sky' ? 4 : 1);
      beam.frustumCulled = false;
      head.add(beam);
      group.add(head);
      this.group.add(group);
      this.fixtures.push({
        group, head, beam, lens, mat, kind: sl.kind, index, dir: new THREE.Vector3(0, -1, 0.3).normalize(),
        color: new THREE.Color(), intensity: 0, halfAngle: half,
      });
      this.disposables.push(lens, mat);
    });

    // ---- lasers ---------------------------------------------------------------
    const laserGeo = new THREE.CylinderGeometry(0.018, 0.018, 1, 5, 1, true);
    laserGeo.translate(0, 0.5, 0);
    laserGeo.rotateX(Math.PI / 2); // along +z from origin
    this.disposables.push(laserGeo);
    for (let i = 0; i < laserCount; i++) {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uColor: { value: new THREE.Color('#2bff88') }, uIntensity: { value: 0 } },
        vertexShader: `varying float vZ; void main(){ vZ = position.z; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
        fragmentShader: `uniform vec3 uColor; uniform float uIntensity; varying float vZ; void main(){ float a = uIntensity*(1.0 - 0.6*vZ); gl_FragColor = vec4(uColor*a*3.0, a); }`,
      });
      const mesh = new THREE.Mesh(laserGeo, mat);
      mesh.frustumCulled = false;
      const top = i % 3 === 2;
      const origin = top
        ? new THREE.Vector3(-12 + 24 * ((i / 3) % 1), 15.2, -11.4)
        : new THREE.Vector3(-17 + (34 * i) / Math.max(1, laserCount - 1), STAGE.floorY + 0.15, STAGE.frontZ - 0.25);
      mesh.position.copy(origin);
      mesh.scale.set(1, 1, 70);
      this.group.add(mesh);
      this.lasers.push({ mesh, mat, origin, index: i, dir: new THREE.Vector3(0, 0, 1) });
      this.disposables.push(mat);
    }
  }

  private aim(fx: Fixture, f: AudioFeatures, time: number, out: THREE.Vector3) {
    const i = fx.index;
    const e = f.energy;
    const sp = 0.25 + 1.4 * e + (f.state === 'build' ? 2.0 * f.buildUp : 0);
    const t = this.sweepT * sp;
    const p = fx.group.position;
    switch (fx.kind) {
      case 'sky': {
        const a = time * 0.15 + i * 1.7;
        return out.set(Math.sin(a) * 0.35, 1, Math.cos(a) * 0.2 + 0.05).normalize();
      }
      case 'floor': {
        // fans up and out of the stage
        if (f.state === 'breakdown' || f.state === 'calm') {
          const a = time * 0.3 + i * 0.9;
          return out.set(Math.sin(a) * 0.25, 1, 0.15 + Math.cos(a) * 0.1).normalize();
        }
        const spread = this.pattern % 2 === 0 ? 0.9 : 0.45;
        const k = (i / 5) % 1;
        const fan = (k - 0.5) * 2 * spread * Math.sin(t * 0.8 + (this.pattern === 3 ? i : 0));
        return out.set(fan, 0.9 + 0.3 * Math.sin(t + i), 0.55 + 0.35 * Math.cos(t * 0.6 + i)).normalize();
      }
      case 'tower': {
        const tx = Math.sin(t * 0.7 + i * 2) * 10;
        this.target.set(tx, STAGE.floorY + 6 + Math.sin(t + i) * 4, -18);
        return out.copy(this.target).sub(p).normalize();
      }
      default: {
        // truss: sweep the floor; drops converge on the centre of the crowd
        if (f.state === 'drop' && f.dropPulse > 0.55) {
          this.target.set(Math.sin(i * 1.3) * 3, 0, 8 + Math.cos(i) * 3);
        } else if (f.state === 'breakdown') {
          this.target.set(Math.sin(time * 0.2 + i) * 14, 0, 12 + Math.cos(time * 0.17 + i * 2) * 12);
        } else {
          const ph = this.pattern === 1 ? i * 0.5 : this.pattern === 2 ? (i % 2) * Math.PI : 0;
          this.target.set(Math.sin(t + ph) * 16, 0, 10 + Math.cos(t * 0.73 + ph) * 13);
        }
        return out.copy(this.target).sub(p).normalize();
      }
    }
  }

  update(dt: number, f: AudioFeatures, time: number) {
    const u = this.show.u;
    this.sweepT += dt;
    const block = Math.floor(f.beatCount / 8);
    if (block !== this.lastBlock) {
      this.lastBlock = block;
      this.pattern = block % 4;
    }
    const e = f.energy;
    const pal = this.show.palette;
    let pool = 0;
    const flash = u.uFlash.value;

    for (const fx of this.fixtures) {
      this.aim(fx, f, time, this.tmp);
      fx.dir.lerp(this.tmp, 1 - Math.exp(-dt * (f.state === 'drop' ? 9 : 4))).normalize();
      // the head's +z points along the beam
      fx.head.lookAt(this.tmp.copy(fx.head.getWorldPosition(this.target)).add(fx.dir));

      // colour: alternate palette per fixture, white on drop beats
      const ci = (fx.index + Math.floor(f.beatCount / 4)) % Math.max(1, pal.length - 3);
      const base = pal[3 + ci] ?? pal[0];
      if (base) fx.color.copy(base);
      if (f.state === 'drop' && fx.index % 2 === Math.floor(f.beatCount) % 2) fx.color.lerp(WHITE, 0.5 * f.beatPulse);

      let k: number;
      if (fx.kind === 'sky') k = 0.25 + 0.15 * e;
      else if (f.state === 'breakdown') k = 0.18 + 0.1 * f.mid;
      else if (f.state === 'silent') k = 0.05;
      else k = 0.18 + 0.45 * f.bass * e + 0.45 * f.beatPulse * e + flash * 0.5;
      // in a build the beams brighten and chase toward the drop
      if (f.state === 'build') k = 0.2 + 0.7 * f.buildUp * (0.5 + 0.5 * Math.sin(this.sweepT * (6 + 14 * f.buildUp) + fx.index));
      // instant attack, smooth release: a kick hits the beams on the beat, not a few frames after it
      fx.intensity = k > fx.intensity ? k : fx.intensity + (k - fx.intensity) * (1 - Math.exp(-dt * 14));
      fx.mat.uniforms.uColor.value.copy(fx.color);
      fx.mat.uniforms.uIntensity.value = fx.intensity * (fx.kind === 'sky' ? 0.5 : 1);
      fx.lens.emissive.copy(fx.color);
      fx.lens.emissiveIntensity = 1 + fx.intensity * 6;

      // light pool where the beam meets the floor
      if (pool < MAX_POOLS && fx.dir.y < -0.05) {
        const p = fx.head.getWorldPosition(this.target);
        const tHit = -p.y / fx.dir.y;
        if (tHit < BEAM_LEN * 1.1) {
          const hx = p.x + fx.dir.x * tHit, hz = p.z + fx.dir.z * tHit;
          u.uPools.value[pool].set(hx, hz, Math.max(0.6, tHit * Math.tan(fx.halfAngle) * 1.4), fx.intensity * 1.6);
          u.uPoolCol.value[pool].copy(fx.color);
          pool++;
        }
      }
    }
    for (; pool < MAX_POOLS; pool++) u.uPools.value[pool].w = 0;

    // ---- lasers: high band and section driven ---------------------------------
    const laserOn = f.state === 'drop' ? 1 : f.state === 'build' ? f.buildUp : f.state === 'groove' ? 0.35 : f.state === 'breakdown' ? 0.12 : 0;
    const lc = [LASER_GREEN, pal[2] ?? LASER_PINK, LASER_CYAN];
    for (const L of this.lasers) {
      const i = L.index;
      const n = this.lasers.length;
      const t = this.sweepT * (0.5 + 1.8 * e);
      let yaw: number, pitch: number;
      const pat = this.pattern;
      if (f.state === 'breakdown') {
        // a slow "liquid sky" sheet above the crowd
        yaw = ((i / n) - 0.5) * 1.6;
        pitch = 0.08 + 0.03 * Math.sin(time * 0.6);
      } else if (pat === 0) {
        yaw = Math.sin(t + i * 0.4) * 0.7;
        pitch = 0.04 + 0.05 * Math.sin(t * 0.7 + i);
      } else if (pat === 1) {
        yaw = ((i / n) - 0.5) * 1.8 * (0.6 + 0.4 * Math.sin(t));
        pitch = 0.06;
      } else if (pat === 2) {
        yaw = Math.sin(t * 1.3) * 0.5 + ((i % 3) - 1) * 0.2;
        pitch = 0.02 + 0.12 * (0.5 + 0.5 * Math.sin(t * 2 + i));
      } else {
        yaw = ((i / n) - 0.5) * 1.2 + Math.sin(t) * 0.3;
        pitch = 0.1 * Math.sin(t * 1.7 + i * 0.6);
      }
      if (L.origin.y > 10) pitch = -0.2 - 0.06 * Math.sin(t + i); // top lasers rake toward the back of the field
      else pitch = Math.max(pitch, 0.035); // never aimed into the audience
      L.dir.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
      L.mesh.lookAt(this.tmp.copy(L.origin).add(L.dir));
      const flick = 0.55 + 0.45 * f.high;
      // lasers punch with the kick in a drop (gentler with Reduce flashing on)
      const punch = f.state === 'drop' ? (this.show.reduceFlashing ? 0.8 + 0.2 * f.beatPulse : 0.5 + 0.7 * f.beatPulse) : 1;
      L.mat.uniforms.uIntensity.value = laserOn * flick * punch * (0.35 + 0.65 * Math.min(1, f.high * 1.6)) * 0.55;
      L.mat.uniforms.uColor.value.copy(lc[(i + Math.floor(f.beatCount / 8)) % 3]);
    }

    // ---- stage lights ---------------------------------------------------------
    for (let i = 0; i < this.stageLights.length; i++) {
      const l = this.stageLights[i];
      l.color.copy(i === 1 ? u.uColB.value : i === 0 ? u.uColA.value : u.uColC.value);
      // (behind a band these are the coloured edge on their shoulders, not a flood)
      l.intensity = (25 + 110 * f.bass * (0.4 + e) + 120 * flash) * (this.bandOn ? 0.4 : 1);
    }
    this.wash += ((this.wide ? 1 : 0) - this.wash) * (1 - Math.exp(-dt * 1.5));
    this.keyLight.intensity = this.bandOn ? ((52 + 26 * e) + 18 * f.beatPulse * e) * (1 + 1.5 * this.wash) : (150 + 120 * f.beatPulse * e) * (1 + 0.5 * this.wash);
    this.hemi.intensity = (this.bandOn ? 1.05 + 0.45 * e : 0.45) + (this.bandOn ? 0.3 : 0.6) * flash;
    // the operator keeps the spot on whoever leads: quickly, not instantly
    this.star.lerp(FOCUS.head, 1 - Math.exp(-dt * 5));
    this.spot += ((this.bandOn && f.playing ? 1 : 0) - this.spot) * (1 - Math.exp(-dt * 2));
    this.follow.target.position.copy(this.star).y -= 0.35;
    this.follow.target.updateMatrixWorld();
    this.follow.intensity = 95 * this.spot;
    this.back.position.set(this.star.x * 0.8 + 2.5, 9.5, STAGE.wallZ + 0.6);
    this.back.target.position.copy(this.star);
    this.back.target.updateMatrixWorld();
    this.back.color.copy(u.uColB.value).lerp(WHITE, 0.25);
    // (at the drums it hangs right over them)
    const near = THREE.MathUtils.clamp(Math.pow(this.back.position.distanceTo(this.star) / 9, 2), 0.12, 1);
    this.back.intensity = this.bandOn ? near * (170 + 90 * f.beatPulse * (0.3 + e) + 40 * flash) : 40;
    const reach = this.tmp.copy(this.follow.target.position).sub(this.follow.position).length() + 1;
    this.shaft.position.copy(this.follow.position);
    this.shaft.lookAt(this.follow.target.position);
    this.shaft.scale.set(reach * 0.085, reach * 0.085, reach);
    this.shaft.material.uniforms.uOn.value = 0.075 * this.spot;
    this.shaft.visible = this.spot > 0.01;
  }

  /** A band on stage: the key light opens into a wide front wash over the whole band instead of a tight spot on the DJ. */
  setBand(on: boolean) {
    this.bandOn = on;
    const k = this.keyLight;
    // light bounced up off the stage floor fills the shadows under brows and chins
    this.hemi.groundColor.set(on ? '#4d423c' : '#050308');
    k.color.set(on ? '#fff0e0' : '#e8e4ff');
    if (on) {
      k.position.set(0, 13, -3);
      k.target.position.set(0, STAGE.floorY + 1.1, -16.2);
      k.angle = 0.62;
      k.penumbra = 0.45;
      k.distance = 40;
      k.decay = 1.1;
    } else {
      k.position.set(0, 12, -6);
      k.target.position.set(0, STAGE.floorY + 1.4, STAGE.djZ);
      k.angle = 0.22;
      k.penumbra = 0.6;
      k.distance = 30;
      k.decay = 1.4;
    }
    k.target.updateMatrixWorld();
  }

  dispose() {
    this.keyLight.dispose();
    this.disposables.forEach((d) => d.dispose());
  }
}
