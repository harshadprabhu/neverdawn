/**
 * Everybody on stage has a head of their own. A brain takes in what a musician does up there: where the song is, when
 * their next line comes, who has the solo, which part of the crowd nobody has been to for a while, who has just walked
 * up to them. It has a state (how wound up they are, how much breath is left) and a character (config/bands.ts says how
 * each of them is on a stage). Out of that it wants something, goes and does it, drops it when the music says so, gets
 * bored of what it has just done, and looks ahead: at the mic before the line, out front before the chorus.
 * No list of moves in an order, no dice every four beats; nobody else on stage decides for them.
 */
import type { BandMember, BandSpec } from '../config/bands';

/** what they are like (0..1 unless it says otherwise) */
export interface Temper {
  /** how fast and how far the music winds them up */
  fire: number;
  /** how much they want to be somewhere else */
  legs: number;
  /** flat out across the stage */
  sprint: number;
  /** drawn to the crowd; to the others on stage */
  warmth: number;
  mates: number;
  /** stays with a thing before the next */
  poise: number;
  /** poses, tricks, a foot on the monitor; down on the knees; sideways; round in circles */
  tricks: number;
  foot: number;
  knees: number;
  sideways: number;
  circles: number;
  /** stands still for a line (or walks through it) */
  planted: number;
  /** how long the breath lasts */
  lungs: number;
  /** m/s, and metres to either side */
  pace: number;
  wide: number;
}

export type Idea =
  | 'deliver' | 'prowl' | 'visit' | 'sprint' | 'mate' | 'drummer' | 'breathe' | 'foot' | 'kneel' | 'trick' | 'sideways' | 'circles' | 'ride' | 'aside' | 'call' | 'centre'
  | 'home' | 'front' | 'pair' | 'lock' | 'backing' | 'edge' | 'wander' | 'duck' | 'meet' | 'wait';

export interface Mate { id: string; role: BandMember['role']; x: number; z: number; gx: number; gz: number; brain: Brain | null; /** can be walked up to */ near: boolean }

export interface Senses {
  /** seconds, and beats since the song began */
  t: number;
  beat: number;
  bpm: number;
  playing: boolean;
  state: string;
  energy: number;
  /** 0..1 through a build-up */
  build: number;
  /** beats since the last loud part began */
  sinceDrop: number;
  /** the words, when they are known: is it their line, how many seconds until their next and since their last, how much of it is at full voice */
  line: { now: boolean; next: number; since: number; belt: number } | null;
  x: number;
  z: number;
  walking: boolean;
  /** whose moment it is */
  leader: Mate | null;
  mates: Mate[];
  /** what there is on this stage */
  can: { call: boolean; wedge: { x: number; z: number } | null; mic: { x: number; z: number } | null; tricks: boolean; jam: boolean; circles: boolean };
}

export interface Plan {
  idea: Idea;
  x: number;
  z: number;
  /** turn to this spot once there (the crowd, when there is none) */
  face: { x: number; z: number } | null;
  pace: number;
  strafe: boolean;
  /** who they have their eyes on */
  watch: string | null;
  since: number;
  /** not before, and not after (s) */
  least: number;
  most: number;
}

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const hash = (s: string) => {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) / 4294967296;
};

/** the edge of the stage where the singers stand, and how the crowd is divided in their minds */
const EDGE = -11.9;
const PARTS = 5;

/** how each of them is on a stage, from what bands.ts knows about them */
export function temperOf(m: BandMember, spec: BandSpec, lead: boolean): Temper {
  const r = (k: string, a: number, b: number) => a + (b - a) * hash(m.id + k), way = lead ? spec.stage : undefined, flow = lead ? spec.flow : undefined;
  const base: Temper = {
    fire: r('fire', 0.4, 0.75), legs: r('legs', 0.35, 0.6), sprint: 0, warmth: r('warm', 0.4, 0.75), mates: r('mates', 0.35, 0.8), poise: r('poise', 0.35, 0.7),
    tricks: 0, foot: 0, knees: 0, sideways: 0, circles: 0, planted: r('plant', 0.3, 0.7), lungs: r('lungs', 0.45, 0.8), pace: r('pace', 0.95, 1.25), wide: 5.5,
  };
  if (m.style === 'still') Object.assign(base, { legs: r('legs', 0.05, 0.2), fire: r('fire', 0.2, 0.5), poise: 0.9, wide: 1.2 });
  if (m.style === 'roam') Object.assign(base, { legs: r('legs', 0.45, 0.65), wide: 4 });
  if (m.style === 'low') Object.assign(base, { legs: 0.2, fire: 0.7, wide: 1.6 });
  if (m.style === 'jumpy') Object.assign(base, { legs: 0.6, fire: 0.95, wide: 3, sprint: 0.2 });
  if (m.style === 'runner') Object.assign(base, { legs: 0.95, fire: 0.95, sprint: 0.7, poise: 0.2, wide: 7.5, pace: 1.4, lungs: 0.9 });
  if (way) Object.assign(base, {
    legs: clamp(0.25 + way.wide / 14 + (way.dash ?? 0) * 0.4), sprint: way.dash ?? 0, tricks: way.tricks ?? 0, foot: way.foot ?? 0, knees: way.kneel ?? 0, sideways: way.crab ?? 0, circles: way.circles ?? 0,
    planted: way.sings === 'planted' ? 0.9 : 0.15, pace: Math.min(way.speed, 1.6), wide: way.wide, fire: clamp(0.45 + (way.dash ?? 0) * 0.5 + (way.hop ? 0.25 : 0) + (way.lean ?? 1) * 0.12), poise: clamp(0.75 - way.speed * 0.22 - (way.dash ?? 0) * 0.4, 0.15, 0.8),
  });
  if (flow) {
    const by = { pace: [0.95, 0.05, 0.25, 0.15], stroll: [0.6, 0, 0.75, 0.3], plant: [0.12, 0, 0.95, 0.9], dash: [0.9, 0.8, 0.2, 0.2], measured: [0.3, 0, 0.85, 0.6], formation: [0.4, 0, 0.6, 0.5] }[flow.walk];
    Object.assign(base, { legs: by[0], sprint: by[1], poise: by[2], planted: by[3], pace: Math.min(flow.speed, 1.5), wide: flow.wide, knees: flow.breaks?.includes('kneel') ? 0.45 : 0, circles: flow.breaks?.includes('circles') ? 0.5 : 0, fire: clamp(0.4 + (flow.jump ?? 0) * 3 + (flow.dip ?? 0) * 3) });
  }
  if (m.role === 'hype') Object.assign(base, { warmth: 0.95, fire: 0.85, legs: 0.6, planted: 0.2, wide: 5 });
  return base;
}

export class Brain {
  readonly temper: Temper;
  /** how wound up they are, how much breath they have left */
  heat = 0.3;
  breath = 1;
  plan: Plan;
  /** what the body does on the spot: stands, rides the beat, goes for it */
  body: 'stand' | 'groove' | 'loud' = 'stand';
  /** what they did, for the ones who want to look inside */
  readonly diary: { t: number; idea: Idea }[] = [];

  private seed: number;
  private bodySince = -9;
  private was = '';
  private rethink = 0;
  /** when they last did a thing, and when each part of the crowd last had them close */
  private readonly did = new Map<Idea, number>();
  private readonly seen: number[];
  /** how much of each thing there has been lately (s): nobody wants more of the same */
  private readonly had = new Map<Idea, number>();
  private sign: number;

  constructor(readonly me: BandMember, spec: BandSpec, readonly lead: boolean) {
    this.temper = temperOf(me, spec, lead);
    this.seed = Math.floor(hash(me.id + (lead ? 'lead' : '')) * 2147483646) + 1;
    this.seen = Array.from({ length: PARTS }, () => -20 * this.random());
    this.sign = Math.sign(me.at[0]) || (this.random() < 0.5 ? -1 : 1);
    this.plan = { idea: 'wait', x: me.at[0], z: me.at[1], face: null, pace: 1.1, strafe: false, watch: null, since: -99, least: 0, most: 0 };
  }

  private random() { return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647; }
  /** what is on their mind, for a label */
  get doing() { return `${this.plan.idea} ${Math.round(this.heat * 100)}/${Math.round(this.breath * 100)}`; }
  private get strings() { return this.me.role === 'guitar' || this.me.role === 'bass'; }

  /** every frame: feel, and now and then decide. true when there is a new plan */
  think(dt: number, s: Senses): boolean {
    this.feel(dt, s);
    if (!s.playing) {
      if (this.plan.idea === 'wait') return false;
      this.set(s, 'wait', s.x, s.z, null, 0, 99);
      return true;
    }
    const p = this.plan, age = s.t - p.since, spb = 60 / (s.bpm || 110), key = `${s.state}|${s.leader?.id ?? ''}`;
    // a new part of the song: it takes each of them a moment to react
    if (key !== this.was) { this.was = key; this.rethink = s.t + 0.1 + 0.9 * this.random() * (1 - 0.6 * this.temper.fire); }
    if (this.rethink && s.t >= this.rethink) { this.rethink = 0; if (age > 1 || p.idea === 'wait') return this.decide(s, spb, true); }
    // their line is coming and they are somewhere else in the middle of something
    if (s.line && !s.line.now && this.temper.planted > 0.5 && s.line.next < 1.2 && (p.idea === 'mate' || p.idea === 'drummer' || p.idea === 'breathe' || p.idea === 'kneel') && !this.strings) return this.decide(s, spb, true);
    if (s.line?.now && s.line.belt > 0.35 && s.walking && this.temper.planted > 0.5 && p.idea !== 'deliver') { this.set(s, 'deliver', s.x, Math.min(EDGE, s.z + 0.45), null, spb * 2, spb * 8); return true; }
    if (age > p.most || (age > p.least && !s.walking)) return this.decide(s, spb, false);
    return false;
  }

  private feel(dt: number, s: Senses) {
    const T = this.temper, loud = !s.playing ? 0 : { drop: 1, build: 0.45 + 0.5 * s.build, groove: 0.55, breakdown: 0.25, calm: 0.15 }[s.state] ?? 0.5;
    const want = s.playing ? clamp((0.25 + 0.75 * T.fire) * (0.65 * loud + 0.35 * s.energy) + (s.line?.now ? 0.12 + 0.3 * s.line.belt : 0) + (s.leader?.id === this.me.id ? 0.15 : 0)) : 0.1;
    this.heat += (want - this.heat) * (1 - Math.exp(-dt * (want > this.heat ? 0.35 + 1.4 * T.fire : 0.18)));
    // running and shouting cost breath; it comes back standing about
    const work = (s.walking ? 0.013 * this.plan.pace * this.plan.pace : 0) + (this.body === 'loud' ? 0.02 : 0) + (s.line?.now ? 0.004 + 0.02 * s.line.belt : 0);
    this.breath = clamp(this.breath + dt * (0.028 * (0.5 + T.lungs) - work * (1.5 - T.lungs)));
    for (const [i, v] of this.had) this.had.set(i, v * Math.exp(-dt / 55));
    this.had.set(this.plan.idea, (this.had.get(this.plan.idea) ?? 0) + dt);
    if (s.z > EDGE - 1.6) this.seen[this.part(s.x)] = s.t;
    const age = s.t - this.bodySince, a = this.heat * (0.6 + 0.4 * this.breath);
    if (age > 2.4) {
      const next = !s.playing || a < 0.3 ? 'stand' : a > (this.body === 'loud' ? 0.6 : 0.7) && s.state === 'drop' ? 'loud' : a > (this.body === 'stand' ? 0.4 : 0.32) ? 'groove' : 'stand';
      if (next !== this.body) { this.body = next; this.bodySince = s.t; }
    }
  }

  private part(x: number) { return clamp(Math.floor(((x / Math.max(3, this.temper.wide)) * 0.5 + 0.5) * PARTS), 0, PARTS - 1); }

  private set(s: Senses, idea: Idea, x: number, z: number, face: Plan['face'], least: number, most: number, more: Partial<Plan> = {}) {
    this.did.set(this.plan.idea, s.t);
    this.did.set(idea, s.t);
    this.plan = { idea, x, z, face, pace: this.temper.pace * (0.8 + 0.4 * this.heat), strafe: false, watch: null, since: s.t, least, most, ...more };
    this.diary.push({ t: s.t, idea });
    if (this.diary.length > 200) this.diary.shift();
  }

  /** a spot nobody else is at or on the way to */
  private room(s: Senses, x: number, z: number) {
    for (let k = 0; k < 3; k++) for (const o of s.mates) if (Math.abs(o.gz - z) < 0.9 && Math.abs(o.gx - x) < 1.15) x = o.gx + (x < o.gx || (x === o.gx && s.x < o.gx) ? -1.2 : 1.2);
    return clamp(x, -8, 8);
  }

  private decide(s: Senses, spb: number, turned: boolean): boolean {
    const T = this.temper, L = s.line, loud = s.state === 'drop', quiet = s.state === 'breakdown' || s.state === 'calm', now = !!L?.now, free = L ? (now ? 0 : L.next) : loud ? 4 : 6;
    const bored = (i: Idea, tau = 26) => 1 - Math.exp(-(s.t - (this.did.get(i) ?? -99)) / tau);
    const far = (x: number, z: number, v = T.pace) => Math.hypot(x - s.x, z - s.z) / Math.max(0.5, v);
    const mine = s.leader?.id === this.me.id, theirs = !!s.leader && !mine && !/vocals|mc|hype/.test(s.leader.role);
    /** whoever has to sing on their feet has to be back for it */
    const time = (x: number, z: number, v?: number, there = 1) => (T.planted < 0.5 && !this.strings ? 1 : clamp((free - far(x, z, v) - there) / 1.5));
    const ideas: { idea: Idea; w: number; go: () => void }[] = [];
    const add = (idea: Idea, w: number, go: () => void) => { if (w > 0.02) ideas.push({ idea, w, go }); };
    const beats = (n: number) => n * spb, stay = 0.6 + 1.1 * T.poise;
    if (this.strings) this.player(s, spb, add, bored, stay);
    else {
      const x0 = clamp(s.x, -T.wide, T.wide), edge = EDGE - 0.75 * this.random();
      add('deliver', now || (L && free < 1.2) ? (0.45 + 0.6 * T.planted + 0.5 * (L?.belt ?? 0)) * (0.55 + 0.45 * bored('deliver', 9)) : 0.12, () => this.set(s, 'deliver', s.x, s.z < EDGE - 1.6 ? edge : s.z, null, beats(4 * stay), beats(12 * stay)));
      const side = -(Math.sign(s.x) || this.sign), reach = T.planted < 0.5 ? 99 : now ? 1.6 : Math.max(1.2, T.pace * free * 0.8), to = this.room(s, clamp(side * T.wide * (0.35 + 0.65 * this.random()), s.x - reach, s.x + reach), edge);
      add('prowl', (now ? 1.05 - 0.8 * T.planted : 0.6) * (0.35 + 0.8 * T.legs) * (0.6 + 0.4 * bored('prowl', 5)), () => this.set(s, 'prowl', to, edge, null, beats(2 * stay), 14));
      // the part of the crowd that has waited longest
      let k = 0, most = -1;
      for (let i = 0; i < PARTS; i++) { const wait = clamp((s.t - this.seen[i]) / 45) * (0.8 + 0.4 * this.random()); if (wait > most) { most = wait; k = i; } }
      const there = this.room(s, ((k + 0.5) / PARTS * 2 - 1) * T.wide, edge);
      add('visit', 1.5 * T.warmth * most * (0.35 + 0.6 * T.legs) * (now ? 1 - 0.75 * T.planted : 1) * time(there, edge, undefined, -1) * (0.4 + 0.6 * bored('visit', 14)), () => this.set(s, 'visit', there, edge, { x: there * 1.25, z: 6 }, beats(6 * stay), 16));
      const end = this.room(s, side * T.wide * (0.75 + 0.25 * this.random()), edge);
      add('sprint', T.sprint * 1.5 * this.heat * clamp(this.breath * 1.6 - 0.3) * (loud ? 1 : 0.45) * time(end, edge, 2.9, -1) * bored('sprint', 10), () => this.set(s, 'sprint', end, edge, null, beats(2), 8, { pace: 3 }));
      const guests = s.mates.filter((o) => o.near && (o.role === 'guitar' || o.role === 'bass' || o.role === 'hype' || (o.role === 'vocals' && !this.lead))), pick = theirs && s.leader!.near ? s.leader! : guests.length ? guests[Math.floor(this.random() * guests.length)] : null;
      if (pick) {
        const by = Math.sign(s.x - pick.gx) || 1, mx = pick.gx + by * 0.95, mz = Math.min(EDGE - 0.3, pick.gz + 0.15);
        add('mate', 1.3 * T.mates * (theirs ? 1.25 : 0.75) * (now ? 0.7 - 0.55 * T.planted : 1) * Math.max(0.12, time(mx, mz)) * bored('mate', 30), () => {
          this.set(s, 'mate', mx, mz, { x: pick.gx + by * 0.1, z: pick.gz + 1.1 }, beats(6 * stay), 14, { watch: pick.id });
          pick.brain?.visited(s, this.me.id, mx, mz);
        });
      }
      if (theirs && !now) { const o = s.leader!, ax = this.room(s, (o.gx > 0 ? -1 : 1) * Math.min(3, T.wide), -13); add('aside', 0.95 * (0.5 + 0.5 * bored('aside', 8)), () => this.set(s, 'aside', ax, -13, { x: o.gx, z: o.gz + 1.8 }, beats(6), 14, { watch: o.id })); }
      const drummer = s.mates.find((o) => o.role === 'drums');
      if (drummer) { const dx = this.room(s, clamp(drummer.x + this.sign * 0.8, -3, 3), -13.6); add('drummer', (0.25 + 0.55 * T.mates) * (now ? 0 : 1) * (0.4 + 0.9 * (1 - this.breath)) * time(dx, -13.6) * bored('drummer', 45), () => this.set(s, 'drummer', dx, -13.6, { x: drummer.x, z: drummer.z }, beats(6), 9, { watch: drummer.id, pace: T.pace * 0.85 })); }
      add('breathe', now ? 0 : 1.3 * (1 - this.breath) * (1 - this.breath) + (quiet ? 0.15 : 0), () => this.set(s, 'breathe', s.x, s.z, null, beats(6), beats(12)));
      if (s.can.wedge && s.state !== 'calm') { const w = s.can.wedge; add('foot', T.foot * 1.5 * (0.4 + 0.6 * this.heat) * time(w.x, w.z, undefined, -0.5) * bored('foot', 24), () => this.set(s, 'foot', w.x, w.z, null, beats(10 * stay), 16)); }
      add('kneel', T.knees * (quiet ? 1.6 : 0.25 * this.heat) * bored('kneel', 40), () => this.set(s, 'kneel', x0, -11.4, null, beats(8), beats(18)));
      if (s.can.tricks && !s.walking && !now && free > 1.6) add('trick', T.tricks * 2.2 * this.heat * this.breath * (s.sinceDrop < 8 ? 1.5 : 1) * bored('trick', 16), () => this.set(s, 'trick', s.x, s.z, null, 1.2, 3));
      if (!quiet) { const cx = this.room(s, clamp(s.x + side * (2.5 + 2 * this.random()), -T.wide, T.wide), s.z); add('sideways', T.sideways * 1.7 * (0.5 + 0.5 * this.heat) * bored('sideways', 12), () => this.set(s, 'sideways', cx, clamp(s.z, -12.8, EDGE), null, beats(2), 7, { strafe: true, pace: 1.2 })); }
      if (s.can.circles && loud && !now) add('circles', T.circles * 1.5 * this.heat * this.breath * bored('circles', 20), () => this.set(s, 'circles', 0, -12.7, null, beats(8), beats(20), { pace: 2.7 }));
      add('ride', (now ? 0.15 : 0.42) * (0.5 + 0.6 * this.heat) * (0.5 + 0.5 * bored('ride', 8)), () => this.set(s, 'ride', x0, s.z < EDGE - 1.8 ? edge : s.z, null, beats(6 * stay), beats(14 * stay)));
      if (s.can.call && quiet && free > 0.8) add('call', 1.5 * (0.6 + 0.4 * T.warmth), () => this.set(s, 'call', 0, EDGE, null, beats(8), beats(16)));
      // the loud part is coming: out to the middle, and be there when it breaks
      if (s.state === 'build' || (turned && loud)) { const mx = this.room(s, (this.random() - 0.5) * 1.6, EDGE - 0.1); add('centre', (0.75 + 0.5 * s.build) * bored('centre', 6) * (this.me.role === 'hype' ? 0.3 : 1), () => this.set(s, 'centre', mx, EDGE - 0.1, null, beats(4), 14)); }
      if (this.me.role === 'hype') { const hx = this.room(s, this.me.at[0] + (this.random() - 0.4) * 1.4 * this.sign, this.me.at[1]); add('home', 0.55 * (0.4 + 0.6 * bored('home', 12)), () => this.set(s, 'home', hx, this.me.at[1], null, beats(8), 14)); }
    }
    // what they feel most like; close calls can go either way
    let best = ideas[0], top = -1;
    for (const i of ideas) { const w = (i.w * (0.8 + 0.4 * this.random())) / (1 + (this.had.get(i.idea) ?? 0) / 9); if (w > top) { top = w; best = i; } }
    best?.go();
    return !!best;
  }

  /** guitar and bass: what the hands play comes first */
  private player(s: Senses, spb: number, add: (idea: Idea, w: number, go: () => void) => void, bored: (i: Idea, tau?: number) => number, stay: number) {
    const T = this.temper, [hx, hz] = this.me.at, loud = s.state === 'drop', quiet = s.state === 'breakdown' || s.state === 'calm', mine = s.leader?.id === this.me.id, beats = (n: number) => n * spb;
    const near = this.room(s, hx + (this.random() - 0.5) * 1.6 * (0.3 + T.legs), hz), slow = Math.max(0.8, T.pace * 0.9);
    // some have to go a good way back to their own side; the long way is not taken lightly
    add('home', 0.3 + 0.6 * (1 - T.legs) * (1 - T.legs), () => this.set(s, 'home', near, hz + (this.random() - 0.5) * 0.6 * T.legs, { x: hx * 0.8, z: 8 }, beats(8 * stay), beats(28 * stay), { pace: slow }));
    if (mine) {
      // their moment: out to the edge with it
      const fx = this.room(s, hx * (T.legs > 0.3 ? 0.25 : 0.6) + (T.sprint ? (this.random() - 0.5) * 6 : 0), EDGE);
      add('front', 1.9 * (0.6 + 0.4 * bored('front', 6)), () => this.set(s, 'front', fx, EDGE - 0.05, null, beats(8 * stay), 20, { pace: Math.max(1.3, T.pace) }));
    }
    if (s.can.mic && loud) add('backing', 1.35, () => this.set(s, 'backing', s.can.mic!.x, s.can.mic!.z, null, beats(8), beats(34), { pace: 1.3 }));
    const drummer = s.mates.find((o) => o.role === 'drums');
    if (drummer) {
      const lx = this.room(s, clamp(drummer.x + (Math.sign(hx) || 1) * (1.3 + this.random()), -4, 4), Math.max(hz - 0.4, -14.2)), way = s.can.jam && quiet;
      add('lock', (way ? 1.6 : (this.me.role === 'bass' ? 0.55 : 0.32) * (0.4 + 0.7 * T.mates)) * (0.35 + 0.65 * T.legs + (way ? 0.6 : 0)) * bored('lock', way ? 4 : 40), () => this.set(s, 'lock', way ? hx : lx, way ? hz : Math.max(hz - 0.4, -14.2), { x: drummer.x, z: drummer.z }, beats(8), beats(22), { pace: slow, watch: drummer.id }));
    }
    const others = s.mates.filter((o) => o.near && (o.role === 'guitar' || o.role === 'bass')), other = others[Math.floor(this.random() * others.length)];
    if (other && !mine) {
      const by = Math.sign(s.x - other.gx) || 1, px = other.gx + by * 1.25, pz = clamp(other.gz + 0.1, -14, EDGE);
      add('pair', T.mates * (0.25 + 0.9 * T.legs) * (0.5 + 0.6 * this.heat) * (s.leader?.id === other.id ? 1.5 : 1) * bored('pair', 45), () => { this.set(s, 'pair', px, pz, { x: other.gx, z: other.gz + 1.2 }, beats(10), beats(26), { watch: other.id }); other.brain?.visited(s, this.me.id, px, pz); });
    }
    if (!mine) add('edge', T.warmth * (loud ? 0.95 : 0.45) * (0.3 + 0.85 * T.legs) * bored('edge', 20), () => { const x = this.room(s, hx * (0.7 + 0.5 * this.random()), EDGE - 0.2); this.set(s, 'edge', x, EDGE - 0.2, { x: x * 1.2, z: 6 }, beats(8 * stay), beats(24)); });
    add('wander', T.legs * T.legs * 0.9 * (0.4 + 0.6 * bored('wander', 9)), () => { const x = this.room(s, clamp(s.x + (this.random() - 0.5) * 2 * T.wide, -T.wide, T.wide), -13.2 + 1.2 * this.random()); this.set(s, 'wander', x, -13.2 + 1.2 * this.random(), null, beats(4 * stay), 12); });
    add('sprint', T.sprint * 1.3 * this.heat * clamp(this.breath * 1.5 - 0.2) * bored('sprint', 6), () => this.set(s, 'sprint', this.room(s, -(Math.sign(s.x) || 1) * T.wide * (0.5 + 0.5 * this.random()), -12.6), -12.6, null, beats(2), 7, { pace: 2.8 }));
    if (T.sprint > 0.5) add('duck', 0.9 * this.heat * (loud ? 1 : 0.4) * bored('duck', 14), () => this.set(s, 'duck', this.room(s, clamp(s.x - Math.sign(s.x || 1) * 3.5, -T.wide, T.wide), -12.4), -12.4, null, beats(4), beats(12), { pace: 0.9 }));
  }

  /** someone has come over: they turn to them and take a step their way, if they aren't in the middle of their own moment */
  visited(s: Senses, by: string, x: number, z: number) {
    if (this.plan.idea === 'front' || this.plan.idea === 'backing' || this.plan.watch === by) return;
    const [hx, hz] = [this.plan.x, this.plan.z], d = Math.hypot(x - hx, z - hz) || 1, k = Math.min(0.35, d - 0.8) / d;
    this.set({ ...s, x: hx, z: hz }, 'meet', hx + (x - hx) * Math.max(0, k), hz + (z - hz) * Math.max(0, k), { x, z: z + 1.4 }, 4, 9, { watch: by });
  }
}

/** What a DJ has on their mind: the next record. Between that and the crowd they go back and forth, each in their own measure. */
export interface DeckSenses { t: number; beat: number; bpm: number; playing: boolean; state: string; energy: number; build: number; sinceDrop: number }
export interface DeckPlan { mode: string; moves: [string, string] }
export class DeckBrain {
  heat = 0.3;
  plan: DeckPlan = { mode: 'idle', moves: ['jog', 'fader'] };
  private seed: number;
  private since = -99;
  private lasts = 0;
  private was = '';
  private readonly had = new Map<string, number>();
  /** how long they stay with a thing; how long before the end of a phrase they start on the next record */
  private readonly poise: number;
  private readonly ahead: number;

  constructor(id: string, private readonly hype: number, private readonly scratch: number, private readonly drop: readonly string[] | undefined, private readonly pads: boolean) {
    this.seed = Math.floor(hash(`${id}decks`) * 2147483646) + 1;
    this.poise = 0.6 + 0.8 * hash(`${id}poise`);
    this.ahead = 6 + 10 * hash(`${id}ahead`);
  }
  private random() { return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647; }
  private pick<T extends { k: string; w: number }>(all: T[]) {
    let best = all[0], top = -1;
    for (const o of all) { const w = (o.w * (0.75 + 0.5 * this.random())) / (1 + (this.had.get(o.k) ?? 0) / 7); if (w > top) { top = w; best = o; } }
    return best;
  }

  think(dt: number, s: DeckSenses): DeckPlan {
    const key = `${s.playing}|${s.state}|${s.state === 'build' ? Math.floor(s.build * 2.9) : ''}`, age = s.t - this.since;
    this.heat += ((s.playing ? 0.35 * s.energy + (s.state === 'drop' ? 0.5 : s.state === 'build' ? 0.2 + 0.3 * s.build : 0.1) : 0) - this.heat) * (1 - Math.exp(-dt * 0.8));
    for (const [k, v] of this.had) this.had.set(k, v * Math.exp(-dt / 45));
    const now = `${this.plan.mode}${this.plan.mode === 'decks' ? this.plan.moves.join() : ''}`;
    this.had.set(now, (this.had.get(now) ?? 0) + dt);
    if (key === this.was && age < this.lasts) return this.plan;
    this.was = key;
    this.since = s.t;
    const spb = 60 / (s.bpm || 126);
    this.lasts = spb * (4 + 8 * this.random()) * this.poise;
    if (!s.playing || s.state === 'silent') return (this.plan = { mode: 'idle', moves: this.plan.moves });
    const decks = (a: string, b: string, w: number) => ({ k: `decks${a},${b}`, w, plan: { mode: 'decks', moves: (this.random() < 0.5 ? [a, b] : [b, a]) as [string, string] } });
    const act = (mode: string, w: number) => ({ k: mode, w, plan: { mode, moves: this.plan.moves } });
    if (s.state === 'build') {
      // the filter goes up with it; the last of it is for the crowd
      return (this.plan = this.pick(s.build > 0.7 ? [act('clap', 0.6 + 0.4 * this.hype), decks('filter', 'up', 0.9)] : [decks('filter', 'eqLow', 1), decks('filter', 'up', 0.3 + s.build), ...(this.pads ? [decks('pads', 'filter', 0.8)] : [])]).plan);
    }
    // the last bars of a phrase are for the next record
    const left = 32 - (s.beat % 32), mixing = left < this.ahead;
    const all = [
      decks('jog', 'eqLow', mixing ? 1.6 : 0.7), decks('jog', 'fader', mixing ? 1.5 : 0.5), decks('eqLow', 'filter', mixing ? 1 : 0.6), decks('xfader', 'jog', mixing ? 1.2 : 0.4), decks('jog', 'up', 0.5 + 0.7 * this.heat), decks('up', 'fader', 0.3 + 0.9 * this.heat),
      decks('scratch', 'fader', 1.6 * this.scratch), decks('scratch', 'eqLow', 1.2 * this.scratch), ...(this.pads ? [decks('pads', 'pads', 1.8)] : []),
    ];
    if (s.state === 'drop' && !mixing) for (const m of new Set(this.drop ?? ['cheer'])) all.push(m === 'decks' ? decks(this.pads ? 'pads' : 'jog', this.pads ? 'pads' : 'filter', 1.2) : act(m, (s.sinceDrop < 8 ? 2.4 : 0.5 + 1.6 * this.hype * this.heat)));
    if (s.state === 'breakdown') all.push(act('point', 0.5 + 0.6 * this.hype), act('wave', 0.5 + 0.7 * this.hype));
    return (this.plan = this.pick(all).plan);
  }
}
