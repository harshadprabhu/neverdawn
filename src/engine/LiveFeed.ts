/**
 * Live camera feed for the side screens, like the camera crews at a real festival: a second camera
 * films the DJ, their hands on the decks and the crowd, cutting shots on the beat. It renders into a
 * small portrait (9:16) texture every few frames, which the LED screens show through their pixels.
 */
import * as THREE from 'three';
import { FOCUS, NO_VIDEO, STAGE } from './Stage';
import type { AudioFeatures } from '../audio/Analyzer';

interface FeedShot {
  fov: number;
  pos: (t: number, o: THREE.Vector3) => THREE.Vector3;
  look: (t: number, o: THREE.Vector3) => THREE.Vector3;
  /** it films the crowd (the others look at the stage, with the crowd behind the camera) */
  crowd?: boolean;
}


const SHOTS: FeedShot[] = [
  // DJ, medium shot from the front of the booth
  { fov: 30, pos: (t, o) => o.set(FOCUS.head.x + Math.sin(t * 0.25) * 0.8, FOCUS.head.y + 0.1, FOCUS.head.z + 3.4), look: (_t, o) => o.set(FOCUS.head.x, FOCUS.head.y - 0.2, FOCUS.head.z) },
  // hands on the decks, close
  { fov: 34, pos: (t, o) => o.set(FOCUS.hands.x + 0.9 - Math.sin(t * 0.3) * 0.5, FOCUS.hands.y + 0.75, FOCUS.hands.z + 1.2), look: (_t, o) => o.copy(FOCUS.hands) },
  // the crowd, from behind the DJ
  { crowd: true, fov: 48, pos: (_t, o) => o.set(0.6, STAGE.floorY + 3.6, STAGE.djZ - 1.0), look: (t, o) => o.set(Math.sin(t * 0.15) * 12, 1.6, 26) },
  // low angle up at the DJ
  { fov: 40, pos: (t, o) => o.set(FOCUS.head.x - 1.6 + Math.sin(t * 0.2) * 0.4, STAGE.floorY + 0.5, FOCUS.head.z + 2.6), look: (_t, o) => o.set(FOCUS.head.x, FOCUS.head.y - 0.1, FOCUS.head.z) },
  // the crowd, from the side of the stage
  { crowd: true, fov: 42, pos: (_t, o) => o.set(18, STAGE.floorY + 5, -10), look: (t, o) => o.set(-6 + Math.sin(t * 0.2) * 6, 1.5, 18) },
];

export class LiveFeed {
  private readonly rt = new THREE.WebGLRenderTarget(288, 512, { depthBuffer: true });
  private readonly cam = new THREE.PerspectiveCamera(32, 9 / 16, 0.1, 500);
  private frame = 0;
  private shot = 0;
  private shotStart = 0;
  private shotBeat = 0;
  private turn = 0;
  private readonly tmp = new THREE.Vector3();

  constructor(public every: number, private readonly screens: THREE.ShaderMaterial[]) {
    for (const m of screens) m.uniforms.uVideo.value = this.rt.texture;
  }

  /** `crowd`, `never`: left out of the picture when it isn't about them, and always: it's a hand wide on screen */
  update(renderer: THREE.WebGLRenderer, scene: THREE.Scene, f: AudioFeatures, time: number, crowd: THREE.Object3D, never: THREE.Object3D) {
    // cut to a new shot every 8 beats (or every 5 s without beats)
    if ((f.beat && f.beatCount - this.shotBeat >= 8) || time - this.shotStart > 5) {
      this.shot = (this.shot + 1 + (f.beatCount % 3 === 0 ? 1 : 0)) % SHOTS.length;
      this.shotStart = time;
      this.shotBeat = f.beatCount;
    }
    // a new leader: the screens go to them
    if (FOCUS.turn !== this.turn) {
      this.turn = FOCUS.turn;
      this.shot = 0;
      this.shotStart = time;
      this.shotBeat = f.beatCount;
    }
    if (++this.frame % this.every !== 0) return;
    const s = SHOTS[this.shot];
    const t = time - this.shotStart;
    s.pos(t, this.cam.position);
    this.cam.lookAt(s.look(t, this.tmp));
    if (this.cam.fov !== s.fov) {
      this.cam.fov = s.fov;
      this.cam.updateProjectionMatrix();
    }
    // the screens must not sample the texture being drawn into
    for (const m of this.screens) m.uniforms.uVideo.value = NO_VIDEO;
    const prev = renderer.getRenderTarget(), shadows = renderer.shadowMap.autoUpdate, there = crowd.visible;
    crowd.visible = there && !!s.crowd;
    never.visible = false;
    // (the shadows drawn for the main picture will do)
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.rt);
    renderer.render(scene, this.cam);
    renderer.setRenderTarget(prev);
    renderer.shadowMap.autoUpdate = shadows;
    crowd.visible = there;
    never.visible = true;
    for (const m of this.screens) m.uniforms.uVideo.value = this.rt.texture;
  }

  dispose() {
    for (const m of this.screens) m.uniforms.uVideo.value = NO_VIDEO;
    this.rt.dispose();
  }
}
