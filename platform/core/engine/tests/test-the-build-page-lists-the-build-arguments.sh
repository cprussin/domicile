#!/usr/bin/env bash
# Tests that docs/BUILDING-CHROMIUM.md shows the arguments `build.sh` gives gn.
set -u

ENGINE="$(cd "$(dirname "$0")/.." && pwd)"

built="$(sed -n '/^gn gen /,/^\$CACHE_ARG"/{//d;s/^  //;s/\\"/"/g;p;}' "$ENGINE/scripts/build.sh")"
shown="$(sed -n '/^is_debug = /,/^```$/{/^```$/d;p;}' "$ENGINE/docs/BUILDING-CHROMIUM.md")"

if [ -z "$built" ]; then
  echo "FAIL: found no gn arguments in scripts/build.sh" >&2
  exit 1
fi
if [ "$built" != "$shown" ]; then
  echo "FAIL: docs/BUILDING-CHROMIUM.md does not show build.sh's arguments:" >&2
  diff <(echo "$built") <(echo "$shown") >&2
  exit 1
fi
echo "ok: docs/BUILDING-CHROMIUM.md shows the arguments build.sh gives gn"
