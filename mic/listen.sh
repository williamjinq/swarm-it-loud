#!/bin/sh
# Builds the mic helper once, runs it as its own app (so macOS asks for the
# mic on its behalf, whatever terminal this is), and streams its JSON lines.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
data=${CLAUDE_PLUGIN_DATA:?}
[ "$(uname)" = Darwin ] || { echo "Voice needs macOS. Type your yell instead: SWARM IT!!!" >&2; exit 1; }
sum=$(cat "$here/ear.swift" "$here/Info.plist" | shasum | cut -c1-12)
app="$data/$sum/Swarm Mic.app"
if [ ! -d "$app" ]; then
  xcrun --find swiftc >/dev/null 2>&1 || { echo "Voice needs Apple's command line tools: run xcode-select --install" >&2; exit 1; }
  echo '{"type":"status","message":"First run: building the mic helper..."}'
  rm -rf "$data"/*/"Swarm Mic.app" "$data/build"
  mkdir -p "$data/build/Swarm Mic.app/Contents/MacOS" "$data/$sum"
  cp "$here/Info.plist" "$data/build/Swarm Mic.app/Contents/"
  xcrun swiftc -O -swift-version 5 "$here/ear.swift" -o "$data/build/Swarm Mic.app/Contents/MacOS/ear" >&2
  codesign --force -s - "$data/build/Swarm Mic.app" 2>/dev/null
  mv "$data/build/Swarm Mic.app" "$app"
  rm -rf "$data/build"
fi
rm -f "$data"/pipe.*
pipe="$data/pipe.$$"
mkfifo -m 600 "$pipe"
open -n -g "$app" --args "$pipe" "$1"
# Killing this reader breaks the pipe, which ends the app and frees the mic.
exec cat "$pipe"
