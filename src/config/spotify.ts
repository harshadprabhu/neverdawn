/**
 * Spotify listening option: eleven internationally known DJs/producers across genres.
 * Each entry opens that artist's official Spotify page (and the official embed player where
 * the page is hosted so that embeds are allowed). Artist IDs were taken from open.spotify.com.
 *
 * Their names appear only as a music choice. The on-stage performer stays an original
 * character; nothing here implies these artists are performing or endorse the festival.
 */
export type Accessory = 'none' | 'visor' | 'cap' | 'halo' | 'shades' | 'band';

/**
 * How the ORIGINAL performer looks and moves while this artist's music plays. Each look is styled
 * on the music's genre (outfit colours, body, a generic accessory, stage colours, energy). None of
 * them copies the real artist's face, outfit, mask, helmet or any trademark stage look.
 */
export interface ActLook {
  /** 'dj' = the detailed DJ model (clothes recoloured); a number = one of the crowd bodies */
  body: 'dj' | number;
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
  id: string;
  look: ActLook;
}

export const SPOTIFY_ARTISTS: SpotifyArtist[] = [
  { name: 'Martin Garrix', genre: 'Big room / progressive house', id: '60d24wfXkVzDSfLS6hyCjZ',
    look: { body: 'dj', tee: '#15151b', jeans: '#2b3142', phones: '#e8e8ee', accessory: 'band', accent: '#38e8ff', palette: ['#1f6bff', '#38e8ff', '#ffffff'], hype: 0.7, scratch: 0.3 } },
  { name: 'David Guetta', genre: 'EDM / dance pop', id: '1Cs0zKBU1kc0i8ypK3B9ai',
    look: { body: 7, accessory: 'shades', accent: '#ffb02e', palette: ['#ff7a00', '#ffcf33', '#ff2fb3'], hype: 0.9, scratch: 0.2 } },
  { name: 'Tiësto', genre: 'House / trance', id: '2o5jDhtHVPhrJdv3cEQ99Z',
    look: { body: 5, accessory: 'visor', accent: '#ffffff', palette: ['#c42bff', '#ff2fb3', '#38e8ff'], hype: 0.6, scratch: 0.3 } },
  { name: 'Armin van Buuren', genre: 'Trance', id: '0SfsnGyD8FpIN4U4WCkBZ5',
    look: { body: 'dj', tee: '#16224f', jeans: '#14161c', phones: '#9fb4ff', accessory: 'halo', accent: '#7fd4ff', palette: ['#1a3cff', '#18d4c8', '#d8f4ff'], hype: 0.5, scratch: 0.1 } },
  { name: 'Charlotte de Witte', genre: 'Techno', id: '1lJhME1ZpzsEa5M0wW6Mso',
    look: { body: 9, accessory: 'visor', accent: '#ff1a2e', palette: ['#ff1a2e', '#3a0008', '#ffffff'], hype: 0.25, scratch: 0.2 } },
  { name: 'Alok', genre: 'Brazilian bass / house', id: '0NGAZxHanS9e0iNHpR8f2W',
    look: { body: 2, accessory: 'cap', accent: '#1fe07a', palette: ['#0fbf5a', '#ffd21f', '#12d8d0'], hype: 0.8, scratch: 0.3 } },
  { name: 'Calvin Harris', genre: 'Dance pop / house', id: '7CajNmpbOovFoOoasH2HaY',
    look: { body: 0, accessory: 'shades', accent: '#ff7b54', palette: ['#ff6b4a', '#ffb36b', '#39b7ff'], hype: 0.6, scratch: 0.2 } },
  { name: 'Peggy Gou', genre: 'House', id: '2mLA48B366zkELXYx7hcDN',
    look: { body: 6, accessory: 'band', accent: '#ff7ad9', palette: ['#ff5fc8', '#ffb38a', '#b48cff'], hype: 0.5, scratch: 0.3 } },
  { name: 'Fred again..', genre: 'UK electronic', id: '4oLeXFyACqeem2VImYeBFe',
    look: { body: 4, accessory: 'cap', accent: '#ffcc66', palette: ['#ffaa33', '#f2f2f2', '#6b7cff'], hype: 0.6, scratch: 0.4 } },
  { name: 'Skrillex', genre: 'Dubstep / bass', id: '5he5w2lnU9x7JFhnwcekXX',
    look: { body: 8, accessory: 'band', accent: '#9dff00', palette: ['#9dff00', '#ff00b8', '#00e5ff'], hype: 1, scratch: 0.7 } },
  { name: 'Marshmello', genre: 'Future bass / EDM', id: '64KEffDW9EtZ1y2vBYgq8T',
    look: { body: 'dj', tee: '#f6f6fa', jeans: '#1a1a22', phones: '#ffd1f0', accessory: 'halo', accent: '#ffb8ea', palette: ['#ff8ad8', '#7fe8ff', '#ffffff'], hype: 0.9, scratch: 0.2 } },
];

export const spotifyArtistUrl = (a: SpotifyArtist) => `https://open.spotify.com/artist/${a.id}`;
export const spotifyEmbedUrl = (a: SpotifyArtist) => `https://open.spotify.com/embed/artist/${a.id}?utm_source=generator&theme=0`;
