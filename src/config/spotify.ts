/**
 * The acts: internationally known DJs, rock bands and rappers, whose music plays from official YouTube uploads, or
 * from their own SoundCloud pages (config/soundcloud.ts).
 *
 * Their names appear only as a music choice. The on-stage performer stays an original
 * character; nothing here implies these artists are performing or endorse the festival.
 */
import type { Mood } from '../engine/Face';
import { BANDS, type BandSpec } from './bands';
import SETLIST from './setlist.json';
import SC_SET from './soundcloud-set.json';
import { SOUNDCLOUD } from './soundcloud';

export type Accessory = 'none' | 'visor' | 'cap' | 'halo' | 'shades' | 'band';

/**
 * How the ORIGINAL performer looks and moves while this artist's music plays. Each look is styled
 * on the music's genre (outfit colours, body, a generic accessory, stage colours, energy). None of
 * them copies the real artist's face, outfit, mask, helmet or any trademark stage look.
 */
/** what a DJ does with a drop: up on the booth with the arms out, a heart with both hands, a shout into the mic, arms wide, a fist on every beat, arms up dancing, or eyes on the decks */
export type DropMove = 'booth' | 'heart' | 'mic' | 'wide' | 'pump' | 'dance' | 'decks';

/** how a DJ behaves up there (sources: docs/bands/README.md) */
export interface DeckWay {
  /** recordings of real movement (scripts/people/motions.py) for riding the beat and for the loud parts; without one, the usual dance */
  groove?: string;
  loud?: string;
  drop: DropMove[];
  /** plays the pads with the fingers */
  pads?: boolean;
  /** jumping on the drops (m), head going with the beat (radians) */
  hop?: number;
  nod?: number;
  /** 0..1: a grin */
  smile?: number;
  mood?: Mood;
}

export interface ActLook {
  /** 'dj' = the detailed DJ model (clothes recoloured); a number = one of the crowd bodies; a path = the act's own model */
  body: 'dj' | number | string;
  tee?: string;
  jeans?: string;
  phones?: string;
  accessory: Accessory;
  accent: string;
  palette: [string, string, string];
  /** 0..1 how often they leave the decks to hype the crowd; how much they scratch */
  hype: number;
  scratch: number;
  way?: DeckWay;
}

export interface SpotifyArtist {
  name: string;
  genre: string;
  /** Spotify artist id (DJs only) */
  id?: string;
  look: ActLook;
  /** usual tempo for this act's style; the light show uses it for songs whose tempo isn't known */
  bpm: number;
  /** what they play, best known first: [SoundCloud link or YouTube video id, title, seconds if known] */
  songs: [string, string, number?][];
  /** shown as a tribute on the lineup card */
  tribute?: boolean;
  /** who the tribute remembers, as shown on the card */
  tributeTo?: string;
  /** words for the stage screens in place of the act's name */
  message?: string;
  /** a live act (rock band or rapper): its line-up and stage, in place of the DJ booth */
  band?: BandSpec;
}

/**
 * What each act plays, up to 25 songs: soundcloud-set.json has the songs on their own SoundCloud page
 * (their best-known first, then their other releases there), setlist.json the YouTube uploads.
 */
const ACTS: Omit<SpotifyArtist, 'songs'>[] = [
  { name: 'Martin Garrix', genre: 'Big room / progressive house', id: '60d24wfXkVzDSfLS6hyCjZ',
    look: { body: 'models/bands/dj-garrix.json', accessory: 'none', accent: '#38e8ff', palette: ['#1f6bff', '#38e8ff', '#ffffff'], hype: 0.7, scratch: 0.3,
      way: { drop: ['pump', 'wide', 'pump'], hop: 0.16, nod: 0.12, smile: 0.5 } }, bpm: 128 },
  { name: 'David Guetta', genre: 'EDM / dance pop', id: '1Cs0zKBU1kc0i8ypK3B9ai',
    look: { body: 'models/bands/dj-guetta.json', accessory: 'none', accent: '#ffb02e', palette: ['#ff7a00', '#ffcf33', '#ff2fb3'], hype: 0.9, scratch: 0.2,
      way: { groove: 's-gangly', drop: ['heart', 'pump', 'heart', 'wide'], hop: 0.06, nod: 0.07, smile: 0.7 } }, bpm: 126 },
  { name: 'Tiësto', genre: 'House / trance', id: '2o5jDhtHVPhrJdv3cEQ99Z',
    look: { body: 'models/bands/dj-tiesto.json', accessory: 'none', accent: '#ffffff', palette: ['#c42bff', '#ff2fb3', '#38e8ff'], hype: 0.6, scratch: 0.3,
      way: { groove: 's-strong', drop: ['pump', 'dance'], nod: 0.08, smile: 0.35 } }, bpm: 128 },
  { name: 'Armin van Buuren', genre: 'Trance', id: '0SfsnGyD8FpIN4U4WCkBZ5',
    look: { body: 'models/bands/dj-armin.json', accessory: 'none', accent: '#7fd4ff', palette: ['#1a3cff', '#18d4c8', '#d8f4ff'], hype: 0.5, scratch: 0.1,
      way: { groove: 'g-dance1', drop: ['wide', 'wide', 'pump'], hop: 0.05, nod: 0.06, smile: 0.8 } }, bpm: 138 },
  { name: 'Charlotte de Witte', genre: 'Techno', id: '1lJhME1ZpzsEa5M0wW6Mso',
    look: { body: 'models/bands/dj-witte.json', accessory: 'none', accent: '#ff1a2e', palette: ['#ff1a2e', '#3a0008', '#ffffff'], hype: 0.25, scratch: 0.2,
      way: { groove: 's-hips', drop: ['decks', 'decks', 'dance'], nod: 0.16, mood: { brow: -0.25 } } }, bpm: 135 },
  // tribute to Tim Bergling (1989-2018); the performer has his style, not his face
  { name: 'Avicii', genre: 'Progressive house', id: '1vCWHaC5f2uS3yhpwWbIA6', tribute: true, tributeTo: 'Tim Bergling, 1989–2018',
    look: { body: 'models/bands/dj-avicii.json', accessory: 'none', accent: '#f5c26b', palette: ['#f5a623', '#3fd0c9', '#fff1d6'], hype: 0.7, scratch: 0.2,
      way: { groove: 's-gangly', drop: ['pump', 'dance'], hop: 0.08, nod: 0.1, smile: 0.3 } }, bpm: 128 },
  { name: 'Calvin Harris', genre: 'Dance pop / house', id: '7CajNmpbOovFoOoasH2HaY',
    look: { body: 'models/bands/dj-harris.json', accessory: 'none', accent: '#ff7b54', palette: ['#ff6b4a', '#ffb36b', '#39b7ff'], hype: 0.6, scratch: 0.2,
      way: { groove: 's-strong', drop: ['mic', 'mic', 'pump'], nod: 0.07, smile: 0.2 } }, bpm: 126 },
  { name: 'Peggy Gou', genre: 'House', id: '2mLA48B366zkELXYx7hcDN',
    look: { body: 'models/bands/dj-gou.json', accessory: 'none', accent: '#ff7ad9', palette: ['#ff5fc8', '#ffb38a', '#b48cff'], hype: 0.5, scratch: 0.3,
      way: { groove: 'g-salsa', drop: ['dance', 'dance', 'decks'], nod: 0.04, mood: { lids: 0.15, grimace: 0.1 } } }, bpm: 122 },
  { name: 'Fred again..', genre: 'UK electronic', id: '4oLeXFyACqeem2VImYeBFe',
    look: { body: 'models/bands/dj-fred.json', accessory: 'none', accent: '#ffcc66', palette: ['#ffaa33', '#f2f2f2', '#6b7cff'], hype: 0.6, scratch: 0.4,
      way: { groove: 's-gangly', drop: ['decks', 'pump', 'decks'], pads: true, hop: 0.05, nod: 0.18, smile: 0.9 } }, bpm: 130 },
  { name: 'Skrillex', genre: 'Dubstep / bass', id: '5he5w2lnU9x7JFhnwcekXX',
    look: { body: 'models/bands/dj-skrillex.json', accessory: 'none', accent: '#9dff00', palette: ['#9dff00', '#ff00b8', '#00e5ff'], hype: 1, scratch: 0.7,
      way: { groove: 'g-goofy', loud: 'g-boxer2', drop: ['booth', 'booth', 'pump'], hop: 0.18, nod: 0.24, smile: 0.4, mood: { grimace: 0.8 } } }, bpm: 140 },
  { name: 'Marshmello', genre: 'Future bass / EDM', id: '64KEffDW9EtZ1y2vBYgq8T',
    look: { body: 'models/bands/dj-mello.json', accessory: 'none', accent: '#ffb8ea', palette: ['#ff8ad8', '#7fe8ff', '#ffffff'], hype: 0.9, scratch: 0.2,
      way: { groove: 'g-twist', drop: ['wide', 'pump', 'heart'], hop: 0.14, nod: 0.05 } }, bpm: 128 },
  // ---- live rock bands: real line-ups and stage habits, original performers (see src/config/bands.ts)
  // Linkin Park: only songs sung by Chester Bennington
  { name: 'Linkin Park', genre: 'Nu metal / alternative rock', band: BANDS['Linkin Park'], tribute: true, tributeTo: 'Chester Bennington, 1976–2017', message: 'Love you Chester',
    look: { body: 'dj', accessory: 'none', accent: '#ff3b30', palette: ['#ff3b30', '#f2f2f2', '#3a7bff'], hype: 0.8, scratch: 0 }, bpm: 105 },
  { name: 'Imagine Dragons', genre: 'Pop rock', band: BANDS['Imagine Dragons'],
    look: { body: 'dj', accessory: 'none', accent: '#ff8a00', palette: ['#ff8a00', '#1fd1ff', '#ffffff'], hype: 0.8, scratch: 0 }, bpm: 120 },
  { name: 'Queen', genre: 'Rock', band: BANDS['Queen'], tribute: true, tributeTo: 'Freddie Mercury, 1946–1991',
    look: { body: 'dj', accessory: 'none', accent: '#ffd23f', palette: ['#ffd23f', '#ff2f4f', '#ffffff'], hype: 0.8, scratch: 0 }, bpm: 110 },
  { name: 'Coldplay', genre: 'Pop rock', band: BANDS['Coldplay'],
    look: { body: 'dj', accessory: 'none', accent: '#ff4fd8', palette: ['#ff4fd8', '#4dd2ff', '#ffd23f'], hype: 0.8, scratch: 0 }, bpm: 125 },
  { name: 'Black Sabbath', genre: 'Heavy metal', band: BANDS['Black Sabbath'], tribute: true, tributeTo: 'Ozzy Osbourne, 1948–2025',
    look: { body: 'dj', accessory: 'none', accent: '#ff5a1f', palette: ['#8a0a14', '#ff5a1f', '#5a2a8a'], hype: 0.8, scratch: 0 }, bpm: 100 },
  { name: 'AC/DC', genre: 'Hard rock', band: BANDS['AC/DC'],
    look: { body: 'dj', accessory: 'none', accent: '#ffcc33', palette: ['#ff2a1a', '#ffcc33', '#ffffff'], hype: 0.8, scratch: 0 }, bpm: 125 },
  { name: 'Metallica', genre: 'Heavy metal', band: BANDS['Metallica'],
    look: { body: 'dj', accessory: 'none', accent: '#3aa8ff', palette: ['#3aa8ff', '#ffffff', '#ff3030'], hype: 0.8, scratch: 0 }, bpm: 125 },
  { name: "Guns N' Roses", genre: 'Hard rock', band: BANDS["Guns N' Roses"],
    look: { body: 'dj', accessory: 'none', accent: '#ff2a2a', palette: ['#ff2a2a', '#ffd23f', '#ff7a2f'], hype: 0.8, scratch: 0 }, bpm: 122 },
  { name: 'Foo Fighters', genre: 'Alternative rock', band: BANDS['Foo Fighters'],
    look: { body: 'dj', accessory: 'none', accent: '#ff3b30', palette: ['#ff3b30', '#ffffff', '#ffd23f'], hype: 0.8, scratch: 0 }, bpm: 130 },
  { name: 'Red Hot Chili Peppers', genre: 'Funk rock', band: BANDS['Red Hot Chili Peppers'],
    look: { body: 'dj', accessory: 'none', accent: '#ff6a1f', palette: ['#ff6a1f', '#ffd23f', '#3aff8a'], hype: 0.8, scratch: 0 }, bpm: 110 },
  // ---- rap acts: the same (see src/config/bands.ts)
  { name: 'Eminem', genre: 'Hip hop', band: BANDS['Eminem'],
    look: { body: 'dj', accessory: 'none', accent: '#ff2a2a', palette: ['#ff2a2a', '#ffffff', '#2f6bff'], hype: 0.8, scratch: 0 }, bpm: 95 },
  { name: 'JAY-Z', genre: 'Hip hop', band: BANDS['JAY-Z'],
    look: { body: 'dj', accessory: 'none', accent: '#ffffff', palette: ['#ffffff', '#e0b04a', '#3a66ff'], hype: 0.8, scratch: 0 }, bpm: 92 },
  { name: 'Kendrick Lamar', genre: 'West Coast hip hop', band: BANDS['Kendrick Lamar'],
    look: { body: 'dj', accessory: 'none', accent: '#ff2f3a', palette: ['#ff2f3a', '#ffffff', '#2f56ff'], hype: 0.8, scratch: 0 }, bpm: 95 },
  { name: 'Nas', genre: 'East Coast hip hop', band: BANDS['Nas'],
    look: { body: 'dj', accessory: 'none', accent: '#ffb547', palette: ['#ffb547', '#ff5a2a', '#ffffff'], hype: 0.8, scratch: 0 }, bpm: 90 },
  { name: '2Pac', genre: 'West Coast hip hop', band: BANDS['2Pac'], tribute: true, tributeTo: 'Tupac Shakur, 1971–1996',
    look: { body: 'dj', accessory: 'none', accent: '#ff3a2a', palette: ['#ff3a2a', '#ffc14a', '#ffffff'], hype: 0.8, scratch: 0 }, bpm: 92 },
  { name: 'The Notorious B.I.G.', genre: 'East Coast hip hop', band: BANDS['The Notorious B.I.G.'], tribute: true, tributeTo: 'Christopher Wallace, 1972–1997',
    look: { body: 'dj', accessory: 'none', accent: '#ffd23f', palette: ['#ffd23f', '#ff4a3a', '#8a4aff'], hype: 0.8, scratch: 0 }, bpm: 93 },
  { name: 'Lil Wayne', genre: 'Southern hip hop', band: BANDS['Lil Wayne'],
    look: { body: 'dj', accessory: 'none', accent: '#2fe08a', palette: ['#2fe08a', '#ffffff', '#ff3a3a'], hype: 0.8, scratch: 0 }, bpm: 80 },
  { name: 'Drake', genre: 'Hip hop / R&B', band: BANDS['Drake'],
    look: { body: 'dj', accessory: 'none', accent: '#6fb7ff', palette: ['#6fb7ff', '#ffffff', '#ff9a3a'], hype: 0.8, scratch: 0 }, bpm: 95 },
  { name: 'Snoop Dogg', genre: 'West Coast hip hop', band: BANDS['Snoop Dogg'],
    look: { body: 'dj', accessory: 'none', accent: '#4aa8ff', palette: ['#4aa8ff', '#8a5cff', '#ffd23f'], hype: 0.8, scratch: 0 }, bpm: 94 },
  { name: 'Nicki Minaj', genre: 'Hip hop / pop', band: BANDS['Nicki Minaj'],
    look: { body: 'dj', accessory: 'none', accent: '#ff4fae', palette: ['#ff4fae', '#ff9ad4', '#b04aff'], hype: 0.8, scratch: 0 }, bpm: 115 },
  { name: '50 Cent', genre: 'East Coast hip hop', band: BANDS['50 Cent'],
    look: { body: 'dj', accessory: 'none', accent: '#ff7a1a', palette: ['#ff7a1a', '#ff2a2a', '#ffffff'], hype: 0.8, scratch: 0 }, bpm: 92 },
];
/**
 * [upload, title, spare, twin]. The first is the act's official audio where there is one (a music video may open with a film
 * scene, and its words come at other times); the twin is a second upload of that same audio, the spare the music video.
 */
const YT_SET = SETLIST as unknown as Record<string, [id: string, title: string, spare?: string, twin?: string][]>;
/** what to play where an upload is refused: its twin, then its spare */
export const SPARE = new Map(Object.values(YT_SET).flat().flatMap(([id, , spare, twin]) => [...(twin ? [[id, twin] as const, [twin, spare!] as const] : spare ? [[id, spare] as const] : [])]));
const TWINS = new Map(Object.values(YT_SET).flat().flatMap(([id, , , twin]) => (twin ? [[twin, id] as const] : [])));
/** a song is a SoundCloud link or, if not, a YouTube video id */
export const onSoundCloud = (id: string) => id.startsWith('https://soundcloud.com/');
const songsOf = (act: string): SpotifyArtist['songs'] =>
  SOUNDCLOUD ? ((SC_SET as unknown as Record<string, [string, string, number][]>)[act] ?? []).map(([at, title, s]): SpotifyArtist['songs'][number] => [`https://soundcloud.com/${at}`, title, s]) : (YT_SET[act] ?? []).map(([id, title]) => [id, title]);
export const SPOTIFY_ARTISTS: SpotifyArtist[] = ACTS.map((a) => ({ ...a, songs: songsOf(a.name) }));
/** The scores (audio/score.ts) are filed under the YouTube video of the same song. */
export const scoreId = (act: string, [id, title]: SpotifyArtist['songs'][number]) => (onSoundCloud(id) ? YT_SET[act]?.find(([, t]) => t === title)?.[0] : (TWINS.get(id) ?? id));

/** The show categories picked at the start: only the chosen kind of act downloads. */
export type Category = 'dj' | 'rock' | 'rap';
export const CATEGORIES: { id: Category; label: string }[] = [
  { id: 'dj', label: 'DJs' },
  { id: 'rock', label: 'Bands' },
  { id: 'rap', label: 'Rap' },
];
export const categoryOf = (a: SpotifyArtist): Category => (a.band?.rap ? 'rap' : a.band ? 'rock' : 'dj');

/** the song's own page, for when the player is blocked */
export const watchUrl = (id: string) => onSoundCloud(id) ? id : `https://www.youtube.com/watch?v=${id}`;
