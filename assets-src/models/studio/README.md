# Studio assets (round 4)

Original, unbranded props made for Neverdawn in Blender 5.3 (headless, `bpy` from PyPI) by Claude, 21 Dec 2026.
Every model is built from code in `src/` (no outside meshes or textures), so licence is the project's own: free to use,
change and ship. No real brand names, logos or product designs are copied.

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
All files pass the Khronos glTF validator with 0 errors (one harmless warning on unused UVs in some).

## Rebuild
`pip install bpy` (Python 3.13), then `python -I src/booth.py OUT` and `python -I src/speakers.py OUT`.
`src/render.py file.glb out.png [azimuth elevation zoom]` renders a preview.

## Characters (not in this folder yet)
No new DJ or crowd characters were made in this round. Hugging Face's picture-to-3D Spaces couldn't be reached from
the build workspace, and modelling realistic people from code would look worse than the CC0 characters in
`../people` and `../acts`. Any new people should keep the existing `Bip01` skeleton (80 bones) so the current clips
(`Idle`, `Dance (groove)`, `Dance (party bounce)`, `Cheer`, `Clap`, `Wave`) play on them unchanged.
