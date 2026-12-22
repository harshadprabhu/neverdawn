# NEVERDAWN — virtual festival

A free, browser-based 3D electronic music festival. Phase 1: one complete concert.

## Run it
```
npm install
npm run dev        # local dev server
npm run build      # static build in dist/ (three.js loads from jsDelivr via the import map)
node --experimental-strip-types tests/analyzer.test.ts   # music-analysis test
```

## Live site and deploys
Live at **https://neverdawn.live**, hosted on Cloudflare Pages (project `neverdawn`, also https://neverdawn.pages.dev).
Every push to `main` is built by Cloudflare (`npm run build`, output `dist`, Node 22 from `.nvmrc`) and goes live in about two minutes.

## Stack and why
| Layer | Choice | Why |
|---|---|---|
| Language / build | TypeScript + Vite | typed, fast, static output that any CDN can host |
| 3D | three.js (r187), custom GLSL shaders | full control of instancing and audio-reactive shaders |
| UI | plain TypeScript DOM (no framework yet) | tiny, instant homepage; React/R3F can wrap the engine later without rewriting it |
| Audio | Web Audio API | one central graph for every music source |
| Music | original generative set synthesised in the browser | no licensing issues, real musical structure to react to |

R3F/Drei were evaluated and not used for phase 1: the crowd is a single GPU-instanced shader draw call and the engine is framework-free so that the multiplayer layer (phase 4) can drive it directly.

## Architecture
```
src/
  audio/
    AudioEngine.ts    one engine per page: sources → analyser tap → presets (EQ, compressor, width, ambience) → volume
    GenerativeSet.ts  original music: kick, clap, hats, rolling bass, arp, pads, stabs, risers, impacts; real arrangement
    Analyzer.ts       FFT bands, adaptive normalisation, beat detection, tempo, energy, sections (groove/build/drop/breakdown)
    presets.ts        6 listening presets (real DSP settings)
  engine/
    FestivalEngine.ts renderer, bloom, frame loop, adaptive quality, disposal
    show.ts           shared uniforms every shader reads (music + palette + light pools + flash limiter)
    Stage.ts          platform, LED wall + side screens (LED shader), portal arches, trusses, barrier, floor, sky
    Booth.ts          players (jog wheels, screens), mixer (knobs, faders, crossfader, meters), monitors
    Performer.ts      original DJ character, IK arms/legs, gesture choice from the music
    Crowd.ts          instanced dancers, per-person look/style/tempo, shader-posed body parts, two LODs
    Lighting.ts       moving heads + volumetric beams, lasers, floor/crowd light pools, stage lights
    Particles.ts      haze, CO2 jets on drops, confetti
    Speakers.ts       original unbranded PA (line arrays, subs with moving cones, side fills)
    CameraRig.ts      free look around your spot, cinematic beat-cut shots, booth view
  ui/  home.ts, heroScene.ts (3D Sun Gate homepage), heroCanvas.ts (2D fallback), experience.ts (HUD), prefs.ts
```

## Rules this build follows
- No real DJ names or likenesses: NOVA VEX is an original fictional performer.
- No Dolby / HARMAN / Bose names, logos or claims. Speakers are original and unbranded. Presets are our own stereo DSP.
- Only original music (generated) or the visitor's own file, which never leaves their device.
- No accounts, payments, API keys or secrets in this phase.
- Flashes are limited to at most ~3 per second, with a "Reduce flashing lights" switch (on by default if the OS asks for reduced motion).

See FEATURES.md for the honest status of every feature and docs/ROADMAP.md for phases 2–6.

## Round 2 notes
- Characters: GLB sources live in `assets-src/models`. `npm run build` first runs `scripts/pack-models.mjs`, which wraps each GLB as base64 JSON in `public/models` (claude.ai doesn't serve .glb). Credits in `docs/ASSETS.md`.
- Crowd: `src/engine/RealCrowd.ts` bakes each character's clips into a bone-matrix texture and skins instances on the GPU; far dancers are animated impostor cards from an atlas rendered at load.
- DJ: `src/engine/RealPerformer.ts` plays dance clips and uses two-bone IK so hands land on the decks.
- Spotify: `src/config/spotify.ts` lists 10 artist IDs for the official embed. While Spotify plays, `src/audio/AutoPilot.ts` drives the show; Spotify audio is never analysed.
- Music: Audius (ad-free, analysed live) and YouTube. YouTube's sound can't be analysed, so for those songs the show follows a small timing file per act (`public/scores`: loudness, beat, when lines are sung). See `docs/bands/README.md`.
- Tests: `npm test` runs everything in `tests/`.
