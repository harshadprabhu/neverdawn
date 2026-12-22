#!/usr/bin/env bash
# Build the band members (docs/bands/*.json) and the motion file they all share from Microsoft
# Rocketbox (MIT licence), then slim them for the web.
#   ROCKETBOX=/path/to/microsoft-rocketbox/Assets PYTHON=python-with-bpy bash scripts/build-bands.sh [name ... | moves]
# Needs a clone of https://github.com/microsoft/Microsoft-Rocketbox, and Python 3.13 with
# `pip install bpy numpy pillow` (Blender as a module). Builds three at a time.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${ROCKETBOX:?set ROCKETBOX to the Assets folder of a Microsoft-Rocketbox clone}"
export ROCKETBOX PYTHON="${PYTHON:-python3}" tmp=$(mktemp -d)
names=("$@")
[ ${#names[@]} -eq 0 ] && names=(moves $(cd docs/bands && ls *.json | sed 's/\.json$//'))
one() {
  if [ "$1" = moves ]; then "$PYTHON" scripts/people/moves.py "$ROCKETBOX" "$tmp/$1.glb" >"$tmp/$1.log" 2>&1
  else "$PYTHON" scripts/people/person.py "docs/bands/$1.json" "$ROCKETBOX" "$tmp/$1.glb" >"$tmp/$1.log" 2>&1; fi
  [ -s "$tmp/$1.glb" ] || { echo "$1 FAILED"; tail -5 "$tmp/$1.log"; return 1; }
  grep -qs '"closeup": true' "docs/bands/$1.json" && export CLOSEUP=1 || export CLOSEUP=0
  node scripts/slim-character.mjs "$tmp/$1.glb" "assets-src/models/bands/$1.glb" 2>/dev/null | tail -1
}
export -f one
printf '%s\n' "${names[@]}" | xargs -P3 -I{} bash -c 'one {}'
rm -rf "$tmp"
