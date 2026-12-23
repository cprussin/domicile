#!/usr/bin/env bash
# Checks that every gtest suite in `src/` is one the engine's checks run.
#
# `unit-tests.sh` and `drm-unit-tests.sh` name the suites they run. One that
# neither names still compiles, so nothing else says it never ran.
#
# Reads `src/` and the two lists, not a Chromium tree, so it runs in the shell
# group.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
ENGINE="$ROOT/platform/core/engine"

FAILED=0
ok()   { printf '  ok    %s\n' "$1"; }
fail() { printf '  FAIL  %s\n    %s\n' "$1" "$2"; FAILED=$((FAILED + 1)); }

# A macro's first argument may be on the next line.
in_src="$(find "$ENGINE/src" -name '*_unittest.cc' -exec cat {} + | tr '\n' ' ' |
  grep -oE '\b(TYPED_)?TEST(_F|_P)?\( *[A-Za-z0-9_]+' | sed 's/.*( *//' | sort -u)"
in_unit_tests="$(sed -n "s/^FILTER='\(.*\)'\$/\1/p" "$ENGINE/scripts/unit-tests.sh" |
  tr ':' '\n' | sed 's/\.\*$//' | sort -u)"
in_drm_unit_tests="$(sed -nE 's/^  ([A-Za-z0-9_]+):[0-9]+$/\1/p' \
  "$ENGINE/scripts/drm-unit-tests.sh" | sort -u)"
for list in in_src in_unit_tests in_drm_unit_tests; do
  [ -n "${!list}" ] || { echo "FAIL: read no suites for $list" >&2; exit 1; }
done

never_run="$(comm -23 <(echo "$in_src") \
  <(printf '%s\n' "$in_unit_tests" "$in_drm_unit_tests" | sort -u) | paste -sd ' ')"
[ -z "$never_run" ] &&
  ok "every suite in src/ is in a list" ||
  fail "every suite in src/ is in a list" \
    "never run: $never_run. Add each to unit-tests.sh's FILTER, or to drm-unit-tests.sh's SUITES if ozone_unittests links it"

# Upstream's suites are in the DRM list alone.
gone="$(comm -13 <(echo "$in_src") <(echo "$in_unit_tests") | paste -sd ' ')"
[ -z "$gone" ] &&
  ok "every suite in unit-tests.sh's FILTER is in src/" ||
  fail "every suite in unit-tests.sh's FILTER is in src/" "no such suite: $gone"

[ "$FAILED" -eq 0 ] && echo "PASS: every unit test suite runs"
[ "$FAILED" -eq 0 ]
