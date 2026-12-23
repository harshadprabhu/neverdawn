/**
 * Sing along: the words of the song at the foot of the picture, each line lighting up as it is sung.
 * The words aren't ours and aren't kept: they come from LRCLIB (an open database of timed lyrics) when
 * the visitor turns this on. When each line is sung comes from the song's score, as the singer's lips do.
 */
import { VOICE_LATE } from '../audio/AutoPilot';
import { sungLines, type Score } from '../audio/score';

type Row = [start: number, end: number, text: string];
const kept = new Map<number, Promise<string>>();
const fetchWords = (id: number) => {
  let w = kept.get(id);
  if (!w) {
    w = fetch(`https://lrclib.net/api/get/${id}`, { signal: AbortSignal.timeout(12000) }).then(async (r) => {
      if (!r.ok) throw new Error(`${r.status}`);
      return ((await r.json()) as { syncedLyrics?: string }).syncedLyrics ?? '';
    });
    w.catch(() => kept.delete(id));
    kept.set(id, w);
  }
  return w;
};

const KEY = 'neverdawn.singalong';

export class SingAlong {
  on = false;
  private score: Score | null | undefined;
  private rows: Row[] = [];
  private raf = 0;
  private shown = -2;
  private turn = 0;
  private readonly now: HTMLElement;
  private readonly next: HTMLElement;

  /** `clock`: where the song is, seconds; `say`: a short message to the visitor */
  constructor(private readonly box: HTMLElement, private readonly button: HTMLElement, private readonly clock: () => number, private readonly say: (m: string) => void, private readonly tv: (now: string, next: string, sung: number) => void) {
    this.now = box.appendChild(Object.assign(document.createElement('p'), { className: 'sa-now' }));
    this.next = box.appendChild(Object.assign(document.createElement('p'), { className: 'sa-next' }));
    button.addEventListener('click', () => this.set(!this.on));
    let was = '';
    try { was = localStorage.getItem(KEY) ?? ''; } catch { /* storage unavailable */ }
    this.set(was === 'on', false);
  }

  private set(on: boolean, tell = true) {
    this.on = on;
    this.button.setAttribute('aria-checked', String(on));
    try { localStorage.setItem(KEY, on ? 'on' : ''); } catch { /* storage unavailable */ }
    void this.load(tell);
  }

  /** the song that's on: undefined while its score is still coming, null if there is none */
  song(score: Score | null | undefined) {
    this.score = score;
    void this.load(score !== undefined);
  }

  private async load(tell: boolean) {
    const turn = ++this.turn, s = this.score;
    cancelAnimationFrame(this.raf);
    this.rows = [];
    this.shown = -2;
    this.box.hidden = true;
    this.told = '';
    this.tv('', '', 0);
    if (!this.on || s === undefined) return;
    if (!s?.l || !s.v?.length) return tell ? this.say('No sing along for this song yet.') : undefined;
    try {
      const parts = typeof s.l === 'number' ? [[s.l, -1]] : s.l;
      const songs = (await Promise.all(parts.map(([id]) => fetchWords(id)))).map((w) => sungLines(w));
      if (turn !== this.turn || !songs[0].length) return;
      // (the score may have moved the lines to where this video sings them)
      const first = s.v[0] / 10 - songs[0][0][0];
      this.rows = songs.flatMap((lines, i) => {
        const later = (parts[i][1] < 0 ? first : parts[i][1]) + VOICE_LATE;
        return lines.map(([a, b, , , , text]): Row => [a + later, b + later, text]);
      });
      this.box.hidden = false;
      this.draw();
    } catch {
      if (turn === this.turn) this.say("The words didn't load. Turn Sing along off and on to try again.");
    }
  }

  /** the TV hears of a change at most ten times a second */
  private told = '';
  private toldAt = 0;
  private tellTv(sung: number) {
    const now = this.box.hidden || this.box.classList.contains('empty') ? ['', ''] : [this.now.textContent!, this.next.textContent!];
    const all = `${now}${sung.toFixed(0)}`, t = performance.now();
    if (all === this.told || t - this.toldAt < 100) return;
    this.told = all;
    this.toldAt = t;
    this.tv(now[0], now[1], Math.round(sung));
  }

  private draw = () => {
    this.raf = requestAnimationFrame(this.draw);
    const t = this.clock(), r = this.rows;
    let i = -1;
    while (i + 1 < r.length && r[i + 1][0] <= t) i++;
    // between verses: nothing, then the coming line three seconds ahead
    if (i >= 0 && t > r[i][1] + 1.2) i = r[i + 1] && r[i + 1][0] - t < 3 ? i : -2 - i;
    else if (i < 0 && !(r[0] && r[0][0] - t < 3)) i = -1000;
    if (i !== this.shown) {
      this.shown = i;
      const gap = i >= 0 && t > r[i][1] + 1.2;
      this.now.textContent = i >= 0 && !gap ? r[i][2] : '';
      this.next.textContent = i < -1 ? '' : (r[i + 1]?.[2] ?? '');
      this.box.classList.toggle('empty', i < -1);
    }
    let sung = 0;
    if (i >= 0) {
      const u = Math.max(0, Math.min(1, (t - r[i][0]) / (r[i][1] - r[i][0])));
      sung = u * 100;
      this.now.style.setProperty('--sung', `${sung.toFixed(1)}%`);
      if (t > r[i][1] + 1.2 && this.now.textContent) { this.now.textContent = ''; }
    }
    this.tellTv(sung);
  };

  destroy() {
    this.turn++;
    cancelAnimationFrame(this.raf);
  }
}
