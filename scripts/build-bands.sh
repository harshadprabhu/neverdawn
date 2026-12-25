#!/usr/bin/env bash
# Build the short clips every performer shares (sitting, drumming, a few poses) from Microsoft Rocketbox (MIT licence).
#   ROCKETBOX=/path/to/microsoft-rocketbox/Assets PYTHON=python-with-bpy bash scripts/build-bands.sh
# Needs a clone of https://github.com/microsoft/Microsoft-Rocketbox, and Python 3.13 with
# `pip install bpy numpy pillow` (Blender as a module). The performers themselves: scripts/build-people.sh.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${ROCKETBOX:?set ROCKETBOX to the Assets folder of a Microsoft-Rocketbox clone}"
tmp=$(mktemp -d)
"${PYTHON:-python3}" scripts/people/moves.py "$ROCKETBOX" "$tmp/moves.glb"
CLOSEUP=0 node scripts/slim-character.mjs "$tmp/moves.glb" assets-src/models/bands/moves.glb
rm -rf "$tmp"
