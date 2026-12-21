/**
 * Homepage 3D scene: the Sun Gate, the mainstage's ring of light, stands half sunk below the
 * horizon like a sunrise that never finishes. A field of thousands of dancers (heads and held-up
 * phone lights) fills the ground in front of it, all on the beat at 124 BPM. The page scrolls
 * over it: scrolling lifts the camera above the crowd, hovering a DJ re-lights the ring in their
 * stage colours, and Enter flies the camera through the ring into the festival.
 *
 * three.js is loaded on demand (the festival needs it next anyway). Returns null where WebGL is
 * not available, so the caller can keep the 2D fallback.
 */
type Three = typeof import('three');

export interface HeroScene {
  /** Re-light the ring in a DJ's colours (three CSS colours), or back to dawn with null. */
  setPalette(cols: [string, string, string] | null): void;
  /** Fly through the gate. Resolves when the camera is through. */
  dive(): Promise<void>;
  dispose(): void;
}

const BPM = 124;
const DAWN: [string, string, string] = ['#ffb35c', '#ff5d8f', '#8b5cff'];

/** onHorizon: where the horizon falls in the resting shot, as a fraction of the canvas height. */
export async function startHeroScene(canvas: HTMLCanvasElement, onHorizon?: (frac: number) => void): Promise<HeroScene | null> {
  let THREE: Three;
  try {
    THREE = await import('three');
  } catch {
    return null;
  }
  if (!canvas.isConnected) return null;
  let renderer: import('three').WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
    return null;
  }
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const small = Math.min(innerWidth, innerHeight) < 700;
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);
  const disposables: { dispose(): void }[] = [];
  let crowdMat: import('three').ShaderMaterial | null = null;

  // ---- shared uniforms ------------------------------------------------------------------
  const U = {
    uTime: { value: 0 },
    uBeat: { value: 0 }, // beats since start (float)
    uKick: { value: 0 }, // 1 on the beat, decaying
    uA: { value: new THREE.Color(DAWN[0]) },
    uB: { value: new THREE.Color(DAWN[1]) },
    uC: { value: new THREE.Color(DAWN[2]) },
    uFlare: { value: 0 }, // the dive's flash
    uDim: { value: 1 },
  };
  const target = DAWN.map((c) => new THREE.Color(c));

  const GATE_Z = -70, GATE_R = 40;
  // resting camera: on a riser at the back of the field, looking over the crowd at the gate
  const REST = { y: 7, z: 18, ly: 9 };

  // ---- the Sun Gate: three rings of LED dots, a chase climbing both sides on every beat --
  {
    const radii = [GATE_R, GATE_R - 3.2, GATE_R - 6.4];
    const angles: number[] = [], rads: number[] = [], ringIx: number[] = [];
    radii.forEach((r, ri) => {
      const n = Math.round((Math.PI * r) / 1.05); // upper half only, plus a little below the horizon
      for (let i = 0; i <= n; i++) {
        const a = -0.08 + (i / n) * (Math.PI + 0.16);
        angles.push(a);
        rads.push(r);
        ringIx.push(ri);
      }
    });
    const geo = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    geo.index = quad.index;
    geo.setAttribute('position', quad.attributes.position);
    geo.setAttribute('uv', quad.attributes.uv);
    geo.setAttribute('aAng', new THREE.InstancedBufferAttribute(new Float32Array(angles), 1));
    geo.setAttribute('aRad', new THREE.InstancedBufferAttribute(new Float32Array(rads), 1));
    geo.setAttribute('aRing', new THREE.InstancedBufferAttribute(new Float32Array(ringIx), 1));
    geo.instanceCount = angles.length;
    const mat = new THREE.ShaderMaterial({
      uniforms: U,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float aAng, aRad, aRing;
        uniform float uBeat, uKick, uTime, uFlare;
        varying vec2 vUv; varying float vH; varying float vLit;
        void main(){
          vUv = uv;
          vec3 c = vec3(cos(aAng) * aRad, sin(aAng) * aRad, ${GATE_Z.toFixed(1)});
          vH = clamp(sin(aAng), 0.0, 1.0);             // 0 at the horizon, 1 at the top
          // a chase that climbs from the horizon toward the top on every beat, and never gets there
          float climb = fract(uBeat) * 0.92;
          float chase = exp(-pow((vH - climb) * 9.0, 2.0));
          float ring = aRing == 1.0 ? 0.65 : 1.0;
          vLit = ring * (0.5 + 0.8 * chase + 0.45 * uKick * (1.0 - vH) + 1.5 * uFlare);
          float size = (1.5 + 0.5 * chase) * (1.0 + uFlare);
          vec4 mv = viewMatrix * vec4(c, 1.0);
          mv.xy += position.xy * size;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uA, uB, uC; uniform float uDim;
        varying vec2 vUv; varying float vH; varying float vLit;
        void main(){
          float d = length(vUv - 0.5) * 2.0;
          float core = smoothstep(1.0, 0.25, d);
          float halo = exp(-d * d * 2.2) * 0.5;
          vec3 col = mix(uA, uB, smoothstep(0.0, 0.55, vH));
          col = mix(col, uC, smoothstep(0.55, 1.0, vH));
          col = mix(col, vec3(1.0), core * 0.35);
          gl_FragColor = vec4(col * (core + halo) * vLit * uDim, 1.0);
        }`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    scene.add(mesh);
    disposables.push(geo, quad, mat);
  }

  // ---- the dawn: a glow behind the horizon that breathes with the kick ------------------
  {
    const geo = new THREE.PlaneGeometry(260, 120);
    const mat = new THREE.ShaderMaterial({
      uniforms: U,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform vec3 uA, uB, uC; uniform float uKick, uFlare, uDim; varying vec2 vUv;
        void main(){
          vec2 p = (vUv - vec2(0.5, 0.0)) * vec2(2.2, 1.0);
          float r = length(p);
          float sun = exp(-r * r * 9.0) * (0.75 + 0.25 * uKick);
          float wide = exp(-r * r * 2.2) * 0.35;
          vec3 col = uA * sun + mix(uB, uC, smoothstep(0.1, 0.8, r)) * wide;
          gl_FragColor = vec4(col * (uDim + 2.5 * uFlare), 1.0);
        }`,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(0, 58, GATE_Z - 8);
    m.scale.set(1.3, 1.2, 1);
    scene.add(m);
    disposables.push(geo, mat);
  }

  // ---- searchlights rising from behind the gate --------------------------------------
  const beams: import('three').Mesh[] = [];
  {
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.translate(0, 0.5, 0);
    const mat = new THREE.ShaderMaterial({
      uniforms: U,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform vec3 uA, uB; uniform float uKick, uDim, uFlare; varying vec2 vUv;
        void main(){
          float w = mix(0.02, 0.5, vUv.y);                   // narrow at the lamp, wide up high
          float edge = smoothstep(w, 0.0, abs(vUv.x - 0.5));
          float fade = (1.0 - vUv.y) * smoothstep(0.0, 0.04, vUv.y);
          vec3 col = mix(uA, uB, vUv.y) * 0.5 + 0.25;
          gl_FragColor = vec4(col * edge * fade * (0.16 + 0.22 * uKick) * (uDim + uFlare), 1.0);
        }`,
    });
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(geo, mat);
      const x = (i / 9 - 0.5) * 70;
      m.position.set(x, -1, GATE_Z - 4);
      m.scale.set(26, 150, 1);
      m.userData = { x, sp: 0.18 + ((i * 37) % 10) / 40, off: i * 1.7 };
      scene.add(m);
      beams.push(m);
    }
    disposables.push(geo, mat);
  }

  // ---- the ground: dark, lit from the gate ------------------------------------------
  {
    const geo = new THREE.PlaneGeometry(600, 400);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      uniforms: U,
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */ `
        uniform vec3 uA, uB; uniform float uKick, uDim; varying vec3 vW;
        void main(){
          float d = length((vW.xz - vec2(0.0, ${GATE_Z.toFixed(1)})) * vec2(0.35, 1.0));
          float spill = exp(-d * 0.035) * (0.55 + 0.2 * uKick);
          vec3 col = vec3(0.016, 0.014, 0.05) + mix(uA, uB, 0.4) * spill * 0.35 * uDim;
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.z = -100;
    scene.add(m);
    disposables.push(geo, mat);
  }

  // ---- the crowd: heads, backlit by the gate, hopping on the beat; some hold up phones ---
  {
    const pos: number[] = [], seed: number[] = [];
    let s = 9;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const step = small ? 0.95 : 0.62;
    for (let z = 14; z > GATE_Z + 6; z -= step) {
      const half = 30 + (14 - z) * 0.9;
      for (let x = -half; x < half; x += step) {
        if (rnd() < 0.12) continue;
        pos.push(x + (rnd() - 0.5) * step * 0.8, 0, z + (rnd() - 0.5) * step * 0.8);
        seed.push(rnd());
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...U, uPx: { value: 1 } },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute float aSeed;
        uniform float uBeat, uKick, uPx;
        varying float vPhone; varying float vBack; varying float vSeed;
        void main(){
          vSeed = aSeed;
          vPhone = step(0.955, aSeed);
          // hop on the beat; a quarter of the crowd is half a beat behind (they jump on the off-beat)
          float ph = fract(uBeat + (aSeed < 0.25 ? 0.5 : 0.0) + aSeed * 0.06);
          float hop = pow(max(0.0, sin(ph * 3.14159)), 1.6) * (0.12 + 0.18 * fract(aSeed * 7.0));
          vec3 p = position + vec3(0.0, 1.55 + 0.2 * fract(aSeed * 13.0) + hop + vPhone * 0.55, 0.0);
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          vBack = clamp(1.0 - (position.z - ${GATE_Z.toFixed(1)}) / 80.0, 0.0, 1.0); // nearer the gate = more backlight
          gl_PointSize = (vPhone > 0.5 ? 0.16 : 0.36) * uPx / -mv.z;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uA, uB; uniform float uKick, uTime, uDim;
        varying float vPhone; varying float vBack; varying float vSeed;
        void main(){
          vec2 q = gl_PointCoord - 0.5;
          float d = length(q) * 2.0;
          if (d > 1.0) discard;
          if (vPhone > 0.5) {
            float tw = 0.6 + 0.4 * sin(uTime * (1.5 + vSeed * 3.0) + vSeed * 40.0);
            gl_FragColor = vec4(vec3(1.0, 0.93, 0.82) * tw * 1.4 * uDim, smoothstep(1.0, 0.2, d));
            return;
          }
          // a dark head with a rim of gate light along its top edge
          float rim = smoothstep(0.45, 1.0, d) * smoothstep(0.2, -0.5, q.y);
          vec3 col = vec3(0.02, 0.018, 0.05) + mix(uB, uA, vBack) * rim * (0.35 + 0.9 * vBack) * (0.7 + 0.5 * uKick) * uDim;
          gl_FragColor = vec4(col, smoothstep(1.0, 0.85, d));
        }`,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 2;
    scene.add(pts);
    disposables.push(geo, mat);
    crowdMat = mat;
  }

  // ---- stars ---------------------------------------------------------------------
  {
    const pos: number[] = [];
    for (let i = 0; i < 900; i++) {
      const a = Math.random() * Math.PI - Math.PI;
      const e = 0.06 + Math.random() * 0.9;
      pos.push(Math.cos(a) * 300 * Math.cos(e), Math.sin(e) * 300, Math.sin(a) * 300 * Math.cos(e) - 40);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0xece9ff, size: 1.3, sizeAttenuation: false, transparent: true, opacity: 0.55, depthWrite: false });
    scene.add(new THREE.Points(geo, mat));
    disposables.push(geo, mat);
  }

  // ---- camera: drifts with the pointer, rises with the scroll -----------------------
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  const onMove = (e: PointerEvent) => {
    pointer.x = (e.clientX / innerWidth) * 2 - 1;
    pointer.y = (e.clientY / innerHeight) * 2 - 1;
  };
  addEventListener('pointermove', onMove, { passive: true });

  let w = 0, h = 0;
  const resize = () => {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    const pr = Math.min(devicePixelRatio || 1, small ? 1.5 : 1.75);
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    // keep the whole gate in view on a portrait phone
    camera.fov = camera.aspect < 1 ? 50 + (1 - camera.aspect) * 30 : 50;
    camera.updateProjectionMatrix();
    crowdMat!.uniforms.uPx.value = h * pr * 0.9;
    // report where the horizon sits in the resting shot, so the page can stand its wordmark on it
    camera.position.set(0, REST.y, REST.z);
    camera.lookAt(0, REST.ly, GATE_Z);
    camera.updateMatrixWorld();
    const hz = new THREE.Vector3(0, 1.7, GATE_Z + 6).project(camera); // the back row of the crowd
    onHorizon?.((1 - hz.y) / 2);
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  let raf = 0;
  let last = performance.now();
  let diveT = -1;
  let diveDone: (() => void) | null = null;
  const look = new THREE.Vector3();

  const frame = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const t = reduce ? 2.2 : now / 1000;
    U.uTime.value = t;
    U.uBeat.value = (t * BPM) / 60;
    U.uKick.value = reduce ? 0.3 : Math.pow(1 - (U.uBeat.value % 1), 3);
    const k = 1 - Math.exp(-dt * 3);
    U.uA.value.lerp(target[0], k);
    U.uB.value.lerp(target[1], k);
    U.uC.value.lerp(target[2], k);

    pointer.sx += (pointer.x - pointer.sx) * (1 - Math.exp(-dt * 2));
    pointer.sy += (pointer.y - pointer.sy) * (1 - Math.exp(-dt * 2));
    const scroll = Math.min(1.5, scrollY / Math.max(1, innerHeight));
    U.uDim.value = 1 - 0.3 * Math.min(1, scroll);

    // resting shot: eye height in the crowd, rising toward a view over the field as you scroll
    let cy = REST.y + scroll * 10, cz = REST.z - scroll * 6;
    let ly = REST.ly + scroll * 1.5;
    if (diveT >= 0) {
      diveT += dt;
      const p = Math.min(1, diveT / 1.5);
      const e = p * p * p; // ease in: a slow lean, then the rush
      cz = REST.z + (GATE_Z - 24 - REST.z) * e;
      cy = cy + (GATE_R * 0.45 - cy) * Math.min(1, e * 1.3);
      ly = cy + 2;
      U.uFlare.value = Math.max(0, (p - 0.55) / 0.45) ** 2;
      camera.fov = 50 + 35 * e;
      camera.updateProjectionMatrix();
      if (p >= 1 && diveDone) { diveDone(); diveDone = null; }
    }
    camera.position.set(pointer.sx * 2.2, cy - pointer.sy * 0.6, cz);
    look.set(pointer.sx * 0.8, ly, GATE_Z);
    camera.lookAt(look);

    for (const b of beams) {
      const d = b.userData as { x: number; sp: number; off: number };
      b.rotation.z = Math.sin(t * d.sp + d.off) * 0.5;
    }
    renderer.render(scene, camera);
    if (!reduce || diveT >= 0) raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  // with reduced motion the scene is a still picture: redraw only when something changes
  const redraw = () => { if (reduce && diveT < 0) { cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); } };
  if (reduce) addEventListener('scroll', redraw, { passive: true });

  return {
    setPalette(cols) {
      (cols ?? DAWN).forEach((c, i) => target[i].set(c));
      if (reduce) U.uA.value.copy(target[0]), U.uB.value.copy(target[1]), U.uC.value.copy(target[2]), redraw();
    },
    dive() {
      if (reduce) return Promise.resolve();
      if (diveT >= 0) return new Promise<void>((r) => { const prev = diveDone; diveDone = () => { prev?.(); r(); }; });
      diveT = 0;
      return new Promise<void>((r) => (diveDone = r));
    },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      removeEventListener('pointermove', onMove);
      removeEventListener('scroll', redraw);
      diveDone?.();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
