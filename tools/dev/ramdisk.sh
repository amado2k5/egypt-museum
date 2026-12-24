#!/bin/sh
# Puts the build output (dist/) on a RAM disk, so a build does not wait for the external drive.
# The RAM disk holds only build output, which a build makes again; nothing is kept there.
#
#   sh tools/dev/ramdisk.sh        makes /Volumes/egypt-ram (3 GB) if it is missing, and links dist/ to it
#   sh tools/dev/ramdisk.sh off    removes the link and ejects the RAM disk
set -eu
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
VOL=/Volumes/egypt-ram
if [ "${1:-on}" = "off" ]; then
  [ -L "$ROOT/dist" ] && rm "$ROOT/dist"
  [ -d "$VOL" ] && hdiutil detach "$VOL"
  exit 0
fi
if [ ! -d "$VOL" ]; then
  DEV="$(hdiutil attach -nomount ram://6291456 | awk '{print $1}')"
  diskutil erasevolume APFS egypt-ram "$DEV" >/dev/null
fi
mkdir -p "$VOL/dist"
if [ -d "$ROOT/dist" ] && [ ! -L "$ROOT/dist" ]; then rm -rf "$ROOT/dist"; fi
[ -L "$ROOT/dist" ] || ln -s "$VOL/dist" "$ROOT/dist"
echo "dist -> $VOL/dist"
