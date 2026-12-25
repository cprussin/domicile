#!/usr/bin/env bash
# `preview-media.sh` puts docs/media's captures in a source that lacks them, as
# GitHub's archives do (.gitattributes): without them the site preview shows
# every picture as not captured yet.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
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

mkdir -p "$WORK/repo/docs/media"
git init -q "$WORK/repo"
touch "$WORK/repo/docs/media/README.md"
echo captured > "$WORK/repo/docs/media/a.png"
echo '/docs/media/*.png export-ignore' > "$WORK/repo/.gitattributes"
git -C "$WORK/repo" add -A
git -C "$WORK/repo" -c user.name=t -c user.email=t@t commit -q -m media
git -C "$WORK/repo" config uploadpack.allowFilter true
rev="$(git -C "$WORK/repo" rev-parse HEAD)"

mkdir "$WORK/archive"
git -C "$WORK/repo" archive HEAD | tar -x -C "$WORK/archive"
"$ROOT/scripts/preview-media.sh" "$WORK/archive" "$rev" "file://$WORK/repo"
expect "an archive gets the commit's captures, and nothing else" ".gitattributes docs/media/README.md docs/media/a.png captured" \
  "$(cd "$WORK/archive" && find . -type f | sed 's#^\./##' | sort | paste -sd' ') $(cat "$WORK/archive/docs/media/a.png")"

echo mine > "$WORK/archive/docs/media/a.png"
"$ROOT/scripts/preview-media.sh" "$WORK/archive" "" "file://$WORK/nowhere"
expect "a source that has captures keeps its own" "mine" "$(cat "$WORK/archive/docs/media/a.png")"

rm "$WORK/archive/docs/media/a.png"
status=0
"$ROOT/scripts/preview-media.sh" "$WORK/archive" "" "file://$WORK/repo" 2>/dev/null || status=$?
expect "one that lacks them and names no commit fails, rather than take another's" "1 no" \
  "$status $([ -e "$WORK/archive/docs/media/a.png" ] && echo yes || echo no)"

exit "$FAILED"
