#!/usr/bin/env bash
# Tests how `lib-backdrop-filter-input.sh` summarizes a run of
# `backdrop-filter-input-shell.js`.
#
# Fixtures match the lines that shell logs, with journald's short prefix, so a
# grep anchored at line start fails here instead of on a panel.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
# shellcheck source=platform/core/engine/tests/backdrop-filter-input/lib-backdrop-filter-input.sh
. "$ROOT/platform/core/engine/tests/backdrop-filter-input/lib-backdrop-filter-input.sh"

FAILED=0
expect() {
  local what="$1" want="$2" got="$3"
  if [ "$got" = "$want" ]; then
    printf '  ok    %s\n' "$what"
  else
    printf '  FAIL  %s\n    wanted: %s\n    got:    %s\n' "$what" "$want" "$got"
    FAILED=$((FAILED + 1))
  fi
}

FIXTURES="$(mktemp -d)"
trap 'rm -rf "$FIXTURES"' EXIT

log_of() {
  local f
  f="$(mktemp "$FIXTURES/XXXXXX")"
  printf '%s\n' "$1" >"$f"
  echo "$f"
}

# Out of order, so the spread has to sort. The off block has a key the
# EventTiming observer never reported, as a key under 16 ms has no entry.
RUN="$(cat <<'RUN'
Dec 10 21:40:00 lyra domicile-shell[812]: backdrop-filter input: filters on, double rAF 41.2 ms
Dec 10 21:40:00 lyra domicile-shell[812]: backdrop-filter input: filters on, event 40 ms
Dec 10 21:40:01 lyra domicile-shell[812]: backdrop-filter input: filters on, double rAF 29.9 ms
Dec 10 21:40:01 lyra domicile-shell[812]: backdrop-filter input: filters on, event 32 ms
Dec 10 21:40:01 lyra domicile-shell[812]: backdrop-filter input: filters on, double rAF 104.5 ms
Dec 10 21:40:01 lyra domicile-shell[812]: backdrop-filter input: filters on, event 104 ms
Dec 10 21:40:02 lyra domicile-shell[812]: backdrop-filter input: filters turned off
Dec 10 21:40:02 lyra domicile-shell[812]: backdrop-filter input: filters off, double rAF 10.4 ms
Dec 10 21:40:02 lyra domicile-shell[812]: backdrop-filter input: filters off, double rAF 18.4 ms
Dec 10 21:40:03 lyra domicile-shell[812]: backdrop-filter input: filters off, event 24 ms
RUN
)"
RUN_LOG="$(log_of "$RUN")"

expect "an odd count's median is its middle value, sorted" \
  "median 41.2, p95 104.5, worst 104.5 ms over 3" \
  "$(backdrop_filter_input_spread "double rAF" on "$RUN_LOG")"

# A `double rAF` label must not read `event` lines, nor the other way round.
expect "event lines are read apart from double rAF lines" \
  "median 40, p95 104, worst 104 ms over 3" \
  "$(backdrop_filter_input_spread event on "$RUN_LOG")"

expect "an even count's median is the mean of its middle two" \
  "median 14.4, p95 18.4, worst 18.4 ms over 2" \
  "$(backdrop_filter_input_spread "double rAF" off "$RUN_LOG")"

# 20 values 1 to 20: the 95th percentile is the 19th, not the 20th.
TWENTY=""
for value in $(seq 1 20); do
  TWENTY+="backdrop-filter input: filters on, double rAF $value ms"$'\n'
done
expect "p95 is the nearest rank" \
  "median 10.5, p95 19, worst 20 ms over 20" \
  "$(backdrop_filter_input_spread "double rAF" on "$(log_of "$TWENTY")")"

# Without the trailing ", " a `filters turned off` line would count.
expect "a state that measured nothing says so" \
  "nothing measured" \
  "$(backdrop_filter_input_spread event off "$(log_of 'backdrop-filter input: filters turned off')")"

expect "the report has every measure under every state" \
  "filters on, event: median 40, p95 104, worst 104 ms over 3
filters on, double rAF: median 41.2, p95 104.5, worst 104.5 ms over 3
filters off, event: median 24, p95 24, worst 24 ms over 1
filters off, double rAF: median 14.4, p95 18.4, worst 18.4 ms over 2
unmatched keydown events: 0" \
  "$(backdrop_filter_input_report "$RUN_LOG")"

# An entry the shell could pair with no key is a slow key missing from the
# `event` spreads, so the report counts it rather than read as fast.
UNMATCHED="$(cat <<'UNMATCHED'
Dec 10 21:40:00 lyra domicile-shell[812]: backdrop-filter input: filters on, double rAF 1012.3 ms
Dec 10 21:40:00 lyra domicile-shell[812]: backdrop-filter input: unmatched keydown event 1008 ms
Dec 10 21:40:01 lyra domicile-shell[812]: backdrop-filter input: unmatched keydown event 24 ms
UNMATCHED
)"
UNMATCHED_LOG="$(log_of "$UNMATCHED")"

expect "an unmatched entry is not read as an event line" \
  "nothing measured" \
  "$(backdrop_filter_input_spread event on "$UNMATCHED_LOG")"

expect "the report counts unmatched entries" \
  "unmatched keydown events: 2" \
  "$(backdrop_filter_input_report "$UNMATCHED_LOG" | tail -n 1)"

if [ "$FAILED" -gt 0 ]; then
  echo "$FAILED failed"
  exit 1
fi
echo "all ok"
