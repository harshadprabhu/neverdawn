// Audius lists: only tracks anyone may play in full, and covers fall back to other servers
import { readTracks, streamUrl } from '../src/audio/audius';

let bad = 0;
const check = (what: string, ok: boolean, note = '') => { console.log(`audius: ${what} ${ok ? 'PASS' : 'FAIL'} ${note}`); if (!ok) bad++; };
const good = { id: 'a1', title: ' Song ', duration: 200, bpm: 128, permalink: '/act/song', is_streamable: true, access: { stream: true }, user: { name: 'Act' },
  artwork: { '150x150': 'https://one.example/content/x/150x150.jpg', mirrors: ['https://two.example', 'nonsense', 'http://plain.example'] } };
const [t] = readTracks([good]);
check('a track is read', t.title === 'Song' && t.artist === 'Act' && t.length === 200 && t.bpm === 128 && t.link === 'https://audius.co/act/song');
check('covers: https only, same path on each mirror', t.art.small.join() === 'https://one.example/content/x/150x150.jpg,https://two.example/content/x/150x150.jpg' && t.art.large.length === 0);
const out = [{ is_stream_gated: true }, { is_streamable: false }, { access: { stream: false } }, { is_delete: true }, { is_unlisted: true }, { is_available: false }, { duration: 0 }, { title: '' }];
check('locked, deleted and hidden tracks are left out', readTracks(out.map((x, i) => ({ ...good, id: `b${i}`, ...x }))).length === 0);
check('repeats are left out', readTracks([good, good]).length === 1);
check('a bad answer is an empty list', readTracks(undefined).length === 0 && readTracks({}).length === 0 && readTracks([null]).length === 0);
check('missing details', (([x]) => x.artist === 'Unknown artist' && x.bpm === 0 && x.link === 'https://audius.co' && !x.art.small.length)(readTracks([{ id: 'c', title: 'C', duration: 5, artwork: null, permalink: 'javascript:x', bpm: 9999 }])));
check('addresses are escaped', streamUrl('a/b') === 'https://api.audius.co/v1/tracks/a%2Fb/stream');
if (bad) process.exit(1);
