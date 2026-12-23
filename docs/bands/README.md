# Performers: what each show is based on

The people on stage are original characters: photo-textured people from Microsoft Rocketbox (MIT
licence). The recipes here (`<id>.json`, the DJs' `dj-<name>.json`) choose a person near each artist's age
and build, and give them that artist's hair, beard, hat, glasses and stage clothes, as widely known. The
faces are not the artists', and no tattoos or logos are copied. Queen wear what they wore in the
Montreal film of 1981: https://youtu.be/_uVb7Ju8VQk
What is real is the line-up (who sings, who plays what) and how the band performs.

Rebuild a character with `bash scripts/build-bands.sh <id>` (its header says what it needs), then
`node scripts/pack-models.mjs`. All of them share one motion file, `moves`.

## Following the song

`public/scores/<act>.json` holds, for each track an act plays, its loudness through the song, its beat
where one can be found, when each line is sung, and where the choruses are: times only, never the words.
From these the singer's mouth moves only on sung lines, rapped lines go to the band's rapper, the lead
guitarist comes to the front in long loud breaks, the drummer rests in quiet parts, and the cameras and
screens go to whoever leads. For a new track the browser works out the same thing when it starts.

A line sung out loud (against the song's other lines, or in the chorus of a record mastered to one steady
level; `loudLines` in `src/audio/score.ts`) stops the singer where they are: face up, mouth wide. The mouth
follows the syllables of each line, spread over the time it is sung.

What this can't know: which instrument has a break (it's given to the lead guitar unless the title says
"drum solo"), and exactly when each syllable falls. Rapped lines are told from sung ones by how fast they go.

Rebuild after changing what an act plays: edit `src/config/setlist.json`, then run
`scripts/songs/build-scores.ts` (its header says how).


## Backed by a source

| Band | On our stage | Source |
| --- | --- | --- |
| Linkin Park | The line-up with Chester Bennington, at Milton Keynes in 2008: lead singer, second vocalist who raps and plays keys, lead guitar, bass, turntables, drums | [Road to Revolution](https://en.wikipedia.org/wiki/Road_to_Revolution:_Live_at_Milton_Keynes) |
| Linkin Park | The singer bounds from one side of the stage to the other all show | [PopMatters on the same concert](https://www.popmatters.com/70043-linkin-park-road-to-revolution-live-at-milton-keynes-songs-from-the-2496063521.html) |
| Linkin Park | The two vocalists cross the stage and trade verses | [Rolling Stone, 2012](https://www.rollingstone.com/music/news/linkin-park-emote-hard-on-last-show-of-tour-with-incubus-20120911) |
| Linkin Park | The crowd sings along with the singers (at that concert, during one song) | [Road to Revolution](https://en.wikipedia.org/wiki/Road_to_Revolution:_Live_at_Milton_Keynes) |
| Imagine Dragons | The singer hits a huge drum on the loudest parts | [Daily Bruin, 2015](https://dailybruin.com/2015/09/29/concert-review-imagine-dragons-shares-songs-stories-with-fans-at-hollywood-palladium) (an earlier tour) |
| Queen | Singer moves between piano and mic, leads the crowd in call and response | [Live Aid performance](https://en.wikipedia.org/wiki/Queen%27s_performance_at_Live_Aid), [History](https://www.history.com/articles/freddie-mercury-queen-live-aid-performance-1985) |
| Queen | The mic on half a stand | [Microphone stand](https://en.wikipedia.org/wiki/Microphone_stand) |
| Coldplay | Crowd wristbands lit in time, confetti | [Tour page](https://en.wikipedia.org/wiki/Music_of_the_Spheres_World_Tour) |
| Black Sabbath | Singer performs seated on a throne; the original four | [Uncut, 2025](https://www.uncut.co.uk/reviews/black-sabbath-back-to-the-beginning-villa-park-july-5-2025-150377/) |
| Black Sabbath | Left-handed guitarist | [Wikipedia](https://en.wikipedia.org/wiki/Tony_Iommi) |
| AC/DC | Rhythm guitar and bass stay by the amps and walk to their mics for the choruses | [Louder, 2024](https://www.loudersound.com/reviews/the-comeback-few-expected-but-everyone-wanted-acdcs-power-up-tour-the-first-review) |
| AC/DC | Lead guitarist never stops moving, duckwalks | [Louder, Lisbon](https://www.loudersound.com/reviews/ac-dc-live-review-lisbon-passeio-maritimo-de-alges) |
| Metallica | Members move between several mic stands | [PLSN, 2023](https://plsn.com/archives/august-2023/metallica-m72-world-tour/) |
| Metallica | Bassist's very low stance | [Guitar World](https://guitarworld.com/news/robert-trujillo-crab-walk) |
| Guns N' Roses | 2025 line-up: two guitars, bass, two keyboards, new drummer | [Members](https://en.wikipedia.org/wiki/List_of_Guns_N%27_Roses_members), [Rolling Stone, 2025](https://au.rollingstone.com/music/music-news/guns-n-roses-kick-off-2025-world-tour-unveil-new-drummer-76191) |
| Foo Fighters | 2025 line-up with the new drummer | [Blabbermouth, 2025](https://blabbermouth.net/news/watch-foo-fighters-play-first-concert-with-new-drummer-ilan-rubin) |
| Red Hot Chili Peppers | Long jams between songs, bouncy bass playing | [The Current, 2023](https://thecurrent.org/feature/2023/04/10/red-hot-chili-peppers-the-strokes-king-princess-concert-review-minneapolis) |

### Rap

| Act | On our stage | Source |
| --- | --- | --- |
| Eminem | Abu Dhabi, 7 December 2024: his hype man (Denaun "Mr. Porter" Porter), his DJ (The Alchemist) and a live band behind; he wore a T-shirt | [The National, review](https://www.thenationalnews.com/arts-culture/music-stage/2024/12/07/eminem-is-up-to-speed-on-third-night-of-abu-dhabi-f1-concerts), [Denaun Porter](https://en.wikipedia.org/wiki/Denaun_Porter) |
| JAY-Z | Timbaland on keys, a DJ, a drummer and one guitarist and bassist; all in black, a black leather cap and gold chains | [NOW Toronto](https://nowtoronto.com/music/jay-z-at-the-air-canada-centre), [Rolling Stone](https://www.rollingstone.com/music/music-news/jay-z-brings-new-material-to-life-at-magna-carter-tour-kickoff-244115/) |
| Kendrick Lamar | Dancers in red, white and blue; cap worn backwards, leather varsity jacket, pale flared jeans | [Boston.com](https://www.boston.com/sports/nfl/2025/02/09/what-kendrick-lamar-wore-for-the-super-bowl-lix-halftime-show/), [Grazia](https://graziamagazine.com/us/articles/kendrick-lamar-super-bowl-2025-halftime-look/) |
| Nas | DJ Green Lantern and a five-piece band | [Westword](https://www.westword.com/?p=40613291), [Bay State Banner](https://baystatebanner.com/2012/11/14/nas-stuns-hill-struggles-at-house-of-blues-show) |
| 2Pac | On stage with the Outlawz; black shirt over a white top, white trousers, a big chain | [Live at the House of Blues](https://en.wikipedia.org/wiki/Live_at_the_House_of_Blues_(Tupac_Shakur_album)) |
| The Notorious B.I.G. | Puff Daddy and Lil' Cease beside him (London, March 1995), DJ Big Kap at the decks (Summer Jam 1995) | [Passion of the Weiss](https://passionweiss.com/2013/03/22/the-notorious-b-i-g-puff-daddy-live-in-hammersmith-palais-march-1995), [The FADER](https://www.thefader.com/2011/05/05/video-notorious-big-throws-a-water-bottle-at-dj-big-kap-live-in-san-francisco-1995) |
| Lil Wayne | A DJ and a live drummer | [The Guardian's review](https://www.inkl.com/news/lil-wayne-concert-review-chaotic-but-charismatic-race-through-greatest-hits) |
| Drake | Alone on a bare stage, no band and no dancers | [The Philadelphia Inquirer](https://www.inquirer.com/entertainment/music/drake-its-all-a-blur-tour-review-meek-mill-philadelphia-21-savage-lil-yachty-20230802.html) |
| Snoop Dogg | A live band and a DJ; dressed all in khaki | [Westword, March 2012](https://www.westword.com/music/review-snoop-dogg-at-the-fillmore-3-2-12-5702813/) |
| Nicki Minaj | A live band and dancers, everything pink | [Houston Press](https://www.houstonpress.com/?p=360119), [the tour's looks](https://blackamericaweb.com/playlist/heres-every-look-from-nicki-minajs-pink-friday-2-tour-kick-off-concert/) |
| 50 Cent | Tony Yayo and Uncle Murda beside him, a DJ and live band, confetti | [Dallas Observer](https://www.dallasobserver.com/?p=40583811), [tour page](https://en.wikipedia.org/wiki/The_Final_Lap_Tour) |

#### How each rapper holds the stage

`flow` in `src/config/bands.ts`. What the reviews say is on the left; the exact hand shapes are ours, chosen to fit
(no review describes them one by one).

| Rapper | What the sources say | What ours does |
|---|---|---|
| Eminem | "pacing the stage" ([Exclaim!](https://exclaim.ca/music/article/eminem-live_from_new_york_city)), bouncing around at the end with his hype man at the front beside him ([GoldenPlec](https://www.goldenplec.com/live-reviews/eminem-at-slane-castle-review/)), down on one knee with his head in his hand after "Lose Yourself" ([NBC](https://www.nbcbayarea.com/news/local/dr-dre-snoop-dogg-open-2022-super-bowl-halftime-show/2810784/)), heart signs with his arms over his head ([Korea Times](https://www.koreatimes.co.kr/lifestyle/arts-theater/20120820/eminem-live-pure-genius-even-if-for-just-1-hour)) | side to side without rest, leaned over the mic, fast chopping and pointing hand, jumps on the loud parts, kneels with a bowed head, makes the heart in the quiet parts |
| JAY-Z | "marching from stage right to stage left" for two hours, no frills ([NOW Toronto](https://nowtoronto.com/music/jay-z-at-the-air-canada-centre/)); "loose, ambling", playing up to each section of the crowd ([Complex](https://www.complex.com/music/2017/11/jay-z-4-44-tour-review)); the shoulder brush of his own song ([Wikipedia](https://en.wikipedia.org/wiki/Dirt_off_Your_Shoulder)) | an upright walk across, a few bars to each part of the crowd, small hand moves, brushes his shoulder in the breaks |
| Kendrick Lamar | moves "methodically", hunched over and bouncing along ([Complex](https://www.complex.com/music/a/andre-gee/kendrick-lamar-big-steppers-tour-review)); subtle, robotic motions ([NME](https://www.nme.com/reviews/live/kendrick-lamar-live-in-paris-review-setlist-photos-3334482)) | bent low, few steps, one held shape on each beat, does the dancers' figure in the breaks |
| Nas | back and forth across the whole stage ([Exclaim!](https://exclaim.ca/music/article/nas-concert-review-ottawa-bluesfest-july-14)); "calm confidence" ([Colorado Symphony](https://coloradosymphony.org/review-nas-performs-with-the-colorado-symphony-and-tone-nwigwe-at-red-rocks)) | calm, wide walks, asks for hands |
| 2Pac | "paces back and forth" ([VICE](https://www.vice.com/en/article/3-of-the-all-time-best-performances-by-tupac-shakur/)), "stalked the stage" ([Big Picture Big Sound](https://www.bigpicturebigsound.com/Tupac-Live-at-The-House-of-Blues-Blu-ray.shtml)) | the fastest pacing, big hands, jumps |
| The Notorious B.I.G. | "barely moves", and turns to Puff for a line ([A.V. Club](https://www.avclub.com/see-notorious-b-i-g-s-powers-on-full-display-in-his-fi-1798258889)) | stays put, nods, one small low hand, turns to Puff; the others do the moving |
| Lil Wayne | "one large, spasming muscle, all boundless energy" ([Shepherd Express](https://shepherdexpress.com/music/concert-reviews/lil-wayne-w-rick-ross-marcus-amphitheater/)) | sprints and stops, bounces low, the highest jumps, a new hand move every two beats |
| Drake | "ran across the stage like a star athlete", "running and jumping in circles" ([The AU Review](https://www.theaureview.com/music/live-review-drakes-audio-visual-live-show-is-something-to-behold-even-for-the-non-fan/)) | does just that |
| Snoop Dogg | "sauntered", "all elbows with tiny little shoulder shrugs", asks for hands in the air ([Inquirer](https://inquirer.com/entertainment/snoop-dogg-philadelphia-fillmore-concert-review-20200119.html)); his footwork at the Super Bowl ([theGrio](https://thegrio.com/2022/02/13/super-bowl-lvi-halftime-show-brings-hip-hop/)) | the slowest walk, elbows and shoulders rolling, heel-and-toe footwork in the breaks |
| Nicki Minaj | "sings, raps, dances" ([KQED](https://www.kqed.org/arts/13953284/nicki-minaj-review-oakland-arena-pink-friday-2-tour)) with dancers in formation | shifts with her dancers, does their figure between lines |
| 50 Cent | nodding and smiling at the crowd, "sauntered" ([XXL](https://www.xxlmag.com/50-cent-g-unit-official-reunion-show-review/)); jumping with the music ([Gulf News](https://gulfnews.com/amp/story/general%2Fa-big-bang-50-cent-live-in-dubai-1.219097)) | a slow walk, the deepest nod, jumps on the loud parts |

## Our own staging, not claimed as fact

- Rap: the bands' musicians aren't named in these reviews, so they are session players (`rp-*`) that
  several acts share. The hype man's habits (doubling the ends of lines, keeping hands up) and the dancers'
  steps are ours. So are 2Pac's bandana, Biggie's sweater, cap and shades and Snoop's braids: their
  best-known looks, not checked against those very nights. Eminem's show also had more players, Lil
  Wayne's a choir, Nas's horns: not on our stage.

- Where each player stands, how far they roam, and how hard each band nods its head.
- How singers lean into a line, step up to the edge for it and use the free arm, and how players shift their weight.
- The Guns N' Roses singer running the stage: widely said, but no source was found.
- Guitar and bass colours, and the exact clothes (typical ones for each artist, Queen's from the film above).
- Metallica played this tour in the round. Here every band plays our one front stage.
- Linkin Park's second vocalist also played rhythm guitar at that concert; ours raps and plays keys only.
- Moves follow each song's own timing (above), but they are not copied from a recording of the band.
