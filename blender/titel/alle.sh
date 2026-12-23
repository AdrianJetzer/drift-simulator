#!/bin/sh
# Titelbild rechnen: sh blender/titel/alle.sh "<Szenen>" <Breite> <Höhe> <Samples> <Endung>. Szene 6 = das gewählte Bild (A4).
cd "$(dirname "$0")"
mkdir -p ../render
for k in $1; do /Applications/Blender.app/Contents/MacOS/Blender --background ../rally.blend --python titel.py -- $k $2 $3 $4 "$PWD/../render/titel_$k$5.png" 2>&1 | grep -i "error\|Traceback\|Saved"; done
