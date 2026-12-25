#!/usr/bin/env bash
# Domicile builds from the same source in a checkout, which the binary cache is
# filled from, as in the archive `nix run github:cprussin/domicile` downloads,
# which leaves files out (.gitattributes). A difference would have everyone
# build Domicile rather than download it.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
# shellcheck source=SCRIPTDIR/../lib/nix-check.sh
. "$ROOT/distro/lib/nix-check.sh"
require_nix

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir "$WORK/checkout" "$WORK/archive"
cd "$ROOT"
git ls-files -z | xargs -0 cp -r --parents -t "$WORK/checkout"
# What the checkout's own .gitattributes leaves out, with uncommitted changes.
git -C "$WORK/checkout" init -q
git -C "$WORK/checkout" add -A
git -C "$WORK/checkout" archive "$(git -C "$WORK/checkout" write-tree)" | tar -x -C "$WORK/archive"
rm -rf "$WORK/checkout/.git"

source_of() {
  nix eval --raw "path:$1#packages.$(nix eval --raw --impure --expr builtins.currentSystem).domicile.src" \
    --apply 'src: builtins.unsafeDiscardStringContext "${src}"'
}
checkout="$(source_of "$WORK/checkout")"
archive="$(source_of "$WORK/archive")"
[ "$checkout" = "$archive" ] || {
  echo "Domicile's source differs: $checkout from a checkout, $archive from an archive" >&2
  exit 1
}
echo "ok: $checkout"
