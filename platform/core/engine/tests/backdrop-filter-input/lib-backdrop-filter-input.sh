#!/usr/bin/env bash
# Summarizes a backdrop-filter input run from the shell's log.
#
# Sourced by `platform/core/engine/tests/test-backdrop-filter-input-report.sh`
# and by hand, as docs/HARDWARE-CHECKS.md#input-latency-under-backdrop-filters
# shows. The lines come from `backdrop-filter-input-shell.js`, beside it.

# "median X, p95 Y, worst Z ms over N" for one measure under one filter state.
#
# `measure` is `event` or `double rAF`, and `filters` is `on` or `off`. Says
# "nothing measured" when the log has no such line. The p95 is the nearest
# rank: the smallest value at least 95% of the values are at or under.
backdrop_filter_input_spread() {
  local measure="$1" filters="$2" log="$3"
  grep -a "backdrop-filter input: filters $filters, $measure " "$log" |
    sed -n "s/.*, $measure \([0-9.]*\) ms.*/\1/p" |
    LC_ALL=C sort -n |
    awk '
      { values[NR] = $1 }
      END {
        if (NR == 0) {
          print "nothing measured"
          exit
        }
        if (NR % 2 == 1) {
          median = values[(NR + 1) / 2]
        } else {
          median = (values[NR / 2] + values[NR / 2 + 1]) / 2
        }
        p95 = values[int((95 * NR + 99) / 100)]
        printf "median %s, p95 %s, worst %s ms over %d\n", median, p95, values[NR], NR
      }'
}

# Each measure's spread under each filter state, one line each, then how many
# EventTiming entries matched no key.
#
# `double rAF` counts every key. `event` counts only keys that took 16 ms or
# more, since EventTiming reports none sooner. An unmatched entry is a slow key
# whose `event` line is missing, so a count above 0 means the `event` spreads
# leave keys out.
backdrop_filter_input_report() {
  local log="$1" filters measure
  for filters in on off; do
    for measure in event "double rAF"; do
      printf 'filters %s, %s: %s\n' "$filters" "$measure" \
        "$(backdrop_filter_input_spread "$measure" "$filters" "$log")"
    done
  done
  printf 'unmatched keydown events: %s\n' \
    "$(grep -a -c "backdrop-filter input: unmatched keydown event " "$log")"
}
