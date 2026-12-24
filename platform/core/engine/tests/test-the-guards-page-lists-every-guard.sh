#!/usr/bin/env bash
# Tests that docs/GUARDS.md has a row for every guard, spike and guard library
# in `scripts/`, and none for a script that is gone.
set -u

ENGINE="$(cd "$(dirname "$0")/.." && pwd)"
PAGE="$ENGINE/docs/GUARDS.md"

checked=0
failed=0
for script in "$ENGINE"/scripts/{guard,spike,lib}*.sh; do
  name="$(basename "$script")"
  checked=$((checked + 1))
  if ! grep -qF "| \`$name\`" "$PAGE"; then
    echo "FAIL: docs/GUARDS.md has no row for $name" >&2
    failed=1
  fi
done

while read -r name; do
  if [ ! -e "$ENGINE/scripts/$name" ]; then
    echo "FAIL: docs/GUARDS.md has a row for $name, which scripts/ lacks" >&2
    failed=1
  fi
done < <(sed -nE 's/^\| `([a-zA-Z0-9_-]+\.(sh|py))`.*/\1/p' "$PAGE")

[ "$failed" -eq 0 ] || exit 1
echo "ok: docs/GUARDS.md has a row for each of $checked guards, spikes and libraries"
