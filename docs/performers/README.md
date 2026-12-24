# An artist's own performer on Neverdawn's stage

Until an artist's own model is approved, the show's stand-in keeps their place. An approved one takes over by itself: it wears the show's skeleton, so the same moves, instruments, microphones and lip-sync work, and its shape and pictures are never altered.

## What the studio delivers

One folder in `assets-src/performers/`, named after the artist's id in `src/performers/acts.ts`:

```
eminem/
  performer.json          start from performer.template.json
  desktop-high.glb
  mobile-balanced.glb
  mobile-low.glb
```

Links to shop pages, STL files, busts and photos can't be used: it has to be finished, rigged GLB files.

| Every .glb | |
| --- | --- |
| Format | GLB 2.0, textures inside (WebP, PNG or JPEG), meshopt compression allowed |
| Scale and place | metres, feet at y = 0, standing on x = 0, facing +Z |
| Skeleton | the 52 body bones of `assets-src/performers/neutral-test/desktop-high.glb`: same names, same parents, turned the same way at rest. Their lengths are the artist's own |
| Face | the 52 ARKit expressions as morph targets, made from this artist's own face, on every mesh that moves with it (skin, teeth, tongue, lashes, beard). Other names are fine if `facialMorphs` maps them |
| Mouth shapes | optional: the artist's own shapes for speech, in `visemes` |
| Sides | Left is the performer's own left (+X) |
| Parts | separate meshes for skin, `eye_L`, `eye_R`, mouth, hair, beard and clothes. The skin's material name contains `skin` |
| Raised arms | the arms go straight up over the head, and the collarbones rise with them. Look at that pose before sending: no fold on the shoulder, none under the arm. Neverdawn bends bodies 60 % with dual quaternions and 40 % linearly; there are no helper bones |
| Skin textures | colour, normal, roughness |
| Movement | none needed: the show moves everyone |

| Quality | Used for | Triangles | Largest texture | File |
| --- | --- | --- | --- | --- |
| desktop-high | the front person on a good computer | 120,000 | 4096 | 16 MB |
| mobile-balanced | good phones, and a band's other members | 45,000 | 2048 | 6 MB |
| mobile-low | everything else | 30,000 | 1024 | 2.5 MB |

All three have to be the same face with the same expressions. With them: the editable source files, a signed licence from the artist or the estate that covers this use on this site and delivery to visitors' browsers, and the name and date of whoever on their side approved the likeness.

## Putting it on stage

1. `npm run performer:check -- assets-src/performers/eminem --stamp` fills in sizes and checksums and lists what to fix. It can't tell whether the likeness is right or whether there is permission.
2. The artist's side approves: `approval` in `performer.json`, by hand.
3. Neverdawn's owner approves: `assetStatus: "approved"` for that member in `src/performers/acts.ts`, by hand.
4. `npm run build` takes it in, and says who was left out and why. When the licence's last day has passed, the stand-in returns by itself.

Git ignores these folders while the repository is public, so a licensed model can't be published by accident. The site is built from the repository: before a model can go on it, the repository has to be private and the ignore rule in `.gitignore` removed.

## Trying it

`?performer=em-vox` puts the neutral test performer (nobody real, see its `LICENSES.md`) in Eminem's place; any place in `src/performers/seats.ts` works, several with commas. Only on a computer running the project and on previews: the build of `main` leaves it out.

## How it fits together

- `src/performers/acts.ts` the roster, `seats.ts` who stands where
- `scripts/performers/` checks a delivery and packs the approved ones into the build
- `src/performers/loader.ts` loads the right file, checks it's the approved one, and falls back to the stand-in
- `src/performers/MorphFace.ts` sings: the timing and moods of `src/engine/Face.ts`, on the artist's own expressions
- `Band.ts`, `RealPerformer.ts` and `FestivalEngine.ts` only ask the loader whether there is an own model
