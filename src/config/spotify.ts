/**
 * Spotify listening option: ten internationally known DJs/producers across genres.
 * Each entry opens that artist's official Spotify page (and the official embed player where
 * the page is hosted so that embeds are allowed). Artist IDs were taken from open.spotify.com.
 *
 * Their names appear only as a music choice. The on-stage performer stays an original
 * character; nothing here implies these artists are performing or endorse the festival.
 */
export interface SpotifyArtist {
  name: string;
  genre: string;
  id: string;
}

export const SPOTIFY_ARTISTS: SpotifyArtist[] = [
  { name: 'Martin Garrix', genre: 'Big room / progressive house', id: '60d24wfXkVzDSfLS6hyCjZ' },
  { name: 'David Guetta', genre: 'EDM / dance pop', id: '1Cs0zKBU1kc0i8ypK3B9ai' },
  { name: 'Tiësto', genre: 'House / trance', id: '2o5jDhtHVPhrJdv3cEQ99Z' },
  { name: 'Armin van Buuren', genre: 'Trance', id: '0SfsnGyD8FpIN4U4WCkBZ5' },
  { name: 'Charlotte de Witte', genre: 'Techno', id: '1lJhME1ZpzsEa5M0wW6Mso' },
  { name: 'Alok', genre: 'Brazilian bass / house', id: '0NGAZxHanS9e0iNHpR8f2W' },
  { name: 'Calvin Harris', genre: 'Dance pop / house', id: '7CajNmpbOovFoOoasH2HaY' },
  { name: 'Peggy Gou', genre: 'House', id: '2mLA48B366zkELXYx7hcDN' },
  { name: 'Fred again..', genre: 'UK electronic', id: '4oLeXFyACqeem2VImYeBFe' },
  { name: 'Skrillex', genre: 'Dubstep / bass', id: '5he5w2lnU9x7JFhnwcekXX' },
];

export const spotifyArtistUrl = (a: SpotifyArtist) => `https://open.spotify.com/artist/${a.id}`;
export const spotifyEmbedUrl = (a: SpotifyArtist) => `https://open.spotify.com/embed/artist/${a.id}?utm_source=generator&theme=0`;
