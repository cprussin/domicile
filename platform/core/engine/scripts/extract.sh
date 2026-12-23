#!/usr/bin/env bash
# Write the commits on top of the pin in a Chromium checkout back to patches/.
# The inverse of apply.sh.
#
#   ./scripts/extract.sh /build/chromium/src
#
# New files for src/ must be copied by hand. Run this before every push.
set -u

SERIES="$(cd "$(dirname "$0")/.." && pwd)"
CHROMIUM="${1:-}"

if [ -z "$CHROMIUM" ]; then
  echo "usage: extract.sh <path to chromium/src>" >&2
  exit 1
fi

PIN="$(grep -v '^#' "$SERIES/CHROMIUM_PIN" | tr -d '[:space:]')"

# Beside `patches/`, which is replaced only once every patch is written: a wrong
# checkout must not cost the series.
NEXT="$(mktemp -d "$SERIES/.patches.XXXXXX")" || exit 1
trap 'rm -rf "$NEXT"' EXIT
chmod 755 "$NEXT"
git -C "$CHROMIUM" format-patch --no-signature --zero-commit --no-numbered \
  -o "$NEXT" "$PIN..HEAD" >/dev/null || {
  echo "could not format patches against $PIN" >&2
  exit 1
}
[ -n "$(ls "$NEXT")" ] || {
  echo "$CHROMIUM has no commits on top of $PIN; apply the series first" >&2
  exit 1
}
# The old series moves aside first, so a failed move loses neither copy.
OLD="$SERIES/.patches.old.$$"
mv "$SERIES/patches" "$OLD" || exit 1
mv "$NEXT" "$SERIES/patches" || {
  mv "$OLD" "$SERIES/patches"
  exit 1
}
rm -rf "$OLD"

echo "extracted $(find "$SERIES/patches" -name '*.patch' | wc -l) patch(es) to patches/"
echo "new files in src/ are yours to copy by hand: this cannot tell a new"
echo "source file from build output."
