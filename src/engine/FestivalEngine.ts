/**
 * FestivalEngine: owns the renderer, the scene and the frame loop. Framework-free so the UI
 * (React today) and later the multiplayer layer can drive it through a small API.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import type { AudioEngine } from '../audio/AudioEngine';
import type { AudioFeatures } from '../audio/Analyzer';
import type { PerformerConfig } from '../config/performers';
import { QUALITY_ORDER, settingsFor, type QualityLevel, type QualitySettings } from '../config/quality';
import { Booth } from './Booth';
import { CameraRig, sideOf, type CameraMode } from './CameraRig';
import { STAYS } from './hail';
import { nextBurst, spotOf, Touch, type Spot } from './touch';
import { nearestTo, type Someone } from './pick';
import { Crowd } from './Crowd';
import { Lighting } from './Lighting';
import { Particles } from './Particles';
import { Performer } from './Performer';
import { Show } from './show';
import { Speakers } from './Speakers';
import { lodReady } from './lod';
import { restsWhenHidden, standsStill } from './studio';
import { Grounds } from './Grounds';
import { Stage } from './Stage';
import { MegaStage } from './MegaStage';
import { LiveFeed } from './LiveFeed';
import { ShowFx } from './ShowFx';
import type { ActLook } from '../config/spotify';
import { Pyro } from './Pyro';
import { RealCrowd } from './RealCrowd';
import { RealPerformer } from './RealPerformer';
import { bakedVariant, CROWD_BASE, CROWD_FILES, DJ_FILE, loadGLTF, nextFrame } from './characters';
import { AutoPilot } from '../audio/AutoPilot';
import { LensPass } from './LensPass';
import { playShout, type ShoutKind } from '../audio/crowdShout';
import { STAGE } from './Stage';
import { Snow } from './Snow';
import { Band } from './Band';
import { bandModel, type BandSpec } from '../config/bands';
import { FOCUS } from './Stage';
import { MIRRORED, StageFloor, mirrored } from './StageFloor';
import { loadMotions, type Motion } from './motions';
import { loadTakes, type Take } from './mover';
import { deckMoves, extraNames, motionNames, movesFor } from './moves';
import { deckRepertoire, repertoires, takeNames } from './repertoire';
import { loadOwn, ownOf } from '../performers/loader';
import { dressHuman } from './human';
import { roundBody } from './smooth';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface EngineStats {
  fps: number;
  quality: QualityLevel;
  crowd: number;
  state: AudioFeatures['state'];
  bpm: number;
  energy: number;
  realistic: boolean;
}

/** Builds a moody environment map so metal surfaces pick up coloured reflections. */
function makeEnvironment(renderer: THREE.WebGLRenderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#020205');
  const add = (color: string, x: number, y: number, z: number, w: number, h: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    scene.add(m);
  };
  add('#5b2bd6', 0, 4, -10, 16, 6);
  add('#1f5bff', -10, 3, 0, 6, 8);
  add('#ff2fb3', 10, 3, 0, 6, 8);
  add('#ffffff', 0, 10, 0, 4, 4);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(scene, 0.04);
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  });
  pmrem.dispose();
  return rt;
}

/** the recordings a DJ needs */
const deckNames = (look: ActLook) => [...new Set([...deckMoves(look.accent, look.way?.groove), ...(look.way?.loud ? [look.way.loud] : [])].map((n) => n.replace('~', '')))];

/** a phone gets the light copies; one that can take more still sees the person the show is about in full */
const lightCopy = (quality: QualityLevel, lead: boolean) => quality === 'low' || (!lead && matchMedia('(pointer: coarse)').matches);

/** a DJ: their body, dancing with the motion file the bands share */
async function loadPerson(path: string, quality: QualityLevel, motions: string[]): Promise<GLTF> {
  const id = path.split('/').pop()!.replace(/\.\w+$/, '');
  const [person, moves] = await Promise.all([loadOwn(id, quality).then((own) => own ?? loadGLTF(id.startsWith('dj-') ? bandModel(id, lightCopy(quality, true)) : path)), loadGLTF(bandModel('moves')), loadMotions(motions)]);
  if (!person.animations.length) person.animations = moves.animations;
  return person;
}

export class FestivalEngine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly show = new Show();
  readonly rig: CameraRig;
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private stage!: Stage;
  private mega!: MegaStage;
  private grade: ShaderPass | null = null;
  private fx!: ShowFx;
  /** the act on stage while an artist's music plays from Spotify; null = the house performer */
  private act: { name: string; look: ActLook; band?: BandSpec; message?: string } | null = null;
  /** a live band on stage in place of the DJ booth (rock acts) */
  private band: Band | null = null;
  /** band members' models, loaded the first time their band is picked */
  private readonly bandModels = new Map<string, GLTF>();
  private motions = new Map<string, Motion>();
  private takes = new Map<string, Take>();
  private feed: LiveFeed | null = null;
  private snow: Snow | null = null;
  private screenMessage: string | null = null;
  private booth!: Booth;
  private performer!: Performer | RealPerformer;
  private crowd!: Crowd | RealCrowd;
  private pyro!: Pyro;
  private touch!: Touch;
  private assets: { dj: GLTF | null; crowd: GLTF[] } | null = null;
  readonly autopilot = new AutoPilot();
  /** 'audio' = analyse what's playing; 'autopilot' = generic clock (used while Spotify plays) */
  featureSource: 'audio' | 'autopilot' = 'audio';
  /** true once the realistic characters are on stage */
  realistic = false;
  private lighting!: Lighting;
  private floor!: StageFloor;
  private particles!: Particles;
  private speakers!: Speakers;
  private grounds!: Grounds;
  private studioGen = 0;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private raf = 0;
  private last = 0;
  private time = 0;
  private running = false;
  private qualityLevel: QualityLevel;
  autoQuality = true;
  private frameTimes: number[] = [];
  private slowSince = -1;
  private fps = 60;
  private readonly ro: ResizeObserver;
  private onStats: ((s: EngineStats) => void) | null = null;
  onError: ((msg: string) => void) | null = null;
  private statsT = 0;
  private visibilityHandler: () => void;

  constructor(
    private readonly container: HTMLElement,
    private readonly audio: AudioEngine,
    private readonly performerCfg: PerformerConfig,
    quality: QualityLevel,
  ) {
    this.qualityLevel = quality;
    // (with the glow on, edges are smoothed in the picture's finish: smoothing them here as well only cost memory)
    this.renderer = new THREE.WebGLRenderer({ antialias: !settingsFor(quality).bloom, powerPreference: 'high-performance', alpha: false, stencil: false });
    RealPerformer.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setClearColor('#020205');
    this.renderer.domElement.className = 'stage-canvas';
    // surface shader problems on screen instead of failing silently
    this.renderer.debug.onShaderError = (gl, program, vs, fs) => {
      const log = [gl.getProgramInfoLog(program), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs)].filter(Boolean).join(' ').slice(0, 300);
      this.onError?.(`A graphics shader failed to compile: ${log}`);
    };
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 900);
    this.camera.position.set(0, 1.7, 9);
    this.rig = new CameraRig(this.camera, this.renderer.domElement);
    Object.assign(this.rig.pressed, {
      tap: (x: number, y: number, finger: boolean) => this.touched(x, y, finger),
      hold: (x: number, y: number) => { this.held = { at: this.spotAt(x, y).at, k: 0 }; },
      carry: (x: number, y: number) => this.held?.at.copy(this.spotAt(x, y).at),
      let: (_x: number, _y: number, off: boolean) => this.letGo(off),
    });

    this.envRT = makeEnvironment(this.renderer);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.35;
    this.show.setPerformer(performerCfg);
    this.build();

    // (a new size wipes the picture: it waits for the next frame, which draws right after. Wiped here, every move of a phone's
    // address bar was a black blink)
    this.ro = new ResizeObserver(() => { if (this.running) this.resized = true; else this.resize(); });
    this.ro.observe(container);
    this.resize();
    this.renderer.domElement.addEventListener('webglcontextlost', this.lost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.restored);
    this.visibilityHandler = () => {
      this.last = performance.now();
    };
    document.addEventListener('visibilitychange', this.visibilityHandler);
  }

  /** (Re)build everything whose size depends on the quality level. */
  private build() {
    const q = (this.q = settingsFor(this.qualityLevel));
    this.eased = 0;
    this.sharpness = 1;
    this.disposeScene();
    this.stage = new Stage(this.show, this.performerCfg.ledText, q.stars);
    this.booth = new Booth(this.show, this.performerCfg.ledText);
    this.buildCharacters();
    this.mega = new MegaStage(this.show, { flags: q.flags, towerLasers: q.towerLasers });
    this.fx = new ShowFx(this.show, { fixtures: q.beamFans, sheets: q.laserSheets, phones: q.phones });
    this.pyro = new Pyro(this.show);
    this.touch = new Touch(this.show, this.qualityLevel === 'low' ? 120 : 220, q.bloom ? 0.4 : 1);
    this.lighting = new Lighting(this.show, q.beams, q.lasers, q.shadows);
    this.renderer.shadowMap.enabled = q.shadows;
    this.renderer.shadowMap.autoUpdate = q.shadowEvery === 1;
    this.floor = new StageFloor(this.show, q.mirror, q.shadows, this.camera, q.mirrorAll ? 1 : 2);
    this.scene.add(this.floor.group);
    this.stage.mirrored.forEach(mirrored);
    if (q.mirrorAll) mirrored(this.booth.group);
    if (q.mirrorAll) this.lighting.group.traverse((o) => { if ((o as THREE.Light).isLight) o.layers.enable(MIRRORED); });
    this.particles = new Particles(this.show, q.haze);
    this.speakers = new Speakers();
    this.grounds = new Grounds();
    standsStill(this.stage.group);
    restsWhenHidden(this.booth.group);
    this.scene.add(this.grounds.group);
    // Blender-built booth and PA: swap in when they arrive (the simple versions show meanwhile)
    const gen = ++this.studioGen;
    const booth = this.booth, speakers = this.speakers;
    // (their shaders are built in the background first: built on the spot, each one froze the show
    // for a moment on phones, a few seconds after the doors opened)
    const boothIn = loadGLTF('models/studio/booth.json')
      .then(async (g) => {
        await this.prepare(g.scene);
        if (gen === this.studioGen) booth.setStudio(g.scene);
      })
      .catch(() => undefined);
    const paIn = Promise.all([loadGLTF('models/studio/line-array-hang.json'), loadGLTF('models/studio/subwoofer-2x18.json'), lodReady])
      .then(async ([h, sub]) => {
        const boxes = Speakers.studio(h.scene, sub.scene, q.boxes);
        // the PA is drawn instanced, which needs shaders of its own: build them on a stand-in copy
        const standIn = new Speakers();
        standIn.setStudio(boxes);
        await this.prepare(standIn.group);
        if (gen === this.studioGen) speakers.setStudio(boxes);
      })
      .catch(() => undefined);
    void Promise.all([boothIn, paIn]).then(() => this.studioDone());
    this.scene.add(this.stage.group, this.mega.group, this.fx.group, this.booth.group, this.lighting.group, this.particles.group, this.speakers.group, this.pyro.group, this.touch.group);
    if (this.act) {
      const text = (this.act.message ?? this.act.name).toUpperCase();
      this.stage.setText(text, !!this.act.message);
      this.mega.setScreenText(text, !!this.act.message);
    } else this.mega.setScreenText(this.performerCfg.ledText);
    if (this.screenMessage) this.setScreenMessage(this.screenMessage);
    this.mounted = this.act?.band && this.realistic ? this.mountBand(this.act.band, this.act.look.accent) : Promise.resolve();
    if (q.imag > 0) {
      this.feed = new LiveFeed(q.imag, [...this.stage.videoScreens, this.mega.gateScreen]);
      this.stage.videoOn = true;
      this.mega.videoOn = true;
    }
    this.setupPost();
    this.resize();
  }

  /** Realistic characters when loaded; the light procedural ones until then (or if loading fails). */
  private buildCharacters() {
    this.swapCharacters(this.makeCharacters());
  }

  /** The DJ and crowd for the current quality: realistic when loaded, else the light procedural ones. */
  private makeCharacters(deferImpostors = false): { performer: FestivalEngine['performer']; crowd: FestivalEngine['crowd'] } {
    const q = this.q;
    if (this.assets) {
      try {
        const crowd = new RealCrowd(this.show, this.assets.crowd, this.renderer, q.nearCrowd, q.farCrowd, CROWD_BASE.slice(0, this.assets.crowd.length), deferImpostors, q.closeCrowd);
        // (with a band on, nobody stands at the decks: a simple figure keeps the place, unseen)
        const performer = this.act?.band ? new Performer(this.performerCfg, this.booth) : this.makeRealPerformer();
        this.realistic = true;
        return { performer, crowd };
      } catch (e) {
        console.error(e);
        this.onError?.(`Realistic characters could not be shown: ${(e as Error).message}`);
        this.assets = null;
        this.realistic = false;
      }
    }
    return { performer: new Performer(this.performerCfg, this.booth), crowd: new Crowd(this.show, q.crowdCount, q.crowdDetailRadius) };
  }

  private swapCharacters(next: { performer: FestivalEngine['performer']; crowd: FestivalEngine['crowd'] }) {
    for (const part of [this.performer, this.crowd]) {
      if (!part) continue;
      this.scene.remove(part.group);
      part.dispose();
    }
    this.performer = next.performer;
    this.crowd = next.crowd;
    standsStill(this.crowd.group);
    restsWhenHidden(this.performer.group);
    this.scene.add(this.performer.group, this.crowd.group);
  }

  /** Load the realistic DJ and crowd (≈ 12 MB), then swap them in. */
  /** models of the acts, loaded the first time each artist is picked */
  private readonly actModels = new Map<string, GLTF>();
  private actRequest = 0;

  private makeRealPerformer() {
    const a = this.assets!;
    const look = this.act?.look ?? null;
    let body: GLTF | null = a.dj;
    if (look && typeof look.body === 'number') body = a.crowd[look.body] ?? a.dj;
    else if (look && typeof look.body === 'string') body = this.actModels.get(look.body) ?? a.dj;
    // the act's look goes with its own model (which may also be standing in as the default DJ)
    const ownModel = look && typeof look.body === 'string' && body === this.actModels.get(look.body);
    if (!body) throw new Error('no model for this DJ');
    const them = new RealPerformer(body, this.performerCfg, this.booth, look && (body !== a.dj || ownModel || look.body === 'dj') ? look : null, this.motions);
    them.give(this.takes);
    return them;
  }

  private async swapPerformer() {
    if (!this.assets || !this.realistic) return;
    const req = this.actRequest;
    let next: FestivalEngine['performer'];
    // (the DJ who stands in for an act without a model: fetched only if one is ever needed)
    const own = this.act?.look.body;
    if (!this.assets.dj && !(typeof own === 'string' && this.actModels.has(own))) this.assets.dj = await loadGLTF(DJ_FILE);
    if (!this.assets) return;
    try {
      next = this.makeRealPerformer();
    } catch (e) {
      console.error(e);
      this.act = null;
      next = this.makeRealPerformer();
    }
    // ready on the graphics card before it steps on stage, so the show doesn't stall
    await this.prepare(next.group);
    if (req !== this.actRequest || !this.assets) {
      next.dispose();
      return;
    }
    this.scene.remove(this.performer.group);
    this.performer.dispose();
    this.performer = next;
    restsWhenHidden(next.group);
    this.showDecks();
    this.scene.add(this.performer.group);
  }

  /**
   * Get models ready to appear without a stall: their pictures go to the graphics card a few per
   * frame (else all at once on their first frame), then their shaders compile in the background.
   */
  /**
   * Compile shaders in the background for how they will really be drawn. With bloom on, the scene
   * is drawn into an off-screen image first, and three.js builds a different shader for that than
   * for drawing straight to the screen: compiled for the screen, every shader was built a second
   * time, synchronously, on its first real frame (a stall of a second or more on phones).
   */
  private compileFor(obj: THREE.Object3D, targetScene: THREE.Scene | null = null) {
    const prev = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.composer ? this.composer.readBuffer : null);
    const done = this.renderer.compileAsync(obj, this.camera, targetScene);
    this.renderer.setRenderTarget(prev);
    return done.catch(() => undefined);
  }

  private async prepare(...groups: THREE.Object3D[]) {
    const textures = new Set<THREE.Texture>();
    const add = (v: unknown) => {
      const t = v as THREE.Texture | null;
      if (t?.isTexture && !t.isRenderTargetTexture) textures.add(t);
    };
    for (const g of groups)
      g.traverse((o) => {
        const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        for (const m of mat ? (Array.isArray(mat) ? mat : [mat]) : []) {
          Object.values(m).forEach(add);
          const uniforms = { ...((m as THREE.ShaderMaterial).uniforms ?? {}), ...(m.userData?.u ?? {}) } as Record<string, { value?: unknown }>;
          for (const u of Object.values(uniforms)) add(u?.value);
        }
      });
    let t0 = performance.now();
    for (const t of textures) {
      this.renderer.initTexture(t);
      if (performance.now() - t0 > 6) {
        await nextFrame();
        t0 = performance.now();
      }
    }
    const holder = new THREE.Group();
    const parents = groups.map((g) => g.parent);
    holder.add(...groups);
    await this.compileFor(holder, this.scene);
    groups.forEach((g, i) => (parents[i] ? parents[i]!.add(g) : holder.remove(g)));
  }

  /** Put a band on stage (their models must be loaded): the DJ and booth step aside. */
  private async mountBand(spec: BandSpec, accent: string) {
    const req = this.actRequest;
    this.unmountBand();
    const band = new Band(spec, this.bandModels, this.motions, accent);
    band.give(this.takes);
    // pictures to the graphics card and shaders compiled before it appears
    await this.prepare(band.group);
    if (req !== this.actRequest || this.act?.band !== spec) {
      band.dispose();
      return;
    }
    this.unmountBand();
    this.band = band;
    if (this.q.mirrorAll) mirrored(band.group);
    band.group.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) o.castShadow = true; });
    this.scene.add(band.group);
    this.showDecks();
    this.fx.wristbands = spec.wristbands ? 1 : 0;
    this.lighting.setBand(true);
    // screens and lamps glow; people don't
    if (this.bloom) this.bloom.threshold = 1.25;
  }

  /** the DJ and booth: off stage for a band, from the moment one is picked (it may still be loading) */
  private showDecks(on = !this.band && !this.act?.band) {
    this.booth.group.visible = on;
    if (this.performer) this.performer.group.visible = on;
  }

  private unmountBand() {
    if (!this.band) return;
    this.scene.remove(this.band.group);
    this.band.dispose();
    this.band = null;
    this.showDecks();
    this.fx.wristbands = 0;
    this.lighting.setBand(false);
    if (this.bloom) this.bloom.threshold = 1;
    if (this.crowd instanceof RealCrowd) this.crowd.override = null;
  }

  /**
   * Put the original performer made for this artist's music on stage (loading their model the first
   * time), with the artist's name on the screens and the act's stage colours.
   */
  async setAct(act: { name: string; look: ActLook; band?: BandSpec; message?: string } | null) {
    const req = ++this.actRequest;
    this.act = act;
    if (act?.band) {
      const band = act.band;
      this.showDecks();
      this.show.setColors(...act.look.palette);
      const text = (act.message ?? act.name).toUpperCase();
      this.stage.setText(text, !!act.message);
      this.mega.setScreenText(text, !!act.message);
      // only this band's members download (once; the browser keeps them)
      // (and what they do: the clips every band shares, and the recordings of these people's own moves)
      this.keepOwn(band.members.map((m) => m.id));
      const missing = [...new Set(['moves', ...band.members.map((m) => m.id)])].filter((id) => !this.bandModels.has(id));
      try {
        const [loaded, takes] = await Promise.all([Promise.all(missing.map(async (id) => {
          const lead = band.members.some((m) => m.id === id && (m.role === 'vocals' || m.role === 'mc'));
          return (await loadOwn(id, this.qualityLevel, lead)) ?? loadGLTF(bandModel(id, lightCopy(this.qualityLevel, lead)));
        })), loadTakes(takeNames(repertoires(band)))]);
        this.takes = takes;
        // (without them everyone moves with the short recordings)
        const motions = await loadMotions(takes.size ? extraNames(movesFor(band)) : motionNames(movesFor(band)));
        this.motions = motions;
        // the rounding of heads and shoulders (see smooth.ts) is done here, a person a frame, not all at once as they walk on
        for (const i of missing.keys()) {
          if (!ownOf(loaded[i]) && !dressHuman(loaded[i], RealPerformer.anisotropy)) loaded[i].scene.traverse(roundBody);
          await nextFrame();
        }
        missing.forEach((id, i) => this.bandModels.set(id, loaded[i]));
      } catch (e) {
        console.error(e);
        this.onError?.(`This act could not load: ${(e as Error).message}`);
        if (req === this.actRequest) this.showDecks(!this.band);
        return;
      }
      if (req !== this.actRequest) return;
      // the band needs the realistic characters' lighting set-up; wait for them if they're still coming
      if (!this.realistic) {
        this.pendingBand = true;
        return;
      }
      await this.mountBand(band, act.look.accent);
      return;
    }
    this.unmountBand();
    this.showDecks();
    if (act) this.show.setColors(...act.look.palette);
    else this.show.setPerformer(this.performerCfg);
    const text = act ? act.name.toUpperCase() : this.performerCfg.ledText;
    this.stage.setText(text);
    this.mega.setScreenText(text);
    const path = act && typeof act.look.body === 'string' ? act.look.body : null;
    this.keepOwn(path ? [path] : []);
    if (path) {
      try {
        // (what has come before is there at once; the recordings are each act's own)
        const takes = loadTakes(takeNames([deckRepertoire(act!.look.accent)])), motions = loadMotions(deckNames(act!.look));
        if (!this.actModels.has(path)) this.actModels.set(path, await loadPerson(path, this.qualityLevel, deckNames(act!.look)));
        const [t, m] = await Promise.all([takes, motions]);
        if (req === this.actRequest) { this.takes = t; this.motions = m; }
      } catch (e) {
        console.error(e);
        this.onError?.(`This performer could not load: ${(e as Error).message}`);
      }
      if (req !== this.actRequest) return; // another artist was picked meanwhile
    }
    await this.swapPerformer();
  }

  /** artists' own models are large: only those of the act on stage stay in memory, the browser keeps the files */
  private keepOwn(ids: string[]) {
    for (const models of [this.bandModels, this.actModels]) for (const [id, g] of models) if (ownOf(g) && !ids.includes(id)) models.delete(id);
  }

  private pendingBand = false;

  /**
   * When the automatic quality may start judging the frame rate: not while the show is still
   * loading (those slow frames would trigger a step-down, which rebuilds the whole scene at once
   * and froze the show for seconds right after the doors opened).
   */
  private judgeFrom = Infinity;
  private studioDone!: () => void;
  /** the Blender-built booth and PA are on stage (or failed to load) */
  readonly studioReady = new Promise<void>((r) => (this.studioDone = r));
  /** what the realistic characters' loading is doing now (shown by the ?perf overlay) */
  loadPhase = 'starting';

  async loadCharacters(onProgress?: (done: number, total: number) => void) {
    try {
      this.loadPhase = 'loading crowd models';
      await this.loadCharactersNow(onProgress);
      this.loadPhase = 'ready';
    } catch (e) {
      this.loadPhase = 'crowd failed';
      throw e;
    } finally {
      this.judgeFrom = this.time + 4;
      this.frameTimes = [];
    }
  }

  private async loadCharactersNow(onProgress?: (done: number, total: number) => void) {
    // an act with a model of its own stands in for the default DJ, whose 2.6 MB model is then
    // never downloaded (it's only needed for an act without one)
    // (a band's look names no file: its members are loaded by setAct)
    const actBody = !this.act?.band && typeof this.act?.look.body === 'string' ? this.act.look.body : null;
    const files = [actBody ?? DJ_FILE, ...CROWD_FILES.slice(0, this.q.crowdModels)];
    const noDj = !!this.act?.band;
    let done = 0;
    const tick = () => onProgress?.(++done, files.length);
    const takes = actBody ? loadTakes(takeNames([deckRepertoire(this.act!.look.accent)])) : null;
    const load = (f: string, i: number): Promise<GLTF | null> => (i ? loadGLTF(f) : noDj ? Promise.resolve(null) : actBody ? loadPerson(f, this.qualityLevel, deckNames(this.act!.look)) : loadGLTF(f));
    const [dj, ...people] = await Promise.all(files.map((f, i) => load(f, i).then((g) => (tick(), g))));
    const crowd = people as GLTF[];
    await lodReady;
    if (takes) this.takes = await takes;
    const gone = () => !this.running && !this.wanted && !this.raf; // disposed meanwhile
    if (gone()) return;
    // Getting the realistic crowd ready is a few seconds of work in all. Done in one go it froze
    // the show just as the doors opened, so it runs in small pieces with a frame between each:
    // each body's dances are baked one per frame...
    this.loadPhase = 'baking dances';
    for (const g of crowd) {
      bakedVariant(g);
      await nextFrame();
      if (gone()) return;
    }
    this.assets = { dj, crowd };
    const next = this.makeCharacters(true);
    // ...the far crowd's sprites are drawn a few poses per frame...
    this.loadPhase = 'drawing crowd sprites';
    if (next.crowd instanceof RealCrowd) await next.crowd.finish(nextFrame);
    this.loadPhase = 'uploading + compiling';
    // ...then their pictures go to the graphics card a few per frame and their shaders compile
    await this.prepare(next.performer.group, next.crowd.group);
    if (gone()) {
      next.performer.dispose();
      next.crowd.dispose();
      return;
    }
    this.loadPhase = 'swapping in crowd';
    this.swapCharacters(next);
    this.showDecks();
    if (this.pendingBand && this.act?.band) {
      this.pendingBand = false;
      await this.mountBand(this.act.band, this.act.look.accent);
    }
  }

  private setupPost() {
    const q = this.q;
    this.composer?.dispose();
    this.composer = null;
    this.bloom = null;
    this.grade = null;
    if (!q.bloom) return;
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), { type: THREE.HalfFloatType, samples: q.msaa });
    // depth of field needs the scene's depth; only the high tiers pay for it
    const dof = q.level === 'high' || q.level === 'ultra';
    if (dof) rt.depthTexture = new THREE.DepthTexture(Math.max(1, size.x), Math.max(1, size.y));
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.lens = null;
    if (dof) {
      this.lens = new LensPass(this.camera);
      this.composer.addPass(this.lens);
    }
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x * q.bloomResolution, size.y * q.bloomResolution), 0.85, 0.55, this.band ? 1.25 : 1);
    // one broken pixel (some phone chips make them) would be smeared into a black cloud by the glow: it is left out here
    const pick = this.bloom.materialHighPassFilter;
    pick.fragmentShader = pick.fragmentShader.replace('float v = luminance( texel.xyz );', 'if (!(texel.r + texel.g + texel.b < 3000.0)) texel.rgb = vec3(0.0);\n\t\t\ttexel.rgb = clamp(texel.rgb, 0.0, 200.0);\n\t\t\tfloat v = luminance( texel.xyz );');
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    // a camera-like finish after tone mapping: soft vignette and fine film grain, so it reads less like a game
    this.grade = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uGrain: { value: 0.025 }, uVig: { value: 0.16 }, uTexel: { value: new THREE.Vector2(1 / size.x, 1 / size.y) }, uStreak: { value: dof ? 1 : 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime, uGrain, uVig, uStreak; uniform vec2 uTexel; varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          vec2 d = vUv - 0.5;
          // lens: a little colour fringing towards the corners, like real glass
          vec2 ca = d * 0.004;
          vec4 c = texture2D(tDiffuse, vUv);
          c.r = texture2D(tDiffuse, vUv + ca).r;
          c.b = texture2D(tDiffuse, vUv - ca).b;
          // anamorphic streaks: very bright lights smear sideways
          vec3 streak = vec3(0.0);
          if (uStreak > 0.5) for (int i = 1; i <= 6; i++) {
            float o = float(i) * 9.0 * uTexel.x;
            vec3 s1 = texture2D(tDiffuse, vUv + vec2(o, 0.0)).rgb, s2 = texture2D(tDiffuse, vUv - vec2(o, 0.0)).rgb;
            streak += (max(s1 - 0.85, 0.0) + max(s2 - 0.85, 0.0)) * (1.0 - float(i) / 7.0);
          }
          c.rgb += streak * vec3(0.35, 0.5, 1.0) * 0.18;
          float v = 1.0 - uVig * smoothstep(0.25, 0.75, length(d * vec2(1.0, 0.8)));
          float g = (h(vUv * 1024.0 + fract(uTime) * 97.0) - 0.5) * uGrain;
          // gentle contrast curve, slightly lifted blacks like a camera, a touch less saturation
          vec3 col = c.rgb * v + g;
          float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
          col = mix(vec3(l), col, 1.08); // keep the stage colours vivid
          col = col * (1.0 + 0.08 * (col - 0.5)) + 0.008;
          gl_FragColor = vec4(col, c.a);
        }`,
    });
    this.composer.addPass(this.grade);
    // without multisampling, smooth the edges of people and trusses with FXAA
    this.fxaa = null;
    if (!q.msaa) {
      this.fxaa = new ShaderPass(FXAAShader);
      this.fxaa.uniforms.resolution.value.set(1 / size.x, 1 / size.y);
      this.composer.addPass(this.fxaa);
    }
  }
  private fxaa: ShaderPass | null = null;

  private lens: LensPass | null = null;

  private resize() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.resized = false;
    this.shape(w, h, Math.min(window.devicePixelRatio || 1, this.q.pixelRatioCap) * this.sharpness);
  }

  private shape(w: number, h: number, pr: number) {
    const q = this.q;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(w, h);
      this.bloom?.resolution.set(w * pr * q.bloomResolution, h * pr * q.bloomResolution);
      this.grade?.uniforms.uTexel.value.set(1 / (w * pr), 1 / (h * pr));
      this.fxaa?.uniforms.resolution.value.set(1 / (w * pr), 1 / (h * pr));
    }
    // point sprites are sized in pixels: keep them consistent across screen sizes
    this.particles?.setScale((h * pr) / 900);
    this.pyro?.setScale((h * pr) / 900);
    this.touch?.setScale((h * pr) / 900);
    this.fx?.setScale((h * pr) / 900);
    this.snow?.setScale((h * pr) / 900);
  }

  get quality() {
    return this.qualityLevel;
  }
  private q!: QualitySettings;
  private resized = false;
  private frames = 0;
  /** the band that comes back with a rebuilt stage */
  private mounted: Promise<void> = Promise.resolve();

  /** how far the picture has been eased for a device that can't keep up, and the sharpness left */
  private eased = 0;
  private sharpness = 1;
  /**
   * One step lighter, in place: nothing on stage is rebuilt or leaves while a song plays (a whole lower level used to be
   * built instead, which froze a phone for seconds and took the artist off the stage meanwhile).
   */
  private ease() {
    const n = ++this.eased;
    if (n === 1) {
      this.floor.lighten();
      this.renderer.shadowMap.autoUpdate = false;
      return;
    }
    this.sharpness = [1, 1, 0.8, 0.66, 0.55][n];
    if (this.crowd instanceof RealCrowd) this.crowd.thin([1, 1, 0.6, 0.35, 0.2][n]);
    if (this.feed) this.feed.every *= 2;
    if (n >= 4 && this.bloom) this.bloom.enabled = false;
    this.resize();
  }

  // ---- the graphics card dropped the page (memory ran out, a driver restarted, the phone took it back) ----
  /** told when the picture is lost, when it's back, and when it has been away so long that it may not come back */
  onPicture: ((now: 'lost' | 'back' | 'gone') => void) | null = null;
  private lossTimer = 0;
  private readonly lost = (e: Event) => {
    e.preventDefault(); // (asks the browser to give it back)
    this.stop();
    window.clearTimeout(this.lossTimer);
    this.lossTimer = window.setTimeout(() => this.onPicture?.('gone'), 15000);
    this.onPicture?.('lost');
  };
  private readonly restored = async () => {
    window.clearTimeout(this.lossTimer);
    // what was drawn on the card itself is gone (the sky's light, the far crowd's cards); the rest goes back up by itself.
    // It was too much for this device, so it comes back one level lighter
    if (this.autoQuality) this.qualityLevel = QUALITY_ORDER[Math.max(0, QUALITY_ORDER.indexOf(this.qualityLevel) - 1)];
    this.envRT = makeEnvironment(this.renderer);
    this.scene.environment = this.envRT.texture;
    this.build();
    await this.mounted.catch(() => undefined);
    this.compiled = null;
    this.frameTimes = [];
    this.judgeFrom = this.time + 6;
    this.afterFrame = () => this.onPicture?.('back');
    this.start();
  };
  private afterFrame: (() => void) | null = null;

  setQuality(level: QualityLevel, auto = false) {
    this.autoQuality = auto;
    if (level === this.qualityLevel) return;
    this.qualityLevel = level;
    this.build();
  }

  private shoutTimers: number[] = [];
  /** a burst of show energy, whichever source is driving the lights */
  private hype(seconds: number) {
    if (this.featureSource === 'audio') this.audio.analyzer.shout(seconds);
    else this.autopilot.shout(seconds);
  }
  /** Crowd shout-out: the crowd's roar, hands up and a full burst of light. */
  shout(kind: ShoutKind) {
    this.shoutTimers.forEach((t) => window.clearTimeout(t));
    this.shoutTimers = [];
    const bpm = this.autopilot.features.bpm;
    const beat = 60 / Math.max(80, bpm || 126);
    const dur = playShout(this.audio.ctx, kind, bpm);
    const name = (this.act?.name ?? this.performerCfg.ledText).toUpperCase();
    const say = (t: string) => { this.stage.setText(t); this.mega.setScreenText(t); };
    if (kind === 'countdown') {
      ['3', '2', '1'].forEach((n, i) => this.shoutTimers.push(window.setTimeout(() => say(n), i * beat * 2000)));
      this.shoutTimers.push(window.setTimeout(() => { say(name); this.hype(4.5); }, 6 * beat * 1000));
    } else if (kind === 'clap') {
      this.shoutTimers.push(window.setTimeout(() => this.hype(3), 8 * beat * 1000));
    } else {
      this.hype(Math.min(dur, 4.5));
    }
  }

  /** Christmas snow over the whole festival. */
  setSnow(on: boolean) {
    if (on && !this.snow) {
      this.snow = new Snow(this.qualityLevel === 'low' ? 1800 : 4500);
      this.scene.add(this.snow.points);
      this.resize();
    } else if (!on && this.snow) {
      this.scene.remove(this.snow.points);
      this.snow.dispose();
      this.snow = null;
    }
  }

  /** Big text on every stage screen (a countdown, a greeting); null puts the act's name back. */
  setScreenMessage(text: string | null) {
    this.screenMessage = text;
    const t = text ?? (this.act ? this.act.name.toUpperCase() : this.performerCfg.ledText);
    this.stage.setText(t);
    this.mega.setScreenText(t);
  }

  /** Midnight on New Year's Eve: fireworks in waves, the crowd roars and throws its hands up. The music plays on. */
  celebrate() {
    // 5 shells a wave every 2.3 s keeps all 10 shells in the pool busy without cutting one short
    for (let i = 0; i < 6; i++) this.shoutTimers.push(window.setTimeout(() => this.pyro.celebrate(this.time, 5), i * 2300));
    playShout(this.audio.ctx, 'scream', this.autopilot.features.bpm || 126);
    this.hype(6);
  }

  // ---- the visitor's own hand on the show: a tap, a hold, a tap on one of the performers ----------------
  /** something was touched: a performer (who), or a place */
  onTouch: ((what: 'performer' | 'place' | 'hold' | 'fire', much: number) => void) | null = null;
  private taps = 0;
  private held: { at: THREE.Vector3; k: number } | null = null;
  private readonly guestHead = new THREE.Vector3();
  private following: (() => void) | null = null;

  private rayAt(x: number, y: number) {
    this.camera.updateMatrixWorld();
    const c = new THREE.Raycaster();
    c.setFromCamera(new THREE.Vector2(x, y), this.camera);
    return c.ray;
  }
  private spotAt(x: number, y: number): Spot {
    return spotOf(this.rayAt(x, y));
  }

  /** everybody on stage there is to pick, with the place of the head and the feet */
  private onStage(): (Someone & { greet: (after: number) => void; head: (out: THREE.Vector3) => void; far: number; rise: number; least: number; fov: number })[] {
    const eye = this.camera.position;
    if (this.band) {
      const band = this.band;
      return band.members.map((m) => {
        const role = m.spec.role, sits = role === 'drums', gear = role === 'keys' || role === 'dj';
        return {
          top: m.bone.head.getWorldPosition(new THREE.Vector3()), foot: m.group.position, greet: (after) => band.greet(m, eye, this.time + after), head: (out) => void m.bone.head.getWorldPosition(out),
          // (over the drums and round the cymbals; over the keys)
          far: sits ? 3 : gear ? 2.8 : 2.6, rise: sits ? 0.62 : gear ? 0.25 : -0.02, least: sits ? 0.5 : 0, fov: sits ? 40 : 36,
        };
      });
    }
    const p = this.performer;
    if (!(p instanceof RealPerformer)) return [];
    return [{ top: p.headAt(new THREE.Vector3()), foot: p.group.position, greet: (after) => p.greet(eye, this.time + after), head: (out) => void p.headAt(out), far: 2.7, rise: 0.12, least: 0, fov: 38 }];
  }

  private touched(x: number, y: number, finger: boolean) {
    const all = this.onStage(), size = { w: this.container.clientWidth, h: this.container.clientHeight };
    const i = nearestTo(x, y, all, this.camera, size, finger);
    if (i >= 0) {
      const one = all[i], head = this.guestHead, eye = this.camera.position;
      const there = !!this.following && this.rig.with === head && one.top.distanceTo(head) < 0.4;
      if (!there) {
        this.rig.leave();
        one.head(head);
        this.following = () => one.head(head);
        // (held upright a phone shows more above and below: a step closer)
        const far = one.far * (this.camera.aspect < 1 ? 0.84 : 1), round = sideOf(head, eye, far, all.filter((o) => o !== one).map((o) => o.foot), one.least);
        this.rig.visit({ head, round, away: far, rise: one.rise, fov: one.fov }, STAYS + 0.6);
      } else this.rig.visit({ head, round: 0, away: one.far, rise: one.rise, fov: one.fov }, STAYS + 0.6);
      // (they look up at once; the hand comes as the camera gets there)
      one.greet(there ? 0 : 0.6);
      this.onTouch?.('performer', 1);
      return;
    }
    const spot = this.spotAt(x, y);
    if (spot.on === 'sky') this.pyro.burstAt(spot.at, this.time);
    else {
      const near = all.some((o) => Math.hypot(o.foot.x - spot.at.x, o.foot.z - spot.at.z) < 1.3), is = nextBurst(this.taps++, spot.on, near);
      this.touch.fire(spot.at, is, this.time, this.sizeAt(spot.at));
      this.lighting.call(spot.at, this.time + 1.1);
    }
    this.onTouch?.('place', 1);
  }

  /** seen from far off (high over the grounds) it all goes off bigger, or nobody would see it */
  private sizeAt(at: THREE.Vector3) {
    return THREE.MathUtils.clamp(this.camera.position.distanceTo(at) / 15, 0.9, 4.5);
  }

  /** the finger is down: the lights come to it, and the whole show builds up for as long as it stays */
  private gather(dt: number) {
    this.following?.();
    if (!this.rig.with) this.following = null;
    const h = this.held, source = this.featureSource === 'audio' ? this.audio.analyzer : this.autopilot;
    if (h) {
      if (!h.k) this.onTouch?.('hold', 0);
      h.k = Math.min(1, h.k + dt / 2.6);
      this.lighting.call(h.at, this.time + 0.2);
      this.rig.steady = 'held';
    }
    this.lighting.called.up += ((h?.k ?? 0) - this.lighting.called.up) * (1 - Math.exp(-dt * 6));
    source.swell = h ? 0.12 + 0.88 * h.k : 0;
    this.touch.gather(h?.at ?? null, h ? 0.25 + 0.75 * h.k : 0);
  }

  /** ... and lets go: all of it at once, as much as was gathered */
  private letGo(off: boolean) {
    const h = this.held;
    this.held = null;
    this.rig.steady = h && !off && h.k > 0.55 ? 'wide' : null;
    if (!h || off) return;
    const { at, k } = h, size = this.sizeAt(at) * (0.9 + 0.5 * k), low = at.y < 14;
    if (low) {
      this.touch.fire(at, 'light', this.time, size);
      this.touch.fire(at, 'confetti', this.time, size);
      if (at.y >= STAGE.floorY && at.z < STAGE.frontZ && k > 0.3) {
        const all = this.onStage(), z = Math.max(at.z, -13);
        for (const s of k > 0.7 ? [-1, 0, 1] : [0]) {
          const x = at.x + 2.4 * s;
          if (!all.some((o) => Math.hypot(o.foot.x - x, o.foot.z - z) < 1.6)) this.touch.fire(new THREE.Vector3(x, STAGE.floorY, z), 'flame', this.time, size * (s ? 0.8 : 1));
        }
      }
    } else this.pyro.burstAt(at, this.time);
    this.show.flashed(this.time);
    this.lighting.call(at, this.time + 0.5);
    this.pyro.fountains(this.time);
    // (a full one is a drop of its own: fireworks, jets, flames, the band and the crowd with it)
    if (k > 0.55) this.hype(1.5 + 3 * k);
    else this.pyro.celebrate(this.time, 1 + Math.round(4 * k));
    this.onTouch?.('fire', k);
  }

  /** One clean picture of the show as it is now, in a size of its own: no buttons on it, and nothing on screen moves for it. */
  photo(w: number, h: number): HTMLCanvasElement {
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    try {
      this.shape(w, h, 1);
      if (this.composer) this.composer.render(0);
      else this.renderer.render(this.scene, this.camera);
      out.getContext('2d')!.drawImage(this.renderer.domElement, 0, 0, w, h);
    } finally {
      this.resize();
      // (the picture on the page was wiped with the new size: drawn again before anybody sees it)
      if (this.composer) this.composer.render(0);
      else this.renderer.render(this.scene, this.camera);
    }
    return out;
  }

  setCameraMode(m: CameraMode) {
    this.rig.setMode(m);
  }

  setReduceFlashing(v: boolean) {
    this.show.reduceFlashing = v;
  }

  setStatsListener(fn: (s: EngineStats) => void) {
    this.onStats = fn;
  }

  private firstFrameDone!: () => void;
  /** Resolves once the first frame is on screen (shaders compiled), for the entrance to open onto. */
  readonly firstFrame = new Promise<void>((r) => (this.firstFrameDone = r));
  private compiled: Promise<unknown> | null = null;
  private wanted = false;
  private badFrames = 0;

  start() {
    this.wanted = true;
    if (this.running) return;
    if (!this.compiled) {
      // compile every shader before the first frame, in the background where the GPU driver can
      // (KHR_parallel_shader_compile), instead of freezing the page for seconds on frame one
      this.compiled = this.compileFor(this.scene);
      void this.compiled.then(() => { if (this.wanted) { this.wanted = false; this.start(); } });
      return;
    }
    this.running = true;
    this.last = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      const raw = Math.max(0, (now - this.last) / 1000);
      const dt = Math.min(0.1, raw);
      this.last = now;
      try {
        this.frame(dt, Math.min(2, raw));
        this.firstFrameDone();
        this.afterFrame?.();
        this.afterFrame = null;
        this.badFrames = 0;
      } catch (e) {
        // one bad frame is skipped; only a scene that keeps failing stops
        if (!this.badFrames++) console.error(e);
        if (this.badFrames < 90) return;
        this.stop();
        this.onError?.(`The 3D scene stopped: ${(e as Error).message}`);
      }
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    this.wanted = false;
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  private frame(dt: number, clockDt = dt) {
    this.time += dt;
    this.frames++;
    if (this.easeNext) this.ease();
    else if (this.resized) this.resize();
    this.easeNext = false;
    // the beat clock runs on real elapsed time (not the clamped frame step), so a slow frame
    // doesn't leave the lights behind the music
    const f = this.featureSource === 'autopilot' ? this.autopilot.update(clockDt) : this.audio.analyzer.update(dt);
    this.show.update(dt, f, this.time);
    this.stage.update(dt, f);
    this.mega.update(dt, f, this.time);
    this.fx.update(dt, f, this.time, this.show.reduceFlashing);
    if (this.booth.group.visible) this.booth.update(dt, f, this.show.u.uColA.value, this.show.u.uColC.value);
    if (this.band) {
      this.band.eye.copy(this.camera.position);
      this.band.update(dt, f, this.time);
      if (this.crowd instanceof RealCrowd) this.crowd.override = this.band.crowdMood;
    } else this.performer.update(dt, f, this.time);
    this.lighting.wide = this.rig.mode === 'front' && !this.rig.with;
    this.lighting.update(dt, f, this.time);
    // from high up the haze thins, or the crowd would drown in it
    this.show.u.uFogDensity.value = 0.0095 * (1 - 0.6 * THREE.MathUtils.smoothstep(this.camera.position.y, 18, 80));
    this.stage.wallLight = this.band ? 0.48 + 0.16 * f.energy + 0.1 * f.beatPulse * f.energy : 0.62;
    this.pyro.band = !!this.band;
    this.floor.update(this.band?.standing ?? [], this.band ? this.lighting.star : null, this.lighting.spot);
    this.particles.update(f, this.time);
    this.snow?.update(this.time, this.camera);
    this.pyro.update(dt, f, this.time, this.show.reduceFlashing);
    this.gather(dt);
    this.touch.update(this.time);
    if (this.crowd instanceof RealCrowd) this.crowd.setView(this.camera, dt);
    this.crowd.update(dt, f);
    this.speakers.update(f.bass, f.beatPulse);
    this.grounds.update(dt, f.beatPulse);
    this.rig.update(dt, f, this.time);
    // (with a band on, the glow stays low enough that a white flash doesn't fog their faces)
    if (this.bloom) this.bloom.strength = (0.55 + 0.4 * f.bass * f.energy + 0.5 * this.show.u.uFlash.value) * (this.band ? 0.55 : 0.75);
    if (this.grade) this.grade.uniforms.uTime.value = this.time;
    if (this.lens) {
      // soft background on close shots of the DJ, sharp everywhere else
      const mode = this.rig.mode;
      const want = this.rig.with ? 1 : mode === 'booth' ? 0.55 : mode === 'cinematic' && this.camera.fov < 42 ? 1 : 0;
      const u = this.lens.uniforms;
      u.uAmount.value += (want - u.uAmount.value) * (1 - Math.exp(-dt * 3));
      const djDist = this.camera.position.distanceTo(this.rig.with ?? FOCUS.head);
      u.uFocus.value = mode === 'booth' && !this.rig.with ? 1.6 : djDist;
      this.lens.enabled = u.uAmount.value > 0.01;
    }
    this.feed?.update(this.renderer, this.scene, f, this.time, this.crowd.group, this.speakers.group);
    if (this.q.shadows && this.q.shadowEvery > 1 && !this.eased) this.renderer.shadowMap.needsUpdate = this.frames % this.q.shadowEvery === 0;
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
    this.trackPerformance(dt, f);
  }

  private easeNext = false;
  private trackPerformance(dt: number, f: AudioFeatures) {
    this.frameTimes.push(dt);
    if (this.frameTimes.length > 90) this.frameTimes.shift();
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    this.fps = 1 / Math.max(avg, 1e-3);
    // sustained under 30 fps for 3 s: one step lighter, on the next frame (see ease)
    if (this.autoQuality && this.time > this.judgeFrom && this.frameTimes.length >= 60 && this.eased < 4) {
      if (this.fps < 30) {
        if (this.slowSince < 0) this.slowSince = this.time;
        if (this.time - this.slowSince > 3) {
          this.easeNext = true;
          this.frameTimes = [];
          this.slowSince = -1;
        }
      } else this.slowSince = -1;
    }
    this.statsT += dt;
    if (this.onStats && this.statsT > 0.25) {
      this.statsT = 0;
      this.onStats({ fps: Math.round(this.fps), quality: this.qualityLevel, crowd: this.crowd.count, state: f.state, bpm: f.bpm, energy: f.energy, realistic: this.realistic });
    }
  }

  private disposeScene() {
    if (this.floor) {
      this.scene.remove(this.floor.group);
      this.floor.dispose();
    }
    if (this.band) {
      this.scene.remove(this.band.group);
      this.band.dispose();
      this.band = null;
    }
    this.feed?.dispose();
    this.feed = null;
    for (const part of [this.stage, this.mega, this.fx, this.booth, this.performer, this.crowd, this.lighting, this.particles, this.speakers, this.grounds, this.pyro, this.touch]) {
      if (!part) continue;
      this.scene.remove(part.group);
      part.dispose();
    }
  }

  dispose() {
    this.stop();
    window.clearTimeout(this.lossTimer);
    this.onPicture = null;
    this.renderer.domElement.removeEventListener('webglcontextlost', this.lost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.restored);
    this.ro.disconnect();
    document.removeEventListener('visibilitychange', this.visibilityHandler);
    this.rig.dispose();
    this.shoutTimers.forEach((t) => window.clearTimeout(t));
    this.setSnow(false);
    this.disposeScene();
    this.composer?.dispose();
    this.envRT?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
