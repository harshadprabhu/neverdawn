/**
 * Live rock bands. Each line-up and stage habit follows how the band really plays live, on the
 * tour or show named in `basis` (sources in docs/bands/README.md): who sings, who plays what,
 * and the stage pieces reviewers describe. Every person on stage is an ORIGINAL character
 * (recipes in docs/bands/*.json): general build, age and skin tone only, never the real
 * musician's face, hair, signature outfit or tattoos.
 */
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
  | 'dj';

export interface BandMember {
  role: BandRole;
  /** the recipe and model name: docs/bands/<id>.json, models/bands/<id>.json */
  id: string;
  /** where they stand on the stage floor: x across (audience right is +x), z (the back is more negative) */
  at: [number, number];
  /** a singer who also plays guitar */
  guitar?: boolean;
  /** plays the guitar the other way round */
  lefty?: boolean;
  /** guitar or bass finish */
  finish?: string;
  /**
   * how they move: still (stays put), roam (wanders the front), runner (runs and dances right across
   * the stage while playing), low (wide, low stance), jumpy (jumps on the loud parts)
   */
  style?: 'still' | 'roam' | 'runner' | 'low' | 'jumpy';
  /** has a backing-vocal mic stand and steps up to it on the choruses */
  backing?: boolean;
}

export interface BandSpec {
  members: BandMember[];
  /** what the show is based on */
  basis: string;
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
  /** the singer leads the crowd in call and response on the quiet parts */
  callAndResponse?: boolean;
  /** long instrumental jams: on the quiet parts the players turn in to face the drummer */
  jams?: boolean;
  /** headbanging on the heavy parts (0 = none, 1 = full) */
  headbang?: number;
}

export const BANDS: Record<string, BandSpec> = {
  'Linkin Park': {
    basis: 'Milton Keynes Bowl, 29 June 2008',
    callAndResponse: true,
    headbang: 0.6,
    members: [
      { role: 'vocals', id: 'lp-vox', at: [0.6, -12.2], style: 'runner' },
      { role: 'mc', id: 'lp-mc', at: [-6.4, -16.4] },
      { role: 'guitar', id: 'lp-gtr', at: [-3.6, -14.2], finish: '#0c0c0f' },
      { role: 'bass', id: 'lp-bass', at: [3.8, -14.2], finish: '#7a0d12' },
      { role: 'drums', id: 'lp-drums', at: [0, -20.1] },
      { role: 'dj', id: 'lp-dj', at: [6.6, -17.6] },
    ],
  },
  'Imagine Dragons': {
    basis: 'Loom World Tour line-up (2024–25)',
    bigDrum: [3.6, -13.4],
    headbang: 0.3,
    members: [
      { role: 'vocals', id: 'id-vox', at: [0, -12.2], style: 'roam' },
      { role: 'guitar', id: 'id-gtr', at: [-4.2, -14.4], finish: '#d8cfc0' },
      { role: 'bass', id: 'id-bass', at: [5.8, -15.4], finish: '#1a2a4a' },
      { role: 'drums', id: 'id-drums', at: [0, -20.1] },
    ],
  },
  Queen: {
    basis: 'Live Aid, Wembley Stadium, 13 July 1985',
    piano: { at: [-6.6, -14.6], facing: Math.PI / 2 },
    stickMic: true,
    callAndResponse: true,
    headbang: 0,
    members: [
      { role: 'vocals', id: 'qn-vox', at: [0, -12.2], style: 'roam' },
      { role: 'guitar', id: 'qn-gtr', at: [4.2, -13.8], finish: '#5a1a12' },
      { role: 'bass', id: 'qn-bass', at: [-3.4, -15.6], finish: '#e8e0d0' },
      { role: 'drums', id: 'qn-drums', at: [0, -20.1] },
    ],
  },
  Coldplay: {
    basis: 'Music of the Spheres World Tour (2022–25)',
    piano: { at: [6.6, -15.2], facing: -Math.PI / 2 },
    wristbands: true,
    confetti: true,
    headbang: 0,
    members: [
      { role: 'vocals', id: 'cp-vox', at: [0, -12.2], style: 'runner' },
      { role: 'guitar', id: 'cp-gtr', at: [-4.2, -14.2], finish: '#e8e2d4' },
      { role: 'bass', id: 'cp-bass', at: [3.6, -15.8], finish: '#20242c' },
      { role: 'drums', id: 'cp-drums', at: [0, -20.1] },
    ],
  },
  'Black Sabbath': {
    basis: 'Back to the Beginning, Villa Park, 5 July 2025',
    throne: true,
    headbang: 0.5,
    members: [
      { role: 'vocals', id: 'bs-vox', at: [0, -13.0] },
      { role: 'guitar', id: 'bs-gtr', at: [-4.2, -14.0], lefty: true, finish: '#1a1a1d', style: 'still' },
      { role: 'bass', id: 'bs-bass', at: [4.2, -14.0], finish: '#2a2a2e', style: 'still' },
      { role: 'drums', id: 'bs-drums', at: [0, -20.1] },
    ],
  },
  'AC/DC': {
    basis: 'Power Up Tour line-up (2024–25)',
    headbang: 0.8,
    members: [
      { role: 'vocals', id: 'ac-vox', at: [0.8, -12.2], style: 'roam' },
      { role: 'guitar', id: 'ac-lead', at: [-2.6, -13.0], finish: '#6a1010', style: 'runner' },
      { role: 'guitar', id: 'ac-rhy', at: [-5.6, -17.3], finish: '#1a1410', style: 'still', backing: true },
      { role: 'bass', id: 'ac-bass', at: [5.6, -17.3], finish: '#141416', style: 'still', backing: true },
      { role: 'drums', id: 'ac-drums', at: [0, -20.1] },
    ],
  },
  Metallica: {
    basis: 'M72 World Tour line-up (2023–26)',
    mics: [[-5.5, -11.5], [0, -11.5], [5.5, -11.5]],
    headbang: 1,
    members: [
      { role: 'vocals', id: 'mt-vox', at: [0, -12.0], guitar: true, finish: '#0b0b0d', style: 'roam' },
      { role: 'guitar', id: 'mt-lead', at: [-4.4, -13.8], finish: '#141418', style: 'roam' },
      { role: 'bass', id: 'mt-bass', at: [4.4, -13.8], finish: '#101012', style: 'low' },
      { role: 'drums', id: 'mt-drums', at: [0, -20.1] },
    ],
  },
  "Guns N' Roses": {
    basis: '2025 world tour line-up',
    headbang: 0.3,
    members: [
      { role: 'vocals', id: 'gr-vox', at: [0, -12.2], style: 'runner' },
      { role: 'guitar', id: 'gr-lead', at: [-3.8, -13.6], finish: '#3a1a0e', style: 'roam' },
      { role: 'bass', id: 'gr-bass', at: [4.0, -14.0], finish: '#e8e4dc', backing: true },
      { role: 'guitar', id: 'gr-rhy', at: [-6.8, -15.6], finish: '#101012', style: 'still' },
      { role: 'keys', id: 'gr-keys', at: [7.6, -17.4] },
      { role: 'keys', id: 'gr-synth', at: [-7.8, -17.8] },
      { role: 'drums', id: 'gr-drums', at: [0, -20.1] },
    ],
  },
  'Foo Fighters': {
    basis: '2025 line-up, with their new drummer',
    headbang: 0.5,
    members: [
      { role: 'vocals', id: 'ff-vox', at: [0, -12.0], guitar: true, finish: '#2a4a8a', style: 'roam' },
      { role: 'guitar', id: 'ff-gtr', at: [-4.2, -14.0], finish: '#1a1a1e', backing: true },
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
    members: [
      { role: 'vocals', id: 'rh-vox', at: [0, -12.2], style: 'roam' },
      { role: 'bass', id: 'rh-bass', at: [3.8, -13.8], finish: '#2a6a3a', style: 'jumpy' },
      { role: 'guitar', id: 'rh-gtr', at: [-3.8, -13.8], finish: '#d8cfc0', style: 'still' },
      { role: 'drums', id: 'rh-drums', at: [0, -20.1] },
    ],
  },
  // plays the ad-free tracks, which have no vocals: the lead guitar fronts it
  'House Band': {
    basis: 'our own line-up',
    headbang: 0.6,
    members: [
      { role: 'guitar', id: 'id-gtr', at: [-1.6, -12.8], finish: '#d8cfc0', style: 'roam' },
      { role: 'guitar', id: 'ff-gtr2', at: [-6.0, -15.2], finish: '#1a1a1e' },
      { role: 'bass', id: 'id-bass', at: [4.4, -14.0], finish: '#1a2a4a', style: 'low' },
      { role: 'keys', id: 'gr-keys', at: [7.6, -17.4] },
      { role: 'drums', id: 'rh-drums', at: [0, -20.1] },
    ],
  },
};

export const bandModel = (id: string) => `models/bands/${id}.json`;
