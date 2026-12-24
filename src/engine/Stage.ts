/**
 * Festival stage architecture: platform, the main LED wall, nested portal arches, angled side
 * screens, trusses, crowd barrier, floor, sky and the distant skyline.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { GLSL_FOG, GLSL_POOLS, type Show } from './show';
import { floorTexture, textMask, messageMask, brushedTexture } from './textures';

export const STAGE = {
  floorY: 2.2,
  frontZ: -10.5,
  backZ: -23,
  width: 46,
  wallZ: -22.6,
  boothZ: -15,
  djZ: -15.62,
  userSpot: new THREE.Vector3(0, 0, 9),
  /** where the camera operator stands for the shot from inside the crowd: nobody else stands here */
  crowdCam: new THREE.Vector3(0, 0, 3.5),
  /** a seat on a small riser in the front rows: eyes above the stage floor and the raised hands */
  frontSeat: new THREE.Vector3(0.6, 3.05, -4.4),
};

/**
 * Where the cameras look: the performer's head and hands. The DJ booth leaves these at the decks;
 * a live band moves them with the singer.
 */
export const FOCUS = {
  head: new THREE.Vector3(0, STAGE.floorY + 1.55, STAGE.djZ),
  hands: new THREE.Vector3(0, STAGE.floorY + 1.05, STAGE.boothZ - 0.2),
  /** goes up each time someone else takes the lead: the cameras cut to them */
  turn: 0,
  /** a band is on: the cameras stay with whoever is leading, wherever they go */
  band: false,
  /** what the one in the lead plays: the cameras go to the hands */
  plays: '' as '' | 'strings' | 'drums',
  reset() {
    this.plays = '';
    this.band = false;
    this.head.set(0, STAGE.floorY + 1.55, STAGE.djZ);
    this.hands.set(0, STAGE.floorY + 1.05, STAGE.boothZ - 0.2);
  },
};

/** 1×1 black texture: a screen's video input when no live feed is connected (and while the feed itself renders). */
export const NO_VIDEO = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
NO_VIDEO.needsUpdate = true;

/** the name on a screen: crisp white letters with a soft glow behind them. `fit`: scale across and up, and lift */
export const GLSL_NAMED = /* glsl */ `
      vec3 named(vec3 ground, vec2 uv, vec4 fit){
        vec2 at = vec2((uv.x-0.5)*fit.x+0.5, (uv.y-0.5-fit.z)*fit.y+0.5);
        float txt = texture2D(uText, at).r;
        // (a small copy of the picture is a blurred one)
        float halo = texture2D(uText, at, 4.5).r * 0.6 + texture2D(uText, at, 6.0).r * 0.4;
        return mix(ground * (1.0 - 0.45*halo) + mix(uColC, vec3(1.0), 0.25) * halo * (0.3 + 0.25*uBeat), vec3(1.0 + 0.45*uBeat), txt);
      }`;

/** What a big screen shows: a smooth, sharp picture. mode weights: x tunnel, y spectrum bars, z text, w plasma */
export function makeLedMaterial(show: Show, opts: { aspect: number; text?: string; brightness?: number }) {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...show.u,
      uAspect: { value: opts.aspect },
      uMix: { value: new THREE.Vector4(0, 1, 0, 0) },
      uText: { value: textMask(opts.text ?? 'NEVERDAWN') },
      uBright: { value: opts.brightness ?? 1 },
      uSeed: { value: Math.random() * 10 },
      uVideo: { value: NO_VIDEO as THREE.Texture },
      uVideoMix: { value: 0 },
      uFigure: { value: 0 },
      /** how the words sit on the screen: scale across and up, lift, and how bright */
      uFit: { value: new THREE.Vector4(1.05, 2.2, 0, 1) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime,uBass,uMid,uHigh,uBeat,uPhase,uBeatTime,uEnergy,uDrop,uBuild,uAspect,uBright,uSeed,uFlash;
      uniform vec3 uColA,uColB,uColC; uniform vec4 uMix;
      uniform sampler2D uSpec; uniform sampler2D uText; uniform sampler2D uVideo; uniform float uVideoMix, uFigure; uniform vec4 uFit;
      varying vec2 vUv;
${GLSL_NAMED}
      // centrepiece for quiet passages: the act's name over geometric light (no figures or shapes of people)
      vec3 feature(vec2 q, float t, float lift, vec2 uv){
        float r = length(q), an = atan(q.y, q.x);
        float k = 6.0;
        float sector = abs(mod(an + t*0.05, 6.28318/k) - 3.14159/k);
        float hexR = r * cos(sector);
        // a deep, slowly drifting ground: brightest behind the name, falling away to the edges
        float haze = sin(q.x*3.1 + t*0.21 + sin(q.y*4.3 - t*0.17)*1.4) * sin(q.y*3.7 - t*0.13 + sin(q.x*2.9 + t*0.11)*1.6);
        vec3 deep = mix(uColB, uColA, smoothstep(0.05, 0.7, r)) * (0.1 + 0.42*exp(-r*r*4.0)) * (0.8 + 0.5*uBass) * (0.8 + 0.4*haze);
        // hexagons of light on their way out, each a fine line with a glow around it
        float d = abs(fract(hexR*3.2 - t*0.2 - lift*0.5) - 0.5);
        float far = smoothstep(0.04, 0.16, r) * smoothstep(1.1, 0.2, r);
        vec3 lines = mix(uColC, uColA, smoothstep(0.0, 0.8, r)) * (smoothstep(0.022, 0.006, d) * 0.85 + exp(-d*13.0) * 0.3) * far * (0.45 + 0.9*uBass);
        float sweep = pow(max(0.0, cos(an*3.0 - t*0.4)), 22.0) * smoothstep(1.0, 0.0, r);
        vec3 g = deep + lines + uColC * sweep * (0.18 + 0.5*uBeat);
        return named(g, uv, uFit) * uFit.w;
      }
      float spec(float x){ return texture2D(uSpec, vec2(clamp(x,0.0,1.0)*0.92+0.02, 0.5)).r; }
      float grain(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec2 p = vUv*2.0-1.0; p.x *= uAspect;
        float r = length(p), a = atan(p.y,p.x);
        // tunnel: rings rushing outward, pushed by the beat
        float speed = 1.5 + 3.0*uEnergy;
        float rings = 0.5+0.5*sin(r*9.0 - uTime*speed - uBeatTime*3.14159);
        rings = pow(rings, 5.0 - 3.5*uEnergy) * (0.4 + 1.2*uBass);
        float rays = pow(abs(sin(a*5.0 + uTime*0.4 + uSeed)), 22.0) * (0.2 + 1.4*uHigh);
        vec3 tunnel = mix(uColA, uColB, smoothstep(0.0,1.6,r)) * rings + uColC*rays;
        // spectrum bars mirrored from the centre, on a soft glow of their own
        float n = floor(uAspect*22.0) + 8.0, bx = vUv.x*n;
        float sx = abs((floor(bx)+0.5)/n-0.5)*2.0;
        float sv = spec(sx), up = abs(vUv.y-0.5)*2.0;
        float bar = smoothstep(sv*1.02, sv*1.02-0.012, up) * smoothstep(0.5, 0.42, abs(fract(bx)-0.5));
        vec3 tint = mix(uColB, uColC, sx);
        vec3 bars = tint * (bar * (0.45+0.55*up/max(sv,0.05)) * (0.6+0.6*uBeat) + 0.22*exp(-max(up-sv,0.0)*7.0)) + uColA*0.08;
        // the act's name across the screen (as large as in the centrepiece, or it would show double while one goes over into the other)
        vec3 text = named(mix(uColA, uColB, vUv.y) * (0.16 + 0.1*sin(uTime*0.7 + vUv.x*5.0)), vUv, uFit);
        // plasma for calm passages
        float pl = sin(p.x*2.1 + uTime*0.35) + sin(p.y*3.0 - uTime*0.25) + sin((p.x+p.y)*1.7 + uTime*0.2);
        vec3 plasma = mix(uColA, uColB, 0.5+0.5*sin(pl)) * (0.35+0.4*uMid);
        vec3 col = (tunnel*uMix.x + bars*uMix.y + plasma*uMix.w) * 0.75 + text*uMix.z;
        // centrepiece: geometric light and the act's name
        if (uFigure > 0.001) col = mix(col, feature(vec2((vUv.x-0.5)*uAspect, vUv.y-0.5), uTime, max(uBuild, uDrop), vUv), uFigure);
        // live camera feed (portrait 9:16), cropped to the screen's shape
        vec2 vuv = vec2(0.5 + (vUv.x-0.5)*min(uAspect/0.5625, 1.0), vUv.y);
        vec3 vid = pow(clamp(texture2D(uVideo, vuv).rgb, 0.0, 1.0), vec3(0.4545)) * 0.34;
        col = mix(col, vid, uVideoMix);
        col += vec3(1.0)*uFlash*0.55;
        col *= uBright * 1.7;
        // the black of a screen that is on; a little grain keeps the soft colours from showing steps
        col += vec3(0.006,0.006,0.011) + (grain(gl_FragCoord.xy + fract(uTime)*61.0) - 0.5) * 0.008;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  return mat;
}

export class Stage {
  readonly group = new THREE.Group();
  readonly led: THREE.ShaderMaterial[] = [];
  /** Screens that show the live camera feed when it is on. */
  readonly videoScreens: THREE.ShaderMaterial[] = [];
  videoOn = false;
  private figureMat: THREE.ShaderMaterial | null = null;
  /** what a polished stage floor shows: the big screen and the arches */
  readonly mirrored: THREE.Object3D[] = [];
  private wallMat!: THREE.ShaderMaterial;
  /** how bright the big screen is: behind a band it stays under the lights on them */
  set wallLight(v: number) {
    this.wallMat.uniforms.uBright.value = v;
  }
  private readonly arches: { mat: THREE.ShaderMaterial; level: number; delay: number }[] = [];
  /** the words are a message: keep them readable on the main wall all the time */
  private hold = false;
  private readonly stripMat: THREE.ShaderMaterial;
  private archTrigger = 0;
  private readonly disposables: { dispose(): void }[] = [];

  constructor(private readonly show: Show, ledText: string, starsCount: number) {
    const g = this.group;
    const metal = new THREE.MeshStandardMaterial({ color: '#2a2a33', metalness: 0.85, roughness: 0.35, roughnessMap: brushedTexture() });
    const darkMetal = new THREE.MeshStandardMaterial({ color: '#0e0e13', metalness: 0.6, roughness: 0.55 });
    const deck = new THREE.MeshStandardMaterial({ color: '#09090d', metalness: 0.3, roughness: 0.25 });
    this.disposables.push(metal, darkMetal, deck);

    // ---- floor ---------------------------------------------------------------
    const floorTex = floorTexture();
    floorTex.repeat.set(30, 30);
    const floorMat = new THREE.ShaderMaterial({
      uniforms: { ...show.u, uMap: { value: floorTex } },
      vertexShader: /* glsl */ `
        varying vec3 vW; varying vec2 vUv;
        void main(){ vUv = uv*30.0; vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; uniform vec3 uColA, uColB; uniform float uBass, uEnergy, uFlash;
        varying vec3 vW; varying vec2 vUv;
        ${GLSL_FOG}
        ${GLSL_POOLS}
        float gh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(gh(i), gh(i+vec2(1,0)), f.x), mix(gh(i+vec2(0,1)), gh(i+vec2(1,1)), f.x), f.y); }
        void main(){
          // a festival field after a day of dancing: trampled grass, worn to mud where the
          // crowd stands thickest, with wet patches that catch the stage light
          vec2 p = vW.xz;
          float n = gn(p * 0.08) * 0.55 + gn(p * 0.31) * 0.3 + gn(p * 1.7) * 0.15;
          float worn = smoothstep(60.0, 0.0, abs(p.x) * 0.9 + max(p.y, 0.0) * 0.35) * 0.7 + 0.3;
          float mud = smoothstep(0.38, 0.62, n * 0.7 + worn * 0.45);
          vec3 grass = mix(vec3(0.018, 0.03, 0.014), vec3(0.03, 0.045, 0.02), gn(p * 3.1));
          vec3 dirt = mix(vec3(0.035, 0.026, 0.02), vec3(0.05, 0.038, 0.028), gn(p * 2.3));
          vec3 base = mix(grass, dirt, mud) * (0.85 + 0.3 * gn(p * 9.0));
          float wet = smoothstep(0.62, 0.72, gn(p * 0.17 + 7.0)) * mud;
          // under the stage and in the photo pit: flat black ground cover
          if (p.y < -7.0) base = vec3(0.012, 0.012, 0.016);
          base = mix(base, texture2D(uMap, vUv).rgb * 0.6, 0.0);
          // glossy reflection of the stage glow: brighter toward the stage, streaked
          float toStage = smoothstep(40.0, -12.0, vW.z) * smoothstep(30.0, 0.0, abs(vW.x));
          vec3 glow = mix(uColA, uColB, 0.5+0.5*sin(vW.x*0.15)) * toStage * (0.10 + 0.25*uBass + 0.2*uFlash) * (0.5 + 1.6 * wet);
          vec3 pools = poolLight(vW.xz);
          vec3 col = base*0.9 + glow + pools*(0.45 + base*3.0 + wet*0.6);
          col = applyFog(col, length(vW - cameraPosition));
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), floorMat);
    floor.rotation.x = -Math.PI / 2;
    g.add(floor);
    this.disposables.push(floorMat, floor.geometry, floorTex);

    // ---- stage platform ------------------------------------------------------
    const plat = new THREE.Mesh(new RoundedBoxGeometry(STAGE.width, STAGE.floorY, 13, 2, 0.08), deck);
    plat.position.set(0, STAGE.floorY / 2, (STAGE.frontZ + STAGE.backZ) / 2);
    g.add(plat);
    // front LED strip along the lip of the stage
    this.stripMat = new THREE.ShaderMaterial({
      uniforms: { ...show.u },
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
      fragmentShader: /* glsl */ `
        uniform float uTime,uBass,uBeat,uBeatTime,uEnergy,uFlash; uniform vec3 uColA,uColB,uColC; varying vec2 vUv;
        void main(){
          float seg = floor(vUv.x*120.0);
          float chase = 0.5+0.5*sin(seg*0.35 - uBeatTime*6.2831*0.5);
          float k = mix(0.25, 1.0, chase) * (0.35 + 1.4*uBass) + uFlash;
          vec3 c = mix(uColA, uColC, chase);
          float gap = step(0.12, fract(vUv.x*120.0));
          gl_FragColor = vec4(c*k*gap*2.0, 1.0);
        }`,
    });
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(STAGE.width - 0.4, 0.35), this.stripMat);
    strip.position.set(0, STAGE.floorY - 0.35, STAGE.frontZ + 0.01);
    g.add(strip);
    this.disposables.push(this.stripMat, strip.geometry, plat.geometry);

    // ---- main LED wall -------------------------------------------------------
    const wallW = 30, wallH = 13;
    const wallMat = this.wallMat = makeLedMaterial(show, { aspect: wallW / wallH, text: ledText });
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(wallW, wallH), wallMat);
    wall.position.set(0, STAGE.floorY + wallH / 2 + 0.6, STAGE.wallZ);
    g.add(wall);
    this.mirrored.push(wall);
    this.led.push(wallMat);
    this.figureMat = wallMat;
    const wallFrame = new THREE.Mesh(new RoundedBoxGeometry(wallW + 0.8, wallH + 0.8, 0.5, 2, 0.1), darkMetal);
    wallFrame.position.set(0, wall.position.y, STAGE.wallZ - 0.3);
    g.add(wallFrame);
    this.disposables.push(wall.geometry, wallFrame.geometry);

    // ---- angled side screens -------------------------------------------------
    for (const side of [-1, 1]) {
      const m = makeLedMaterial(show, { aspect: 7 / 14, text: ledText, brightness: 0.9 });
      this.videoScreens.push(m);
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(7, 14), m);
      scr.position.set(side * 24.5, STAGE.floorY + 7.6, -16.5);
      scr.rotation.y = -side * 0.55;
      g.add(scr);
      const frame = new THREE.Mesh(new RoundedBoxGeometry(7.6, 14.6, 0.5, 2, 0.1), darkMetal);
      frame.position.copy(scr.position);
      frame.rotation.copy(scr.rotation);
      frame.translateZ(-0.3);
      g.add(frame);
      this.led.push(m);
      this.disposables.push(scr.geometry, frame.geometry);
    }

    // ---- outer wings: tall angled LED towers that widen the stage ---------------
    for (const side of [-1, 1]) {
      const m = makeLedMaterial(show, { aspect: 9 / 24, text: ledText, brightness: 0.85 });
      this.videoScreens.push(m);
      m.uniforms.uSeed.value = side > 0 ? 3.3 : 7.1;
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(9, 24), m);
      scr.position.set(side * 34, 12.5, -12.5);
      scr.rotation.y = -side * 0.7;
      g.add(scr);
      const frame = new THREE.Mesh(new RoundedBoxGeometry(9.8, 24.8, 0.6, 2, 0.12), darkMetal);
      frame.position.copy(scr.position);
      frame.rotation.copy(scr.rotation);
      frame.translateZ(-0.35);
      g.add(frame);
      this.led.push(m);
      this.disposables.push(scr.geometry, frame.geometry);
    }

    // ---- portal arches framing the stage -------------------------------------
    const archCount = 6;
    for (let i = 0; i < archCount; i++) {
      const radius = 11.5 + i * 1.25;
      const mat = new THREE.ShaderMaterial({
        uniforms: { ...show.u, uLevel: { value: 0 }, uIndex: { value: i } },
        vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
        fragmentShader: /* glsl */ `
          uniform float uTime,uLevel,uIndex,uEnergy,uHigh,uFlash; uniform vec3 uColA,uColB,uColC; varying vec2 vUv;
          void main(){
            float u = vUv.x;
            float travel = pow(0.5+0.5*sin(u*40.0 - uTime*(2.0+6.0*uEnergy) + uIndex), 8.0) * (0.3+uHigh);
            float core = smoothstep(0.0,0.35,vUv.y)*smoothstep(1.0,0.65,vUv.y);
            vec3 c = mix(uColA, uColB, u) * (0.25 + 2.2*uLevel) + uColC*travel*1.5 + vec3(uFlash);
            c *= 0.35 + 0.65*core;
            gl_FragColor = vec4(c / (1.0 + 0.3*max(c.r, max(c.g, c.b))), 1.0);
          }`,
      });
      const torus = new THREE.TorusGeometry(radius, 0.13, 8, 96, Math.PI);
      const arch = new THREE.Mesh(torus, mat);
      arch.position.set(0, STAGE.floorY, -21.2 + i * 1.55);
      g.add(arch);
      this.mirrored.push(arch);
      // structural back rib (non-emissive) so the arch reads as a physical object
      const rib = new THREE.Mesh(new THREE.TorusGeometry(radius + 0.32, 0.22, 6, 64, Math.PI), metal);
      rib.position.copy(arch.position);
      rib.position.z -= 0.25;
      g.add(rib);
      this.arches.push({ mat, level: 0, delay: i * 0.06 });
      this.disposables.push(mat, torus, rib.geometry);
    }

    // ---- trusses -------------------------------------------------------------
    const trussGeo = this.buildTrussGeometry();
    const trussMesh = new THREE.Mesh(trussGeo, metal);
    g.add(trussMesh);
    this.disposables.push(trussGeo);

    // ---- crowd barrier -------------------------------------------------------
    const barrierParts: THREE.BufferGeometry[] = [];
    for (let x = -22; x <= 22; x += 2) {
      const panel = new THREE.BoxGeometry(1.95, 1.1, 0.06);
      panel.translate(x, 0.55, -8.6);
      const foot = new THREE.BoxGeometry(1.95, 0.05, 0.7);
      foot.translate(x, 0.025, -8.9);
      const top = new THREE.CylinderGeometry(0.04, 0.04, 1.95, 6);
      top.rotateZ(Math.PI / 2);
      top.translate(x, 1.12, -8.6);
      barrierParts.push(panel, foot, top);
    }
    const barrier = new THREE.Mesh(mergeGeometries(barrierParts), metal);
    g.add(barrier);
    barrierParts.forEach((b) => b.dispose());
    this.disposables.push(barrier.geometry);

    // ---- sky, stars, skyline -------------------------------------------------
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { ...show.u },
      vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColA, uColB; uniform float uBass, uTime; varying vec3 vP;
        float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(hs(i), hs(i+vec2(1,0)), f.x), mix(hs(i+vec2(0,1)), hs(i+vec2(1,1)), f.x), f.y); }
        float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ v += a*vn(p); p *= 2.03; a *= 0.5; } return v; }
        void main(){
          float h = vP.y;
          vec3 top = vec3(0.006,0.007,0.016);
          vec3 hor = vec3(0.05,0.035,0.07) + uColA*0.05*(0.6+uBass);
          vec3 c = mix(hor, top, smoothstep(-0.02, 0.45, h));
          // low night clouds, lit from below by the town and the stage, drifting slowly
          if (h > 0.0) {
            vec2 cp = vP.xz / (h + 0.18) * 1.6 + vec2(uTime*0.004, uTime*0.002);
            float cl = smoothstep(0.45, 0.85, fbm(cp));
            vec3 lit = mix(vec3(0.09,0.07,0.08), uColA*0.35 + vec3(0.05), pow(max(dot(vP, normalize(vec3(0.0,0.2,-1.0))),0.0), 3.0));
            c = mix(c, lit, cl * smoothstep(0.02, 0.12, h) * (1.0 - smoothstep(0.5, 0.9, h)) * 0.8);
          }
          // glow above the stage
          float stageDir = pow(max(dot(vP, normalize(vec3(0.0,0.15,-1.0))),0.0), 10.0);
          c += mix(uColA,uColB,0.5)*stageDir*0.18*(0.5+uBass);
          gl_FragColor = vec4(c,1.0);
        }`,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), skyMat);
    g.add(sky);
    this.disposables.push(skyMat, sky.geometry);

    const starGeo = new THREE.BufferGeometry();
    const sp = new Float32Array(starsCount * 3);
    for (let i = 0; i < starsCount; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(1 - Math.random() * 0.9);
      sp[i * 3] = 380 * Math.sin(ph) * Math.cos(th);
      sp[i * 3 + 1] = 380 * Math.cos(ph);
      sp[i * 3 + 2] = 380 * Math.sin(ph) * Math.sin(th);
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    const starMat = new THREE.PointsMaterial({ color: '#b8c0ff', size: 1.1, sizeAttenuation: false, transparent: true, opacity: 0.7, fog: false });
    g.add(new THREE.Points(starGeo, starMat));
    this.disposables.push(starGeo, starMat);

    // distant tree line / hills silhouette
    const hillMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: { ...show.u },
      transparent: true,
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColA; varying vec2 vUv;
        float n(float x){ return sin(x*31.0)*0.25 + sin(x*73.0+1.3)*0.15 + sin(x*190.0+0.7)*0.08 + sin(x*7.0)*0.4; }
        void main(){
          float h = 0.25 + 0.12*n(vUv.x*6.2831);
          float a = step(vUv.y, h);
          vec3 c = vec3(0.006,0.005,0.012) + uColA*0.01;
          gl_FragColor = vec4(c, a);
        }`,
    });
    const hills = new THREE.Mesh(new THREE.CylinderGeometry(200, 200, 60, 128, 1, true), hillMat);
    hills.position.y = 18;
    g.add(hills);
    this.disposables.push(hillMat, hills.geometry);
  }

  private buildTrussGeometry() {
    const parts: THREE.BufferGeometry[] = [];
    const seg = (a: THREE.Vector3, b: THREE.Vector3, r: number) => {
      const len = a.distanceTo(b);
      const c = new THREE.CylinderGeometry(r, r, len, 6, 1);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      c.applyQuaternion(q);
      const m = a.clone().add(b).multiplyScalar(0.5);
      c.translate(m.x, m.y, m.z);
      parts.push(c);
    };
    // square box truss between two points
    const truss = (a: THREE.Vector3, b: THREE.Vector3, size = 0.42) => {
      const dir = b.clone().sub(a);
      const len = dir.length();
      dir.normalize();
      const up = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
      const s1 = new THREE.Vector3().crossVectors(dir, up).normalize().multiplyScalar(size / 2);
      const s2 = new THREE.Vector3().crossVectors(dir, s1).normalize().multiplyScalar(size / 2);
      const corners = [s1.clone().add(s2), s1.clone().sub(s2), s1.clone().negate().sub(s2), s1.clone().negate().add(s2)];
      for (const c of corners) seg(a.clone().add(c), b.clone().add(c), 0.035);
      const steps = Math.max(2, Math.round(len / 0.6));
      for (let i = 0; i < steps; i++) {
        const p0 = a.clone().addScaledVector(dir, (len * i) / steps);
        const p1 = a.clone().addScaledVector(dir, (len * (i + 1)) / steps);
        for (let k = 0; k < 4; k++) {
          const c0 = corners[k], c1 = corners[(k + 1) % 4];
          seg(p0.clone().add(c0), p1.clone().add(c1), 0.014);
        }
      }
    };
    const fz = -11.2, bz = -21.8, top = 16;
    // towers
    for (const x of [-21.5, 21.5]) {
      truss(new THREE.Vector3(x, 0, fz), new THREE.Vector3(x, top, fz));
      truss(new THREE.Vector3(x, 0, bz), new THREE.Vector3(x, top, bz));
      truss(new THREE.Vector3(x, top, fz), new THREE.Vector3(x, top, bz));
    }
    // front and back spans
    truss(new THREE.Vector3(-21.5, top, fz), new THREE.Vector3(21.5, top, fz));
    truss(new THREE.Vector3(-21.5, top, bz), new THREE.Vector3(21.5, top, bz));
    // mid lighting bar
    truss(new THREE.Vector3(-21.5, 12.2, -16.5), new THREE.Vector3(21.5, 12.2, -16.5), 0.36);
    // delay towers in the crowd
    for (const x of [-16, 16]) {
      for (const dx of [-0.9, 0.9])
        for (const dz of [-0.9, 0.9]) seg(new THREE.Vector3(x + dx, 0, 14 + dz), new THREE.Vector3(x + dx, 9, 14 + dz), 0.05);
      for (let y = 1; y <= 9; y += 1.5) {
        seg(new THREE.Vector3(x - 0.9, y, 13.1), new THREE.Vector3(x + 0.9, y, 13.1), 0.03);
        seg(new THREE.Vector3(x - 0.9, y, 14.9), new THREE.Vector3(x + 0.9, y, 14.9), 0.03);
        seg(new THREE.Vector3(x - 0.9, y, 13.1), new THREE.Vector3(x - 0.9, y + 1.5, 14.9), 0.02);
        seg(new THREE.Vector3(x + 0.9, y, 13.1), new THREE.Vector3(x + 0.9, y + 1.5, 14.9), 0.02);
      }
    }
    const merged = mergeGeometries(parts);
    parts.forEach((p) => p.dispose());
    return merged;
  }

  update(dt: number, f: { beat: boolean; state: string; energy: number; bass: number }) {
    // arches: a wave of light runs outward from the LED wall on every beat
    if (f.beat) this.archTrigger = 0;
    this.archTrigger += dt;
    for (const a of this.arches) {
      const t = this.archTrigger - a.delay;
      const hit = t >= 0 && t < 0.05 ? 1 : 0;
      a.level = Math.max(a.level * Math.exp(-dt * 6), hit * (0.4 + 0.6 * f.energy));
      a.mat.uniforms.uLevel.value = a.level + 0.05;
    }
    // LED content follows the music's section
    const target =
      f.state === 'drop' ? [0.9, 0.55, 0, 0]
      : f.state === 'build' ? [0.85, 0, 0.25, 0]
      : f.state === 'breakdown' ? [0, 0, 0.8, 0.6]
      : f.state === 'calm' || f.state === 'silent' ? [0, 0.2, 0.5, 0.7]
      : [0.25, 0.95, 0, 0.1];
    const k = 1 - Math.exp(-dt * 1.8);
    for (const m of this.led) {
      const v = m.uniforms.uMix.value as THREE.Vector4;
      v.x += (target[0] - v.x) * k;
      v.y += (target[1] - v.y) * k;
      v.z += (target[2] - v.z) * k;
      v.w += (target[3] - v.w) * k;
    }
    // live feed on the side screens: mostly camera in the groove and breakdown, mixed with graphics on drops
    const vt = !this.videoOn ? 0
      : f.state === 'drop' ? 0.7
      : f.state === 'build' ? 0.5
      : f.state === 'silent' ? 0
      : 0.9;
    for (const m of this.videoScreens) m.uniforms.uVideoMix.value += (vt - m.uniforms.uVideoMix.value) * k;
    // the geometric centrepiece owns the main wall in quiet passages
    const ft = this.hold ? 1 : f.state === 'breakdown' ? 1 : f.state === 'calm' ? 0.85 : f.state === 'build' ? 0.6 : f.state === 'drop' ? 0.3 : f.state === 'silent' ? 0 : 0.35;
    if (this.figureMat) this.figureMat.uniforms.uFigure.value += (ft - this.figureMat.uniforms.uFigure.value) * (1 - Math.exp(-dt * 0.9));
  }

  /** Change the name shown on every LED screen. */
  setText(text: string, hold = false) {
    this.hold = hold;
    if (hold) this.figureMat?.uniforms.uFit.value.set(1.3, 1.15, 0.03, 0.26);
    else this.figureMat?.uniforms.uFit.value.set(1.05, 2.2, 0, 1);
    for (const m of this.led) {
      (m.uniforms.uText.value as THREE.Texture).dispose();
      m.uniforms.uText.value = hold ? messageMask(text) : textMask(text);
    }
  }

  dispose() {
    this.disposables.forEach((d) => d.dispose());
    this.led.forEach((m) => {
      (m.uniforms.uText.value as THREE.Texture).dispose();
      m.dispose();
    });
  }
}
