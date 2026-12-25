#!/usr/bin/env bash
# Build the performers (scripts/people/human/cast.py says who they are and what they wear) in Blender from MakeHuman, then
# slim them for the web into assets-src/models/bands, with a lighter copy for phones in bands/lite.
#   BLENDER_USER_RESOURCES=/path/with/mpfb PYTHON=python-with-bpy bash scripts/build-people.sh [name ...]
# Needs Python 3.13 with `pip install bpy numpy pillow scipy` (Blender as a module), the MPFB add-on installed there, and these
# MakeHuman asset packs loaded in it (https://static.makehumancommunity.org/assets/assetpacks.html):
#   makehuman_system_assets, faceunits01, bodyparts05, eyebrows01, eyelashes01, glasses01, hair01-03, hats01, pants01, pants02,
#   shirts01-03, shoes01, shoes02, skins02 (CREDITS.md says whose they are)
# Then: node scripts/pack-models.mjs
set -euo pipefail
cd "$(dirname "$0")/.."
: "${BLENDER_USER_RESOURCES:?set BLENDER_USER_RESOURCES to the folder MPFB is installed in}"
export BLENDER_USER_RESOURCES PYTHON="${PYTHON:-python3}" tmp=$(mktemp -d)
mkdir -p "$tmp/cast" assets-src/models/bands/lite
"$PYTHON" scripts/people/human/cast.py "$tmp/cast" >/dev/null
names=("$@")
[ ${#names[@]} -eq 0 ] && names=($(cd "$tmp/cast" && ls *.json | sed 's/\.json$//'))
one() {
  "$PYTHON" scripts/people/human/human.py "$tmp/cast/$1.json" "$tmp/$1.glb" >"$tmp/$1.log" 2>&1 || true
  [ -s "$tmp/$1.glb" ] || { echo "$1 FAILED"; tail -5 "$tmp/$1.log"; return 1; }
  lead=$(grep -q '"lead": true' "$tmp/cast/$1.json" && echo lead || true)
  node scripts/people/slim-human.mjs "$tmp/$1.glb" "assets-src/models/bands/$1.glb" $lead 2>/dev/null | tail -1
  node scripts/people/slim-human.mjs "$tmp/$1.glb" "assets-src/models/bands/lite/$1.glb" lite 2>/dev/null | tail -1
  rm -f "$tmp/$1.glb"
}
export -f one
printf '%s\n' "${names[@]}" | xargs -P"${JOBS:-3}" -I{} bash -c 'one {}'
rm -rf "$tmp"
