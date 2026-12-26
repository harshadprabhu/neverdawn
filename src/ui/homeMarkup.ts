/**
 * The homepage's markup, without any behaviour (home.ts adds that). The build writes the same markup into the
 * pages themselves (scripts/seo/pages.ts), so search engines and other readers without JavaScript see it too.
 */
import { SOUNDCLOUD } from '../config/soundcloud';
import { CATEGORIES, SPOTIFY_ARTISTS, categoryOf, type Category, type SpotifyArtist } from '../config/spotify';
import type { BandRole } from '../config/bands';
import { slug } from '../config/slug';

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const billed = (c: Category) => SPOTIFY_ARTISTS.map((a, i) => [a, i] as const).filter(([a]) => categoryOf(a) === c);

const ROLE: Record<BandRole, string> = { vocals: 'vocals', mc: 'rapper', guitar: 'guitar', bass: 'bass', keys: 'keys', drums: 'drums', dj: 'DJ', hype: 'hype man', dancer: 'dancer' };
/** who is on stage, in words: "vocals, hype man, 6 dancers and drums" */
export function lineUp(a: SpotifyArtist): string {
  if (!a.band) return 'one DJ in the booth';
  const n = new Map<string, number>();
  for (const m of a.band.members) { const r = a.band.rap && m.role === 'vocals' ? 'rapper' : ROLE[m.role]; n.set(r, (n.get(r) ?? 0) + 1); }
  const all = [...n].map(([r, k]) => (k > 1 ? `${k} ${/^(DJ|hype man|dancer|rapper)$/.test(r) ? (r === 'hype man' ? 'hype men' : `${r}s`) : `on ${r}`}` : r));
  return all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}` : all[0];
}

/** the words an act's own page opens with */
const opening = (a: SpotifyArtist) => (a.tribute ? `Tonight, a tribute to ${a.name}: a 3D concert in your browser.` : `${a.name} ${a.band && !a.band.rap && a.name.endsWith('s') ? 'are' : 'is'} on: a 3D concert in your browser.`);

function setlist(a: SpotifyArtist): string {
  return `
    <section class="nd-lineup nd-set" aria-label="${esc(a.name)}'s set">
      <header class="nd-head"><h2>${esc(a.name)}</h2><p>${esc(a.genre)}. ${a.tribute ? `In memory of ${esc(a.tributeTo!)}. ` : ''}On stage: ${esc(lineUp(a))}.${a.band ? ` Line-up from ${esc(a.band.basis)}.` : ''}</p></header>
      <ol class="nd-songs">${a.songs.map(([, t]) => `<li>${esc(t)}</li>`).join('')}</ol>
    </section>`;
}

/**
 * act = the act this page is about (its own address, like /eminem); none = the main page.
 * One kind of act shows at a time, here as well: the page a visitor can see before the code is there must be the
 * page they get, or names move away under a finger.
 */
export function homeMarkup(act: number | null = null, today = ''): string {
  const a = act === null ? null : SPOTIFY_ARTISTS[act], on: Category = a ? categoryOf(a) : 'dj';
  // DJs, bands or rap: the same choice sits by Enter and over the lineup
  const kinds = (where: string) => `<div class="nd-kinds" role="group" aria-label="${where}">${CATEGORIES.map((c) => `<button type="button" data-kind="${c.id}" aria-pressed="${c.id === on}">${c.label}</button>`).join('')}</div>`;
  const word = (tag: string) => `<${tag} class="nd-word"${tag === 'h1' ? '' : ' role="img"'} aria-label="Neverdawn">NEVER<span>DAWN</span></${tag}>`;
  return `
  <div class="home nd"${a ? ` data-act="${act}"` : ''}>
    <div class="nd-sky" aria-hidden="true"><canvas class="nd-gl"></canvas></div>
    <section class="nd-hero">
      <header class="nd-top">
        <span class="nd-mark">Neverdawn</span>
        <nav><a href="#lineup">Lineup</a><button type="button" class="nd-support" aria-haspopup="dialog">Support us</button></nav>
      </header>
      <div class="nd-copy">
        ${word(a ? 'div' : 'h1')}
        <div class="nd-below">
          ${a ? `<h1 class="nd-lede">${esc(opening(a))}</h1>` : `<p class="nd-lede">An open-air festival in your browser, and the night doesn't end. Pick who's on and walk in.</p>
          ${kinds("Who's on")}`}
          <div class="nd-actions">
            <button class="nd-enter" data-enter>Enter the festival</button>
            <a class="nd-pick" href="#lineup">See the lineup</a>
          </div>
          <p class="nd-count" aria-live="polite" hidden><span class="nc-visits" hidden><b></b> visits</span><span class="nc-online" hidden><b></b> here now</span></p>
        </div>
      </div>
    </section>
${a ? setlist(a) : ''}
    <section id="lineup" class="nd-lineup" aria-label="Tonight's lineup">
      <header class="nd-head"><h2>Tonight</h2><p class="nd-caption" aria-live="polite">${today}</p>${kinds("Show in the lineup")}</header>
      ${CATEGORIES.map((c) => `<ul class="nd-poster" data-bill="${c.id}"${c.id === on ? '' : ' hidden'}>${billed(c.id).map(([x, i]) => `
        <li><a class="nd-act${x.tribute ? ' is-tribute' : ''}" href="${slug(x.name)}" data-dj="${i}">${esc(x.name)}</a></li>`).join('')}
      </ul>`).join('')}
    </section>

    <footer class="foot nd-foot">
      <p>${SOUNDCLOUD ? "The music plays in SoundCloud's own player, from the artists' pages there. SoundCloud and the artists don't endorse this site." : "The songs play from YouTube, almost all from official uploads, which can carry YouTube's adverts."} The people on stage are digital performers dressed in each artist's style; their faces are made up. <a href="about">Questions and answers</a></p>
      <p class="credits">Crowd: <a href="https://github.com/microsoft/Microsoft-Rocketbox" target="_blank" rel="noopener">Microsoft Rocketbox</a> (© 2020 Microsoft, <a href="licenses/rocketbox.txt" target="_blank" rel="noopener">MIT licence</a>). Performers' clothes and moves: <a href="licenses/credits.txt" target="_blank" rel="noopener">their makers</a>. Song timing: <a href="https://lrclib.net" target="_blank" rel="noopener">LRCLIB</a>. Built with three.js.</p>
    </footer>
  </div>`;
}

/** the act whose own page this address is, if any */
export function actAt(path: string): number | null {
  const s = decodeURIComponent(path).split('/').pop()!.replace(/\.html$/, '');
  const i = s ? SPOTIFY_ARTISTS.findIndex((a) => slug(a.name) === s) : -1;
  return i < 0 ? null : i;
}
