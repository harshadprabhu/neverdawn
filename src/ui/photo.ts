/**
 * A photo of the show: one clean picture of the stage as it is now, with the act and the song on it, ready to send.
 * It is made here in the browser and goes nowhere until the visitor sends or saves it.
 */
export interface Shown { artist: string; song: string }

/** the size of the picture: upright for a phone held upright (9:16, a story), else 16:9 */
export function sizeOf(w: number, h: number, phone: boolean): { w: number; h: number } {
  const long = phone ? 1600 : 1920, short = Math.round((long * 9) / 16);
  return h > w ? { w: short, h: long } : { w: long, h: short };
}

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40).replace(/-$/, '');

/** neverdawn-eminem-lose-yourself.jpg */
export function nameOf(s: Shown): string {
  return ['neverdawn', plain(s.artist), plain(s.song)].filter(Boolean).join('-') + '.jpg';
}

/** the largest type a line fits in, between two sizes (`wide`: its width at size 100) */
export const fit = (wide: number, room: number, most: number, least: number) => Math.max(least, Math.min(most, (room / Math.max(1, wide)) * 100));

/** who and what, along the foot of the picture */
export async function sign(pic: HTMLCanvasElement, s: Shown): Promise<HTMLCanvasElement> {
  const g = pic.getContext('2d')!, { width: w, height: h } = pic, u = Math.min(w, h) / 1080;
  const big = (px: number) => `900 ${px}px "Big Shoulders Display", Impact, sans-serif`, small = (px: number, weight = 600) => `${weight} ${px}px "Instrument Sans", system-ui, sans-serif`;
  // (the page has these already; a slow one doesn't hold the picture up)
  await Promise.race([Promise.all([document.fonts?.load(big(80)), document.fonts?.load(small(30))]), new Promise((r) => setTimeout(r, 600))]).catch(() => undefined);
  const edge = 64 * u, dark = g.createLinearGradient(0, h, 0, h - 430 * u);
  dark.addColorStop(0, 'rgba(6,5,18,0.86)');
  dark.addColorStop(0.45, 'rgba(6,5,18,0.5)');
  dark.addColorStop(1, 'rgba(6,5,18,0)');
  g.fillStyle = dark;
  g.fillRect(0, h - 430 * u, w, 430 * u);
  g.textBaseline = 'alphabetic';
  // the address, small, in the corner (under the names on an upright picture there is no room beside them)
  g.font = small(27 * u, 500);
  const site = 'neverdawn.live', upright = h > w, base = h - edge - (upright ? 52 * u : 0);
  g.fillStyle = 'rgba(255,255,255,0.72)';
  g.fillText(site, upright ? edge : w - edge - g.measureText(site).width, h - edge);
  const room = upright ? w - 2 * edge : w * 0.7;
  g.fillStyle = '#fff';
  const song = s.song, name = s.artist.toUpperCase();
  let y = base;
  if (song) {
    g.font = small(100);
    g.font = small(fit(g.measureText(song).width, room, 40 * u, 24 * u));
    g.fillText(song, edge, y, room);
    y -= 60 * u;
  }
  g.font = big(100);
  g.font = big(fit(g.measureText(name).width, room, 132 * u, 60 * u));
  g.fillText(name, edge - 3 * u, y, room);
  return pic;
}

const jpeg = (c: HTMLCanvasElement) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('no picture'))), 'image/jpeg', 0.92));

const CROSS = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
export const PHOTO_CARD = `
    <div class="photo-card glass" role="dialog" aria-label="Your photo" hidden>
      <button class="photo-close" data-close aria-label="Close">${CROSS}</button>
      <img alt="">
      <div class="photo-do"><button class="photo-send">Send</button><a class="photo-save">Save</a></div>
    </div>`;

/** The card the picture comes up on: send it (where the browser can hand a picture to an app) or keep it. */
export function mountPhoto(card: HTMLElement) {
  const img = card.querySelector('img')!, send = card.querySelector<HTMLButtonElement>('.photo-send')!, save = card.querySelector<HTMLAnchorElement>('.photo-save')!;
  let url = '', file: File | null = null;
  const forget = () => {
    if (url) URL.revokeObjectURL(url);
    url = '';
    file = null;
    img.removeAttribute('src');
  };
  const canSend = (f: File) => {
    try {
      return !!navigator.canShare?.({ files: [f] });
    } catch {
      return false;
    }
  };
  send.addEventListener('click', () => {
    if (!file) return;
    // (closing the list of apps again is no error)
    navigator.share({ files: [file] }).catch((e: Error) => { if (e?.name !== 'AbortError') save.click(); });
  });
  return {
    async show(pic: HTMLCanvasElement, s: Shown) {
      const blob = await jpeg(await sign(pic, s));
      forget();
      file = new File([blob], nameOf(s), { type: 'image/jpeg' });
      url = URL.createObjectURL(blob);
      img.width = pic.width;
      img.height = pic.height;
      img.alt = `${s.artist} on stage${s.song ? `, ${s.song}` : ''}`;
      img.src = save.href = url;
      save.download = file.name;
      send.hidden = !canSend(file);
      card.classList.toggle('upright', pic.height > pic.width);
      card.hidden = false;
    },
    forget,
  };
}
