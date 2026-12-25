#!/usr/bin/env bash
# Puts docs/media's captures at <commit> in the source at <directory>, unless
# it has them: GitHub's source archives leave them out (.gitattributes), and
# the site's build reads each to find its URL.
#
#   preview-media.sh <directory> <commit> [<repository>]
set -euo pipefail

directory="$1"
commit="$2"
repository="${3:-https://github.com/cprussin/domicile}"

if [ -n "$(find "$directory/docs/media" -name '*.png' -print -quit)" ]; then
  exit 0
fi
if [ -z "$commit" ]; then
  echo "This source has no screenshots or videos, and names no commit to download them from: run site-preview from github:cprussin/domicile/<ref> or a checkout" >&2
  exit 1
fi

echo "Downloading the docs' screenshots and videos" >&2
clone="$(mktemp -d)"
trap 'rm -rf "$clone"' EXIT
git init -q "$clone"
git -C "$clone" remote add origin "$repository"
git -C "$clone" fetch -q --no-tags --depth=1 --filter=blob:none origin "$commit"
git -C "$clone" checkout -q FETCH_HEAD -- docs/media
cp -r "$clone/docs/media/." "$directory/docs/media/"
