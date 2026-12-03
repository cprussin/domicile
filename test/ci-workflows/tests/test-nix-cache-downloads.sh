#!/usr/bin/env bash
# Tests how every workflow reading Domicile's Nix cache (`accept-flake-config`)
# downloads from it:
#
# - `http2 = false`: over HTTP/2, nix sends every download from the cache down
#   one connection. When that connection stalls, every download on it stalls
#   at once, and each retry reuses it and gets no bytes, so the run fails.
#   Over HTTP/1.1 a stalled download's connection closes, and its retry opens
#   a new one.
# - `stalled-download-timeout = 30`: a stall costs 30 s, not nix's default 300.
set -u

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"

FAILED=0
found=0
check() { # workflow, setting, description
  if grep -qE "^ +$2\$" "$1"; then
    printf '  ok    %s %s\n' "$(basename "$1")" "$3"
  else
    printf '  FAIL  %s %s\n    it has no %s\n' "$(basename "$1")" "$3" "$2"
    FAILED=$((FAILED + 1))
  fi
}
for workflow in "$ROOT"/.github/workflows/*.yml; do
  grep -q 'accept-flake-config = true' "$workflow" || continue
  found=$((found + 1))
  check "$workflow" 'http2 = false' 'gives each download from the cache its own connection'
  check "$workflow" 'stalled-download-timeout = 30' 'resumes a stalled download after 30 s'
done

if [ "$found" -gt 0 ]; then
  printf '  ok    workflows that read the cache were found at all (%s)\n' "$found"
else
  printf '  FAIL  workflows that read the cache were found at all\n'
  FAILED=$((FAILED + 1))
fi

[ "$FAILED" -eq 0 ]
