/**
 * neverdawn.live/tv, for the TV's own web browser: shows a number, and once a phone or computer has typed it,
 * the show that one sends, playing the music here. Kept small and plain: TV browsers are often years old.
 */
import { Peer, type DataConnection } from 'peerjs';
import { YouTubePlayer } from '../ui/youtubePlayer';
import { DIGITS, PEER, ROOM, type FromTv, type ToTv } from './link';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const show = $<HTMLVideoElement>('show'), wait = $('wait'), sound = $<HTMLButtonElement>('sound'), song = $('song'), words = $('words'), note = $('note');
const [now, next] = [words.querySelector('span')!, words.lastElementChild as HTMLElement];

// ---- the number: the TV keeps it, so the phone that knew it connects again by itself ------------------
const KEY = 'neverdawn.screen';
const deal = () => { let c = ''; for (const n of Array.from(crypto.getRandomValues(new Uint8Array(DIGITS)))) c += n % 10; return c; };
let code = '';
try { code = localStorage.getItem(KEY) || ''; } catch { /* storage unavailable */ }
if (!/^\d{6}$/.test(code)) code = deal();

// ---- sound: a browser plays it only after a button was pressed on its own page -------------------------
let allowed = false;
const allow = () => {
  allowed = true;
  show.muted = false;
  sound.textContent = 'Sound is on';
  sound.className = 'on';
  if (line) sound.hidden = true;
  if (wanted) player?.play();
  document.documentElement.requestFullscreen?.()?.catch(() => undefined);
};
addEventListener('keydown', (e) => { if (!allowed && e.key !== 'Escape') allow(); });
addEventListener('click', () => { if (!allowed) allow(); });
sound.focus();

// ---- the music ---------------------------------------------------------------------------------------
let player: YouTubePlayer | null = null, wanted = false, n = 0, naming = 0;
const say = (m: FromTv) => { if (line && line.open) void line.send(m); };
const load = (id: string, from: number) => {
  wanted = true;
  player = player || new YouTubePlayer($('music'), {
    onTime: (at, length) => say({ on: 'time', n, at, length }),
    onPlaying: (yes) => { if (yes) sound.hidden = true; say({ on: 'playing', n, yes }); },
    onEnded: () => say({ on: 'ended', n }),
    onBlocked: () => say({ on: 'blocked', n }),
    onNeedsTap: () => { sound.hidden = false; sound.focus(); say({ on: 'tap', n }); },
    onDead: () => { player = null; say({ on: 'dead', n }); },
  });
  player.load(id, from);
};

// ---- who's showing something ---------------------------------------------------------------------------
let line: DataConnection | null = null;
const tell = (text: string) => { note.textContent = text; note.hidden = !text; };
const home = () => {
  line = null;
  wanted = false;
  if (player) player.destroy();
  player = null;
  show.srcObject = null;
  show.hidden = words.hidden = true;
  wait.hidden = sound.hidden = false;
  song.className = 'off';
  document.body.className = '';
  tell('');
  sound.focus();
};
const hear = (m: ToTv) => {
  if (m.do === 'load') {
    n = m.n;
    load(m.id, m.from);
    song.firstElementChild!.textContent = m.act;
    song.lastElementChild!.textContent = m.title;
    song.className = '';
    clearTimeout(naming);
    naming = window.setTimeout(() => (song.className = 'off'), 7000);
  } else if (m.do === 'play') { wanted = true; player?.play(); }
  else if (m.do === 'pause') { wanted = false; player?.pause(); }
  else if (m.do === 'seek') player?.seek(m.at);
  else if (m.do === 'away') tell(m.on ? 'Open Neverdawn on your phone again to see the show move.' : '');
  else if (m.do === 'words') {
    words.hidden = !m.now && !m.next;
    if (now.textContent !== m.now) now.textContent = m.now;
    if (next.textContent !== m.next) next.textContent = m.next;
    now.style.setProperty('--sung', `${m.sung}%`);
  } else home();
};

let peer: Peer, later = 0;
function open() {
  peer = new Peer(ROOM + code, PEER);
  peer.on('open', () => {
    try { localStorage.setItem(KEY, code); } catch { /* storage unavailable */ }
    const [a, b] = Array.from($('code').children);
    a.textContent = code.slice(0, 3);
    b.textContent = code.slice(3);
    if (!line) tell('');
  });
  peer.on('connection', (c) => {
    c.on('open', () => {
      // one at a time
      if (line && line.open) { void c.send({ on: 'busy' } as FromTv); return void setTimeout(() => c.close(), 500); }
      line = c;
      c.on('data', (m) => { if (line === c) hear(m as ToTv); });
      c.on('close', () => { if (line === c) home(); });
      say({ on: 'ready' });
    });
  });
  peer.on('call', (call) => {
    if (!line || call.peer !== line.peer) return call.close();
    call.answer();
    call.on('stream', (s) => {
      // the picture is a live one: show each frame as it comes
      for (const r of call.peerConnection.getReceivers()) (r as unknown as { playoutDelayHint: number }).playoutDelayHint = 0;
      show.srcObject = s;
      show.muted = !allowed;
      show.hidden = false;
      wait.hidden = true;
      sound.hidden = allowed;
      document.body.className = 'live';
      if (!allowed) sound.focus();
      show.play().catch(() => { show.muted = true; void show.play().catch(() => undefined); });
    });
  });
  // the meeting point dropped us: a show that's on goes on, and the number works again once we're back
  peer.on('disconnected', () => { clearTimeout(later); later = window.setTimeout(() => { if (!peer.destroyed) peer.reconnect(); }, 3000); });
  peer.on('error', (e) => {
    if (line && line.open) return;
    if (e.type === 'unavailable-id') code = deal();
    else if (e.type === 'peer-unavailable') return;
    else tell('No internet connection. Trying again…');
    peer.destroy();
    clearTimeout(later);
    later = window.setTimeout(open, e.type === 'unavailable-id' ? 0 : 4000);
  });
}
open();
addEventListener('pagehide', () => say({ on: 'bye' }));
