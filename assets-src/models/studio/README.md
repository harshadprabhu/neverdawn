# Studio assets (round 4)

Original, unbranded props, plus restyled crowd and DJ characters, made for Neverdawn in Blender 5.3 (headless, `bpy` from PyPI) by Claude, 21 Dec 2026.
Every prop is built from code in `src/` (no outside meshes or textures), so their licence is the project's own: free to use,
change and ship. The characters keep their source licences (see Characters below). No real brand names, logos or product designs are copied.

Mojulo 3D Studio and spi3der could not run in the build workspace (mojulo's CLI isn't installed there, and spi3der's
server is blocked by its network), so Blender was used instead.

Conventions for every file: metres, glTF Y up, **front faces +Z** (the audience side), origin as listed.
Moving parts are separate named nodes so code can drive them. `npm run build` packs these into `public/models/studio/`
like the other GLBs (pack-models.mjs walks sub-folders).

| File | Size | Triangles | Origin and scale | Named parts |
|---|---|---|---|---|
| `booth.glb` | 0.83 MB | 17.5k | floor, centre of table. Table 2.6 m wide × 0.8 m deep, top at **y = 1.00** | see below |
| `line-array-cabinet.glb` | 0.05 MB | 0.8k | front-top hinge point (centre of the front top edge). Box 1.10 w × 0.36 h × 0.60 d, back 0.72 w × 0.32 h | `LA_Cab`, `LA_Cab_Grille`, rigging links and pins |
| `line-array-hang.glb` | 0.10 MB | 10k drawn (1.7k unique: the 12 boxes share one mesh) | top of the flybar, centre. Hangs down to y ≈ −4.36 m | `LA_Flybar`, `LA_Cab01` … `LA_Cab12`. Splay between boxes (deg): 0,0,1,1,2,2,3,3,4,5,6,8 (J curve, 35° total) |
| `subwoofer-2x18.glb` | 0.16 MB | 6.3k | floor, front-centre. 1.30 w × 0.64 h (with feet) × 0.80 d | `Cone_L`, `Cone_R`: move along local +Z (forward) by up to ~0.012 m to pump with the bass. `Driver_L/R` hold rim, surround, bolts |
| `monitor-wedge.glb` | 0.03 MB | 0.4k | floor, centre. 0.62 w × 0.38 h × 0.48 d, slanted grille faces +Z and up | `Wedge_Grille` |

Scale the line-array hang uniformly (e.g. ×1.35 … ×2.25 as in `Speakers.ts` HANGS) for festival-size outer hangs.

## booth.glb parts
- `Booth` (root) → `Facade`: the LED panel on the audience side (2.48 × 0.80 m plane, UVs 0..1). It ships with a
  dot-matrix placeholder image; swap its material for `makeLedMaterial(...)` to keep the current LED shader.
- `Gear` (on the table top, y = 1.00, turned 180° so the controls face the DJ standing behind, at −Z).
  Left and right below are **the DJ's** left and right.
  - `Player_L`, `Player_R` (media players, 0.33 × 0.42 m). Inside each: `Player_X_Jog` spins about its local Y
    (jog wheel, radius 0.106 m, top surface ≈ 0.03 m above the deck plate); `Player_X_Tempo` slides along local Z
    (±0.07 m); `Player_X_Screen` (waveform image); `Player_X_Play`, `_Cue`, `_Pad1..8`.
  - `Mixer` (4 channels, 0.38 × 0.42 m). Knobs `Ch{1-4}_Gain|Hi|Mid|Low|Filter` and `Master` turn about local Y
    (use ±135°). Channel faders `Ch{1-4}_Fader` slide along local Z, range −0.035 … +0.035 m from where they ship
    (more negative local Z = further from the DJ = louder). Crossfader `XFader` slides along local X ±0.04 m.
    Meter LEDs: `Meter_L_00..14`, `Meter_R_00..14` (master), `Ch{n}_Meter_00..07` (hide or show per level).
  - `Headphones` lying on the table.
- Hand targets for IK: read world positions of `Player_L_Jog`, `Player_R_Jog`, `Ch1_Filter`, `Ch4_Filter`,
  `Ch1_Fader`, `Ch4_Fader`, `XFader` after load.

## Previews
`previews/booth-dj-view.jpg`, `previews/booth-front.jpg`, `previews/pa.jpg` (Cycles renders made in the build
workspace). These are the machine check only: nobody has looked at them in the festival yet.

## Validation
The props (booth, line arrays, sub, wedge) pass the Khronos glTF validator with 0 errors (one harmless warning on unused UVs in some).

## Rebuild
`pip install bpy` (Python 3.13), then `python -I src/booth.py OUT` and `python -I src/speakers.py OUT`.
`src/render.py file.glb out.png [azimuth elevation zoom]` renders a preview.
Characters: `python -I src/crowd.py ../people OUT` and `python -I src/djs.py .. OUT` (needs ImageMagick for WebP).

## Characters
Picture-to-3D (Hugging Face Spaces) couldn't be reached from the build workspace, so the characters are **restyles of the
project's existing characters**: same bodies, rigs, skin weights and clips, with new clothing colours, hair colours and
(crowd only) build and height. Made with `src/crowd.py` and `src/djs.py` (they edit the GLB directly, nothing else changes).

### `crowd/crowd-01.glb` … `crowd-21.glb` (21 people, 0.3–0.6 MB each, 9.4 MB total, 3.3k–5k triangles)
- Base: Microsoft Rocketbox adults from `../people/pN.glb` (MIT licence, see `docs/licenses/rocketbox-LICENSE.txt`).
  `crowd/crowd-manifest.json` lists each file's base, new colours, girth and height.
- Skeleton: unchanged **`Bip01`** rig, 80 bones (`Bip01_Pelvis`, `Bip01_Spine`…, same as `../people`), so the
  crowd code can treat them exactly like `people/pN.glb`.
- Clips (unchanged): `Idle`, `Dance (groove)|8`, `Dance (party bounce)|8`, `Cheer`, `Clap`, `Wave`.
- Clothing recoloured from a 20-colour festival palette (texture shading and patterns kept), hair recoloured from 13
  colours (natural and dyed), torso/arms and hips/legs made 7–12% slimmer or wider around the bones, height ±5%.
- **Height is set on the root node's scale** (it already carried the 0.01 cm→m scale; now 0.0095–0.0105).
  If code overwrites that scale, multiply instead of replacing it, or the height variation is lost.
- Scale: metres after that root scale, feet at y = 0, facing +Z, about 1.6–1.9 m tall.

### `djs/studio-dj-01.glb` … `studio-dj-05.glb` (5 performers, 2.2–3.5 MB, 44k–62k triangles)
| File | Body from | Look |
|---|---|---|
| studio-dj-01 | `dj-nova.glb` | magenta afro, orange oversized tee, black jeans, white sneakers, silver chain, headphones |
| studio-dj-02 | `acts/fred.glb` | bleached buzz cut, teal tee, charcoal cargo pants, pink-strap slides |
| studio-dj-03 | `acts/witte.glb` | pink hair, black tank with crossed straps, purple cargo pants, silver bands |
| studio-dj-04 | `acts/harris.glb` | grey hair, yellow printed resort shirt, cream trousers, brown loafers |
| studio-dj-05 | `acts/gou.glb` | teal bun, silver blouse, black mini skirt, black boots |

- Base: CC0 MakeHuman characters exported with ara3d (as in `docs/ASSETS.md`). Original looks: no real DJ's outfit,
  hair or name. Node and mesh names now use the file's name, not the source act's.
- Skeleton: unchanged, **69 joints with Mixamo-style names** (`Hips`, `Spine`, `Spine1`, `Spine2`, `Neck`, `Head`,
  `LeftShoulder`, `LeftArm`, `LeftForeArm`, `LeftHand`…), same as `dj-nova.glb`, so `RealPerformer.ts` IK works unchanged.
- Clips (unchanged): `Idle`, `Dance (groove)`, `Dance (party bounce)`, `Cheer`, `Clap`, `Point`, `Wave`.
- studio-dj-01 is 3.5 MB because its afro hair texture is large (the source `dj-nova.glb` is 3.3 MB).

### Validator note for characters
The character files report the same glTF validator errors as the files they came from (WebP images without the
`EXT_texture_webp` tag; face-morph channels on meshes without morphs). three.js loads the originals fine, and these
files keep exactly that structure.

Previews: `previews/crowd.jpg`, `previews/djs.jpg` (Cycles renders, first frame of a clip). Machine check only so far.
