#!/usr/bin/env bash
# Builds the SnapEdit launch demo in 16:9 and 9:16:
#   motion-design hook → real dashboard recording with camera zooms → end card, with a synced soundtrack.
# Usage: launch/demo/build.sh [workDir]      (RESUME=1 reuses the recording and camera pass in workDir)
# Needs: node + playwright (chromium), python3 + Pillow, ffmpeg, Inter fonts.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
W="${1:-$(mktemp -d)}"; mkdir -p "$W"
PORT=7811
cd "$ROOT"

if [ -z "${RESUME:-}" ]; then
echo "▸ 1/5 Recording the app"
rm -rf "$W/projects" "$W/cap"
PORT=$PORT SNAPEDIT_DIR="$W" node server.js >"$W/server.log" 2>&1 & SERVER=$!
trap 'kill $SERVER 2>/dev/null || true' EXIT
sleep 1
PORT=$PORT SNAPEDIT_DIR="$W" node launch/demo/capture.js "$W/cap"

echo "▸ 2/5 Camera pass"
python3 launch/demo/compose.py "$W/cap" land "$W/demo-land.mp4" >/dev/null & LAND=$!
python3 launch/demo/compose.py "$W/cap" vert "$W/demo-vert.mp4" >/dev/null
wait $LAND   # wait only for the camera pass: a bare `wait` would also wait on the server forever
kill $SERVER 2>/dev/null || true
fi

echo "▸ 3/5 Hook and end card"
INTRO=5.6; OUTRO_FROM=21.6; XF=0.5
for f in landscape vertical; do
  node render.js launch-$f --from 0 --to $INTRO --out "$W/intro-$f.mp4" >/dev/null
  node render.js launch-$f --from $OUTRO_FROM --to 26 --out "$W/outro-$f.mp4" >/dev/null
done

DEMO=$(python3 -c "import json;d=json.load(open('$W/demo-land.mp4.json'));print(d['frames']/d['fps'])")
TOTAL=$(python3 -c "print(round($INTRO + $DEMO + (26-$OUTRO_FROM) - 2*$XF, 3))")
OFF1=$(python3 -c "print($INTRO - $XF)")
OFF2=$(python3 -c "print($INTRO - $XF + $DEMO - $XF)")

echo "▸ 4/5 Soundtrack (${TOTAL}s)"
CLICKS=$(python3 -c "
import json; d=json.load(open('$W/demo-land.mp4.json'))
ts=[3.55]+[round($OFF1 + f/d['fps'],3) for f in d['clicks']]+[round($OFF2+0.2,3)]
print(''.join(f'+(random(1)*2-1)*exp(-max(t-{t},0)*70)*gte(t,{t})*0.7' for t in ts))")
ffmpeg -loglevel error -y -f lavfi -i "aevalsrc='(sin(2*PI*(48+90*exp(-mod(t,0.5)*28))*mod(t,0.5))*exp(-mod(t,0.5)*8)*0.55 + (random(0)*2-1)*exp(-mod(t+0.25,0.5)*90)*0.10*gte(t,3.2) + (sin(2*PI*110*t)+0.6*sin(2*PI*164.81*t)+0.5*sin(2*PI*220*t)+0.35*sin(2*PI*277.18*t))*0.045*(0.75+0.25*sin(2*PI*0.5*t)))*if(lt(t,3.2),0.45,1)':s=44100:d=$TOTAL" \
  -af "lowpass=f=9000,afade=t=in:d=0.4,afade=t=out:st=$(python3 -c "print($TOTAL-2)"):d=2" "$W/beat.wav"
ffmpeg -loglevel error -y -f lavfi -i "aevalsrc='0$CLICKS':s=44100:d=$TOTAL" -af "highpass=f=1800" "$W/sfx.wav"
ffmpeg -loglevel error -y -i "$W/beat.wav" -i "$W/sfx.wav" -filter_complex "[0][1]amix=inputs=2:weights=1 0.8:normalize=0,alimiter=limit=0.9" "$W/soundtrack.wav"

echo "▸ 5/5 Final cut"
for pair in "landscape:land:16x9" "vertical:vert:9x16"; do
  IFS=: read film short tag <<<"$pair"
  ffmpeg -loglevel error -y -i "$W/intro-$film.mp4" -i "$W/demo-$short.mp4" -i "$W/outro-$film.mp4" -i "$W/soundtrack.wav" \
    -filter_complex "[0:v]settb=1/30,fps=30,format=yuv420p[a];[1:v]settb=1/30,fps=30,format=yuv420p[b];[2:v]settb=1/30,fps=30,format=yuv420p[c];[a][b]xfade=transition=fade:duration=$XF:offset=$OFF1[ab];[ab][c]xfade=transition=fade:duration=$XF:offset=$OFF2[v]" \
    -map "[v]" -map 3:a -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p -c:a aac -b:a 192k -shortest -movflags +faststart \
    "$ROOT/launch/snapedit-demo-$tag.mp4"
  echo "  → launch/snapedit-demo-$tag.mp4"
done
