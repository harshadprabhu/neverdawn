# Assets and credits

- Band members, DJs and their motion: [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox), MIT licence (`docs/licenses/rocketbox-LICENSE.txt`); clothes recoloured, hair, beards, hats and glasses made in `scripts/people/looks.py`. Dance clips as below.
- Song timing (`public/scores`): times of sung lines from [LRCLIB](https://lrclib.net) (the words are not kept: Sing along asks LRCLIB for them while it is on), loudness from SoundCloud's waveforms, some tempos from Deezer's public API.
- Human bodies (crowd): MakeHuman-based characters from ara3d-data 1.3.1, CC0. Exported with ara3d 0.30 (MIT).
- Dance, walks, runs, kicks and gestures: real people's movement from the CMU Graphics Lab motion capture database, as packaged by ara3d and, for each artist's own moves (`scripts/people/motions.py`), by huggingface.co/datasets/codepawl/cmu-mocap-glb (free to use, not to be resold). The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.
- How words are said (for the lip sync, used only when the song files are built): the CMU Pronouncing Dictionary, through the npm package cmu-pronouncing-dictionary (ISC).
- Music: original generative set synthesised in the browser (no samples).
- Spotify: official open.spotify.com embed player and links only. No Spotify audio is analysed, recorded or synced to visuals.
- Each performer's hair, beard, build, age and clothes follow the real artist's known look, from descriptions and, for Queen, the Montreal 1981 concert film. Their faces are not the artists': no photo of a real artist is used or copied into a model. NOVA VEX is a fictional performer.
- three.js 0.187 (MIT) from jsDelivr.
