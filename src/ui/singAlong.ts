/**
 * Sing along: the words of the song at the foot of the picture, each word lighting up as it is sung.
 * The words aren't ours and aren't kept: they come from LRCLIB (an open database of timed lyrics) when
 * the visitor turns this on. When each line and each of its words is sung comes from the song's score, as it does for the singer's lips.
 */
import { paceOf, sungLines, wordTimes, WRITTEN_EARLY, type Score } from '../audio/score';

/** a line comes up at `show`, just before it's sung at `from`, so there's time to read its first word */
type Row = { show: number; from: number; to: number; text: string; words: [word: string, start: number, end: number][] };
/** a word lights up as it begins, not once it's over: a word that turns yellow late reads as a delay */
const LIGHTS_IN = 0.2, READ_AHEAD = 0.4;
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
  private lit: HTMLElement[] = [];
  private readonly now: HTMLElement;
  private readonly next: HTMLElement;

  /** `clock`: where the song is, seconds; `say`: a short message to the visitor */
  constructor(private readonly box: HTMLElement, private readonly button: HTMLElement, private readonly clock: () => number, private readonly say: (m: string) => void) {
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
    if (!this.on || s === undefined) return;
    if (!s?.l || !s.v?.length) return tell ? this.say('No sing along for this song yet.') : undefined;
    try {
      const parts = typeof s.l === 'number' ? [[s.l, -1]] : s.l;
      const songs = (await Promise.all(parts.map(([id]) => fetchWords(id)))).map((w) => sungLines(w));
      if (turn !== this.turn || !songs[0].length) return;
      // (the score may have moved the lines to where this video sings them)
      const v = s.v, first = v[0] / 10 - songs[0][0][0], mouths = s.m?.split(' ') ?? [], timed = s.k?.split(' ') ?? [], pace = paceOf(s);
      const rows = songs.flatMap((lines, i) => {
        // (a hair before the voice: the eye wants the word as it hears it)
        const later = (parts[i][1] < 0 ? first : parts[i][1]) + WRITTEN_EARLY - 0.03;
        return lines.map(([a, b, , , mouth, text]): Row => {
          // as the score has the line, so the words go with the singer's lips
          const n = v.findIndex((x, n) => n % 3 === 0 && Math.abs(x / 10 + WRITTEN_EARLY - 0.03 - a - later) < 0.11) / 3;
          const len = n < 0 ? b - a : v[n * 3 + 1] / 10;
          return { show: 0, from: a + later, to: a + later + len, text, words: wordTimes(text, (n >= 0 && mouths[n]) || mouth, len, pace, n >= 0 ? timed[n] : '') };
        });
      });
      // a line takes over from the one before once that one's last word has lit
      rows.forEach((r, i) => { const was = rows[i - 1], last = was?.words[was.words.length - 1]; r.show = Math.max(r.from - READ_AHEAD, was ? Math.min(r.from, was.from + (last?.[1] ?? 0) + LIGHTS_IN + 0.15) : 0); });
      this.rows = rows;
      this.box.hidden = false;
      this.draw();
    } catch {
      if (turn === this.turn) this.say("The words didn't load. Turn Sing along off and on to try again.");
    }
  }

  private draw = () => {
    this.raf = requestAnimationFrame(this.draw);
    const t = this.clock(), r = this.rows;
    let i = -1;
    while (i + 1 < r.length && r[i + 1].show <= t) i++;
    // between verses: nothing, then the coming line three seconds ahead
    if (i >= 0 && t > r[i].to + 1.2) i = r[i + 1] && r[i + 1].from - t < 3 ? i : -2 - i;
    else if (i < 0 && !(r[0] && r[0].from - t < 3)) i = -1000;
    if (i !== this.shown) {
      this.shown = i;
      this.write(i >= 0 && t <= r[i].to + 1.2 ? r[i] : null);
      this.next.textContent = i < -1 ? '' : (r[i + 1]?.text ?? '');
      this.box.classList.toggle('empty', i < -1);
    }
    if (i >= 0) {
      const at = t - r[i].from;
      this.lit.forEach((el, k) => {
        const [, a, b] = r[i].words[k], sung = `${Math.round(100 * Math.max(0, Math.min(1, (at - a) / Math.min(LIGHTS_IN, Math.max(0.05, b - a)))))}%`;
        if (el.dataset.sung !== sung) { el.dataset.sung = sung; el.style.setProperty('--sung', sung); }
      });
      if (t > r[i].to + 1.2 && this.lit.length) this.write(null);
    }
  };

  /** puts a line up, a word at a time, so each lights up in its turn on however many rows the line takes */
  private write(row: Row | null) {
    this.lit = (row?.words ?? []).map(([w]) => Object.assign(document.createElement('span'), { textContent: w }));
    this.now.replaceChildren(...this.lit.flatMap((el, k) => (k ? [' ', el] : [el])));
  }

  destroy() {
    this.turn++;
    cancelAnimationFrame(this.raf);
  }
}
