#!/usr/bin/env bash
# Tests how `root-damage-report.py` counts root damage in a trace of the
# backdrop-filter check.
#
# The fixture trace is hand-written in the JSON shape `traceconv json` gives a
# `viz.quads` recording: one snapshot per draw, its passes under
# `args.snapshot.render_passes`, the root pass last.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
REPORT="$ROOT/platform/core/engine/tests/backdrop-filter-input/root-damage-report.py"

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

trace_of() {
  local f
  f="$(mktemp "$FIXTURES/XXXXXX")"
  printf '%s\n' "$1" >"$f"
  echo "$f"
}

# A 100 by 50 output, 5000 pixels. Five draws, whose root damage covers:
# - half the output, under a child pass that damaged all of it;
# - the whole output;
# - 50 pixels, 1%;
# - more than the output, clipped to the whole of it;
# - nothing, lying wholly outside the output.
# Shares 0, 0.01, 0.5, 1 and 1: 2 whole, median 0.5. Around them, a draw slice,
# a snapshot in another category and the quads object's creation, none a draw.
TRACE="$(cat <<'TRACE'
{"traceEvents": [
  {"cat": "viz", "name": "Display::DrawAndSwap", "ph": "X", "ts": 1000, "dur": 900, "pid": 7, "tid": 1},
  {"cat": "disabled-by-default-viz.quads", "name": "viz::AggregatedFrame", "ph": "N", "ts": 1001, "pid": 7, "tid": 1, "id": "0x1"},
  {"cat": "disabled-by-default-viz.quads", "name": "viz::AggregatedFrame", "ph": "O", "ts": 1002, "pid": 7, "tid": 1, "id": "0x1",
   "args": {"snapshot": {"render_passes": [
     {"output_rect": [0, 0, 100, 50], "damage_rect": [0, 0, 100, 50]},
     {"output_rect": [0, 0, 100, 50], "damage_rect": [0, 0, 50, 50]}]}}},
  {"cat": "disabled-by-default-cc.debug", "name": "cc::LayerTreeHostImpl", "ph": "O", "ts": 1003, "pid": 8, "tid": 1, "id": "0x2",
   "args": {"snapshot": {"render_passes": [
     {"output_rect": [0, 0, 100, 50], "damage_rect": [0, 0, 1, 1]}]}}},
  {"cat": "disabled-by-default-viz.quads", "name": "viz::AggregatedFrame", "ph": "O", "ts": 2002, "pid": 7, "tid": 1, "id": "0x1",
   "args": {"snapshot": {"render_passes": [
     {"output_rect": [0, 0, 100, 50], "damage_rect": [0, 0, 100, 50]}]}}},
  {"cat": "disabled-by-default-viz.quads", "name": "viz::AggregatedFrame", "ph": "O", "ts": 3002, "pid": 7, "tid": 1, "id": "0x1",
   "args": {"snapshot": {"render_passes": [
     {"output_rect": [0, 0, 100, 50], "damage_rect": [10, 10, 10, 5]}]}}},
  {"cat": "disabled-by-default-viz.quads", "name": "viz::AggregatedFrame", "ph": "O", "ts": 4002, "pid": 7, "tid": 1, "id": "0x1",
   "args": {"snapshot": {"render_passes": [
     {"output_rect": [0, 0, 100, 50], "damage_rect": [-10, -10, 200, 100]}]}}},
  {"cat": "disabled-by-default-viz.quads", "name": "viz::AggregatedFrame", "ph": "O", "ts": 5002, "pid": 7, "tid": 1, "id": "0x1",
   "args": {"snapshot": {"render_passes": [
     {"output_rect": [0, 0, 100, 50], "damage_rect": [200, 0, 10, 10]}]}}}
]}
TRACE
)"

expect "the root pass is the last, damage is clipped to the output, and only quads snapshots count" \
  "root damage: whole output on 2 of 5 draws
root damage: median 50.0% of the output" \
  "$(python3 "$REPORT" "$(trace_of "$TRACE")")"

# A trace recorded without the quads category has draw slices and nothing else.
expect "a trace with no quads snapshot says so" \
  "root damage: nothing measured" \
  "$(python3 "$REPORT" "$(trace_of '{"traceEvents": [{"cat": "viz", "name": "Display::DrawAndSwap", "ph": "X", "ts": 1000, "dur": 900, "pid": 7, "tid": 1}]}')")"

if [ "$FAILED" -gt 0 ]; then
  echo "$FAILED failed"
  exit 1
fi
echo "all ok"
