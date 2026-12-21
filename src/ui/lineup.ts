import { SPOTIFY_ARTISTS } from '../config/spotify';

/** Lineup cards: the act's own stage colours as abstract art (no photos of real people). */
export function lineupCards(role: 'option' | 'button' = 'option'): string {
  return SPOTIFY_ARTISTS.map((a, i) => `
        <button class="lineup-card" ${role === 'option' ? 'role="option" aria-selected="false"' : ''} data-artist="${i}" style="--c1:${a.look.palette[0]};--c2:${a.look.palette[1]};--c3:${a.look.palette[2]}">
          <span class="lc-art" aria-hidden="true"><span class="lc-no">${String(i + 1).padStart(2, '0')}</span>${a.tribute ? '<span class="lc-tribute">Tribute</span>' : ''}<span class="lc-eq"><i></i><i></i><i></i><i></i></span><span class="lc-now">Now playing</span></span>
          <span class="lc-text"><b>${a.name}</b>${a.tribute ? '<span class="sr"> (tribute)</span>' : ''}<span class="lc-genre">${a.genre}</span><span class="lc-set">${a.set}</span></span>
        </button>`).join('');
}
