#!/usr/bin/env bash
# The archive GitHub makes of the source, which `nix run
# github:cprussin/domicile` downloads, leaves out docs/media's videos and
# pictures (.gitattributes), and docs-media-upload.yml, which uploads them
# from an archive of its own, still gets each.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

FAILED=0
expect() {
  if [ "$3" = "$2" ]; then
    printf '  ok    %s\n' "$1"
  else
    printf '  FAIL  %s\n    wanted: %s\n    got:    %s\n' "$1" "$2" "$3"
    FAILED=$((FAILED + 1))
  fi
}

mkdir -p "$WORK/repo/docs/media" "$WORK/repo/site"
cd "$WORK/repo"
git init -q
cp "$ROOT/.gitattributes" .
touch docs/media/README.md docs/media/a.{mp4,png,webm} site/a.png
git add -A
git -c user.name=t -c user.email=t@t commit -q -m media
archived() { git archive HEAD "$1" | tar -t | grep -v '/$' | paste -sd' '; }

expect "a source archive has no media" "docs/media/README.md" "$(archived docs)"
expect "and has other pictures" "site/a.png" "$(archived site)"

# The workflow's own line that puts them back.
line="$(grep -F 'info/attributes' "$ROOT/.github/workflows/docs-media-upload.yml")"
bash -c "$line"
expect "the upload's archive has all of it" \
  "docs/media/README.md docs/media/a.mp4 docs/media/a.png docs/media/a.webm" "$(archived docs/media)"

exit "$FAILED"
