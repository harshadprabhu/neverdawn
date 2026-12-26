/**
 * How a body gets from what it is doing to what it wants to do next, without loops: it goes through long recordings
 * of real people (scripts/people/library.py) and, a few times a second, looks through all of its own for the moment
 * that fits best with where it is going and how its feet are right now, and goes on from there (motion matching).
 * The recording carries the body over the floor, so the feet never slide under it.
 */
import * as THREE from 'three';
import { modelJson } from './characters';

export type Act = 'go' | 'stand' | 'talk' | 'groove' | 'loud';
type Kind = 'walk' | 'side' | 'stand' | 'talk' | 'groove' | 'loud';
interface Cut { kind: Kind; from: number; to: number; off?: number; good?: [number, number][]; bpm?: number; beats?: number[] }
export interface TakeFile { name: string; fps: number; frames: number; legs: number; bones: string[]; cuts: Cut[]; q: string; root: string; hips: string; feet: string; on: string }

const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;
const metres = (s: string) => Float32Array.from(new Int16Array(bytes(s)), (x) => x / 1000);
/** features: the way ahead (3 x where, 3 x facing), both feet (where, how fast), the hips' speed */
const F = 27, AHEAD = [0.33, 0.67, 1], PATH = 12;
const W_POS = 2.1, W_FACE = 2.1, W_FOOT = 3.8, W_FOOTV = 0.6, W_HIPV = 1.2;

/** one file of recordings, ready to go through */
export class Take {
  readonly q: Uint32Array;
  readonly root: Float32Array;
  readonly hips: Float32Array;
  readonly feet: Float32Array;
  readonly on: Uint8Array;
  readonly features: Float32Array;
  readonly n: number;
  readonly fps: number;
  readonly joints: number;
  /** which cut each frame belongs to */
  readonly cutOf: Uint8Array;
  constructor(readonly file: TakeFile) {
    this.n = file.frames;
    this.fps = file.fps;
    this.joints = file.bones.length;
    this.q = new Uint32Array(bytes(file.q));
    this.root = metres(file.root);
    this.hips = metres(file.hips);
    this.feet = metres(file.feet);
    this.on = new Uint8Array(bytes(file.on));
    this.cutOf = new Uint8Array(this.n);
    this.features = new Float32Array(this.n * F);
    file.cuts.forEach((c, i) => {
      this.cutOf.fill(i, c.from, c.to);
      for (let t = c.from; t < c.to; t++) this.measure(t, c);
    });
  }

  private measure(t: number, c: Cut) {
    const { root, feet, hips, fps, features } = this, o = t * F, x0 = root[t * 3], z0 = root[t * 3 + 1], a0 = root[t * 3 + 2], cs = Math.cos(a0), sn = Math.sin(a0);
    AHEAD.forEach((s, i) => {
      const u = Math.min(c.to - 1, t + Math.round(s * fps)), dx = root[u * 3] - x0, dz = root[u * 3 + 1] - z0, a = root[u * 3 + 2] - a0;
      features[o + i * 2] = (dx * cs - dz * sn) * W_POS;
      features[o + i * 2 + 1] = (dx * sn + dz * cs) * W_POS;
      features[o + 6 + i * 2] = Math.sin(a) * W_FACE;
      features[o + 7 + i * 2] = Math.cos(a) * W_FACE;
    });
    const b = Math.max(c.from, t - 1), d = Math.min(c.to - 1, t + 1), k = fps / Math.max(1, d - b);
    for (let i = 0; i < 6; i++) {
      features[o + 12 + i] = feet[t * 6 + i] * W_FOOT;
      features[o + 18 + i] = (feet[d * 6 + i] - feet[b * 6 + i]) * k * W_FOOTV;
    }
    const vx = (root[d * 3] - root[b * 3]) * k, vz = (root[d * 3 + 1] - root[b * 3 + 1]) * k;
    features[o + 24] = (vx * cs - vz * sn) * W_HIPV;
    features[o + 25] = (vx * sn + vz * cs) * W_HIPV;
    features[o + 26] = (hips[d * 3 + 1] - hips[b * 3 + 1]) * k * W_HIPV * 0.5;
  }

  /** how a joint is turned at a frame */
  turn(t: number, j: number, out: Float32Array, o: number) {
    const p = this.q[t * this.joints + j], big = p >>> 30, s = 0.70710678 / 511.5;
    const a = ((p >>> 20) & 1023) * s - 0.70710678, b = ((p >>> 10) & 1023) * s - 0.70710678, c = (p & 1023) * s - 0.70710678, d = Math.sqrt(Math.max(0, 1 - a * a - b * b - c * c));
    if (big === 0) { out[o] = d; out[o + 1] = a; out[o + 2] = b; out[o + 3] = c; }
    else if (big === 1) { out[o] = a; out[o + 1] = d; out[o + 2] = b; out[o + 3] = c; }
    else if (big === 2) { out[o] = a; out[o + 1] = b; out[o + 2] = d; out[o + 3] = c; }
    else { out[o] = a; out[o + 1] = b; out[o + 2] = c; out[o + 3] = d; }
  }
}

const known = new Map<string, Promise<Take | null>>();
/** the recordings by these names, each fetched once; one that is missing is left out */
export async function loadTakes(names: string[]): Promise<Map<string, Take>> {
  const out = new Map<string, Take>();
  await Promise.all(names.map(async (n) => {
    if (!known.has(n)) known.set(n, modelJson<TakeFile>(`models/takes/${n}.json`).then((f) => new Take(f), (e) => { console.warn(e); known.delete(n); return null; }));
    const t = await known.get(n);
    if (t) out.set(n, t);
  }));
  return out;
}

/** what a performer has to move with */
export interface Repertoire { go: Take[]; stand: Take[]; talk: Take[]; groove: Take[]; loud: Take[] }

export interface Wish {
  act: Act;
  /** where to (on the way round whatever is in between), and how far it is in all */
  to: { x: number; z: number };
  left: number;
  /** m/s */
  pace: number;
  /** which way to face once there, or all along (`strafe`) */
  face: number;
  strafe: boolean;
  /** with somebody: they keep facing that way, whatever the recording turns to */
  keen?: boolean;
  /** has to be at the very spot */
  exact: boolean;
  /** the music: beats since it began, and how fast; 0 when it's quiet */
  beat: number;
  bpm: number;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
interface Mark { take: Take; at: number }

export class Mover {
  /** where they are, which way they face, how fast they go */
  x = 0;
  z = 0;
  yaw = 0;
  readonly v = { x: 0, z: 0 };
  /** how the joints are turned, the hips over the spot they are at (metres, own frame), which feet are on the floor */
  readonly pose: Float32Array;
  readonly hips = { x: 0, y: 1, z: 0 };
  readonly down = [true, true];
  readonly bones: string[];
  /** true for the frame after a cut to another moment: whoever shows the pose blends over it */
  cut = true;
  act: Act = 'stand';
  cur: Mark;
  private rate = 1;
  private look = 0;
  private stuck = 0;
  private aside = 0;
  private bend = 0;
  /** the speed they still have from before a cut: it dies out, nobody stops dead */
  private carryX = 0;
  private carryZ = 0;
  private fresh = false;
  private now = 0;
  /** what was played, and when: nobody does the same thing twice in a minute */
  private readonly played: { take: Take; from: number; to: number; at: number }[] = [];
  private readonly want = new Float32Array(F);
  private readonly a: Float32Array;
  private readonly b: Float32Array;
  private readonly legs: number;

  /** the others on stage: two people never do the same at the same time (unless one follows the other step for step) */
  others: Mover[] = [];
  follows: Mover | null = null;

  constructor(readonly has: Repertoire, hipsHigh: number, private readonly random: () => number) {
    const first = has.stand[0] ?? has.go[0];
    this.bones = first.file.bones;
    this.pose = new Float32Array(this.bones.length * 4);
    this.a = new Float32Array(this.pose.length);
    this.b = new Float32Array(this.pose.length);
    this.legs = hipsHigh / first.file.legs;
    this.cur = { take: first, at: 0 };
    this.enter('stand', 0, 0);
    this.sample();
  }

  /** the takes that can be used for something, and the parts of them */
  private *parts(act: Act, strafe = false): Generator<{ take: Take; cut: Cut; from: number; to: number }> {
    if (act === 'go') {
      for (const take of this.has.go) for (const cut of take.file.cuts) if (cut.kind === 'walk' || (strafe && cut.kind === 'side')) yield { take, cut, from: cut.from, to: cut.to };
      return;
    }
    const list = this.has[act].length ? this.has[act] : this.has.stand;
    for (const take of list) for (const cut of take.file.cuts) {
      if (cut.kind === 'walk' || cut.kind === 'side') continue;
      for (const [from, to] of cut.good ?? [[cut.from, cut.to]]) yield { take, cut, from, to };
    }
  }

  private get cutNow() { return this.cur.take.file.cuts[this.cur.take.cutOf[Math.min(this.cur.take.n - 1, Math.floor(this.cur.at))]]; }

  /** how the body is now: the second half of what is looked for */
  private bodyNow() {
    const { take, at } = this.cur, t = Math.min(take.n - 1, Math.round(at)), o = t * F;
    for (let i = PATH; i < F; i++) this.want[i] = take.features[o + i];
  }

  private step(to: Mark) {
    this.leave();
    this.cur = to;
    this.since = to.at;
    this.cut = this.fresh = true;
  }
  private since = 0;
  private leave() {
    const { take, at } = this.cur;
    if (at - this.since > take.fps * 0.5 && !this.going) this.played.push({ take, from: this.since, to: at, at: this.now });
    if (this.played.length > 24) this.played.shift();
  }
  private get going() { return this.act === 'go'; }

  /** into something done on the spot: a moment that fits the feet, wasn't on lately, and (for a dance) falls on the beat */
  enter(act: Act, beat: number, bpm: number) {
    this.leave();
    this.bodyNow();
    const w = this.want;
    let best = Infinity, to: Mark | null = null, rate = 1;
    for (const { take, cut, from, to: end } of this.parts(act)) {
      const r = this.tempo(cut, bpm), off = Math.abs(Math.log(r)) * 6, need = Math.min(2.4 * take.fps, (end - from) * 0.6);
      const luck = this.random() * 5;
      for (let t = from; t < end - need; t += 3) {
        let c = off + luck + this.random() * 1.5;
        const o = t * F;
        for (let i = PATH; i < F; i++) { const d = take.features[o + i] - w[i]; c += d * d; }
        if (cut.beats && bpm) c += 7 * Math.abs(this.phase(cut, t, beat));
        for (const p of this.played) if (p.take === take && t > p.from - take.fps * 1.5 && t < p.to + take.fps * 0.5) c += 26 * Math.exp((p.at - this.now) / 45);
        for (const o of this.others) if (o !== this && o.cur.take === take && Math.abs(o.cur.at - t) < take.fps * 4) c += 9;
        if (c < best) { best = c; to = { take, at: t }; rate = r; }
      }
    }
    this.act = act;
    this.rate = rate;
    if (to) {
      this.cur = to;
      this.since = to.at;
      this.cut = this.fresh = true;
    }
  }

  /** how much faster than it was recorded a dance has to go to sit on the beat (half or double time counts) */
  private tempo(cut: Cut, bpm: number) {
    if (!cut.bpm || !bpm) return 1;
    let r = bpm / cut.bpm;
    while (r > 1.42) r /= 2;
    while (r < 0.71) r *= 2;
    return r;
  }
  /** how far (in beats, -0.5..0.5) the dance is behind the song */
  private phase(cut: Cut, at: number, beat: number) {
    const b = cut.beats!;
    let i = 0;
    while (i < b.length - 2 && b[i + 1] < at) i++;
    const p = i + (at - b[i]) / Math.max(1, b[i + 1] - b[i]), d = beat - p;
    return d - Math.round(d);
  }

  /** the way ahead as they would like it, seen from where they are now */
  private plan(w: Wish) {
    const dx = w.to.x - this.x, dz = w.to.z - this.z, d = Math.max(1e-6, Math.hypot(dx, dz)), v = Math.min(w.pace, Math.max(0, w.left) / 0.55), vx = (dx / d) * v, vz = (dz / d) * v;
    const face = w.strafe || v < 0.25 ? w.face : Math.atan2(dx, dz), turn = wrap(face - this.yaw), cs = Math.cos(this.yaw), sn = Math.sin(this.yaw), k = 4.2, out = this.want;
    AHEAD.forEach((t, i) => {
      // (they get going, and round, the way a person does: not at once)
      const e = Math.exp(-k * t), px = vx * t + ((this.v.x - vx) * (1 - e)) / k, pz = vz * t + ((this.v.z - vz) * (1 - e)) / k, l = Math.hypot(px, pz), far = l > w.left && l > 0.05 ? w.left / l : 1, a = turn * (1 - Math.exp(-3.8 * t));
      const X = (px * far) / this.legs, Z = (pz * far) / this.legs;
      out[i * 2] = (X * cs - Z * sn) * W_POS;
      out[i * 2 + 1] = (X * sn + Z * cs) * W_POS;
      out[6 + i * 2] = Math.sin(a) * W_FACE;
      out[7 + i * 2] = Math.cos(a) * W_FACE;
    });
  }

  private cost(take: Take, t: number, best: number) {
    const f = take.features, o = t * F, w = this.want;
    let c = 0;
    for (let i = 0; i < F && c < best; i++) { const d = f[o + i] - w[i]; c += d * d; }
    return c;
  }

  /** the best moment of all to go on from, if it beats just going on */
  private search(strafe: boolean) {
    const { take, at } = this.cur, t = Math.round(at), here = this.cutNow, ends = here.to - at < take.fps * 1.05;
    const wrong = !(here.kind === 'walk' || here.kind === 'side');
    let best = ends || wrong ? Infinity : this.cost(take, t, Infinity) * 0.82 - 0.05, to: Mark | null = null;
    for (const p of this.parts('go', strafe)) {
      const end = p.to - Math.ceil(p.take.fps * 1.05), same = p.take === take;
      for (let u = p.from; u < end; u++) {
        if (same && Math.abs(u - t) < 5) continue;
        const c = this.cost(p.take, u, best);
        if (c < best) { best = c; to = { take: p.take, at: u }; }
      }
    }
    if (to) this.step(to);
  }

  update(dt: number, w: Wish) {
    this.now += dt;
    this.cut = false;
    const led = this.follows;
    if (led && w.act !== 'go' && led.act !== 'go' && led.act === w.act) {
      if (led.cut || this.cur.take !== led.cur.take || Math.abs(this.cur.at - led.cur.at) > 0.4 * led.cur.take.fps) this.cut = this.fresh = true;
      this.act = led.act;
      this.cur = { take: led.cur.take, at: this.cut ? led.cur.at : this.cur.at };
      this.since = led.since;
      this.rate = led.rate + (led.cur.at - this.cur.at) / led.cur.take.fps;
      this.travel(dt, w);
      this.sample();
      return;
    }
    const act: Act = w.act;
    if (act !== this.act) {
      if (act === 'go') {
        this.leave();
        this.act = act;
        this.rate = 1;
        this.look = 0;
        this.stuck = 0;
      } else this.enter(act, w.beat, w.bpm);
    }
    if (this.going) {
      this.look -= dt;
      const end = this.cutNow.to - this.cur.at < this.cur.take.fps * 0.3;
      if (this.look <= 0 || end) {
        this.look = 0.17;
        this.bodyNow();
        this.plan(w);
        this.search(w.strafe);
      }
    } else {
      const cut = this.cutNow, { take, at } = this.cur, stop = cut.good?.find(([a, b]) => at >= a - 1 && at < b)?.[1] ?? cut.to;
      if (stop - at < take.fps * 0.25) this.enter(this.act, w.beat, w.bpm);
      else if (cut.beats && w.bpm) {
        const r = this.tempo(cut, w.bpm);
        this.rate += (r * (1 + THREE.MathUtils.clamp(this.phase(cut, at, w.beat) * 0.45, -0.14, 0.14)) - this.rate) * Math.min(1, dt * 5);
      } else this.rate = 1;
    }
    this.travel(dt, w);
    this.sample();
  }

  private travel(dt: number, w: Wish) {
    const { take } = this.cur, { root, fps } = take, cut = this.cutNow, at = this.cur.at, next = Math.min(cut.to - 1.001, at + dt * fps * this.rate);
    const place = (t: number, i: number) => { const a = Math.floor(t), k = t - a, b = Math.min(cut.to - 1, a + 1); return root[a * 3 + i] * (1 - k) + root[b * 3 + i] * k; };
    const dx = place(next, 0) - place(at, 0), dz = place(next, 1) - place(at, 1), a0 = place(at, 2), cs = Math.cos(this.yaw - a0), sn = Math.sin(this.yaw - a0);
    this.cur.at = next;
    if (dt <= 0) return;
    let mx = (dx * cs + dz * sn) * this.legs, mz = (-dx * sn + dz * cs) * this.legs;
    const own = place(next, 2) - a0;
    // what they turn beyond the recording (put on at the end, about the foot they stand on)
    let more = 0;
    if (this.fresh) {
      this.fresh = false;
      this.carryX = this.v.x - mx / dt;
      this.carryZ = this.v.z - mz / dt;
    }
    mx += this.carryX * dt;
    mz += this.carryZ * dt;
    const die = Math.exp((-0.693 * dt) / 0.11);
    this.carryX *= die;
    this.carryZ *= die;
    const gx = w.to.x - this.x, gz = w.to.z - this.z, far = Math.hypot(gx, gz), step = Math.hypot(mx, mz);
    if (this.going) {
      // the recording goes its way; it is bent, a little, towards where they mean to go
      if (far > 0.05) {
        const way = Math.atan2(gx, gz), off = step > 0.12 * dt ? wrap(way - Math.atan2(mx, mz)) : 0;
        this.bend += (THREE.MathUtils.clamp(off * 6, -1.5, 1.5) * Math.min(1, step / dt / 0.5) - this.bend) * (1 - Math.exp(-9 * dt));
        if (!w.strafe) {
          // eyes where they go: whoever ends up walking sideways turns into it
          const wry = wrap(way - this.yaw);
          this.aside = Math.abs(wry) > 0.5 && step > 0.25 * dt ? this.aside + dt : 0;
          more = this.bend * dt + THREE.MathUtils.clamp(wry, -1, 1) * Math.min(1.8, 0.3 + this.aside * 2.2) * Math.min(1, step / dt / 0.4) * dt;
        } else more = THREE.MathUtils.clamp(wrap(w.face - this.yaw), -0.7 * dt, 0.7 * dt);
        const along = (mx * gx + mz * gz) / far / dt;
        // nobody gets stuck: whoever makes no headway is helped along
        this.stuck = along < 0.12 ? this.stuck + dt : Math.max(0, this.stuck - 2 * dt);
        const help = Math.min(far, THREE.MathUtils.smoothstep(this.stuck, 0.9, 2.2) * 0.75 * dt + (w.exact && w.left < 0.5 ? 0.35 * dt : 0));
        mx += (gx / far) * help;
        mz += (gz / far) * help;
        if (this.stuck > 1.2) more += THREE.MathUtils.clamp(wrap((w.strafe ? w.face : way) - this.yaw), -1.6 * dt, 1.6 * dt);
      }
    } else {
      // on the spot: wherever the recording wanders, it comes back; most of it while the feet are moving anyway
      const slack = w.exact ? 0.04 : 0.3, over = Math.max(0, far - slack), pull = Math.min(over, over * (w.exact ? 3 : 0.5 + 6 * step) * dt);
      if (far > 1e-4) { mx += (gx / far) * pull; mz += (gz / far) * pull; }
      const turned = cut.off !== undefined ? cut.off + wrap(place(next, 2) - root[cut.from * 3 + 2]) : wrap(place(next, 2) - root[cut.from * 3 + 2]), to = w.face + THREE.MathUtils.clamp(turned, -0.9, 0.9) * (w.keen ? 0.15 : 0.75);
      more = THREE.MathUtils.clamp(wrap(to - this.yaw) * (1 - Math.exp(-2.6 * dt)), -2.1 * dt, 2.1 * dt) - (w.keen ? 0.8 * own : 0);
    }
    // nobody spins like a top
    if (more * own > 0) more = Math.sign(more) * Math.max(0, Math.min(Math.abs(more), 3 * dt - Math.abs(own)));
    if (this.down[0] || this.down[1]) {
      const f = take.feet, q = Math.floor(at) * 6, l = this.down[0] ? (this.down[1] ? 0.5 : 1) : 0;
      const fx = (f[q] * l + f[q + 3] * (1 - l)) * this.legs, fz = (f[q + 2] * l + f[q + 5] * (1 - l)) * this.legs + 0.13, y = this.yaw + own;
      const ox = fx * Math.cos(y) + fz * Math.sin(y), oz = -fx * Math.sin(y) + fz * Math.cos(y), c = Math.cos(more), n = Math.sin(more);
      mx += ox - (ox * c + oz * n);
      mz += oz - (-ox * n + oz * c);
    }
    this.yaw += own + more;
    this.x += mx;
    this.z += mz;
    const k = 1 - Math.exp(-14 * dt);
    this.v.x += (mx / dt - this.v.x) * k;
    this.v.z += (mz / dt - this.v.z) * k;
  }

  private sample() {
    const { take, at } = this.cur, t = Math.min(take.n - 1, Math.floor(at)), k = at - t, u = Math.min(this.cutNow.to - 1, t + 1), { a, b, pose } = this, h = take.hips;
    for (let j = 0; j < take.joints; j++) {
      const o = j * 4;
      take.turn(t, j, a, o);
      take.turn(u, j, b, o);
      const s = a[o] * b[o] + a[o + 1] * b[o + 1] + a[o + 2] * b[o + 2] + a[o + 3] * b[o + 3] < 0 ? -k : k, r = 1 - k;
      const x = a[o] * r + b[o] * s, y = a[o + 1] * r + b[o + 1] * s, z = a[o + 2] * r + b[o + 2] * s, w = a[o + 3] * r + b[o + 3] * s, l = 1 / Math.hypot(x, y, z, w);
      pose[o] = x * l; pose[o + 1] = y * l; pose[o + 2] = z * l; pose[o + 3] = w * l;
    }
    this.hips.x = (h[t * 3] * (1 - k) + h[u * 3] * k) * this.legs;
    this.hips.y = (h[t * 3 + 1] * (1 - k) + h[u * 3 + 1] * k) * this.legs;
    this.hips.z = (h[t * 3 + 2] * (1 - k) + h[u * 3 + 2] * k) * this.legs;
    const on = take.on[Math.round(at)] ?? 3;
    this.down[0] = (on & 1) > 0;
    this.down[1] = (on & 2) > 0;
  }
}

/** Over a cut from one moment to another: what is left between them dies out, with the speed it had (inertialisation). */
export class Seam {
  private readonly off: Float32Array;
  private readonly vel: Float32Array;
  private readonly last: Float32Array;
  private readonly before: Float32Array;
  private readonly hip = new Float32Array(6);
  private readonly hipLast = new Float32Array(6);
  private readonly p = new THREE.Quaternion();
  private readonly r = new THREE.Quaternion();
  private readonly e = new THREE.Vector3();
  private seen = 0;
  constructor(private readonly n: number) {
    this.off = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.last = new Float32Array(n * 4);
    this.before = new Float32Array(n * 4);
  }
  private static log(q: THREE.Quaternion, out: THREE.Vector3) {
    if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
    const s = Math.hypot(q.x, q.y, q.z), a = 2 * Math.atan2(s, q.w), k = s > 1e-6 ? a / s : 2;
    return out.set(q.x * k, q.y * k, q.z * k);
  }
  /** `bones`: turned as the recording has them; they come out joined up. `half`: seconds for half of the difference to go */
  apply(bones: THREE.Object3D[], hips: THREE.Object3D, cut: boolean, dt: number, half = 0.11) {
    const { off, vel, last, before, p, r, e, hip, hipLast } = this;
    if (cut && this.seen > 1 && dt > 0) {
      for (let j = 0; j < this.n; j++) {
        r.copy(bones[j].quaternion).invert();
        Seam.log(p.fromArray(last, j * 4).multiply(r), e).toArray(off, j * 3);
        Seam.log(p.fromArray(last, j * 4).multiply(r.fromArray(before, j * 4).invert()), e).multiplyScalar(1 / dt).clampLength(0, 9).toArray(vel, j * 3);
      }
      const h = hips.position;
      hip[0] = hipLast[0] - h.x; hip[1] = hipLast[1] - h.y; hip[2] = hipLast[2] - h.z;
      for (let i = 0; i < 3; i++) hip[3 + i] = THREE.MathUtils.clamp((hipLast[i] - hipLast[3 + i]) / dt, -1.5, 1.5);
    }
    const y = (2 * 0.6931) / half, k = Math.exp(-y * dt);
    for (let i = 0; i < this.n * 3; i++) {
      const j = vel[i] + off[i] * y;
      off[i] = k * (off[i] + j * dt);
      vel[i] = k * (vel[i] - j * y * dt);
    }
    for (let i = 0; i < 3; i++) {
      const j = hip[3 + i] + hip[i] * y;
      hip[i] = k * (hip[i] + j * dt);
      hip[3 + i] = k * (hip[3 + i] - j * y * dt);
      hipLast[3 + i] = hipLast[i];
    }
    hips.position.set(hips.position.x + hip[0], hips.position.y + hip[1], hips.position.z + hip[2]);
    hips.position.toArray(hipLast, 0);
    for (let j = 0; j < this.n; j++) {
      const o = j * 3, a = Math.hypot(off[o], off[o + 1], off[o + 2]);
      if (a > 1e-4) bones[j].quaternion.premultiply(r.setFromAxisAngle(e.set(off[o] / a, off[o + 1] / a, off[o + 2] / a), a));
      for (let i = 0; i < 4; i++) before[j * 4 + i] = last[j * 4 + i];
      bones[j].quaternion.toArray(last, j * 4);
    }
    this.seen++;
  }
}
