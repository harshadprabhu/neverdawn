/**
 * The Neverdawn mainstage scenery around the core stage: a festival-scale structure about 150 m wide
 * and 55 m tall. Original design, themed on a dawn that never comes:
 *  - the Sun Gate, a giant LED ring with a glowing disc behind the main wall
 *  - two halo arcs over it
 *  - stepped facade towers on both sides, covered in LED light strips and lit windows
 *  - crystal spires on top of the towers
 *  - laser fans from the tower tops, raking high over the field (never below head height)
 *  - flags on poles across the crowd
 * Everything is shader-driven from the shared Show uniforms, so it moves with the music.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLSL_FOG, type Show } from './show';
import { STAGE, NO_VIDEO } from './Stage';
import { messageMask, textMask } from './textures';
import type { AudioFeatures } from '../audio/Analyzer';

const GATE = { x: 0, y: 25, z: -36, inner: 20, outer: 29 };

/** [x centre (abs), width, height, front z, depth] for one side; mirrored for the other. */
const TOWERS: [number, number, number, number, number][] = [
  [26, 10, 30, -27, 10],
  [37.5, 13, 42, -31, 12],
  [51, 14, 34, -28, 12],
  [66, 16, 24, -24, 12],
];
const SPIRES = [14, 22, 16, 10];

interface TowerLaser {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  origin: THREE.Vector3;
  index: number;
  side: number;
}

export class MegaStage {
  readonly group = new THREE.Group();
  private readonly disposables: { dispose(): void }[] = [];
  private readonly lasers: TowerLaser[] = [];
  private readonly tmp = new THREE.Vector3();
  private laserLevel = 0;
  /** the round screen inside the gate; the live feed draws into its uVideo */
  gateScreen!: THREE.ShaderMaterial;
  videoOn = false;
  private modeBeat = 0;
  /** the words are a message: most of the time they stay up */
  private hold = false;
  private modeIdx = 0;

  constructor(private readonly show: Show, opts: { flags: number; towerLasers: number }) {
    this.buildGate();
    this.buildTowers();
    this.buildFlags(opts.flags);
    this.buildLasers(opts.towerLasers);
  }

  // ---------------------------------------------------------------------------
  private buildGate() {
    const u = this.show.u;
    // LED ring: pixels arranged by angle and radius
    const ringMat = new THREE.ShaderMaterial({
      uniforms: { ...u, uInner: { value: GATE.inner }, uOuter: { value: GATE.outer } },
      vertexShader: /* glsl */ `
        varying vec2 vP; varying vec3 vW;
        void main(){ vP = position.xy; vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
      fragmentShader: /* glsl */ `
        uniform float uTime,uBass,uHigh,uBeat,uPhase,uEnergy,uDrop,uBuild,uFlash,uInner,uOuter;
        uniform vec3 uColA,uColB,uColC;
        varying vec2 vP; varying vec3 vW;
        ${GLSL_FOG}
        void main(){
          float r = length(vP);
          float a = atan(vP.y, vP.x);
          float an = a / 6.2831853 + 0.5;
          float rn = clamp((r - uInner) / (uOuter - uInner), 0.0, 1.0);
          // LED pixel grid
          float cols = 220.0, rows = 16.0;
          vec2 cell = vec2(an*cols, rn*rows);
          vec2 fc = fract(cell) - 0.5;
          float led = smoothstep(0.5, 0.25, length(fc));
          vec2 cid = floor(cell);
          float can = (cid.x + 0.5) / cols;
          float crn = (cid.y + 0.5) / rows;
          // rotating sweep, faster with energy
          float sweep = pow(0.5 + 0.5*sin(can*6.2831853*3.0 - uTime*(0.6 + 2.5*uEnergy)), 6.0);
          // ring of light running outward on every beat
          float wave = exp(-abs(crn - uPhase) * 10.0) * (0.3 + uBass);
          // build: the ring fills from the bottom up
          float fillAng = abs(can - 0.25 > 0.5 ? can - 1.25 : can - 0.25) * 2.0; // 0 at the bottom, 1 at the top
          float fill = smoothstep(uBuild * 1.1, uBuild * 1.1 - 0.05, fillAng) * uBuild;
          vec3 col = mix(uColA, uColC, 0.5 + 0.5*sin(can*6.2831853 + uTime*0.2));
          vec3 dawn = vec3(1.0, 0.62, 0.25);
          float k = 0.12 + 0.9*sweep*(0.3 + uHigh) + 0.8*wave + 0.9*fill;
          vec3 c = col * k + dawn * uDrop * (0.6 + 0.8*sweep) + vec3(uFlash*0.6);
          c *= led * 1.6;
          c = applyFog(c, length(vW - cameraPosition) * 0.6);
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(GATE.inner, GATE.outer, 220, 8), ringMat);
    ring.position.set(GATE.x, GATE.y, GATE.z);
    this.group.add(ring);
    this.disposables.push(ringMat, ring.geometry);

    // the round screen inside the gate: artist name, beat visuals and the live camera feed, never blank
    const screenMat = new THREE.ShaderMaterial({
      uniforms: {
        ...u,
        uVideo: { value: NO_VIDEO as THREE.Texture },
        uVideoMix: { value: 0 },
        uText: { value: textMask('NEVERDAWN') },
        uMode: { value: new THREE.Vector3(0, 0.6, 1) },
        uFit: { value: new THREE.Vector3(1.2, 3.4, 0) },
      },
      vertexShader: /* glsl */ `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
      fragmentShader: /* glsl */ `
        uniform float uTime,uBass,uHigh,uBeat,uPhase,uEnergy,uDrop,uBuild,uFlash;
        uniform vec3 uColA,uColB,uColC; uniform sampler2D uVideo; uniform sampler2D uText; uniform vec3 uMode, uFit;
        varying vec2 vP;
        void main(){
          vec2 p = vP / ${GATE.inner.toFixed(1)};
          float r = length(p);
          vec2 g = (p*0.5 + 0.5) * 110.0;
          vec2 cuv = (floor(g) + 0.5) / 110.0;
          float led = smoothstep(0.52, 0.2, length(fract(g) - 0.5));
          vec2 cp = cuv*2.0 - 1.0;
          float rr = length(cp), a = atan(cp.y, cp.x);
          // beat visuals: a kaleidoscope of rings and petals
          float k = abs(mod(a*3.0/3.14159 + uTime*0.08, 2.0) - 1.0);
          float rings = pow(0.5 + 0.5*sin(rr*14.0 - uTime*(2.0 + 5.0*uEnergy) - uPhase*6.2831), 4.0) * (0.35 + uBass);
          float petals = pow(0.5 + 0.5*sin(k*8.0 + rr*6.0 - uTime*1.5), 6.0) * (0.3 + uHigh);
          vec3 vis = mix(uColA, uColB, rr) * rings + uColC * petals + vec3(1.0, 0.65, 0.3) * uDrop * pow(max(1.0 - rr, 0.0), 2.0) + uColA * 0.06;
          // the name across the middle
          vec2 tuv = vec2((cuv.x - 0.5)*uFit.x + 0.5, (cuv.y - 0.5 - uFit.z)*uFit.y + 0.5);
          float txt = (tuv.x > 0.0 && tuv.x < 1.0 && tuv.y > 0.0 && tuv.y < 1.0) ? texture2D(uText, tuv).r : 0.0;
          vec3 tcol = mix(uColB*0.12 + vis*0.25, vec3(1.0), txt) * (0.75 + 0.5*uBeat);
          // live camera feed, centre crop of the portrait picture
          vec2 vuv = vec2(cuv.x, 0.5 + (cuv.y - 0.5)*0.5625);
          vec3 vid = pow(clamp(texture2D(uVideo, vuv).rgb, 0.0, 1.0), vec3(0.4545));
          vec3 col = vis*uMode.z + tcol*uMode.y + vid*uMode.x;
          col = col * led * 1.5 + vec3(0.012, 0.012, 0.02) + vec3(uFlash*0.4);
          col *= smoothstep(1.0, 0.985, r);
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(GATE.inner, 96), screenMat);
    disc.position.set(GATE.x, GATE.y, GATE.z - 0.4);
    this.group.add(disc);
    this.gateScreen = screenMat;
    this.disposables.push(screenMat, disc.geometry);

    // halo arcs above the gate
    for (let i = 0; i < 2; i++) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { ...u, uIndex: { value: i } },
        vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
        fragmentShader: /* glsl */ `
          uniform float uTime,uHigh,uEnergy,uBeat,uFlash,uIndex; uniform vec3 uColA,uColB,uColC; varying vec2 vUv;
          void main(){
            float chase = pow(0.5 + 0.5*sin(vUv.x*60.0 - uTime*(3.0 + 6.0*uEnergy) + uIndex*1.7), 6.0);
            vec3 c = mix(uColB, uColC, vUv.x) * (0.25 + 0.6*uBeat) + uColA*chase*(0.5 + 1.5*uHigh) + vec3(uFlash*0.5);
            gl_FragColor = vec4(c*1.4, 1.0);
          }`,
      });
      const r = 33 + i * 5;
      const arc = new THREE.Mesh(new THREE.TorusGeometry(r, 0.45, 8, 180, Math.PI), mat);
      arc.position.set(0, 14, -38 - i * 2);
      this.group.add(arc);
      this.disposables.push(mat, arc.geometry);
    }
  }

  // ---------------------------------------------------------------------------
  private buildTowers() {
    const u = this.show.u;
    const towerParts: THREE.BufferGeometry[] = [];
    const spireParts: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      TOWERS.forEach(([x, w, h, fz, d], i) => {
        const box = new THREE.BoxGeometry(w, h, d);
        box.translate(side * x, h / 2, fz - d / 2);
        towerParts.push(box);
        // a lower plinth in front of each tower, so the facade steps down toward the crowd
        const pl = new THREE.BoxGeometry(w + 1, h * 0.28, 4);
        pl.translate(side * x, (h * 0.28) / 2, fz + 2);
        towerParts.push(pl);
        // spire with a 0..1 height attribute for its light gradient
        const sh = SPIRES[i];
        const cone = new THREE.ConeGeometry(Math.min(w, d) * 0.22, sh, 6, 1);
        const pos = cone.getAttribute('position') as THREE.BufferAttribute;
        const t = new Float32Array(pos.count);
        for (let k = 0; k < pos.count; k++) t[k] = pos.getY(k) / sh + 0.5;
        cone.setAttribute('aT', new THREE.BufferAttribute(t, 1));
        cone.translate(side * x, h + sh / 2, fz - d / 2);
        spireParts.push(cone);
      });
    }
    const towerGeo = mergeGeometries(towerParts);
    towerParts.forEach((p) => p.dispose());
    const towerMat = new THREE.ShaderMaterial({
      uniforms: { ...u },
      vertexShader: /* glsl */ `
        varying vec3 vW; varying vec3 vN; varying vec2 vUv;
        void main(){ vUv = uv; vN = normal; vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
      fragmentShader: /* glsl */ `
        uniform float uTime,uBass,uMid,uHigh,uBeat,uEnergy,uDrop,uBuild,uFlash;
        uniform vec3 uColA,uColB,uColC;
        varying vec3 vW; varying vec3 vN; varying vec2 vUv;
        ${GLSL_FOG}
        float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
        void main(){
          float dist = length(vW - cameraPosition);
          // which way the face points: facades (+z) and inner sides carry lights, the rest stays dark
          float front = step(0.5, vN.z);
          float inner = step(0.5, -sign(vW.x) * vN.x);
          float lit = max(front, inner * 0.7);
          vec3 base = vec3(0.028, 0.026, 0.04) + uColA * 0.03;
          // horizontal LED strips every 2.4 m, sweeping sideways with the music
          float row = floor(vW.y / 2.4);
          float rf = fract(vW.y / 2.4);
          float aa = clamp(dist * 0.0025, 0.0, 0.08);
          float strip = smoothstep(0.0, 0.03 + aa, rf) * smoothstep(0.16 + aa, 0.1, rf);
          float along = vW.x * 0.09 + vW.z * 0.09;
          float sweep = pow(0.5 + 0.5*sin(along - uTime*(1.2 + 4.0*uEnergy) + row*0.6), 4.0);
          // build: strips light up from the ground toward the top
          float rise = smoothstep(uBuild * 46.0 + 1.0, uBuild * 46.0 - 1.0, vW.y) * uBuild;
          vec3 stripCol = mix(uColB, uColC, 0.5 + 0.5*sin(row*0.9 + uTime*0.3));
          float sk = 0.15 + 1.2*sweep*(0.3 + uHigh + uDrop) + 0.8*rise + 0.5*uBeat*uBass;
          // lit windows between the strips
          vec2 cell = floor(vec2(vW.x + vW.z, vW.y) / vec2(1.6, 2.4));
          float win = step(0.62, hash(cell)) * smoothstep(0.25, 0.32, rf) * smoothstep(0.92, 0.85, rf);
          float wx = fract((vW.x + vW.z) / 1.6);
          win *= smoothstep(0.1, 0.2, wx) * smoothstep(0.9, 0.8, wx);
          float flick = 0.5 + 0.5*sin(uTime*(0.5 + hash(cell + 3.0)*2.0) + hash(cell)*20.0);
          vec3 winCol = mix(uColA, vec3(1.0, 0.7, 0.4), hash(cell + 7.0)) * win * (0.08 + 0.18*flick + 0.5*uDrop);
          // glowing outline on face edges
          float ex = min(vUv.x, 1.0 - vUv.x), ey = min(vUv.y, 1.0 - vUv.y);
          float edge = smoothstep(0.02 + aa*0.3, 0.0, min(ex, ey));
          // edges are strung with warm bulbs, like festival string lights, twinkling in a chase
          float bulbs = smoothstep(0.5, 0.15, abs(fract((vW.x + vW.y + vW.z) * 1.4) - 0.5) * 2.0);
          float tw = 0.6 + 0.4 * sin((vW.x + vW.y) * 0.8 - uTime * (2.0 + 3.0*uEnergy));
          vec3 bulbCol = mix(vec3(1.0, 0.68, 0.32), uColC, 0.25 + 0.5*uDrop);
          vec3 col = base + lit * (stripCol * strip * sk + winCol) + bulbCol * edge * mix(1.0, bulbs, smoothstep(30.0, 90.0, dist) < 0.5 ? 1.0 : 0.0) * tw * (0.6 + 0.9*uBass) + vec3(uFlash * 0.15 * lit);
          col = applyFog(col, dist * 0.75);
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    const towers = new THREE.Mesh(towerGeo, towerMat);
    this.group.add(towers);
    this.disposables.push(towerMat, towerGeo);

    const spireGeo = mergeGeometries(spireParts);
    spireParts.forEach((p) => p.dispose());
    const spireMat = new THREE.ShaderMaterial({
      uniforms: { ...u },
      vertexShader: /* glsl */ `
        attribute float aT; varying float vT; varying vec3 vW;
        void main(){ vT = aT; vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
      fragmentShader: /* glsl */ `
        uniform float uTime,uHigh,uBass,uEnergy,uDrop,uFlash; uniform vec3 uColA,uColC;
        varying float vT; varying vec3 vW;
        ${GLSL_FOG}
        void main(){
          float rings = pow(0.5 + 0.5*sin(vT*30.0 - uTime*(2.0 + 5.0*uEnergy)), 8.0);
          vec3 c = mix(uColA, uColC, vT) * (0.2 + 0.6*uHigh + 1.2*rings*(0.3 + uBass)) + vec3(1.0, 0.75, 0.45)*uDrop*vT + vec3(uFlash*0.3);
          c = applyFog(c, length(vW - cameraPosition) * 0.6);
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    const spires = new THREE.Mesh(spireGeo, spireMat);
    this.group.add(spires);
    this.disposables.push(spireMat, spireGeo);
  }

  // ---------------------------------------------------------------------------
  private buildFlags(count: number) {
    if (count <= 0) return;
    // one flag = a pole plus a cloth; aCloth marks the cloth, aU runs 0..1 away from the pole
    const pole = new THREE.CylinderGeometry(0.03, 0.035, 1, 5, 1);
    pole.translate(0, 0.5, 0);
    const cloth = new THREE.PlaneGeometry(1.6, 1.0, 10, 2);
    cloth.translate(0.8, 0, 0);
    const parts = [pole, cloth].map((g) => g.toNonIndexed());
    pole.dispose();
    cloth.dispose();
    for (const [i, g] of parts.entries()) {
      const n = g.getAttribute('position').count;
      const isCloth = new Float32Array(n).fill(i);
      const au = new Float32Array(n);
      const p = g.getAttribute('position') as THREE.BufferAttribute;
      for (let k = 0; k < n; k++) au[k] = i === 1 ? p.getX(k) / 1.6 : 0;
      g.setAttribute('aCloth', new THREE.BufferAttribute(isCloth, 1));
      g.setAttribute('aU', new THREE.BufferAttribute(au, 1));
      g.deleteAttribute('normal');
    }
    const merged = mergeGeometries(parts);
    parts.forEach((p) => p.dispose());
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = merged.index;
    for (const name of ['position', 'uv', 'aCloth', 'aU']) geo.setAttribute(name, merged.getAttribute(name));
    this.disposables.push(merged);

    const palette = ['#e63946', '#f4c430', '#2ecc71', '#2f80ed', '#9b51e0', '#ff7f11', '#f2f2f2', '#14b8a6', '#ff4fa3'].map((c) => new THREE.Color(c));
    let s = 77;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const iPos = new Float32Array(count * 4);
    const iColA = new Float32Array(count * 3);
    const iColB = new Float32Array(count * 3);
    let placed = 0;
    for (let tries = 0; placed < count && tries < count * 20; tries++) {
      const z = 2 + rnd() * 120;
      const half = (22 + (z + 8) * 0.55) * 0.85;
      const x = (rnd() * 2 - 1) * half;
      // keep the view from your own spot clear
      if (Math.abs(x - STAGE.userSpot.x) < 4 && z > STAGE.userSpot.z - 2 && z < STAGE.userSpot.z + 10) continue;
      if (Math.abs(x) < 2.5 && z < STAGE.userSpot.z) continue;
      const h = 5 + rnd() * 2.5;
      iPos.set([x, z, h, rnd() * 6.28], placed * 4);
      const a = palette[Math.floor(rnd() * palette.length)];
      const b = rnd() < 0.5 ? a : palette[Math.floor(rnd() * palette.length)];
      iColA.set([a.r, a.g, a.b], placed * 3);
      iColB.set([b.r, b.g, b.b], placed * 3);
      placed++;
    }
    geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(iPos, 4));
    geo.setAttribute('iColA', new THREE.InstancedBufferAttribute(iColA, 3));
    geo.setAttribute('iColB', new THREE.InstancedBufferAttribute(iColB, 3));
    geo.instanceCount = placed;

    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { ...this.show.u },
      vertexShader: /* glsl */ `
        uniform float uTime, uEnergy, uBass;
        attribute float aCloth; attribute float aU;
        attribute vec4 iPos; attribute vec3 iColA; attribute vec3 iColB;
        varying float vCloth; varying vec2 vUv; varying vec3 vColA; varying vec3 vColB; varying float vShade; varying vec3 vW;
        void main(){
          vec3 p = position;
          float h = iPos.z;
          if (aCloth < 0.5) {
            p.y *= h;
          } else {
            // wind wave plus a wave from people waving them harder on loud parts
            float amp = 0.18 + 0.25*uEnergy;
            float ph = aU*5.0 - uTime*(3.0 + 2.0*uEnergy) + iPos.w;
            p.z += sin(ph) * amp * aU;
            p.y += h - 0.55 - 0.12*aU*aU + sin(ph*0.7)*0.05*aU;
            vShade = 0.65 + 0.35*cos(ph);
          }
          // gentle sway of the whole pole with the beat
          float sway = sin(uTime*1.3 + iPos.w) * (0.03 + 0.05*uBass) * (p.y / h);
          float c = cos(iPos.w*0.3 + 0.4), s = sin(iPos.w*0.3 + 0.4);
          p.xz = mat2(c, -s, s, c) * p.xz;
          p.x += sway;
          vec4 w = vec4(p + vec3(iPos.x, 0.0, iPos.y), 1.0);
          vW = w.xyz;
          vCloth = aCloth; vUv = uv; vColA = iColA; vColB = iColB;
          gl_Position = projectionMatrix*viewMatrix*w;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uBass, uFlash; uniform vec3 uColA;
        varying float vCloth; varying vec2 vUv; varying vec3 vColA; varying vec3 vColB; varying float vShade; varying vec3 vW;
        ${GLSL_FOG}
        void main(){
          vec3 c;
          if (vCloth < 0.5) c = vec3(0.05);
          else {
            vec3 cloth = vUv.y > 0.5 ? vColA : vColB;
            c = cloth * (0.22 + 0.18*vShade + 0.12*uBass) + uColA*0.05 + vec3(uFlash*0.1);
          }
          c = applyFog(c, length(vW - cameraPosition));
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    this.group.add(mesh);
    this.disposables.push(mat, geo);
  }

  // ---------------------------------------------------------------------------
  private buildLasers(count: number) {
    if (count <= 0) return;
    const geo = new THREE.CylinderGeometry(0.03, 0.03, 1, 5, 1, true);
    geo.translate(0, 0.5, 0);
    geo.rotateX(Math.PI / 2); // along +z from the origin
    this.disposables.push(geo);
    const perSide = Math.ceil(count / 2);
    for (const side of [-1, 1]) {
      for (let i = 0; i < perSide; i++) {
        const tower = TOWERS[i % 2 === 0 ? 1 : 0];
        const origin = new THREE.Vector3(side * tower[0], tower[2] + 0.4, tower[3] - 0.5);
        const mat = new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          uniforms: { uColor: { value: new THREE.Color('#2bff88') }, uIntensity: { value: 0 } },
          vertexShader: `varying float vZ; void main(){ vZ = position.z; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
          fragmentShader: `uniform vec3 uColor; uniform float uIntensity; varying float vZ; void main(){ float a = uIntensity*(1.0 - 0.7*vZ); gl_FragColor = vec4(uColor*a*3.0, a); }`,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.frustumCulled = false;
        mesh.position.copy(origin);
        this.group.add(mesh);
        this.lasers.push({ mesh, mat, origin, index: i, side });
        this.disposables.push(mat);
      }
    }
  }

  setScreenText(text: string, hold = false) {
    this.hold = hold;
    // a message sits high, clear of the arches in front
    if (hold) this.gateScreen.uniforms.uFit.value.set(1.3, 2.6, 0.2);
    else this.gateScreen.uniforms.uFit.value.set(1.2, 3.4, 0);
    (this.gateScreen.uniforms.uText.value as THREE.Texture).dispose();
    this.gateScreen.uniforms.uText.value = hold ? messageMask(text) : textMask(text);
  }

  update(dt: number, f: AudioFeatures, time: number) {
    // round screen: rotate between camera, name and visuals every 16 beats; name on builds, visuals on drops
    if (f.beat && f.beatCount - this.modeBeat >= 16) {
      this.modeBeat = f.beatCount;
      this.modeIdx = (this.modeIdx + 1) % 3;
    }
    const cam = this.videoOn ? 1 : 0;
    const mt =
      this.hold ? (this.modeIdx === 2 && cam ? [1, 0.1, 0.1] : [0, 1.1, 0.12])
      : f.state === 'build' ? [0, 1, 0.5]
      : f.state === 'drop' ? (this.modeIdx === 1 ? [0, 0.8, 1] : [0.4 * cam, 0.2, 1])
      : f.state === 'breakdown' ? [cam, 0.3, 1 - cam * 0.7]
      : f.state === 'silent' ? [0, 1, 0.4]
      : this.modeIdx === 0 && cam ? [1, 0.15, 0.1]
      : this.modeIdx === 1 ? [0, 1, 0.45]
      : [0, 0.25, 1];
    const mv = this.gateScreen.uniforms.uMode.value as THREE.Vector3;
    const mk = 1 - Math.exp(-dt * 2.5);
    mv.x += (mt[0] - mv.x) * mk;
    mv.y += (mt[1] - mv.y) * mk;
    mv.z += (mt[2] - mv.z) * mk;
    // tower lasers: full on drops, a few on builds, faint in the groove, off when calm
    const target =
      f.state === 'drop' ? 1
      : f.state === 'build' ? 0.45
      : f.state === 'groove' ? 0.18 * f.high
      : 0;
    this.laserLevel += (target - this.laserLevel) * (1 - Math.exp(-dt * 4));
    const col = this.show.u.uColC.value;
    for (const L of this.lasers) {
      const n = Math.max(1, this.lasers.length / 2);
      const spread = (L.index / Math.max(1, n - 1)) * 2 - 1; // -1..1 across the fan
      const sweep = Math.sin(time * (0.4 + 0.6 * f.energy) + L.side * 1.3) * 0.6;
      // aim at points high over the far field; the lowest end point is 10 m up, well above heads
      const tx = L.side * -10 + (spread + sweep) * 70;
      const tz = 70 + 60 * (0.5 + 0.5 * Math.sin(time * 0.3 + L.index));
      const ty = 10 + 18 * (0.5 + 0.5 * Math.cos(time * 0.5 + L.index * 0.7));
      this.tmp.set(tx, ty, tz);
      const len = this.tmp.distanceTo(L.origin);
      L.mesh.scale.set(1, 1, len);
      L.mesh.lookAt(this.tmp);
      const strobe = f.state === 'drop' && !this.show.reduceFlashing ? 0.6 + 0.4 * f.beatPulse : 1;
      L.mat.uniforms.uIntensity.value = this.laserLevel * strobe * 0.55;
      (L.mat.uniforms.uColor.value as THREE.Color).copy(L.index % 2 === 0 ? col : this.show.u.uColB.value);
      L.mesh.visible = L.mat.uniforms.uIntensity.value > 0.003;
    }
  }

  dispose() {
    (this.gateScreen?.uniforms.uText.value as THREE.Texture | undefined)?.dispose();
    this.disposables.forEach((d) => d.dispose());
  }
}
