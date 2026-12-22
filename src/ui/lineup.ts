import { SPOTIFY_ARTISTS, categoryOf } from '../config/spotify';

/** The in-show lineup: one plain row per act, with a thin bar in its stage colour (no photos of real people). */
export function lineupCards(role: 'option' | 'button' = 'option'): string {
  return SPOTIFY_ARTISTS.map((a, i) => `
        <button class="lineup-card${a.tribute ? ' is-tribute' : ''}" ${role === 'option' ? 'role="option" aria-selected="false"' : ''} data-artist="${i}" data-of="${categoryOf(a)}" style="--c1:${a.look.palette[0]};--c2:${a.look.palette[1]};--c3:${a.look.palette[2]}">
          <span class="lc-text"><b>${a.name}</b><span class="lc-genre">${a.genre} · ${a.tribute ? 'tribute' : a.set}</span></span>
          <span class="lc-now">Playing</span>
        </button>`).join('');
}
