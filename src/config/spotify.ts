/**
 * The acts: internationally known DJs and rock bands, whose music plays from their official YouTube
 * uploads, and three house acts that play with no adverts: Open Decks (Audius, picked by the visitor)
 * and two that play the site's own free-licence files.
 *
 * Their names appear only as a music choice. The on-stage performer stays an original
 * character; nothing here implies these artists are performing or endorse the festival.
 */
import { BANDS, type BandSpec } from './bands';
import SETLIST from './setlist.json';

export type Accessory = 'none' | 'visor' | 'cap' | 'halo' | 'shades' | 'band';

/**
 * How the ORIGINAL performer looks and moves while this artist's music plays. Each look is styled
 * on the music's genre (outfit colours, body, a generic accessory, stage colours, energy). None of
 * them copies the real artist's face, outfit, mask, helmet or any trademark stage look.
 */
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
}

export interface SpotifyArtist {
  name: string;
  genre: string;
  /** Spotify artist id (DJs only) */
  id?: string;
  look: ActLook;
  /** usual tempo for this act's style; the light show uses it for songs whose tempo isn't known */
  bpm: number;
  /** what they play, best known first: [YouTube video id, or the file name of an ad-free track; title] */
  songs: [string, string][];
  /** plays the site's own ad-free tracks (public/music) instead of YouTube */
  free?: boolean;
  /** plays from Audius: what's trending there, or what the visitor searched for (audio/audius.ts) */
  audius?: boolean;
  /** shown as a tribute on the lineup card */
  tribute?: boolean;
  /** who the tribute remembers, as shown on the card */
  tributeTo?: string;
  /** words for the stage screens in place of the act's name */
  message?: string;
  /** a live band (rock): its line-up and stage, in place of the DJ booth */
  band?: BandSpec;
}

/** What each act plays is in setlist.json: up to 25 of their best-known songs, from official YouTube uploads. */
const ACTS: Omit<SpotifyArtist, 'songs'>[] = [
  { name: 'Martin Garrix', genre: 'Big room / progressive house', id: '60d24wfXkVzDSfLS6hyCjZ',
    look: { body: 'models/acts/garrix.json', accessory: 'none', accent: '#38e8ff', palette: ['#1f6bff', '#38e8ff', '#ffffff'], hype: 0.7, scratch: 0.3 }, bpm: 128 },
  { name: 'David Guetta', genre: 'EDM / dance pop', id: '1Cs0zKBU1kc0i8ypK3B9ai',
    look: { body: 'models/acts/guetta.json', accessory: 'none', accent: '#ffb02e', palette: ['#ff7a00', '#ffcf33', '#ff2fb3'], hype: 0.9, scratch: 0.2 }, bpm: 126 },
  { name: 'Tiësto', genre: 'House / trance', id: '2o5jDhtHVPhrJdv3cEQ99Z',
    look: { body: 'models/acts/tiesto.json', accessory: 'none', accent: '#ffffff', palette: ['#c42bff', '#ff2fb3', '#38e8ff'], hype: 0.6, scratch: 0.3 }, bpm: 128 },
  { name: 'Armin van Buuren', genre: 'Trance', id: '0SfsnGyD8FpIN4U4WCkBZ5',
    look: { body: 'models/acts/armin.json', accessory: 'none', accent: '#7fd4ff', palette: ['#1a3cff', '#18d4c8', '#d8f4ff'], hype: 0.5, scratch: 0.1 }, bpm: 138 },
  { name: 'Charlotte de Witte', genre: 'Techno', id: '1lJhME1ZpzsEa5M0wW6Mso',
    look: { body: 'models/acts/witte.json', accessory: 'none', accent: '#ff1a2e', palette: ['#ff1a2e', '#3a0008', '#ffffff'], hype: 0.25, scratch: 0.2 }, bpm: 135 },
  // tribute to Tim Bergling (1989-2018); the performer is an original character, not a likeness
  { name: 'Avicii', genre: 'Progressive house', id: '1vCWHaC5f2uS3yhpwWbIA6', tribute: true, tributeTo: 'Tim Bergling, 1989–2018',
    look: { body: 'models/acts/avicii.json', accessory: 'none', accent: '#f5c26b', palette: ['#f5a623', '#3fd0c9', '#fff1d6'], hype: 0.7, scratch: 0.2 }, bpm: 128 },
  { name: 'Calvin Harris', genre: 'Dance pop / house', id: '7CajNmpbOovFoOoasH2HaY',
    look: { body: 'models/acts/harris.json', accessory: 'none', accent: '#ff7b54', palette: ['#ff6b4a', '#ffb36b', '#39b7ff'], hype: 0.6, scratch: 0.2 }, bpm: 126 },
  { name: 'Peggy Gou', genre: 'House', id: '2mLA48B366zkELXYx7hcDN',
    look: { body: 'models/acts/gou.json', accessory: 'none', accent: '#ff7ad9', palette: ['#ff5fc8', '#ffb38a', '#b48cff'], hype: 0.5, scratch: 0.3 }, bpm: 122 },
  { name: 'Fred again..', genre: 'UK electronic', id: '4oLeXFyACqeem2VImYeBFe',
    look: { body: 'models/acts/fred.json', accessory: 'none', accent: '#ffcc66', palette: ['#ffaa33', '#f2f2f2', '#6b7cff'], hype: 0.6, scratch: 0.4 }, bpm: 130 },
  { name: 'Skrillex', genre: 'Dubstep / bass', id: '5he5w2lnU9x7JFhnwcekXX',
    look: { body: 'models/acts/skrillex.json', accessory: 'none', accent: '#9dff00', palette: ['#9dff00', '#ff00b8', '#00e5ff'], hype: 1, scratch: 0.7 }, bpm: 140 },
  { name: 'Marshmello', genre: 'Future bass / EDM', id: '64KEffDW9EtZ1y2vBYgq8T',
    look: { body: 'models/acts/mello.json', accessory: 'none', accent: '#ffb8ea', palette: ['#ff8ad8', '#7fe8ff', '#ffffff'], hype: 0.9, scratch: 0.2 }, bpm: 128 },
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
  // ---- ad-free: whatever is trending or searched for on Audius, played by a made-up DJ
  { name: 'Open Decks', genre: 'Any song on Audius', free: true, audius: true,
    look: { body: 'models/acts/garrix.json', accessory: 'none', accent: '#4fd8c4', palette: ['#4fd8c4', '#ffb35c', '#ff5d8f'], hype: 0.8, scratch: 0.4 }, bpm: 128 },
  // the site's own files, instrumentals by Kevin MacLeod (CC BY 4.0, credited on the homepage)
  { name: 'House DJ', genre: 'Dance, no vocals', free: true,
    look: { body: 'models/acts/harris.json', accessory: 'none', accent: '#ffb35c', palette: ['#ffb35c', '#ff5d8f', '#4f7dff'], hype: 0.7, scratch: 0.3 }, bpm: 128 },
  { name: 'House Band', genre: 'Rock, no vocals', band: BANDS['House Band'], free: true,
    look: { body: 'dj', accessory: 'none', accent: '#ff5d8f', palette: ['#ff5d8f', '#ffb35c', '#4f7dff'], hype: 0.8, scratch: 0 }, bpm: 128 },
];
/**
 * YouTube's rules keep its video on screen, and it may play adverts, so the acts that need it are off:
 * the site is ad-free, with no video box. `true` brings the DJs and Bands tabs back.
 */
export const YOUTUBE: boolean = false;
export const ALL_ACTS: SpotifyArtist[] = ACTS.map((a) => ({ ...a, songs: (SETLIST as unknown as Record<string, [string, string][]>)[a.name] ?? [] }));
export const SPOTIFY_ARTISTS = ALL_ACTS.filter((a) => YOUTUBE || a.free);

/** The show categories picked at the start: only the chosen kind of act downloads. */
export type Category = 'dj' | 'rock' | 'free';
const KINDS: { id: Category; label: string }[] = [
  { id: 'free', label: 'Ad-free' },
  { id: 'dj', label: 'DJs' },
  { id: 'rock', label: 'Bands' },
];
export const CATEGORIES = KINDS.filter((k) => YOUTUBE || k.id === 'free');
export const categoryOf = (a: SpotifyArtist): Category => (a.free ? 'free' : a.band ? 'rock' : 'dj');

/** the song's own page, for when the player is blocked */
export const watchUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;
