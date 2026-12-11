#!/usr/bin/env bash
# Whether this commit runs the official engine engine-release.yml built for
# this tree's own series.
#
#   .github/scripts/engine-official-pinned.sh
#
# Exits 0 if so. Otherwise it says why and exits 1.
#
# `stable` (promote-stable.sh) and the packages (distro-packages-publish.sh)
# ship only that engine. The security gate holds neither `engine-official.nix`
# nor `engine-release.nix`, because the nightly repin rewrites the first and
# pull requests the second. So an unsigned pull request could point either at
# any tarball in the builds repository: a checked build made in the sandbox,
# or an old official one. This refuses any pin but the canonical one:
#
# - Both pins and engine-series-stamp.sh agree on the series, so neither pin
#   can name an older series than the tree has.
# - `engine-official.nix` is exactly the file update-engine-release.sh writes:
#   comment lines, then four attributes and nothing else, so no `//`, `let`
#   or second `url` can override what is read here.
# - Its url is the `engine-official-s<series>` release. Only engine-release.yml's
#   publish job, on main with the builds token, makes `engine-official-`
#   releases (engine-release-publish.sh), and it never replaces one. The hash
#   is then whatever that release holds, since fetchurl refuses anything else.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

CHECKED=platform/core/engine/engine-release.nix
OFFICIAL=platform/core/engine/engine-official.nix
BUILDS_REPO="${DOMICILE_BUILDS_REPO:-cprussin/domicile-builds}"

refuse() { echo "$*" >&2; exit 1; }

[ -f "$OFFICIAL" ] || refuse "there is no $OFFICIAL, so this commit runs the checked engine"

series="$(.github/scripts/engine-series-stamp.sh identity)"
[[ "$series" =~ ^[0-9a-f]{64}$ ]] || refuse "engine-series-stamp.sh gave no series"
short="${series:0:12}"

checked="$(sed -n 's/^ *identity = "\([0-9a-f]*\)";.*/\1/p' "$CHECKED" | head -1)"
[ "$checked" = "$series" ] ||
  refuse "$CHECKED names series ${checked:0:12}, not this tree's $short, so this commit does not run this tree's engine"

url="https://github.com/$BUILDS_REPO/releases/download/engine-official-s$short/domicile-engine-s$short-linux-x64.tar.zst"

# Everything but whole-line comments, which must be exactly the pin.
body="$(grep -v '^[[:space:]]*#' "$OFFICIAL" | grep -v '^[[:space:]]*$' || true)"
re='^\{
  identity = "'"$series"'";
  commit = "[0-9a-f]{40}";
  url = "([^"]*)";
  hash = "sha256-[A-Za-z0-9+/]{43}=";
\}$'
[[ "$body" =~ $re ]] ||
  refuse "$OFFICIAL is not the official pin of series $short as update-engine-release.sh writes it, so this commit runs the checked engine"
[ "${BASH_REMATCH[1]}" = "$url" ] ||
  refuse "$OFFICIAL fetches ${BASH_REMATCH[1]}, not $url"

echo "this commit runs the official engine of series $short"
