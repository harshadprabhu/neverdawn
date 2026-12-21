#!/usr/bin/env bash
# Build the band members from their recipes in docs/bands with ara3d, then slim them for the web.
#   bash scripts/build-bands.sh [name ...]
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
names=("$@")
[ ${#names[@]} -eq 0 ] && names=($(ls docs/bands | sed 's/\.json$//'))
for n in "${names[@]}"; do
  case "$n" in
    *-drums) clips=idle,sit_idle,cheer,wave ;;
    mt-bass) clips=idle,cheer,wave,dance_groove,crouch ;;
    *-vox|*-mc) clips=idle,walk,cheer,clap,wave,point,dance_groove,dance_bounce,crouch,sit_idle ;;
    *-dj) clips=idle,dance_groove,dance_bounce,cheer,clap,point ;;
    *-lead) clips=idle,walk,cheer,dance_groove,crouch ;;
    *-keys|*-synth) clips=idle,dance_groove,cheer ;;
    *) clips=idle,cheer,wave,dance_groove ;;
  esac
  npx -y ara3d@0.30 export --params "docs/bands/$n.json" --animations "$clips" --out "$tmp" >/dev/null
  node scripts/slim-character.mjs "$tmp/$n.glb" "assets-src/models/bands/$n.glb" 2>/dev/null | tail -1
done
rm -rf "$tmp"
