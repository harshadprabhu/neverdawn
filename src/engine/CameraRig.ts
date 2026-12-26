/**
 * Camera control.
 *
 *  FREE      You stand at your own spot in the crowd. Drag (or one-finger swipe) to look in any
 *            direction — the DJ, the crowd behind you, the sky, the floor. The view turns around
 *            YOUR position, not around the DJ. Wheel / pinch zooms: in = telephoto toward what
 *            you're looking at, out = the camera rises up and back over your shoulder for a
 *            wide view. Movement has inertia; arrow keys and +/- also work.
 *  CINEMATIC Automated shots that cut on detected beats and jump to a wide crane on a drop.
 *  FRONT     Same free-look controls, from a seat in the front row with the whole stage in view.
 *  BOOTH     Same free-look controls, standing just behind the DJ, looking out at the crowd.
 */
import * as THREE from 'three';
import type { AudioFeatures } from '../audio/Analyzer';
import { FOCUS, STAGE } from './Stage';
import { Press, type Pressing } from './press';

export type CameraMode = 'free' | 'cinematic' | 'booth' | 'eagle' | 'front';

interface Shot {
  beats: number;
  pos: (t: number, out: THREE.Vector3) => THREE.Vector3;
  look: (t: number, out: THREE.Vector3) => THREE.Vector3;
  /** fixed, or changing over the shot for zooms (t runs 0..1) */
  fov: number | ((t: number) => number);
}


const _seat = new THREE.Vector3();
export const SHOTS: Shot[] = [
  // the whole mainstage from far back, high, sweeping across (also the drop shot)
  { beats: 16, fov: 50, pos: (t, o) => o.set(-45 + 90 * t, 32 - 8 * t, 120 - 25 * t), look: (t, o) => o.set(-6 + 12 * t, 20, -28) },
  // wide crane rising over the crowd
  { beats: 16, fov: 55, pos: (t, o) => o.set(-6 + 12 * t, 7 + 6 * t, 34 - 4 * t), look: (_t, o) => o.set(0, 7, -16) },
  // jib along the front rows, just above their heads (raised hands come up into the frame)
  { beats: 8, fov: 50, pos: (t, o) => o.set(-14 + 28 * t, 2.7, -6.5), look: (t, o) => o.set(-4 + 8 * t, 4.5, -16) },
  // over the DJ's shoulder to the crowd
  { beats: 8, fov: 48, pos: (t, o) => o.set(0.9 - 0.6 * t, STAGE.floorY + 2.1, STAGE.djZ - 1.6), look: (t, o) => o.set(-2 + 4 * t, 2, 12) },
  // close on the decks and hands
  { beats: 8, fov: 38, pos: (t, o) => o.set(FOCUS.hands.x + 1.4 - 2.8 * t, FOCUS.hands.y + 0.6, FOCUS.hands.z + 1.4), look: (_t, o) => o.set(FOCUS.hands.x, FOCUS.hands.y + 0.15, FOCUS.hands.z - 0.1) },
  // high side angle through the lasers
  { beats: 16, fov: 60, pos: (t, o) => o.set(26 - 4 * t, 10 - 3 * t, 4 + 6 * t), look: (_t, o) => o.set(-2, 5, -10) },
  // in the crowd, looking up at the arches (from a gap kept clear for the camera)
  { beats: 8, fov: 62, pos: (t, o) => o.set(STAGE.crowdCam.x + 0.3 - 0.6 * t, 1.65, STAGE.crowdCam.z), look: (t, o) => o.set(0, 8 + 2 * t, -18) },
  // drone flyover: low over the crowd, rising toward the stage
  { beats: 16, fov: 62, pos: (t, o) => o.set(4 * Math.sin(t * 3), 5 + 9 * t, 90 - 70 * t), look: (t, o) => o.set(0, 10 + 6 * t, -30) },
  // zoom out: starts tight on the DJ from just in front of the sound desk tower (FOH, z 36.5 to 43.5),
  // pulls out to the full stage. Behind the tower its back wall fills the frame.
  { beats: 16, fov: (t) => 9 + 51 * t * t, pos: (t, o) => o.set(1.5, 4.6 + 1.2 * t, 35.6 - 1.5 * t), look: (t, o) => o.set(FOCUS.head.x * (1 - t * t), FOCUS.head.y - 0.05 + 18 * t * t, FOCUS.head.z - 12 * t) },
  // zoom in: from the back of the field all the way in to the DJ
  // (off to the side, so the line to the DJ clears the sound desk tower)
  { beats: 16, fov: (t) => 58 - 48 * t * t, pos: (t, o) => o.set(-14, 10 - 2 * t, 110), look: (t, o) => o.set(FOCUS.head.x * t * t, 18 - (16.55 - FOCUS.head.y + 1.5) * t, -26 + (26 + FOCUS.head.z) * t) },
  // high side sweep past the towers
  { beats: 16, fov: 55, pos: (t, o) => o.set(75 - 35 * t, 26 - 6 * t, 25 + 20 * t), look: (t, o) => o.set(10 - 10 * t, 16, -24) },
  // drone: straight over the crowd, high, drifting toward the stage while looking down
  { beats: 16, fov: 58, pos: (t, o) => o.set(10 * Math.sin(t * 2), 95 - 15 * t, 110 - 55 * t), look: (t, o) => o.set(0, 0, 40 - 50 * t) },
  // drone: a slow high orbit around the whole festival
  { beats: 16, fov: 55, pos: (t, o) => { const a = -0.9 + 1.8 * t; return o.set(Math.sin(a) * 110, 70, 30 + Math.cos(a) * 110); }, look: (_t, o) => o.set(0, 10, -10) },
  // the DJ, medium shot from the barrier
  { beats: 8, fov: 30, pos: (t, o) => o.set(-1.5 + 3 * t, 3.2, -8.3), look: (_t, o) => o.copy(FOCUS.head) },
  // from a front-row seat: the whole stage, leaning in a little
  { beats: 16, fov: (t) => 68 - 6 * t, pos: (t, o) => o.copy(STAGE.frontSeat).add(_seat.set(-1.4 + 2.8 * t, 0, 0)), look: (_t, o) => o.set(0, 6.4, -20) },
];
const DROP_SHOT = 0;

/** the performer the band shots follow: eased, the way an operator pans with someone walking */
const STAR = { head: new THREE.Vector3(), hands: new THREE.Vector3() };
/**
 * A band's shots stay with whoever leads the song (FOCUS follows them round the stage), with a wide
 * view between them now and then. The first is the one each new leader gets.
 */
/**
 * The front view: the whole stage, from a crane over the front rows that is always a little on the move. It opens on
 * everything, arches and screens and all, glides in until the performers are twice the size with everybody still in
 * the picture, and out again. [height, z, field of view, height it looks at] at the far end and at the near one.
 */
const CRANE = { band: [[4.7, 3, 62, 6.2], [3.3, -2.4, 56, 4.5]], dj: [[4.7, 3, 62, 6.6], [3.5, -4.6, 52, 5]], tall: [[4.6, 4, 62, 5.6], [3.6, 0.2, 60, 4.6]] };
const STILL = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const BAND_SHOTS: Shot[] = [
  // from the pit, waist up, walking with them
  { beats: 8, fov: 34, pos: (t, o) => o.set(STAR.head.x + 1.5 - 1.2 * t, STAGE.floorY + 1.25, Math.max(STAR.head.z + 3.9, -8.9)), look: (_t, o) => o.set(STAR.head.x, STAR.head.y - 0.28, STAR.head.z) },
  // tight on the face
  { beats: 8, fov: 24, pos: (t, o) => o.set(STAR.head.x - 1.3 + 0.7 * t, STAR.head.y - 0.12, Math.max(STAR.head.z + 3.4, -9.4)), look: (_t, o) => o.set(STAR.head.x, STAR.head.y - 0.02, STAR.head.z) },
  // long lens from the sound desk, full figure
  { beats: 8, fov: (t) => 6.5 - 1.5 * t, pos: (_t, o) => o.set(2.5, 4.4, 34), look: (_t, o) => o.set(STAR.head.x, STAR.head.y - 0.6, STAR.head.z) },
  // on the hands: the mic, the strings, the sticks
  { beats: 6, fov: 30, pos: (t, o) => o.set(STAR.hands.x - 1 + 1.1 * t, STAR.hands.y + 0.25, Math.max(STAR.hands.z + 2.1, -10.6)), look: (_t, o) => o.set(STAR.hands.x, STAR.hands.y + 0.04, STAR.hands.z) },
  // wide crane over the crowd: the whole stage
  SHOTS[1],
  // low at the edge of the stage, looking up at them
  { beats: 8, fov: 46, pos: (t, o) => o.set(STAR.head.x - 1.7 + 2.4 * t, STAGE.floorY + 0.35, Math.max(STAR.head.z + 2.6, -9.8)), look: (_t, o) => o.set(STAR.head.x, STAR.head.y - 0.35, STAR.head.z) },
  // round behind them, out to the crowd
  { beats: 8, fov: 52, pos: (t, o) => o.set(STAR.head.x + 1.3 - 1.7 * t, STAR.head.y + 0.35, STAR.head.z - 2.3), look: (_t, o) => o.set(STAR.head.x * 0.7, STAR.head.y - 0.5, 8) },
  // in the crowd, over their heads, zooming in
  { beats: 8, fov: (t) => 30 - 14 * t, pos: (t, o) => o.set(-5 + 1.5 * t, 3.4, 2), look: (_t, o) => o.set(STAR.head.x, STAR.head.y - 0.4, STAR.head.z) },
  SHOTS[7],
  // the front-row seat
  SHOTS[14],
];

/** the drummer sits high at the back behind everyone: over their shoulder, on the sticks, and from above */
const DRUM_SHOTS: Shot[] = [
  { beats: 8, fov: 36, pos: (t, o) => o.set(STAR.head.x + 2.3 - 0.5 * t, STAR.head.y + 0.55, STAR.head.z + 2.5), look: (_t, o) => o.set(STAR.head.x, STAR.head.y - 0.42, STAR.head.z + 0.3) },
  { beats: 8, fov: 40, pos: (t, o) => o.set(STAR.head.x - 1.2 - 0.6 * t, STAR.head.y + 1.1, STAR.head.z + 2.1), look: (_t, o) => o.set(STAR.head.x, STAR.head.y - 0.6, STAR.head.z + 0.45) },
  { beats: 8, fov: 50, pos: (t, o) => o.set(STAR.head.x + 1.1 - 0.5 * t, STAR.head.y + 0.6, STAR.head.z - 1.5), look: (_t, o) => o.set(STAR.head.x, STAR.head.y - 0.5, STAR.head.z + 1.6) },
];

/** somebody on stage the camera has gone over to: where the head is now, how far off it stands, how much higher, and the lens */
export interface Guest {
  head: THREE.Vector3;
  /** which way round them it stands (radians, 0 = straight in front) */
  round: number;
  away: number;
  rise: number;
  fov: number;
}

/** in front of them, on the side the camera is on already, and where nobody stands between: `others` are the rest on stage */
export function sideOf(head: { x: number; z: number }, from: { x: number; z: number }, away: number, others: { x: number; z: number }[], least = 0) {
  const is = Math.atan2(from.x - head.x, from.z - head.z), side = Math.sign(is) || 1, want = side * THREE.MathUtils.clamp(Math.abs(is), least, 0.62);
  const clear = (a: number) => others.every((o) => {
    const dx = Math.sin(a), dz = Math.cos(a), ox = o.x - head.x, oz = o.z - head.z, along = ox * dx + oz * dz;
    return along < 0.3 || along > away + 0.4 || Math.abs(ox * dz - oz * dx) > 0.5;
  });
  for (const off of [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9]) {
    const a = want + off * side;
    if (Math.abs(a) >= least && Math.abs(a) < 1.05 && clear(a)) return a;
  }
  return want;
}

export class CameraRig {
  mode: CameraMode = 'free';
  private turn = 0;
  // eagle view: an orbit high over the grounds (yaw around, elevation up to straight down)
  private eYaw = 0;
  private eTurn = -1;
  private eEl = 1.05;
  private eDist = 150;
  private eDistTarget = 150;
  private readonly eTarget = new THREE.Vector3(0, 0, 18);
  private lastTouch = 0;
  private panMid: { x: number; y: number } | null = null;
  private yaw = 0; // 0 = facing the stage (-z)
  private pitch = 0.12;
  private yawV = 0;
  private pitchV = 0;
  /** -1 (telephoto) … 0 (eye level) … 1 (high and wide) */
  private zoom = 0;
  private zoomTarget = 0;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private pinchDist = 0;
  private shot = 0;
  private shotStartBeat = 0;
  private shotStartTime = 0;
  private lastDrop = 0;
  private readonly pos = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private transition = 1;
  private readonly fromPos = new THREE.Vector3();
  private readonly fromLook = new THREE.Vector3();
  private readonly lookNow = new THREE.Vector3(0, 4, -18);
  private fov = 60;
  /** the front view's way: seconds along it, whether it's moving (0 while someone steers), and where on the stage it leans to */
  private glide = 0;
  private calm = 1;
  private lean = 0;
  private readonly keys = new Set<string>();
  private readonly cleanup: (() => void)[] = [];
  onInteract: (() => void) | null = null;
  /** taps and holds, with the place on the picture (-1..1, up is positive) */
  readonly pressed: Pressing = {};
  private readonly press = new Press({
    tap: (x, y, touch) => this.pressed.tap?.(...this.onPicture(x, y), touch),
    hold: (x, y) => this.pressed.hold?.(...this.onPicture(x, y)),
    carry: (x, y) => this.pressed.carry?.(...this.onPicture(x, y)),
    let: (x, y, off) => this.pressed.let?.(...this.onPicture(x, y), off),
  });
  /** whom the camera is with now, until when, and where round them it came from */
  private guest: (Guest & { left: number; at: THREE.Vector3; from: { round: number; away: number; rise: number }; come: number }) | null = null;

  constructor(private readonly camera: THREE.PerspectiveCamera, private readonly el: HTMLElement) {
    el.style.touchAction = 'none';
    const on = <K extends keyof HTMLElementEventMap>(t: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      el.addEventListener(t, fn as EventListener, opts);
      this.cleanup.push(() => el.removeEventListener(t, fn as EventListener, opts));
    };
    on('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (e.button === 0) this.press.start(e.pointerId, e.clientX, e.clientY, performance.now(), e.pointerType !== 'mouse');
      if (this.pointers.size === 2) this.pinchDist = this.pinchSpan();
      this.onInteract?.();
    });
    on('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      this.press.move(e.pointerId, e.clientX, e.clientY);
      this.lastTouch = performance.now();
      // (a swipe takes the view back)
      if (this.guest && !this.press.waiting) this.leave();
      if (this.press.holding) {
        p.x = e.clientX;
        p.y = e.clientY;
        return;
      }
      if (this.mode === 'eagle') {
        if (this.pointers.size === 1) {
          const k = e.pointerType === 'touch' ? 0.006 : 0.005;
          this.eYaw -= (e.clientX - p.x) * k;
          this.eEl = THREE.MathUtils.clamp(this.eEl + (e.clientY - p.y) * k * 0.7, 0.25, 1.53);
          p.x = e.clientX;
          p.y = e.clientY;
          return;
        }
        p.x = e.clientX;
        p.y = e.clientY;
        if (this.pointers.size === 2) {
          const d = this.pinchSpan();
          if (this.pinchDist > 0) this.eDistTarget = THREE.MathUtils.clamp(this.eDistTarget * (this.pinchDist / Math.max(1, d)), 30, 260);
          this.pinchDist = d;
          // two fingers moving together pan across the grounds
          const [a, b] = [...this.pointers.values()];
          const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          if (this.panMid) {
            const s2 = this.eDist * 0.0016;
            const dx = (mid.x - this.panMid.x) * s2, dz = (mid.y - this.panMid.y) * s2;
            const c = Math.cos(this.eYaw), sn = Math.sin(this.eYaw);
            this.eTarget.x = THREE.MathUtils.clamp(this.eTarget.x - dx * c - dz * sn, -90, 90);
            this.eTarget.z = THREE.MathUtils.clamp(this.eTarget.z + dx * sn - dz * c, -60, 140);
          }
          this.panMid = mid;
        }
        return;
      }
      if (this.pointers.size === 1) {
        const k = e.pointerType === 'touch' ? 0.0052 : 0.0042;
        this.yawV = -(e.clientX - p.x) * k * 60;
        this.pitchV = (e.clientY - p.y) * k * 60;
        this.yaw += -(e.clientX - p.x) * k;
        this.pitch = THREE.MathUtils.clamp(this.pitch + (e.clientY - p.y) * k, -1.45, 1.35);
      }
      p.x = e.clientX;
      p.y = e.clientY;
      if (this.pointers.size === 2) {
        const d = this.pinchSpan();
        if (this.pinchDist > 0) this.zoomTarget = THREE.MathUtils.clamp(this.zoomTarget - (d - this.pinchDist) * 0.006, -1, 1);
        this.pinchDist = d;
      }
    });
    const up = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) { this.pinchDist = 0; this.panMid = null; }
    };
    on('pointerup', (e) => { up(e); this.press.end(e.pointerId, performance.now()); });
    on('pointercancel', (e) => { up(e); this.press.stop(); });
    // (a long press is ours: no menu, no picking out text)
    on('contextmenu', (e) => e.preventDefault());
    on(
      'wheel',
      (e) => {
        e.preventDefault();
        if (this.mode === 'eagle') {
          this.eDistTarget = THREE.MathUtils.clamp(this.eDistTarget * Math.exp(Math.sign(e.deltaY) * Math.min(0.2, Math.abs(e.deltaY) * 0.002)), 30, 260);
          this.lastTouch = performance.now();
          return;
        }
        this.zoomTarget = THREE.MathUtils.clamp(this.zoomTarget + Math.sign(e.deltaY) * Math.min(0.15, Math.abs(e.deltaY) * 0.0015), -1, 1);
        this.onInteract?.();
      },
      { passive: false },
    );
    const kd = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'SELECT') return;
      this.keys.add(e.key);
    };
    const ku = (e: KeyboardEvent) => this.keys.delete(e.key);
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    this.cleanup.push(() => window.removeEventListener('keydown', kd), () => window.removeEventListener('keyup', ku));
  }

  private pinchSpan() {
    const [a, b] = [...this.pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  /** a place on the screen as one on the picture: -1..1 across and up */
  private onPicture(x: number, y: number): [number, number] {
    const r = this.el.getBoundingClientRect();
    return [((x - r.left) / Math.max(1, r.width)) * 2 - 1, 1 - ((y - r.top) / Math.max(1, r.height)) * 2];
  }

  /** over to somebody on stage for a while, then back to the view that was on; again while there: it stays longer */
  visit(who: Guest, seconds: number) {
    const now = this.guest;
    if (now && now.head === who.head) {
      now.left = Math.max(now.left, seconds);
      return;
    }
    const c = this.camera.position, h = who.head;
    this.guest = { ...who, left: seconds, at: h.clone(), come: 0, from: { round: Math.atan2(c.x - h.x, c.z - h.z), away: Math.hypot(c.x - h.x, c.z - h.z), rise: c.y - h.y } };
    this.fromLook.copy(this.lookNow);
  }

  /** the head the camera is on, while it's with somebody */
  get with() {
    return this.guest?.head ?? null;
  }

  leave() {
    if (!this.guest) return;
    this.guest = null;
    // (an operator's shots are cut; anywhere else the way back is flown, but not through whoever stands there)
    const cut = this.mode === 'cinematic' || this.mode === 'booth';
    this.fromPos.copy(this.camera.position);
    this.fromLook.copy(this.lookNow);
    this.transition = cut ? 1 : 0;
    this.newShot = this.mode === 'cinematic';
  }
  private newShot = false;

  /** no cuts while somebody has their finger on the picture; let go, it stays a moment to see it go off, and then (`wide`) shows all of it */
  steady: 'held' | 'wide' | null = null;
  private steadyFor = 0;

  /** round to their front in an arc, and there with them, wherever they go */
  private stay(dt: number, time: number) {
    const g = this.guest!, k = (r: number) => 1 - Math.exp(-dt * r);
    g.left -= dt;
    g.come = Math.min(1, g.come + dt / 1.25);
    g.at.lerp(g.head, k(7));
    const e = g.come * g.come * (3 - 2 * g.come);
    let turn = g.round - g.from.round;
    turn = THREE.MathUtils.euclideanModulo(turn + Math.PI, Math.PI * 2) - Math.PI;
    // on someone's shoulder: it breathes, and drifts a little way round them
    const a = g.from.round + turn * e + 0.05 * Math.sin(time * 0.5) * e, away = THREE.MathUtils.lerp(g.from.away, g.away, e);
    // (all the way in from high up, it comes down to them last)
    this.pos.set(g.at.x + Math.sin(a) * away, Math.max(0.6, g.at.y + THREE.MathUtils.lerp(g.from.rise, g.rise, e) + 0.02 * Math.sin(time * 1.3)), g.at.z + Math.cos(a) * away);
    this.look.set(g.at.x, g.at.y - 0.22, g.at.z);
    this.camera.position.copy(this.pos);
    this.lookNow.lerpVectors(this.fromLook, this.look, Math.min(1, e * 1.6));
    if (g.left <= 0) this.leave();
    return g.fov;
  }

  setMode(m: CameraMode) {
    if (this.guest) this.leave();
    if (m === this.mode) return;
    this.fromPos.copy(this.camera.position);
    this.fromLook.copy(this.lookNow);
    this.transition = 0;
    this.mode = m;
    if (m === 'booth') {
      this.yaw = Math.PI;
      this.pitch = 0.0;
      this.zoomTarget = 0;
    } else if (m === 'eagle') {
      // held upright, a phone sees a narrow slice: face the stage more squarely, from further back
      const tall = this.camera.aspect < 1;
      this.eYaw = tall ? 0.2 : 0.35;
      this.eTurn = -1;
      this.eEl = tall ? 0.8 : 0.92;
      this.eDist = this.eDistTarget = tall ? 185 : 150;
      this.eTarget.set(0, tall ? 8 : 0, tall ? 0 : 2);
    } else if (m === 'free' || m === 'front') {
      // (in front these are how far someone has turned from where the crane looks)
      this.yaw = 0;
      this.pitch = m === 'front' ? 0 : 0.12;
      this.zoomTarget = 0;
      this.glide = this.lean = 0;
    }
  }

  update(dt: number, f: AudioFeatures, time: number) {
    this.press.tick(performance.now());
    // keyboard
    const kr = 1.6 * dt;
    if (this.keys.has('ArrowLeft')) this.yaw += kr;
    if (this.keys.has('ArrowRight')) this.yaw -= kr;
    if (this.keys.has('ArrowUp')) this.pitch = Math.min(1.35, this.pitch + kr);
    if (this.keys.has('ArrowDown')) this.pitch = Math.max(-1.45, this.pitch - kr);
    if (this.keys.has('+') || this.keys.has('=')) this.zoomTarget = Math.max(-1, this.zoomTarget - dt);
    if (this.keys.has('-') || this.keys.has('_')) this.zoomTarget = Math.min(1, this.zoomTarget + dt);

    // inertia after release
    if (this.pointers.size === 0) {
      this.yaw += this.yawV * dt;
      this.pitch = THREE.MathUtils.clamp(this.pitch + this.pitchV * dt, -1.45, 1.35);
      const damp = Math.exp(-dt * 5);
      this.yawV *= damp;
      this.pitchV *= damp;
    } else {
      this.yawV *= 0.5;
      this.pitchV *= 0.5;
    }
    this.zoom += (this.zoomTarget - this.zoom) * (1 - Math.exp(-dt * 6));

    let targetFov = 60;
    if (this.mode === 'eagle') {
      // slow drift around the grounds when nobody is steering
      // (a sweep in front of the stage: all the way round, the stage would leave the picture)
      if (performance.now() - this.lastTouch > 2500) {
        const reach = this.camera.aspect < 1 ? 0.3 : 0.6;
        this.eYaw = THREE.MathUtils.euclideanModulo(this.eYaw + Math.PI, Math.PI * 2) - Math.PI;
        if (Math.abs(this.eYaw) > reach) this.eTurn = -Math.sign(this.eYaw);
        this.eYaw += dt * 0.025 * this.eTurn;
      }
      if (this.keys.has('ArrowLeft')) this.eYaw += kr;
      if (this.keys.has('ArrowRight')) this.eYaw -= kr;
      if (this.keys.has('ArrowUp')) this.eEl = Math.min(1.53, this.eEl + kr * 0.6);
      if (this.keys.has('ArrowDown')) this.eEl = Math.max(0.25, this.eEl - kr * 0.6);
      this.eDist += (this.eDistTarget - this.eDist) * (1 - Math.exp(-dt * 4));
      const c = Math.cos(this.eEl);
      this.pos.set(this.eTarget.x + Math.sin(this.eYaw) * c * this.eDist, this.eTarget.y + Math.sin(this.eEl) * this.eDist, this.eTarget.z + Math.cos(this.eYaw) * c * this.eDist);
      this.look.copy(this.eTarget);
      targetFov = 50;
    } else if (this.mode === 'cinematic') {
      const shots = !FOCUS.band ? SHOTS : FOCUS.plays === 'drums' ? DRUM_SHOTS : BAND_SHOTS;
      if (this.shot >= shots.length || this.newShot) this.cut(0, f, time);
      this.newShot = false;
      const ease2 = 1 - Math.exp(-dt * 4.5);
      STAR.head.lerp(FOCUS.head, ease2);
      STAR.hands.lerp(FOCUS.hands, ease2);
      if (this.steady) this.shotStartBeat = f.beatCount;
      else if (FOCUS.band && FOCUS.turn !== this.turn) {
        // straight there, not a pan across the stage; a guitar or bass break opens on the strings
        STAR.head.copy(FOCUS.head);
        STAR.hands.copy(FOCUS.hands);
        this.cut(FOCUS.plays === 'strings' ? 3 : 0, f, time);
      }
      else if (f.dropPulse > 0.95 && this.lastDrop <= 0.95) this.cut(!FOCUS.band ? DROP_SHOT : FOCUS.plays === 'drums' ? 0 : 4, f, time);
      if (this.steady) {
        this.steadyFor = this.steady === 'held' ? 1.3 : this.steadyFor - dt;
        if (this.steadyFor <= 0) {
          this.steady = null;
          this.cut(FOCUS.band ? (FOCUS.plays === 'drums' ? 0 : 4) : DROP_SHOT, f, time);
        }
      }
      this.turn = FOCUS.turn;
      const s = shots[this.shot];
      const elapsedBeats = f.beatCount - this.shotStartBeat;
      // time fallback keeps shots moving if no beats are detected
      // (on the loud parts of a song the cuts come twice as fast)
      const hold = FOCUS.band && f.state === 'drop' ? Math.max(4, s.beats / 2) : s.beats;
      if ((f.beat && elapsedBeats >= hold) || (!this.steady && time - this.shotStartTime > s.beats * 0.6)) this.cut((this.shot + 1 + (f.beatCount % 2)) % shots.length, f, time);
      const sh = shots[this.shot];
      const t = Math.min(1, (time - this.shotStartTime) / (sh.beats * 0.48));
      const ease = t * t * (3 - 2 * t);
      sh.pos(ease, this.pos);
      sh.look(ease, this.look);
      // a touch of handheld movement that follows the bass
      targetFov = typeof sh.fov === 'number' ? sh.fov : sh.fov(ease);
      if (FOCUS.band) {
        // on someone's shoulder: it breathes, drifts off and comes back, and creeps in for as long as the shot lasts
        const long = targetFov / 40, w = (a: number, b: number) => Math.sin(time * a) * 0.6 + Math.sin(time * b + 1.3) * 0.4;
        this.pos.y += w(1.3, 2.9) * 0.025 + f.bass * 0.012;
        this.pos.x += w(0.9, 2.3) * 0.035;
        this.look.x += w(0.7, 1.9) * 0.05 * long;
        this.look.y += w(1.1, 2.6) * 0.035 * long;
        if (typeof sh.fov === 'number') targetFov *= 1.03 - 0.13 * ease;
      } else {
        this.pos.y += Math.sin(time * 1.7) * 0.03 + f.bass * 0.02;
        this.pos.x += Math.sin(time * 1.1) * 0.03;
      }
    } else if (this.mode === 'front') {
      const tall = this.camera.aspect < 1, [far, near] = CRANE[tall ? 'tall' : FOCUS.band ? 'band' : 'dj'], tele = Math.max(0, -this.zoom), out = Math.max(0, this.zoom);
      // it waits while someone steers, and goes on a moment after they let go
      const free = !STILL && this.pointers.size === 0 && !this.keys.size && performance.now() - this.lastTouch > 1200;
      this.calm += ((free ? 1 : 0) - this.calm) * (1 - Math.exp(-dt * (free ? 0.8 : 6)));
      this.glide += dt * this.calm;
      this.lean += ((FOCUS.band ? THREE.MathUtils.clamp(FOCUS.head.x, -7, 7) : 0) - this.lean) * (1 - Math.exp(-dt * 0.45 * this.calm));
      const g = this.glide, w = (a: number, b: number) => Math.sin(g * a) * 0.6 + Math.sin(g * b + 1.3) * 0.4, less = 1 - 0.85 * tele;
      const p = 0.5 - 0.5 * Math.cos((g * Math.PI) / 23), at = (i: number) => THREE.MathUtils.lerp(far[i], near[i], p);
      this.pos.set((tall ? 2.2 : 3) * Math.sin((g * Math.PI * 2) / 61) * less + 0.1 * this.lean + 0.02 * w(1.1, 2.7), at(0) + 0.015 * w(1.4, 3.1), at(1));
      const to = new THREE.Vector3((tall ? 0.42 : 0.14) * this.lean, at(3), -17).sub(this.pos);
      const yaw = Math.atan2(-to.x, -to.z) + this.yaw + 0.002 * w(0.8, 2.1), pitch = THREE.MathUtils.clamp(Math.atan2(to.y, Math.hypot(to.x, to.z)) + this.pitch + 0.0015 * w(1.2, 2.5), -1.45, 1.35);
      const dir = new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
      this.pos.x += Math.sin(yaw) * out * 9;
      this.pos.z += Math.cos(yaw) * out * 9;
      this.pos.y += out * 3;
      this.look.copy(this.pos).addScaledVector(dir, 10);
      // leaning in as the drop hits
      targetFov = THREE.MathUtils.lerp(at(2) * (1 - 0.05 * f.dropPulse * this.calm), 20, tele) + out * 5;
    } else {
      const pivot = this.mode === 'booth' ? new THREE.Vector3(0, STAGE.floorY + 1.95, STAGE.djZ - 1.4) : new THREE.Vector3(STAGE.userSpot.x, 1.68, STAGE.userSpot.z);
      const dir = new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
      const out = Math.max(0, this.zoom);
      const back = out * (this.mode === 'booth' ? 3 : 22);
      const rise = out * (this.mode === 'booth' ? 1.5 : 28);
      const flat = new THREE.Vector3(dir.x, 0, dir.z).normalize();
      this.pos.copy(pivot).addScaledVector(flat, -back).add(new THREE.Vector3(0, rise, 0));
      // subtle bob with the beat so you feel part of the crowd
      if (this.mode === 'free') this.pos.y += -0.025 * f.energy * (0.5 + 0.5 * Math.cos(f.beatPhase * Math.PI * 2));
      this.pos.y = Math.max(0.5, this.pos.y);
      this.look.copy(this.pos).addScaledVector(dir, 10);
      targetFov = this.zoom < 0 ? THREE.MathUtils.lerp(60, 20, -this.zoom) : 60 + out * 5;
    }
    this.lastDrop = f.dropPulse;

    // smooth transitions between modes / shots that ease rather than snap
    if (this.guest) targetFov = this.stay(dt, time);
    else if (this.transition < 1) {
      this.transition = Math.min(1, this.transition + dt / 1.1);
      const k = this.transition * this.transition * (3 - 2 * this.transition);
      this.camera.position.lerpVectors(this.fromPos, this.pos, k);
      this.lookNow.lerpVectors(this.fromLook, this.look, k);
    } else {
      this.camera.position.copy(this.pos);
      this.lookNow.copy(this.look);
    }
    this.camera.lookAt(this.lookNow);
    this.fov += (targetFov - this.fov) * (1 - Math.exp(-dt * 5));
    // on a tall phone screen, widen the view so the stage isn't cropped to a narrow slice
    const a = this.camera.aspect;
    const fovOut = a < 1 ? Math.min(88, (2 * Math.atan(Math.tan((this.fov * Math.PI) / 360) / Math.sqrt(a)) * 180) / Math.PI) : this.fov;
    if (Math.abs(this.camera.fov - fovOut) > 0.01) {
      this.camera.fov = fovOut;
      this.camera.updateProjectionMatrix();
    }
  }

  private cut(i: number, f: AudioFeatures, time: number) {
    STAR.head.copy(FOCUS.head);
    STAR.hands.copy(FOCUS.hands);
    this.shot = i;
    this.shotStartBeat = f.beatCount;
    this.shotStartTime = time;
  }

  dispose() {
    this.cleanup.forEach((c) => c());
  }
}
