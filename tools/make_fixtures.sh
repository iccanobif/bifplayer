#!/usr/bin/env bash
# Generate the small, fixed music library used by the e2e tests (needs ffmpeg).
# Output: e2e/fixtures/music/ (committed, so running the tests needs no ffmpeg).
#
#   bash tools/make_fixtures.sh
set -euo pipefail

# On Windows (Git Bash) use a C:/... path: ffmpeg is a native Windows program and
# Git Bash doesn't translate /c/... paths that contain brackets.
ROOT="$(cd "$(dirname "$0")/.." && (pwd -W 2>/dev/null || pwd))"
OUT="$ROOT/e2e/fixtures/music"
# Empty the folder rather than deleting it: a running `fixtures` container
# keeps its bind mount of this exact directory.
mkdir -p "$OUT"
find "$OUT" -mindepth 1 -delete

# tone <file> <seconds> <frequency>: low-bitrate mono sine, a few KB
tone() {
  ffmpeg -loglevel error -y -f lavfi -i "sine=frequency=$3:duration=$2" -ac 1 -ar 22050 -b:a 32k "$1"
}

A1="$OUT/Test Artist/2001 - First Album"
A2="$OUT/Test Artist/2002 - Second Album"
mkdir -p "$A1" "$A2" "$OUT/Videos" "$OUT/Empty Folder"

# A long album (the list must scroll on a phone), track numbers, a Japanese title
titles=("Intro" "No Regrets" "My Own Ending" "ゆびきりげんまん" "Too Far To See [You]" "Song for Friends"
        "Ignored Voices" "Intermission" "Life Goes On" "Another Song" "Twelve Bars" "Outro")
for i in "${!titles[@]}"; do
  n=$(printf '%02d' $((i + 1)))
  tone "$A1/$n - ${titles[$i]}.mp3" 3 $((300 + i * 40))
done
ffmpeg -loglevel error -y -f lavfi -i "color=c=orange:s=200x200:d=1" -frames:v 1 "$A1/Cover.jpg"

tone "$A2/01 - Opening.mp3" 3 500
tone "$A2/02 - Intermission.mp3" 3 520
tone "$A2/03 - Finale.mp3" 3 540

# Loose files at the top level, with long names and mixed formats
tone "$OUT/A Very Long Loose File Name Without Track Number - Somebody feat. Someone Else (Official Audio) [abcdefghijk].mp3" 3 600
tone "$OUT/26 Is Not A Track Number.mp3" 3 620
ffmpeg -loglevel error -y -f lavfi -i "sine=frequency=640:duration=3" -c:a libopus -b:a 24k "$OUT/Loose Opus File.opus"
echo "not audio" > "$OUT/notes.txt"

# Files that also contain video: only the audio is played. The mp4 uses VP9
# video: Playwright's Firefox build fails to decode H.264 (real browsers don't).
ffmpeg -loglevel error -y -f lavfi -i "testsrc=s=160x120:d=3:r=10" -f lavfi -i "sine=frequency=700:duration=3" \
  -c:v libvpx-vp9 -b:v 50k -c:a libopus -b:a 24k -shortest "$OUT/Videos/Clip With Video [webm].webm"
ffmpeg -loglevel error -y -f lavfi -i "testsrc=s=160x120:d=3:r=10" -f lavfi -i "sine=frequency=720:duration=3" \
  -c:v libvpx-vp9 -b:v 50k -c:a aac -b:a 32k -shortest "$OUT/Videos/Clip With Video [mp4].mp4"

touch "$OUT/Empty Folder/.keep"
du -sh "$OUT"
