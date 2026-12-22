# SoundCloud player: proof of concept

Open the site with `?soundcloud` (demo music) or `?soundcloud=<track, playlist or profile link>`.
Without that word in the address nothing changes. It opens on neverdawn.live since 22 December 2026, when the site's owner confirmed having permission. The rest of the list at the end still applies.

## How it works
- `src/ui/soundcloudPlayer.ts` holds SoundCloud's own iframe and drives it through `https://w.soundcloud.com/player/api.js`.
- The iframe stays in view and uncovered. It is SoundCloud's own one-line layout (a frame 20 px high): its play button, the artist and song, and its logo, as SoundCloud draws them. Beside it we add only previous, next and a thin progress line, and the song's full name at the top of the screen.
- No audio is downloaded, extracted, proxied or analysed. The app has no SoundCloud key and calls no private address.

| Widget event | What the show does |
|---|---|
| `PLAY` then `PLAY_PROGRESS` | Lights, crowd, DJ or band start once sound is really moving, and keep to the track's position |
| `PAUSE` | Everything stops, whichever player was pressed |
| `SEEK` | The show jumps to the new position |
| new `soundId` | Title, credit and tempo change; a playlist moves on by itself |
| `FINISH` | After a single track, or the last one in a playlist, the next song loads |
| `ERROR`, or a track marked as blocked | The song is skipped |

## Limits
- SoundCloud gives no beat or audio data, so movement follows tempo and position, not the sound itself. Tempo is known only where the uploader states it; otherwise the act's usual tempo is used.
- Labels can still block a track by country or allow only a preview. The app can't change that.

## Demo music
Marked CC BY by the uploader and embeddable by anyone when checked on 22 Dec 2026: Nctrnm (HOMME, Transit, Core, Omni) and Josh Woodward (She Lost Her Wings, Memory Replaced, Bags of Water, California Lullabye).

## Terms, read 22 December 2026 (not legal advice)
Sources: [Terms of Use](https://soundcloud.com/terms-of-use), last amended 1 December 2026; [API Terms of Use](https://developers.soundcloud.com/docs/api/terms-of-use), effective 30 March 2024.

**Players and widget (Terms of Use).** Without SoundCloud's prior written consent, commercial or not, the widget may not be used:
- to gather SoundCloud content into a separate destination that substantially replicates SoundCloud, or a content service in which SoundCloud content is a material part;
- on a site or destination dedicated to a particular artist (unless you are, or represent, that artist) or to a particular genre;
- to suggest that SoundCloud or an artist endorses the site.

SoundCloud can also block a site's use of the widget at any time.

**API Terms.** These add, unless explicitly licensed:
- no on-demand service that gathers and streams content from several uploaders;
- no mixing with another service (their example is SoundCloud with YouTube);
- no pages dedicated to specific artists;
- no syncing content with a game, video or other audiovisual work without licences from the rights holders, including synchronisation licences;
- no advertising or sponsorship around the content;
- credit to the uploader and to SoundCloud, with a link back to the track.

It isn't stated whether the API Terms cover a keyless widget as well. Assume they do until SoundCloud says otherwise.

## Needed before a public launch
1. **SoundCloud's written consent** to use the widget as the music source of an interactive concert app, covering several artists, artist or genre pages, and any ads or payments.
2. **Synchronisation permission** for each track played with the 3D show, from its rights holders (usually the publisher and the label). A CC BY track already allows reuse with credit; an all-rights-reserved one doesn't.
3. **Permission to use artists' names** on acts, or neutral names as here. Names next to performers can suggest endorsement.
4. **SoundCloud alone** wherever its music plays, unless the consent allows YouTube or Audius beside it.
5. **A privacy policy**, and cookie consent where the law asks for it: SoundCloud's iframe is a third party that receives the visitor's data.
6. **Advice on public performance licences** in the countries served, from a music lawyer or the local collecting society.
