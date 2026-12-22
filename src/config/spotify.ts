/**
 * The DJ picks (music plays from their official YouTube videos; Spotify links kept): eleven internationally known DJs/producers across genres.
 * Each entry opens that artist's official Spotify page (and the official embed player where
 * the page is hosted so that embeds are allowed). Artist IDs were taken from open.spotify.com.
 *
 * Their names appear only as a music choice. The on-stage performer stays an original
 * character; nothing here implies these artists are performing or endorse the festival.
 */
import { BANDS, type BandSpec } from './bands';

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
  /** official YouTube uploads (the artist's own channel, or the festival/venue that filmed the set) */
  videos: string[];
  /** the artist's own SoundCloud profile, or one of their full sets uploaded there */
  soundcloud: string;
  /** usual tempo for this DJ's style; the light show uses it when SoundCloud lists no tempo */
  bpm: number;
  /** what plays from SoundCloud, as shown on the lineup card */
  set: string;
  /** shown as a tribute on the lineup card */
  tribute?: boolean;
  /** who the tribute remembers, as shown on the card */
  tributeTo?: string;
  /** words for the stage screens in place of the act's name */
  message?: string;
  /** a live band (rock): its line-up and stage, in place of the DJ booth */
  band?: BandSpec;
  /** known drop times (seconds) for particular SoundCloud tracks, by track id */
  drops?: Record<string, number[]>;
}

export const SPOTIFY_ARTISTS: SpotifyArtist[] = [
  { name: 'Martin Garrix', genre: 'Big room / progressive house', id: '60d24wfXkVzDSfLS6hyCjZ',
    look: { body: 'models/acts/garrix.json', accessory: 'none', accent: '#38e8ff', palette: ['#1f6bff', '#38e8ff', '#ffffff'], hype: 0.7, scratch: 0.3 }, videos: ['sqxFW3RXGdo', '67auoS0oMzU', 'G00dmXhboaw', 'Sf9NZF5qBak', 'ZBB5gESCsZI'], soundcloud: 'https://soundcloud.com/martingarrix', bpm: 128, set: 'Latest tracks' },
  { name: 'David Guetta', genre: 'EDM / dance pop', id: '1Cs0zKBU1kc0i8ypK3B9ai',
    look: { body: 'models/acts/guetta.json', accessory: 'none', accent: '#ffb02e', palette: ['#ff7a00', '#ffcf33', '#ff2fb3'], hype: 0.9, scratch: 0.2 }, videos: ['P-Z5iJ2WW1o', 'SJSsfWgtFAk', 'R2ZeYn8x2fg', 'TPN7jk0YBDQ', 'EHDeGSTNCcI'], soundcloud: 'https://soundcloud.com/davidguetta', bpm: 126, set: 'Latest tracks' },
  { name: 'Tiësto', genre: 'House / trance', id: '2o5jDhtHVPhrJdv3cEQ99Z',
    look: { body: 'models/acts/tiesto.json', accessory: 'none', accent: '#ffffff', palette: ['#c42bff', '#ff2fb3', '#38e8ff'], hype: 0.6, scratch: 0.3 }, videos: ['NV8dSDnnTYA', 'w3Rfg7boBLM', 'dh8fKVhBiEk'], soundcloud: 'https://soundcloud.com/tiesto/ultra2018', bpm: 128, set: 'Ultra 2018 set' },
  { name: 'Armin van Buuren', genre: 'Trance', id: '0SfsnGyD8FpIN4U4WCkBZ5',
    look: { body: 'models/acts/armin.json', accessory: 'none', accent: '#7fd4ff', palette: ['#1a3cff', '#18d4c8', '#d8f4ff'], hype: 0.5, scratch: 0.1 }, videos: ['_MbTDC_2-Yo', 'mdn4vKFq3DE', 'pmf3I-ZBCVQ', '4h8-9X_JTJI', 'FkbkVbL6a6Y'], soundcloud: 'https://soundcloud.com/arminvanbuuren', bpm: 138, set: 'Latest tracks' },
  { name: 'Charlotte de Witte', genre: 'Techno', id: '1lJhME1ZpzsEa5M0wW6Mso',
    look: { body: 'models/acts/witte.json', accessory: 'none', accent: '#ff1a2e', palette: ['#ff1a2e', '#3a0008', '#ffffff'], hype: 0.25, scratch: 0.2 }, videos: ['LokGuI6R4Bg'], soundcloud: 'https://soundcloud.com/charlottedewittemusic/tomorrowland2025closing', bpm: 135, set: 'Tomorrowland 2025 closing set' },
  // tribute to Tim Bergling (1989-2018); the performer is an original character, not a likeness
  { name: 'Avicii', genre: 'Progressive house', id: '1vCWHaC5f2uS3yhpwWbIA6', tribute: true, tributeTo: 'Tim Bergling, 1989–2018',
    look: { body: 'models/acts/avicii.json', accessory: 'none', accent: '#f5c26b', palette: ['#f5a623', '#3fd0c9', '#fff1d6'], hype: 0.7, scratch: 0.2 }, videos: [], soundcloud: 'https://soundcloud.com/aviciiofficial', bpm: 128, set: 'Tribute' },
  { name: 'Calvin Harris', genre: 'Dance pop / house', id: '7CajNmpbOovFoOoasH2HaY',
    look: { body: 'models/acts/harris.json', accessory: 'none', accent: '#ff7b54', palette: ['#ff6b4a', '#ffb36b', '#39b7ff'], hype: 0.6, scratch: 0.2 }, videos: ['GEqcQnf05cw', 'Tz8ullZfVvo', '8NCvtqKmKHI', '0ylnK2stNKs'], soundcloud: 'https://soundcloud.com/calvinharris', bpm: 126, set: 'Latest tracks' },
  { name: 'Peggy Gou', genre: 'House', id: '2mLA48B366zkELXYx7hcDN',
    look: { body: 'models/acts/gou.json', accessory: 'none', accent: '#ff7ad9', palette: ['#ff5fc8', '#ffb38a', '#b48cff'], hype: 0.5, scratch: 0.3 }, videos: ['2XF_xFujFjo', '63AIpRUren0', 'sCz5y84dwuA', 'kD0en6bbJPI', 'XKJgVg7Eux0'], soundcloud: 'https://soundcloud.com/peggygou/play-gou-mix', bpm: 122, set: 'Play Gou mix' },
  { name: 'Fred again..', genre: 'UK electronic', id: '4oLeXFyACqeem2VImYeBFe',
    look: { body: 'models/acts/fred.json', accessory: 'none', accent: '#ffcc66', palette: ['#ffaa33', '#f2f2f2', '#6b7cff'], hype: 0.6, scratch: 0.4 }, videos: ['c0-hvjV2A5Y', 'i8Vgo5S-_NM'], soundcloud: 'https://soundcloud.com/fredagain', bpm: 130, set: 'Latest tracks' },
  { name: 'Skrillex', genre: 'Dubstep / bass', id: '5he5w2lnU9x7JFhnwcekXX',
    look: { body: 'models/acts/skrillex.json', accessory: 'none', accent: '#9dff00', palette: ['#9dff00', '#ff00b8', '#00e5ff'], hype: 1, scratch: 0.7 }, videos: ['ni2pGkTPLDo', '0GzAJrz9T4s', 'T7SvN0dkQps', 'i8Vgo5S-_NM'], soundcloud: 'https://soundcloud.com/skrillex', bpm: 140, set: 'Latest tracks' },
  { name: 'Marshmello', genre: 'Future bass / EDM', id: '64KEffDW9EtZ1y2vBYgq8T',
    look: { body: 'models/acts/mello.json', accessory: 'none', accent: '#ffb8ea', palette: ['#ff8ad8', '#7fe8ff', '#ffffff'], hype: 0.9, scratch: 0.2 }, videos: ['5YpSezDdpyE', '5M5UiAxHGaQ', 'Mkk9-CVu1qg', 'CbGuNX8Z1XQ'], soundcloud: 'https://soundcloud.com/marshmellomusic', bpm: 128, set: 'Latest tracks' },
  // ---- live rock bands: real line-ups and stage habits, original performers (see src/config/bands.ts)
  // Papercuts, the band's own best-of album: every song on it is sung by Chester Bennington. (Their
  // profile page would start with the newest uploads instead, which are the current line-up's.)
  { name: 'Linkin Park', genre: 'Nu metal / alternative rock', band: BANDS['Linkin Park'], tribute: true, tributeTo: 'Chester Bennington, 1976–2017', message: 'Love you Chester',
    look: { body: 'dj', accessory: 'none', accent: '#ff3b30', palette: ['#ff3b30', '#f2f2f2', '#3a7bff'], hype: 0.8, scratch: 0 }, videos: [], soundcloud: 'https://soundcloud.com/linkinpark/sets/papercuts-4', bpm: 105, set: BANDS['Linkin Park'].basis },
  { name: 'Imagine Dragons', genre: 'Pop rock', band: BANDS['Imagine Dragons'],
    look: { body: 'dj', accessory: 'none', accent: '#ff8a00', palette: ['#ff8a00', '#1fd1ff', '#ffffff'], hype: 0.8, scratch: 0 }, videos: [], soundcloud: 'https://soundcloud.com/imaginedragons', bpm: 120, set: BANDS['Imagine Dragons'].basis },
  { name: 'Queen', genre: 'Rock', band: BANDS['Queen'], tribute: true, tributeTo: 'Freddie Mercury, 1946–1991',
    look: { body: 'dj', accessory: 'none', accent: '#ffd23f', palette: ['#ffd23f', '#ff2f4f', '#ffffff'], hype: 0.8, scratch: 0 }, videos: [], soundcloud: 'https://soundcloud.com/queen-69312', bpm: 110, set: BANDS['Queen'].basis },
  { name: 'Coldplay', genre: 'Pop rock', band: BANDS['Coldplay'],
    look: { body: 'dj', accessory: 'none', accent: '#ff4fd8', palette: ['#ff4fd8', '#4dd2ff', '#ffd23f'], hype: 0.8, scratch: 0 }, videos: [], soundcloud: 'https://soundcloud.com/coldplay', bpm: 125, set: BANDS['Coldplay'].basis },
  { name: 'Black Sabbath', genre: 'Heavy metal', band: BANDS['Black Sabbath'], tribute: true, tributeTo: 'Ozzy Osbourne, 1948–2025',
    look: { body: 'dj', accessory: 'none', accent: '#ff5a1f', palette: ['#8a0a14', '#ff5a1f', '#5a2a8a'], hype: 0.8, scratch: 0 }, videos: [], soundcloud: 'https://soundcloud.com/blacksabbath', bpm: 100, set: BANDS['Black Sabbath'].basis },
  { name: 'AC/DC', genre: 'Hard rock', band: BANDS['AC/DC'],
    look: { body: 'dj', accessory: 'none', accent: '#ffcc33', palette: ['#ff2a1a', '#ffcc33', '#ffffff'], hype: 0.8, scratch: 0 }, videos: [], soundcloud: 'https://soundcloud.com/acdcofficial', bpm: 125, set: BANDS['AC/DC'].basis },
  { name: 'Metallica', genre: 'Heavy metal', band: BANDS['Metallica'],
    look: { body: 'dj', accessory: 'none', accent: '#3aa8ff', palette: ['#3aa8ff', '#ffffff', '#ff3030'], hype: 0.8, scratch: 0 }, videos: [], soundcloud: 'https://soundcloud.com/officialmetallica', bpm: 125, set: BANDS['Metallica'].basis },
  { name: "Guns N' Roses", genre: 'Hard rock', band: BANDS["Guns N' Roses"],
    look: { body: 'dj', accessory: 'none', accent: '#ff2a2a', palette: ['#ff2a2a', '#ffd23f', '#ff7a2f'], hype: 0.8, scratch: 0 }, videos: [], soundcloud: 'https://soundcloud.com/guns-n-roses-official', bpm: 122, set: BANDS["Guns N' Roses"].basis },
  { name: 'Foo Fighters', genre: 'Alternative rock', band: BANDS['Foo Fighters'],
    look: { body: 'dj', accessory: 'none', accent: '#ff3b30', palette: ['#ff3b30', '#ffffff', '#ffd23f'], hype: 0.8, scratch: 0 }, videos: [], soundcloud: 'https://soundcloud.com/foofighters', bpm: 130, set: BANDS['Foo Fighters'].basis },
  { name: 'Red Hot Chili Peppers', genre: 'Funk rock', band: BANDS['Red Hot Chili Peppers'],
    look: { body: 'dj', accessory: 'none', accent: '#ff6a1f', palette: ['#ff6a1f', '#ffd23f', '#3aff8a'], hype: 0.8, scratch: 0 }, videos: [], soundcloud: 'https://soundcloud.com/red-hot-chili-peppers-official', bpm: 110, set: BANDS['Red Hot Chili Peppers'].basis },
];

/** The show categories picked at the start: only the chosen kind of act downloads. */
export type Category = 'dj' | 'rock';
export const CATEGORIES: { id: Category; label: string }[] = [
  { id: 'dj', label: 'DJs' },
  { id: 'rock', label: 'Bands' },
];
export const categoryOf = (a: SpotifyArtist): Category => (a.band ? 'rock' : 'dj');

export const spotifyArtistUrl = (a: SpotifyArtist) => `https://open.spotify.com/artist/${a.id}`;
export const spotifyEmbedUrl = (a: SpotifyArtist) => `https://open.spotify.com/embed/artist/${a.id}?utm_source=generator&theme=0`;

/** YouTube's privacy-enhanced player for an artist: their first video, then the rest as a playlist. */
export const youtubeEmbedUrl = (a: SpotifyArtist) => {
  const [first, ...rest] = a.videos;
  const q = new URLSearchParams({ autoplay: '1', playsinline: '1', rel: '0', modestbranding: '1' });
  if (rest.length) q.set('playlist', rest.join(','));
  return `https://www.youtube-nocookie.com/embed/${first}?${q}`;
};
export const youtubeWatchUrl = (a: SpotifyArtist) => `https://www.youtube.com/watch?v=${a.videos[0]}`;

/** SoundCloud's slim 20 px audio player: one line with play, track name and the SoundCloud logo. */
export const soundcloudEmbedUrl = (a: SpotifyArtist) =>
  `https://w.soundcloud.com/player/?${new URLSearchParams({ url: a.soundcloud, auto_play: 'true', color: '#ff2fb3', visual: 'false', show_artwork: 'false', show_comments: 'false', show_user: 'true', show_reposts: 'false', show_teaser: 'false', hide_related: 'true' })}`;
