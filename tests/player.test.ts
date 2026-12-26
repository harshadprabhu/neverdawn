// the music starts inside the tap that asks for it, with the act that was asked for, and the show joins the song that's on
import { readFileSync } from 'node:fs';

let bad = 0;
const check = (what: string, ok: boolean, note = '') => { console.log(`player: ${what} ${ok ? 'PASS' : 'FAIL'} ${note}`); if (!ok) bad++; };

// just enough of a page, and YouTube's player: it notes what it's told and lets the test say what happened
const said: string[] = [];
let state = -1, at = 0, ev: any = null, made = 0;
const el = (): any => ({ append() {}, appendChild: (x: any) => x, replaceChildren() {}, remove() {}, style: {} });
class Player {
  constructor(_: unknown, o: any) { made++; ev = o.events; said.push(`new ${o.videoId} ${o.playerVars.autoplay ? 'loud' : 'quiet'}`); }
  loadVideoById(o: any) { said.push(`load ${o.videoId}${o.startSeconds ? ` from ${o.startSeconds}` : ''}`); state = 1; at = o.startSeconds; }
  cueVideoById(o: any) { said.push(`cue ${o.videoId}`); state = 5; }
  playVideo() { said.push('play'); state = 1; }
  pauseVideo() { said.push('pause'); state = 2; }
  stopVideo() { said.push('stop'); state = 5; }
  seekTo() {}
  getCurrentTime() { return at; }
  getDuration() { return 200; }
  getPlayerState() { return state; }
}
let poll: (() => void) | null = null;
Object.assign(globalThis, {
  document: { body: el(), head: el(), createElement: el, querySelector: () => null },
  location: { origin: 'http://here' },
  window: { YT: { Player }, setInterval: (f: () => void) => ((poll = f), 1), clearInterval: () => { poll = null; }, setTimeout: (f: () => void) => { f(); return 1; } },
});
const { songOn, startMusic, stopMusic, warmMusic, youtubePlayer } = await import('../src/ui/player');
const { SPOTIFY_ARTISTS, SPARE } = await import('../src/config/spotify');
const STARTS = JSON.parse(readFileSync(new URL('../src/config/starts.json', import.meta.url), 'utf8')) as Record<string, number>;
const soon = () => new Promise((r) => setTimeout(r, 0));
const took = () => said.splice(0).join(', ');
const first = (name: string) => SPOTIFY_ARTISTS.find((a) => a.name === name)!.songs[0][0];
const [queen, eminem, drake] = ['Queen', 'Eminem', 'Drake'].map(first);

warmMusic(queen);
await soon();
ev.onReady();
check('a song stands by on the homepage, silent', took() === `new ${queen} quiet`);
startMusic([queen]);
check('Enter plays it within the tap', took() === 'play');
startMusic([eminem]);
check('a name tapped plays that act within the tap', took() === `load ${eminem}`);
startMusic([drake]);
check('the last name tapped wins', took() === `load ${drake}`);

// the show opens a few seconds later: the song goes on, and the show hears where it is
const heard: string[] = [];
const on = { onTime: (t: number) => void heard.push(`at ${t}`), onPlaying: (p: boolean) => void heard.push(p ? 'playing' : 'paused'), onEnded() { heard.push('ended'); }, onBlocked() { heard.push('blocked'); }, onNeedsTap() { heard.push('tap'); }, onDead() { heard.push('dead'); } };
at = 4; poll!();
const show = youtubePlayer();
show.listen(on);
show.load(drake);
at = 4.25; poll!();
check('the show joins the song that is on', took() === '' && heard.splice(0).join() === 'playing,at 4.25' && made === 1);
ev.onStateChange({ data: 3 });
check('waiting for data stops the clock', heard.splice(0).join() === 'paused');
show.load(drake);
check('picking the same song again starts it over', took() === `load ${drake}`);
show.destroy();
check('leaving the show stops the music', took() === 'stop' && poll === null);
warmMusic(queen); startMusic([queen]);
check('and the next Enter is as quick', took() === `cue ${queen}, play` && made === 1);

// a refused song: its other upload, also before the show is there
stopMusic(); took();
const faint = 'NU61CbO9u6o', uploads = (id: string) => { const l = [id]; while (SPARE.has(l[l.length - 1]) && l.length < 9) l.push(SPARE.get(l[l.length - 1])!); return l; };
startMusic([drake]); ev.onError();
check('a refused song plays from its other upload at once', took() === uploads(drake).slice(0, 2).map((x) => `load ${x}`).join(', '), uploads(drake).join(' '));
const show2 = youtubePlayer();
show2.listen(on); show2.load(show2.pick(drake));
check('and the show joins that one', took() === '');
stopMusic(); took();
// every upload refused once, and the last plays when asked again: the show mustn't start the song over
const ups = uploads(eminem);
startMusic([eminem]); for (let i = 0; i < ups.length; i++) ev.onError();
took();
const show4 = youtubePlayer(), joins = show4.pick(eminem);
show4.listen(on); show4.load(joins);
check('a song that plays at the second asking goes on when the show opens', joins === ups[ups.length - 1] && took() === '');
at = 3; poll!(); at = 3.25; poll!();
check('and it counts as one that plays from then on', show4.pick(eminem) === ups[ups.length - 1]);
stopMusic(); took();
warmMusic(faint); ev.onError(); startMusic([faint]);
check('refused while standing by: Enter has the next one ready', took() === `cue ${faint}, cue ${SPARE.get(faint)}, play`);
stopMusic();
// a song with no other upload: the act's next one, still before the show is there, and the show opens on that one
took();
const alone = SPOTIFY_ARTISTS.map((a) => a.songs.map(([id]) => id)).find((l) => !SPARE.has(l[0]) && !SPARE.has(l[1]))!;
startMusic(alone); took(); ev.onError(); ev.onError(); // (asked twice before it's given up)
check("a song that's refused on the way in: the act's next one plays", took() === `load ${alone[0]}, load ${alone[1]}` && songOn(alone) === 1);
startMusic(alone);
check('a second tap on the same name changes nothing', took() === '');
const show3 = youtubePlayer();
show3.listen(on); show3.load(show3.pick(alone[songOn(alone)]));
check('and the show opens on the song that is on', took() === '');
stopMusic(); took();
// a player that was asked to play and just stands there
startMusic([queen]); took(); state = -1; at = 0;
for (let i = 0; i < 9; i++) poll!();
const waits = took() === '';
poll!();
check("a song that doesn't begin is asked again", waits && took() === 'play');
stopMusic();
// a video that opens with a film scene starts at the song
const [film, from] = Object.entries(STARTS)[0];
took(); startMusic([film]);
check('a video with a scene before the song starts at the song', took() === `load ${film} from ${from}`);
const all = new Set(SPOTIFY_ARTISTS.flatMap((a) => a.songs.map(([id]) => id)).flatMap(uploads));
check('every start point belongs to a song in the set', Object.entries(STARTS).every(([id, s]) => all.has(id) && s > 0 && s < 200), `${Object.keys(STARTS).length}`);
check('a song has at most three uploads, and they never go round', [...all].every((id) => uploads(id).length <= 3));
if (bad) process.exit(1);
