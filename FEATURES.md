# Feature checklist (phase 1 + round 2)

Legend: ✅ implemented · 🧪 tested · 🟡 partial · 🧱 placeholder · 🔜 future phase

Testing so far: TypeScript type-check and production build pass; the music analysis has an automated test
(tests/analyzer.test.ts: 239 of 240 beats found, 126 BPM, both drops detected on the right bar, sections correct).
The 3D scene has NOT yet been watched on a real screen by us: the build environment has no browser.
First on-device check is on a real phone.
Round 2 adds tests/characters.test.ts: the crowd's baked GPU skinning matches three.js skinning to 8e-8 m, and the DJ's hands land on the fader and jog with 0.000 m error.

| Feature | Status | Notes |
|---|---|---|
| Homepage: hero, Enter button, headliner card, modes, music/sound info | ✅ | 2D animated background; 3D loads only after Enter |
| Guest entry, no sign-up | ✅ | |
| Original generative music set with intro/build/drop/breakdown | ✅ | Neon Horizon, 126 BPM, A minor, loops with new chord progressions |
| Play your own audio file | ✅ | decoded locally, same analysis and presets |
| Central Web Audio engine, single instance | ✅ | |
| Music analysis: bands, beats, BPM, energy, sections | ✅🧪 | automated synthetic-arrangement test |
| 6 listening presets that change the DSP | ✅ | EQ, compressor, stereo width, ambience, level trim |
| Stage: platform, LED wall, side screens, 6 portal arches, trusses, barrier, sky, skyline | ✅ | |
| LED content switches with the music section | ✅ | tunnel / spectrum / text / plasma |
| Original DJ performer (NOVA VEX) | ✅ | round 2: realistic rigged human (CC0 MakeHuman body via ara3d), real dance clips; old stylised DJ kept as fallback |
| DJ gestures on real equipment (jog, scratch, filter, EQ, fader, crossfader, hands up, point, clap) | ✅ | IK hands land on the controls; knobs/faders move |
| DJ booth equipment with spinning jogs, screens, meters from the real signal | ✅ | |
| Crowd: thousands of realistic dancers to the horizon | ✅ | round 2: 13 CC0 human models, GPU-skinned instancing near you (220–2,400), animated impostor cards far away (3,500–32,000) |
| Crowd reacts: calm sway, groove, build-up arms, drop jumps | ✅ | driven by analysis uniforms |
| Crowd LOD (detailed near you, light far away) | ✅ | |
| Moving heads with volumetric beams, floor + crowd light pools | ✅ | |
| Lasers driven by high band and section | ✅ | never aimed below head height |
| Haze, CO2 jets on drops, confetti on alternate drops | ✅ | |
| Fireworks and flame jets on drops | ✅ | round 2; off with Reduce flashing |
| Outer LED wings beside the stage | ✅ | round 2; original design, no festival replica |
| Original unbranded speaker system, subwoofer cones pump with bass | ✅ | |
| Free-look camera around your spot (drag, swipe, wheel, pinch, keys, inertia) | ✅ | |
| Cinematic camera (beat-cut shots, crane on drops) | ✅ | |
| Booth view | ✅ | full DJ mode is phase 2 |
| Graphics Auto/Low/Medium/High/Ultra + automatic step-down below 30 fps | ✅ | |
| Bloom post-processing (medium and up) | ✅ | |
| Reduce flashing lights, flash rate limit | ✅ | |
| Full screen, keyboard shortcuts, idle-hiding controls for TV | ✅ | full screen may be blocked inside the claude.ai viewer |
| Preferences saved in this browser | ✅ | |
| Characters as rigged GLB models | ✅ | round 2; packed as base64 JSON because claude.ai doesn't serve .glb |
| More performers, one original genre-styled performer per stage | 🔜 | next round |
| Full DJ mode and Music (visualiser) mode | 🔜 | phase 2 |
| Spatial (HRTF) audio and device-specific processing | 🔜 | phase 2 |
| Join the Crowd avatars, VIP queue | 🔜 | phase 3 (needs a real-time server) |
| Sign-in, profiles, private parties, multiplayer | 🔜 | phase 4 |
| Spotify: 10 top-artist picks in the Music panel | 🟡 | official Spotify embed player. Inside claude.ai the embed is blocked by the page rules, so it falls back to an Open in Spotify link; the in-page player needs the festival on its own website. While Spotify plays, the show runs on its own beat clock: Spotify's rules forbid analysing or syncing to its audio |

## Round 3 (Neverdawn, 21 Dec 2026)
| Feature | Status | Notes |
|---|---|---|
| Renamed to NEVERDAWN, hosted on GitHub Pages | ✅ | now at neverdawn.live; Spotify player works in-page there |
| Festival-scale mainstage (Sun Gate ring, halo arcs, 8 facade towers, spires) | ✅ | about 150 m wide, 64 m tall; original design |
| Festival-size speaker hangs on masts, subwoofer walls | ✅ | unbranded |
| Live camera feed of the DJ/crowd on the side screens | ✅ | off on Low quality |
| Beam fans (up, cross, V, sweep patterns) along the stage line and towers | ✅ | beams stay ≥35° above the horizon |
| Follow spot, coloured back light, performers' shadows | ✅ | shadows from Medium up |
| Polished stage floor that mirrors the show, low smoke, spark fountains | ✅ | reflection and smoke from Medium up; on a slow device the reflection and shadows go first |
| Singers and players move with the song (lean, step up to the edge, free arm, weight shifts); the crowd jumps on the loud parts | ✅ | |
| Laser sheets crossing into a lattice | ✅ | lowest edge over the crowd ≈7.6 m (tested) |
| Main-screen centrepiece | ✅ | geometric light rings, sweeps and the act's name (the old figure was removed) |
| Phone lights in the crowd, LED edge lines, string lights on towers, flags | ✅ | |
| Cinematic: wide, zoom in/out, flyover, drone top-down and orbit shots | ✅ | |

## Round 4 (21 Dec 2026)
| Feature | Status | Notes |
|---|---|---|
| Spotify as a slim bar: Spotify's compact 80 px player docked at the bottom, ✕ to leave | ✅ | no big panel over the show |
| Loading shown as a thin line at the top, no box over the stage | ✅ | |
| Each of 11 artist picks puts a different original performer on stage | ✅ | body, outfit colours, generic accessory (visor, cap, halo, shades, LED band), stage colours and energy, styled on genre; no lookalikes, masks or helmets (tested: hands reach the decks for all 11) |
| Marshmello added to the Spotify picks | ✅ | |
| Round screen inside the Sun Gate: artist name, beat visuals, live camera feed | ✅ | never blank |

## Round 5 (21 Dec 2026)
| Feature | Status | Notes |
|---|---|---|
| Music from each DJ's official YouTube videos and sets in one small player (240×200, YouTube's minimum is 200×200) | ✅ | replaces Spotify and the built-in generated music; the show runs on its own beat |
| Opens with a random DJ on Enter | ✅ | |
| 11 new original performers (ara3d, CC0), each with own face, body, skin, hair and outfit, styled on the genre; loaded when picked | ✅ | replaced later: see the DJs and bands below. Tested: hands reach the decks for all 11 |
| Own audio file kept in the Music menu | ✅ | |

## Round 6 (21 Dec 2026)
| Feature | Status | Notes |
|---|---|---|
| Audio only: SoundCloud's slim 20 px player in a one-line bar at the bottom, replacing YouTube | ✅ | each DJ's own SoundCloud profile or a full set they uploaded. SoundCloud says some embedded tracks start with an audio ad (when the uploader has ads on), and SoundCloud Go tracks play as 30-second previews in embeds |

## Round 7 (21 Dec 2026)
| Feature | Status | Notes |
|---|---|---|
| 24 more crowd people (37 in all on High/Ultra, 25 on Medium, 13 on Low), varied faces, skin, hair, outfits, heights | ✅ | ara3d CC0, generated params in docs/acts/crowd*.json |
| Music bar buttons: previous, play/pause, next, random DJ | ✅ | SoundCloud widget API; past the last track it moves to the next DJ |
| Camera-like finish: softer bloom, vignette, film grain, gentle contrast | ✅ | Medium and up |
| Night clouds lit by the stage in the sky | ✅ | |

## Bug fixes (21 Dec 2026, late)
| Fix | Notes |
|---|---|
| Lights land on the beat | the beat clock no longer fires an extra, off-beat pulse each time it resyncs with the player; small drift is eased out instead of jumping up to 250 ms; it runs on real time, so slow frames don't leave it behind (tested) |
| Lights hit harder | beams jump to full on the kick and fade after it; lasers and beam fans pulse with every beat; tower lasers respect Reduce flashing |
| Stage colours keep changing | after a new track the colour rotation no longer stops |
| SoundCloud half-time tempos | a track listed at 64 BPM runs at 128, not 70 (tested) |
| DJ dances on the beat | the DJ's dance loop is locked to the beat grid, not only to its speed |
| Smoother crowd | near dancers blend between baked frames; far dancers blend between one pose per beat |
| Sharper far crowd | far-crowd sprites rendered larger (up to ~2x on Low/Medium) with anti-aliased edges and no dark fringes |
| One show at a time | tapping Enter and then a DJ quickly no longer starts two shows |

## Homepage and entrance (21 Dec 2026, late)
| Feature | Status | Notes |
|---|---|---|
| 3D homepage: the Sun Gate half sunk below the horizon, a field of dancers and phone lights, searchlights, all on the beat | ✅ | three.js, loaded on the homepage; the 2D night sky stays as the fallback without WebGL |
| Wordmark stands on the crowd's back row, measured from the 3D camera on every screen size | ✅ | |
| Scrolling lifts the camera over the crowd; hovering a DJ re-lights the gate in their stage colours | ✅ | |
| Enter: the page falls away and the camera flies through the gate | ✅ | skipped with reduced motion |
| Doors (loading): the gate's sunrise arc fills from both ends of the horizon and names who plays first; it meets at the top only when the show is ready | ✅ | |
| The gate opens as an iris onto the stage | ✅ | |

## Crowd, cinematic shots and views (21 Dec 2026, night)
- Black blot and eagle-view white-out fixed: laser and beam shaders clamp their inputs, so bloom never receives infinite light.
- Crowd picks which spots get full 3D people from where the camera is and what it sees; cards only fill the distance. Cards tilt toward high cameras, and the 3D crowd gets light from above, so both look the same from the air.
- Cinematic zoom-out no longer films the back of the sound desk tower (several black seconds); the zoom-in clears the tower and the flags.
- Camera views sit on a slim rail on the right edge of the festival screen (Free, Cinema, Eagle, Booth), on every device, instead of inside the menu.

## Seasons (every year, from the visitor's own clock and time zone)
- Christmas, from Christmas Eve (24 December) to 30 December: snow falls over the homepage and through the festival (it follows the camera, so every view has it), a Merry Christmas pill, and MERRY CHRISTMAS on the stage screens once a minute.
- New Year, from New Year's Eve (31 December) to 2 January. On New Year's Eve: a countdown pill to local midnight on the homepage and the festival; the last ten seconds are counted out big on screen and on every stage screen; at midnight Happy New Year with fireworks and the crowd's roar while the DJ keeps playing. 1 and 2 January keep the greeting.
- Preview any time: `?season=christmas`, `?season=newyear`, `?season=none`, or `?nye=30` to pretend midnight is 30 seconds away. Dates are in `src/season.ts`.

## Visits and here-now counters (homepage)
- Under the Enter button: "N here now" with a live dot, and "N visits so far". No server of our own: the free Abacus counting service (abacus.jasoncameron.dev), no account or key. A visit is counted once per browser session; each open tab pings a per-minute counter once a minute, and here now is the larger of the last complete minute and this one. The dev server counts under its own name (`neverdawn-dev`), the live site under `neverdawn-live`. If the service is unreachable the line stays hidden. Code: `src/ui/counters.ts`.

## Hosting (21 Dec 2026)
- Live at **neverdawn.live** on Cloudflare Pages (project `neverdawn`, also neverdawn.pages.dev). Cloudflare builds from this repo's `main` branch on every push (`npm run build`, output `dist`, Node 22 from `.nvmrc`), so the repo can be private.
- GitHub Pages and its deploy workflow are retired.

## Smooth entrance and dancing to the music (21 Dec 2026, late night)
- Entering no longer freezes on the iris for about two seconds. The cause was the browser compiling every shader and unpacking all the 3D people at once, on the same thread that plays the iris. Shaders now compile in the background (`compileAsync`), and the people are unpacked only after the iris has finished, three at a time, one per frame.
- If the stage still is not ready when the doors open, a buffering scene shows instead of a still frame: a sweeping light arc over a pulsing horizon, and short lines that cycle (Soundcheck, Aiming the lasers, Warming up the crowd, Almost showtime). It runs on the graphics card's compositor, so it keeps moving even while the page is busy.
- Everyone dances only while music plays. Pause and the DJ, the performers and the whole crowd stop and stand easy, breathing; press play and they all start again on the beat. A late progress message from SoundCloud after a pause no longer restarts the show.
- Space plays and pauses the SoundCloud player too, not only the built-in sound.

## Rap (22 Dec 2026)

- Eleven acts, 25 songs each: Eminem, JAY-Z, Kendrick Lamar, Nas, 2Pac, The Notorious B.I.G., Lil Wayne, Drake, Snoop Dogg, Nicki Minaj, 50 Cent. "Rap" sits next to DJs and Bands.
- Each with who really stood on stage at the show named on the site: hype men, DJ, live band or dancers. Sources: `docs/bands/README.md`.
- The rapper's free hand talks along on every line. Hype men double the ends of lines and keep hands up; dancers move in step.
- 34 new performers with each artist's hair, beard, build, clothes and chains; faces original.

## Rock bands (22 Dec 2026)

- Nine bands with their real live line-ups, played by original characters: Linkin Park, Imagine Dragons, Queen, Coldplay, Black Sabbath, Metallica, Guns N' Roses, Foo Fighters, Red Hot Chili Peppers. Sources: `docs/bands/README.md`.
- Linkin Park is a tribute to Chester Bennington: the 2008 line-up with an original male singer, playing In the End, Numb and What I've Done.
- Pick DJs or Bands on the homepage or during the show. Only the chosen act downloads, and the browser keeps it.
- Measured over 3 minutes of music per band: hands stay on the guitar and bass necks, players stay upright and keep clear of each other.
- The players are photo-textured people (Microsoft Rocketbox, MIT) near each musician's age and build, in plain clothes. They are not copies of the musicians' faces.
- Hands close round mics, sticks and guitar necks, press on the keys, and stay there while they move. Guitars hang from straps.
- The show follows the song. Mouths move only while a line is sung; rapped lines go to the rapper; in long loud breaks the lead guitarist comes to the front and the cameras and screens follow. 24 of the 25 songs have sung-line times (Animals has none). Which instrument has a break isn't known from the data, so it goes to the lead guitar unless the title names a drum solo.
- Linkin Park's screens read LOVE YOU CHESTER.

## The set and the front row (22 Dec 2026)

- Up to 25 of each act's best-known songs, from official YouTube uploads (`src/config/setlist.json`). When an act's last song ends, the next act comes on; songs that YouTube blocks are skipped.
- Front: a fifth view, from a crane over the front rows. It opens on the whole stage, glides in until the performers are twice the size with all of them still in frame, and out again; it waits while someone drags or zooms. With "reduced motion" set on the device it stands still.

## Music (22 Dec 2026)
- The 21 DJs and bands play full songs from official YouTube uploads (`src/config/setlist.json`), up to 25 each, in our own small player: song, progress as a string of stage lights, shuffle, previous, play, next. YouTube's video is hidden at the owner's request; YouTube may still play its adverts.
- Next, previous and shuffle stay within the act; shuffled, every song plays once before any repeats. A song its label blocks in the visitor's country is skipped.
- SoundCloud's player is still in the code, switched off (`src/config/soundcloud.ts`).

## New performers with a mind of their own (25 Dec 2026)
- All 93 bands' people, rappers and DJs are new, built in Blender from MakeHuman: skin the light goes into, wet eyes, strands of hair and beard, real cloth. Faces are nobody's. Phones get a light copy of each (`bands/lite`).
- Every performer has a brain (`src/engine/brain.ts`): temperament, heat, breath, boredom, which part of the crowd was left out. It chooses what to do next; nothing follows a list.
- Bodies follow 50 long recordings of real people instead of short loops (`src/engine/mover.ts`): the engine finds the moment that best goes on from where the body is, so starts, stops and turns are a person's own. Feet stay planted; people walk round each other.

## Singing (22 Dec 2026)
- A music video often opens with a scene before the song. The lyrics database files the record's times under the video's length too, so the words came early (In Da Club: 43 s). The builder now compares every timing with the record's and takes the one made for the video; it lists the videos where only the record's times are known. 106 of those songs now play the artist's official album audio on YouTube (their "Topic" channel), which starts where the record does; the music video stays as the spare (third entry in setlist.json) and plays if the audio is refused somewhere.
- The voice comes in about 0.2 s after a lyric's written time (measured on 136 songs), so the lips wait for it. Long notes are held open to their end. The head goes up only on long loud notes; the rapper's free hand moves on the beat through the whole verse.
- Lips make the sounds of the words, from a pronouncing dictionary: seven vowel shapes, glides, and the consonants an eye can read (m b p, f v, w r, s sh ch, t d n l th), before and after the vowel. Brows, cheeks, nose, eyelids and gaze move too, the skin folds with them, and each artist has a usual expression.
- Every artist moves their own way: 79 short recordings of real people's movement (walks, runs, stances, talking with the hands, dancing, boxing, kicks, jumps). The signature ones match what reviews say of each artist (docs/bands/README.md); the rest are shared out so that no two people in an act have one in common and nobody does the same thing twice running (`src/engine/moves.ts`).
- Bodies behave like bodies (`src/engine/life.ts`): the weight goes from leg to leg, feet stay where they stand and step after the body, the chest goes with the hands, the eyes find someone and the head follows, a breath comes before each line, and everyone is a little behind the beat by their own amount.
- Hands work like hands (`src/engine/hands.ts`): ten hand shapes with moving fingers; a wrist never bends more than 60 degrees up or down or 24 to the side, the arm gives way instead; the forearm turns along its whole length (three extra bones a side); a singer's free hand stays off the face. A DJ's fingertips, not the wrist, reach the platter, fader or knob (2.7 cm off on average, 7.5 at worst, while scratching). `tests/wrists.test.ts` measures all of it.
- Faces are not empty between lines (`src/engine/Face.ts`): every one to four seconds something else crosses them (brows, a smile, effort, lips pressed together, eyes narrowed), fitted to the artist's usual mood. The faces themselves are generic: a likeness only comes from an artist's own approved model.
- The big screens show a smooth, sharp picture instead of LED dots.
- Sing along: each word turns yellow as it is sung, in reading order, also when a line takes two rows. A line starts at its written time; the words inside it go by the syllables, together with the singer's lips.
- On a loud line the singer stops, faces the crowd, tips the head back and sings with the mouth wide. Loud is measured against the song's other lines, or it's the chorus where a record keeps one steady level.
- DJs sing along too, chin up on the loud lines.
- Drum strokes, fills and the bass-drum foot land on the song's beat where one could be found, harder where the record hits harder. Cameras go to the drummer or the strings when they lead.

- Eagle view sweeps in front of the stage instead of circling the grounds, so the stage stays in the picture, also on a phone held upright.

| Everyone on stage | |
| --- | --- |
| DJs and bands in their own style | photo-real people with each artist's hair, beard, hat, glasses and clothes; faces original (docs/bands/README.md) |
| Queen as in Montreal, 1981 | "We Will Rock You" plays that concert's video, running on into "We Are the Champions" |
| Sing along | on/off switch in the player: the words light up as they are sung |
| The name at the top | opens the lineup, to change the artist, the song, or between DJs, bands and rap |
| Support us | on the front page: UPI QR code to scan or download, the UPI ID to copy |

## Search engines and answer engines (22 Dec 2026)

`npm run build` ends with `scripts/seo/pages.ts`, which writes, from the lineup itself:

- the homepage's markup into `index.html`, so it can be read without JavaScript;
- a page per act (`/eminem`, `/queen`): the same homepage with that act on, their songs and line-up below;
- `/about`, questions and answers, linked from the footer;
- titles, descriptions, link previews (`public/og`), schema.org data, `sitemap.xml`, `robots.txt`, `llms.txt`.

The icon is the N and D of the wordmark. The published code is minified, without source maps.
