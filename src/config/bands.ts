/**
 * Live rock bands and rap acts. Each line-up and stage habit follows how they really play live, on the
 * tour or show named in `basis` (sources in docs/bands/README.md): who sings, who plays what,
 * and the stage pieces reviewers describe. Every person on stage has the
 * musician's hair, beard, build, age and kind of clothes (recipes in scripts/people/human/cast.py), but a face
 * of their own: never the real one, nor tattoos.
 */
import type { Mood } from '../engine/Face';
export type BandRole =
  /** lead singer: handheld mic, or a mic stand when they also play guitar */
  | 'vocals'
  /** second vocalist who raps and sings, and plays keyboards between verses */
  | 'mc'
  | 'guitar'
  | 'bass'
  | 'drums'
  | 'keys'
  /** turntables and samples on a riser */
  | 'dj'
  /** the rapper's hype man: a mic of his own, doubles the ends of lines, works the crowd */
  | 'hype'
  /** dances in step with the other dancers behind the front */
  | 'dancer';

export interface BandMember {
  role: BandRole;
  /** the recipe and model name: scripts/people/human/cast.py, models/bands/<id>.json */
  id: string;
  /** where they stand on the stage floor: x across (audience right is +x), z (the back is more negative) */
  at: [number, number];
  /** a singer who also plays guitar */
  guitar?: boolean;
  /** plays the guitar the other way round */
  lefty?: boolean;
  /** the sleeves of this body are painted as bare skin (hands.ts draws them in to an arm's size) */
  bareArms?: boolean;
  /** guitar or bass finish */
  finish?: string;
  /**
   * how they move: still (stays put), roam (wanders the front), runner (runs and dances right across
   * the stage while playing), low (wide, low stance), jumpy (jumps on the loud parts)
   */
  style?: 'still' | 'roam' | 'runner' | 'low' | 'jumpy';
  moves?: Moves;
  /** what their face usually does */
  mood?: Mood;
  /** has a backing-vocal mic stand and steps up to it on the choruses */
  backing?: boolean;
}

/** what a rapper's free hand does on the beat */
export type RapHand = 'chop' | 'bounce' | 'over' | 'sweep' | 'point' | 'raise' | 'low' | 'elbows' | 'snap';

/** how a rapper holds the stage, from reviews of their own shows (sources: docs/bands/README.md) */
export interface RapFlow {
  /**
   * pace (side to side, hardly ever still), stroll (a walk across, then a few bars to that part of the
   * crowd), plant (stays put), dash (sprints), measured (a few slow steps), formation (with the dancers)
   */
  walk: 'pace' | 'stroll' | 'plant' | 'dash' | 'measured' | 'formation';
  /** walking speed (m/s; over 2 they run), and how far out from the middle they go (m) */
  speed: number;
  wide: number;
  /** leaned over the mic (radians) */
  hunch?: number;
  /** knees giving on the beat (m), and how low they stay between beats */
  dip?: number;
  low?: number;
  /** how high they jump on the loud parts (m) */
  jump?: number;
  /** head nodding: 1 is the usual */
  nod?: number;
  /** stands and rides the beat instead of dancing */
  still?: boolean;
  /** the hand moves, how many beats before the next one, and how big they are */
  hands: RapHand[];
  change: number;
  size?: number;
  /** the hand lands on the eighths too */
  fast?: boolean;
  /** what they do when they're not rapping */
  breaks?: ('kneel' | 'heart' | 'brush' | 'footwork' | 'routine' | 'circles')[];
}

/** a performer's own recordings of real movement (scripts/people/motions.py); what isn't given stays the usual */
export interface Moves {
  walk?: string;
  run?: string;
  /** standing, riding the beat, and on the loudest parts */
  stand?: string;
  groove?: string;
  loud?: string;
  /** how they stand for a line sung at the top of their voice */
  howl?: string;
  /** going sideways, facing the crowd */
  crab?: string;
  /** played once, when a loud part begins and between lines */
  tricks?: string[];
}

/** what a singer's free arm does: both hands on the mic, thrown wide, a pulled-down fist, an open hand held out, up over the head, or nothing */
export type FreeArm = 'both' | 'wide' | 'fist' | 'offer' | 'raise' | 'none';

/** how a rock singer holds the stage (sources: docs/bands/README.md) */
export interface StageWay {
  /** on the move while singing, or feet planted for the line and across the stage between lines */
  sings: 'moving' | 'planted';
  speed: number;
  wide: number;
  /** how often (0..1) they dash from one end to the other, go sideways, run in circles, or do one of their tricks */
  dash?: number;
  crab?: number;
  circles?: number;
  tricks?: number;
  /** a foot up on the monitor, down on their knees */
  foot?: number;
  kneel?: number;
  /** hopping along on the loud parts (m) */
  hop?: number;
  /** bent over all the time (radians), over the mic on a loud line, arched back on a high one (1 is the usual) */
  hunch?: number;
  lean?: number;
  arch?: number;
  /** claps overhead to build the crowd up */
  clap?: boolean;
  soft: FreeArm[];
  loud: FreeArm[];
}

/**
 * How a singer gets the crowd to answer (sources: docs/bands/README.md):
 * sing: the mic held out over the front row; ayoh: head back and a fist up, then a hand sweeping over everyone;
 * wave: an arm swung side to side for all to follow; hands: lifting everybody's hands; sections: one part of the
 * crowd after the other; bounce: pumping the arm and jumping; run: to one end, then the other; nod: stands, nods
 * and opens a hand; still: hardly moves, just lowers the mic
 */
export type CallWay = 'sing' | 'ayoh' | 'wave' | 'hands' | 'sections' | 'bounce' | 'run' | 'nod' | 'still';

export interface BandSpec {
  members: BandMember[];
  /** what the show is based on */
  basis: string;
  /** a rap act: every line of the lead is rapped, with the hands talking along */
  rap?: boolean;
  flow?: RapFlow;
  stage?: StageWay;
  /** the singer sits at a piano for the quiet parts (piano position, and which way the player faces) */
  piano?: { at: [number, number]; facing: number };
  /** the singer performs seated on a throne */
  throne?: boolean;
  /** the singer pounds a big drum on the loudest parts (its position) */
  bigDrum?: [number, number];
  /** extra mic stands across the front that the singer moves between */
  mics?: [number, number][];
  /** a stripped-down mic stand (no base) that the singer carries */
  stickMic?: boolean;
  /** LED wristbands lighting up the whole crowd in time */
  wristbands?: boolean;
  /** confetti over the crowd on the big moments */
  confetti?: boolean;
  /** the singer leads the crowd in call and response on the quiet parts, in their own way */
  callAndResponse?: CallWay;
  /** long instrumental jams: on the quiet parts the players turn in to face the drummer */
  jams?: boolean;
  /** rows of round white lamps along the steps in front of the drums */
  lamps?: boolean;
  /** headbanging on the heavy parts (0 = none, 1 = full) */
  headbang?: number;
}

export const BANDS: Record<string, BandSpec> = {
  'Linkin Park': {
    basis: 'Milton Keynes Bowl, 29 June 2008',
    callAndResponse: 'sing',
    headbang: 0.6,
    stage: { sings: 'moving', speed: 1.5, wide: 7.5, dash: 0.3, tricks: 0.3, foot: 0.35, kneel: 0.3, lean: 1.5, arch: 0.6, soft: ['none', 'offer', 'none'], loud: ['both', 'both', 'wide'] },
    members: [
      { role: 'vocals', id: 'lp-vox', at: [0.6, -12.2], mood: { grimace: 1, brow: -0.25, closed: 0.8 }, moves: { walk: 'w-angry', run: 'r-circles', stand: 's-strong', howl: 's-cat', tricks: ['o-jump'] }, style: 'runner' },
      { role: 'mc', id: 'lp-mc', at: [-6.4, -16.4] },
      { role: 'guitar', id: 'lp-gtr', at: [-3.6, -14.2], finish: '#0c0c0f' },
      { role: 'bass', id: 'lp-bass', at: [3.8, -14.2], moves: { stand: 's-strong' }, finish: '#7a0d12' },
      { role: 'drums', id: 'lp-drums', at: [0, -20.1] },
      { role: 'dj', id: 'lp-dj', at: [6.6, -17.6] },
    ],
  },
  'Imagine Dragons': {
    basis: 'Loom World Tour line-up (2024–25)',
    bigDrum: [3.6, -13.4],
    headbang: 0.3,
    stage: { sings: 'moving', speed: 1.1, wide: 6, dash: 0.2, tricks: 0.25, foot: 0.2, kneel: 0.15, lean: 0.8, clap: true, soft: ['offer', 'wide', 'none'], loud: ['wide', 'raise', 'wide'] },
    members: [
      { role: 'vocals', id: 'id-vox', at: [0, -12.2], mood: { grimace: 0.65, closed: 0.9 }, moves: { walk: 'w-strong', run: 'r-run', stand: 's-strong', tricks: ['o-twistjump'] }, style: 'roam' },
      { role: 'guitar', id: 'id-gtr', at: [-4.2, -14.4], moves: { stand: 's-gangly' }, finish: '#d8cfc0' },
      { role: 'bass', id: 'id-bass', at: [5.8, -15.4], finish: '#1a2a4a' },
      { role: 'drums', id: 'id-drums', at: [0, -20.1] },
    ],
  },
  Queen: {
    basis: 'Queen Rock Montreal, Montreal Forum, 24–25 November 1981',
    lamps: true,
    piano: { at: [-6.6, -14.6], facing: Math.PI / 2 },
    stickMic: true,
    callAndResponse: 'ayoh',
    headbang: 0,
    stage: { sings: 'planted', speed: 1.35, wide: 7, dash: 0.5, tricks: 0.4, lean: 0.3, arch: 1.9, soft: ['none', 'offer', 'none'], loud: ['raise', 'fist', 'wide'] },
    members: [
      { role: 'vocals', id: 'qn-vox', at: [0, -12.2], mood: { grimace: 0.35, brow: 0.35, closed: 0.6 }, moves: { walk: 'w-lavish', run: 'r-run', stand: 's-still', groove: 's-hips', tricks: ['o-kick'] }, style: 'roam' },
      { role: 'guitar', id: 'qn-gtr', at: [4.2, -13.8], moves: { walk: 'w-jaunty', stand: 's-gangly' }, finish: '#5a1a12' },
      { role: 'bass', id: 'qn-bass', at: [-3.4, -15.6], finish: '#8a5528' },
      { role: 'drums', id: 'qn-drums', at: [0, -20.1] },
    ],
  },
  Coldplay: {
    basis: 'Music of the Spheres World Tour (2022–25)',
    piano: { at: [6.6, -15.2], facing: -Math.PI / 2 },
    wristbands: true,
    confetti: true,
    headbang: 0,
    stage: { sings: 'moving', speed: 1.35, wide: 8, dash: 0.45, circles: 0.25, tricks: 0.5, hop: 0.2, lean: 0.4, arch: 1.1, clap: true, soft: ['none', 'offer', 'none'], loud: ['wide', 'raise', 'none'] },
    members: [
      { role: 'vocals', id: 'cp-vox', at: [0, -12.2], mood: { grimace: 0.2, smile: 0.8, brow: 0.25, closed: 0.9 }, moves: { walk: 'w-bouncy', run: 'r-circles', stand: 's-gangly', groove: 'g-dance1', tricks: ['o-twistjump', 'o-hop'] }, style: 'runner' },
      { role: 'guitar', id: 'cp-gtr', at: [-4.2, -14.2], moves: { stand: 's-gangly' }, finish: '#e8e2d4' },
      { role: 'bass', id: 'cp-bass', at: [3.6, -15.8], moves: { stand: 's-strong' }, finish: '#20242c' },
      { role: 'drums', id: 'cp-drums', at: [0, -20.1] },
    ],
  },
  'Black Sabbath': {
    basis: 'Back to the Beginning, Villa Park, 5 July 2025',
    throne: true,
    headbang: 0.5,
    members: [
      { role: 'vocals', id: 'bs-vox', at: [0, -13.0], mood: { grimace: 0.4, brow: 0.3, smile: 0.3 } },
      { role: 'guitar', id: 'bs-gtr', at: [-4.2, -14.0], lefty: true, finish: '#1a1a1d', style: 'still' },
      { role: 'bass', id: 'bs-bass', at: [4.2, -14.0], finish: '#2a2a2e', style: 'still' },
      { role: 'drums', id: 'bs-drums', at: [0, -20.1] },
    ],
  },
  'AC/DC': {
    basis: 'Power Up Tour line-up (2024–25)',
    headbang: 0.8,
    stage: { sings: 'moving', speed: 1.05, wide: 5, hunch: 0.16, lean: 1.1, arch: 0.4, soft: ['none', 'fist', 'none'], loud: ['fist', 'fist', 'both'] },
    members: [
      { role: 'vocals', id: 'ac-vox', bareArms: true, at: [0.8, -12.2], mood: { grimace: 1, brow: -0.6, lids: 0.12 }, moves: { walk: 'w-bowlegs', stand: 's-strong' }, style: 'roam' },
      { role: 'guitar', id: 'ac-lead', at: [-2.6, -13.0], mood: { grimace: 1 }, finish: '#6a1010', style: 'runner' },
      { role: 'guitar', id: 'ac-rhy', at: [-5.6, -17.3], finish: '#1a1410', style: 'still', backing: true },
      { role: 'bass', id: 'ac-bass', at: [5.6, -17.3], finish: '#141416', style: 'still', backing: true },
      { role: 'drums', id: 'ac-drums', at: [0, -20.1] },
    ],
  },
  Metallica: {
    basis: 'M72 World Tour line-up (2023–26)',
    mics: [[-5.5, -11.5], [0, -11.5], [5.5, -11.5]],
    headbang: 1,
    stage: { sings: 'planted', speed: 1.1, wide: 5.5, lean: 1.8, arch: 0.4, soft: ['none'], loud: ['none'] },
    members: [
      { role: 'vocals', id: 'mt-vox', at: [0, -12.0], mood: { grimace: 0.9, brow: -0.7 }, moves: { walk: 'w-macho', stand: 's-strong' }, guitar: true, finish: '#0b0b0d', style: 'roam' },
      { role: 'guitar', id: 'mt-lead', bareArms: true, at: [-4.4, -13.8], moves: { walk: 'w-shoulders', stand: 's-gangly' }, finish: '#141418', style: 'roam' },
      { role: 'bass', id: 'mt-bass', bareArms: true, at: [4.4, -13.8], finish: '#101012', style: 'low' },
      { role: 'drums', id: 'mt-drums', at: [0, -20.1] },
    ],
  },
  "Guns N' Roses": {
    basis: '2025 world tour line-up',
    headbang: 0.3,
    stage: { sings: 'moving', speed: 0.85, wide: 8, dash: 0.35, crab: 0.35, tricks: 0.35, lean: 0.6, arch: 1.2, soft: ['none', 'offer'], loud: ['wide', 'none', 'both'] },
    members: [
      { role: 'vocals', id: 'gr-vox', at: [0, -12.2], mood: { grimace: 0.7, closed: 0.8 }, moves: { walk: 'w-hips', run: 'r-run', stand: 's-hips', groove: 'g-lambada', loud: 'g-lambada', crab: 'w-crab', tricks: ['o-frontkick'] }, style: 'runner' },
      { role: 'guitar', id: 'gr-lead', at: [-3.8, -13.6], moves: { walk: 'w-cool', stand: 's-strong', groove: 's-strong' }, finish: '#3a1a0e', style: 'roam' },
      { role: 'bass', id: 'gr-bass', at: [4.0, -14.0], moves: { stand: 's-strong' }, finish: '#e8e4dc', backing: true },
      { role: 'guitar', id: 'gr-rhy', at: [-6.8, -15.6], finish: '#101012', style: 'still' },
      { role: 'keys', id: 'gr-keys', at: [7.6, -17.4] },
      { role: 'keys', id: 'gr-synth', at: [-7.8, -17.8] },
      { role: 'drums', id: 'gr-drums', at: [0, -20.1] },
    ],
  },
  'Foo Fighters': {
    basis: '2025 line-up, with their new drummer',
    headbang: 0.5,
    stage: { sings: 'planted', speed: 2.6, wide: 7, dash: 0.8, lean: 1.4, arch: 0.7, soft: ['none'], loud: ['none'] },
    members: [
      { role: 'vocals', id: 'ff-vox', at: [0, -12.0], mood: { grimace: 0.95, smile: 0.4 }, moves: { walk: 'w-quick', run: 'r-run', stand: 's-gangly' }, guitar: true, finish: '#2a4a8a', style: 'roam' },
      { role: 'guitar', id: 'ff-gtr', at: [-4.2, -14.0], moves: { stand: 's-strong' }, finish: '#1a1a1e', backing: true },
      { role: 'guitar', id: 'ff-gtr2', at: [-7.0, -16.0], finish: '#e0dcd2', style: 'still' },
      { role: 'bass', id: 'ff-bass', at: [4.2, -14.2], finish: '#141416', style: 'still' },
      { role: 'keys', id: 'ff-keys', at: [7.4, -17.2] },
      { role: 'drums', id: 'ff-drums', at: [0, -20.1] },
    ],
  },
  'Red Hot Chili Peppers': {
    basis: 'Unlimited Love Tour line-up (2022–24)',
    jams: true,
    headbang: 0.4,
    stage: { sings: 'moving', speed: 1.4, wide: 5, circles: 0.3, tricks: 0.4, hop: 0.08, lean: 0.7, soft: ['none', 'none', 'offer'], loud: ['none', 'fist'] },
    members: [
      { role: 'vocals', id: 'rh-vox', at: [0, -12.2], mood: { grimace: 0.5, brow: 0.15 }, moves: { walk: 'w-toocool', run: 'r-circles', stand: 's-gangly', groove: 'g-boxer2', loud: 'g-boxer', tricks: ['o-frontkick', 'o-jump'] }, style: 'roam' },
      { role: 'bass', id: 'rh-bass', at: [3.8, -13.8], moves: { walk: 'w-wild', stand: 's-gangly', groove: 'g-goofy' }, finish: '#2a6a3a', style: 'jumpy' },
      { role: 'guitar', id: 'rh-gtr', at: [-3.8, -13.8], moves: { stand: 's-gangly' }, finish: '#d8cfc0', style: 'still' },
      { role: 'drums', id: 'rh-drums', at: [0, -20.1] },
    ],
  },

  // ---- rap acts. rp-* are session players several acts share: the shows' own musicians aren't named in the sources
  Eminem: {
    basis: 'Etihad Park, Abu Dhabi, 7 December 2024',
    rap: true,
    flow: { walk: 'pace', speed: 1.6, wide: 5, hunch: 0.2, dip: 0.05, low: 0.03, jump: 0.14, hands: ['chop', 'point', 'chop', 'over'], change: 4, size: 1.1, fast: true, breaks: ['kneel', 'heart'] },
    callAndResponse: 'bounce',
    headbang: 0.2,
    members: [
      { role: 'vocals', id: 'em-vox', at: [0, -12.2], mood: { grimace: 0.7, brow: -0.7 }, moves: { walk: 'w-stern' }, style: 'roam' },
      { role: 'hype', id: 'em-hype', at: [3.0, -12.7], mood: { smile: 0.4 }, moves: { walk: 'w-strong', stand: 's-strong' } },
      { role: 'dj', id: 'em-dj', at: [6.6, -17.6] },
      { role: 'guitar', id: 'rp-gtr', at: [-4.6, -15.4], finish: '#101013', style: 'still' },
      { role: 'keys', id: 'rp-keys', at: [-7.0, -17.4] },
      { role: 'bass', id: 'rp-bass', at: [4.0, -16.4], finish: '#17171a', style: 'still' },
      { role: 'drums', id: 'rp-drums1', at: [0, -20.1] },
    ],
  },
  'JAY-Z': {
    basis: 'Magna Carter World Tour (2013–14)',
    rap: true,
    flow: { walk: 'stroll', speed: 1.05, wide: 5.5, dip: 0.018, still: true, hands: ['sweep', 'low', 'sweep', 'point'], change: 8, size: 0.85, breaks: ['brush'] },
    callAndResponse: 'sections',
    headbang: 0.2,
    members: [
      { role: 'vocals', id: 'jz-vox', bareArms: true, at: [0, -12.2], mood: { grimace: 0.25, lids: 0.12 }, moves: { walk: 'w-toocool', stand: 's-still' }, style: 'roam' },
      { role: 'keys', id: 'jz-keys', bareArms: true, at: [-6.4, -16.6] },
      { role: 'dj', id: 'rp-dj', at: [6.6, -17.6] },
      { role: 'guitar', id: 'rp-gtr', at: [-3.6, -15.4], finish: '#101013', style: 'still' },
      { role: 'drums', id: 'rp-drums1', at: [0, -20.1] },
    ],
  },
  'Kendrick Lamar': {
    basis: 'Super Bowl LIX halftime show, 9 February 2025',
    rap: true,
    flow: { walk: 'measured', speed: 0.95, wide: 1.6, hunch: 0.3, dip: 0.075, low: 0.07, nod: 1.3, still: true, hands: ['snap', 'low', 'snap', 'chop'], change: 8, breaks: ['routine'] },
    headbang: 0.2,
    members: [
      { role: 'vocals', id: 'kl-vox', at: [0, -12.2], mood: { grimace: 0.4, brow: -0.35 }, moves: { walk: 'w-low' }, style: 'roam' },
      { role: 'dancer', id: 'kl-dan1', at: [-3.4, -14.6] },
      { role: 'dancer', id: 'kl-dan3', at: [3.4, -14.6] },
      { role: 'dancer', id: 'kl-dan2', at: [-1.2, -16.2] },
      { role: 'dancer', id: 'kl-dan4', at: [1.2, -16.2] },
      { role: 'dancer', id: 'kl-dan3', at: [-5.6, -16.2] },
      { role: 'dancer', id: 'kl-dan2', at: [5.6, -16.2] },
    ],
  },
  Nas: {
    basis: 'live shows with DJ Green Lantern and a band (2012)',
    rap: true,
    flow: { walk: 'stroll', speed: 1.3, wide: 6, dip: 0.022, still: true, hands: ['bounce', 'sweep', 'raise'], change: 8, size: 0.9 },
    callAndResponse: 'hands',
    headbang: 0.2,
    members: [
      { role: 'vocals', id: 'ns-vox', at: [0, -12.2], mood: { grimace: 0.25, lids: 0.08 }, moves: { walk: 'w-attitude' }, style: 'roam' },
      { role: 'dj', id: 'ns-dj', at: [6.6, -17.6] },
      { role: 'keys', id: 'rp-keys', at: [-6.4, -16.6] },
      { role: 'bass', id: 'rp-bass', at: [-3.4, -15.6], finish: '#17171a', style: 'still' },
      { role: 'drums', id: 'rp-drums1', at: [0, -20.1] },
    ],
  },
  '2Pac': {
    basis: 'House of Blues, West Hollywood, 4 July 1996',
    rap: true,
    flow: { walk: 'pace', speed: 1.95, wide: 4.5, hunch: 0.1, dip: 0.04, jump: 0.12, hands: ['over', 'point', 'chop', 'raise'], change: 4, size: 1.25 },
    headbang: 0.2,
    members: [
      { role: 'vocals', id: 'tp-vox', at: [0, -12.2], mood: { grimace: 0.6, smile: 0.35 }, moves: { walk: 'w-shoulders', run: 'r-run', stand: 's-strong' }, style: 'runner' },
      { role: 'hype', id: 'tp-out1', at: [-3.0, -13.6] },
      { role: 'hype', id: 'tp-out2', at: [3.0, -13.6] },
    ],
  },
  'The Notorious B.I.G.': {
    basis: 'live shows of 1995 with Puff Daddy, Lil’ Cease and DJ Big Kap',
    rap: true,
    flow: { walk: 'plant', speed: 0.8, wide: 0.5, dip: 0.014, nod: 1.7, still: true, hands: ['low', 'low', 'sweep'], change: 16, size: 0.7 },
    callAndResponse: 'still',
    headbang: 0.15,
    members: [
      { role: 'vocals', id: 'bg-vox', at: [0, -12.2], mood: { grimace: 0.2, lids: 0.25 }, moves: { walk: 'w-heavy', stand: 's-strong' } },
      { role: 'hype', id: 'bg-puff', at: [3.0, -13.2] },
      { role: 'hype', id: 'bg-cease', at: [-3.0, -13.6] },
      { role: 'dj', id: 'bg-dj', bareArms: true, at: [0, -17.6] },
    ],
  },
  'Lil Wayne': {
    basis: 'Madison Square Garden, 6 June 2025',
    rap: true,
    flow: { walk: 'dash', speed: 2.5, wide: 5.5, hunch: 0.16, dip: 0.07, low: 0.04, jump: 0.2, nod: 1.3, hands: ['over', 'chop', 'raise', 'elbows', 'point'], change: 2, size: 1.2, fast: true },
    headbang: 0.3,
    members: [
      { role: 'vocals', id: 'lw-vox', at: [0, -12.2], mood: { grimace: 0.7, smile: 0.3 }, moves: { walk: 'w-wild', run: 'r-circles', stand: 'g-boxer2' }, style: 'runner' },
      { role: 'dj', id: 'rp-dj', at: [5.4, -17.6] },
      { role: 'drums', id: 'rp-drums2', at: [0, -20.1] },
    ],
  },
  Drake: {
    // on his own on a bare stage: no band, no dancers
    basis: 'It’s All a Blur Tour (2023)',
    rap: true,
    flow: { walk: 'dash', speed: 2.8, wide: 7, dip: 0.04, jump: 0.16, hands: ['sweep', 'over', 'bounce'], change: 8, size: 1.1, breaks: ['circles'] },
    callAndResponse: 'run',
    headbang: 0.2,
    members: [{ role: 'vocals', id: 'dr-vox', at: [0, -12.2], mood: { grimace: 0.3, smile: 0.4, closed: 0.8 }, moves: { walk: 'w-bouncy', run: 'r-run' }, style: 'runner' }],
  },
  'Snoop Dogg': {
    basis: 'live band shows in Colorado, March 2012',
    rap: true,
    flow: { walk: 'stroll', speed: 0.85, wide: 3.5, dip: 0.03, nod: 0.7, still: true, hands: ['elbows', 'elbows', 'raise', 'sweep'], change: 8, size: 0.85, breaks: ['footwork'] },
    callAndResponse: 'wave',
    headbang: 0.15,
    members: [
      { role: 'vocals', id: 'sd-vox', at: [0, -12.2], mood: { grimace: 0.1, lids: 0.3, smile: 0.3 }, moves: { walk: 'w-gangly', stand: 's-gangly' }, style: 'roam' },
      { role: 'guitar', id: 'rp-gtr', at: [-3.8, -15.2], finish: '#e6dfcf', style: 'roam' },
      { role: 'bass', id: 'rp-bass', at: [3.8, -15.2], finish: '#7a4a22', style: 'still' },
      { role: 'keys', id: 'rp-keys', at: [-6.8, -17.2] },
      { role: 'dj', id: 'rp-dj', at: [6.6, -17.8] },
      { role: 'drums', id: 'rp-drums1', at: [0, -20.1] },
    ],
  },
  'Nicki Minaj': {
    basis: 'Pink Friday 2 World Tour (2024)',
    rap: true,
    flow: { walk: 'formation', speed: 1.3, wide: 1.2, dip: 0.03, hands: ['sweep', 'point', 'over'], change: 8, breaks: ['routine'] },
    headbang: 0.15,
    members: [
      { role: 'vocals', id: 'nm-vox', at: [0, -12.2], mood: { grimace: 0.35, brow: 0.3, smile: 0.2 }, moves: { walk: 'w-cat', stand: 's-hips', groove: 'g-salsa' }, style: 'roam' },
      { role: 'dancer', id: 'nm-dan1', at: [-3.2, -14.4] },
      { role: 'dancer', id: 'nm-dan2', at: [3.2, -14.4] },
      { role: 'dancer', id: 'nm-dan2', at: [-5.2, -16.0] },
      { role: 'dancer', id: 'nm-dan1', at: [5.2, -16.0] },
      { role: 'drums', id: 'rp-drums2', at: [0, -20.1] },
      { role: 'keys', id: 'rp-keys', at: [-7.4, -18.4] },
    ],
  },
  '50 Cent': {
    basis: 'The Final Lap Tour (2023)',
    rap: true,
    flow: { walk: 'stroll', speed: 1.15, wide: 4, dip: 0.03, nod: 1.8, jump: 0.1, still: true, hands: ['low', 'bounce', 'over'], change: 8, size: 1.05 },
    callAndResponse: 'nod',
    confetti: true,
    headbang: 0.2,
    members: [
      { role: 'vocals', id: 'fc-vox', bareArms: true, at: [0, -12.2], mood: { grimace: 0.25, smile: 0.75 }, moves: { walk: 'w-cool', stand: 's-strong' }, style: 'roam' },
      { role: 'hype', id: 'fc-hype1', at: [-3.0, -13.4] },
      { role: 'hype', id: 'fc-hype2', at: [3.0, -13.6] },
      { role: 'dj', id: 'rp-dj', at: [6.6, -17.6] },
      { role: 'guitar', id: 'rp-gtr', at: [-4.8, -16.0], finish: '#101013', style: 'still' },
      { role: 'keys', id: 'rp-keys', at: [-7.2, -17.8] },
      { role: 'drums', id: 'rp-drums2', at: [0, -20.1] },
    ],
  },
};

/** `light`: the copy for phones, half as heavy (moves, which has no body to speak of, comes in one kind) */
export const bandModel = (id: string, light = false) => `models/bands/${light && id !== 'moves' ? 'lite/' : ''}${id}.json`;
