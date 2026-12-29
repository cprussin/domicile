#!/usr/bin/env bash
# Tests that the engine and the compositor ask the user about the same
# permissions.
#
# `IsEveryday` in the fork's shell_package.cc says what a shell may use before
# the compositor names what the user allowed. `Permission::is_everyday` in the
# protocol says it for the compositor. One only the engine lists is allowed for a
# moment to a shell the user refused it.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
ENGINE="$ROOT/platform/core/engine/src/components/domicile/browser/shell_package.cc"
COMPOSITOR="$ROOT/platform/core/protocol/src/permission.rs"

for file in "$ENGINE" "$COMPOSITOR"; do
  if [ ! -f "$file" ]; then
    echo "FAIL: no $file — one of the two lists has moved" >&2
    exit 1
  fi
done

# The names before the first `true` of each.
engine=$(sed -n '/^bool IsEveryday(/,/return true;/p' "$ENGINE" |
  grep -o 'Permission::k[A-Za-z]*' | sed 's/.*::k//' | sort)
compositor=$(sed -n '/pub fn is_everyday(/,/=> true/p' "$COMPOSITOR" |
  grep -o 'Permission::[A-Za-z]*' | sed 's/.*:://' | sort)

# An empty parse would agree with itself.
if [ -z "$engine" ] || [ -z "$compositor" ]; then
  echo "FAIL: read no permissions (engine: '$engine', compositor: '$compositor')" >&2
  exit 1
fi

if [ "$engine" != "$compositor" ]; then
  echo "FAIL: the engine and the compositor ask the user about different permissions" >&2
  diff <(echo "$engine") <(echo "$compositor") | sed 's/^/  /' >&2
  exit 1
fi
echo "ok: the engine and the compositor allow the same $(echo "$engine" | wc -l) permissions unasked"
