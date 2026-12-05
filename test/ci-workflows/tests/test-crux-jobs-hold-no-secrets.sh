#!/usr/bin/env bash
# Checks that no job on crux names a secret, holds a token that writes
# contents, or keeps git credentials from its checkout.
#
# Crux runs every pull request's code, and what one run leaves there the next
# run meets. So a secret there is a secret every pull request can reach. See
# platform/core/engine/docs/BUILD-MACHINE.md#secrets-stay-off-crux.
set -u

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
FAILED=0
ok() { printf '  ok    %s\n' "$1"; }
fail() {
  printf '  FAIL  %s\n    %s\n' "$1" "$2"
  FAILED=$((FAILED + 1))
}

# The benchmarks sign in to a throwaway Slack test workspace from crux, which
# is what they measure. Its cookie reaches nothing else.
ALLOWED='^benchmarks\.yml crux: secrets\.BENCH_SLACK_(WORKSPACE|COOKIE)$'

# Each self-hosted job's lines, comments out, as "<file> <job>: <line>".
crux_lines() {
  for file in "$ROOT"/.github/workflows/*.yml; do
    awk -v f="$(basename "$file")" '
      /^jobs:/ { in_jobs = 1; next }
      in_jobs && /^  [a-z][a-z-]*:[[:space:]]*$/ {
        flush(); name = $1; sub(/:$/, "", name); n = 0; crux = 0; next }
      in_jobs && name != "" {
        line = $0; sub(/[[:space:]]+#.*$/, "", line)
        if (line ~ /^[[:space:]]*#/ || line ~ /^[[:space:]]*$/) next
        if (line ~ /runs-on:.*self-hosted/) crux = 1
        lines[++n] = line }
      function flush(   i) {
        if (crux) for (i = 1; i <= n; i++) print f, name ": " lines[i] }
      END { flush() }' "$file"
  done
}

lines="$(crux_lines)"
[ -n "$lines" ] && ok "found the crux jobs" || fail "found the crux jobs" "no self-hosted job in any workflow"

secrets="$(printf '%s\n' "$lines" | grep -oE '^[^:]+: .*secrets\.[A-Za-z_]+' |
  sed -E 's/^([^:]+): .*(secrets\.[A-Za-z_]+)$/\1: \2/' |
  grep -v 'secrets\.GITHUB_TOKEN$' | grep -vE "$ALLOWED")"
[ -z "$secrets" ] && ok "no crux job reads a secret" || fail "no crux job reads a secret" "$secrets"

# An environment on a crux job is allowed: a job gets only the secrets it
# names, which the check above reads, and an environment's branch rule keeps
# the job to main (the benchmarks' `publish`).

writes="$(printf '%s\n' "$lines" | grep -E ': +contents: write')"
[ -z "$writes" ] && ok "no crux job's token writes contents" || fail "no crux job's token writes contents" "$writes"

# Every checkout on crux says persist-credentials: false.
checkouts="$(printf '%s\n' "$lines" | grep -cE 'uses: actions/checkout@')"
kept="$(printf '%s\n' "$lines" | grep -cE 'persist-credentials: false')"
[ "$checkouts" = "$kept" ] && ok "every crux checkout leaves git's credentials out ($checkouts)" ||
  fail "every crux checkout leaves git's credentials out" "$checkouts checkouts, $kept say persist-credentials: false"

# A workflow-level `contents: write` reaches any crux job that sets none.
for file in "$ROOT"/.github/workflows/*.yml; do
  printf '%s\n' "$lines" | grep -q "^$(basename "$file") " || continue
  if awk '/^permissions:/ {on=1; next} on && /^[^ ]/ {exit} on' "$file" | grep -q 'contents: write'; then
    fail "$(basename "$file") grants no contents: write to every job" "set it on the jobs off crux that need it"
  fi
done

[ "$FAILED" -eq 0 ] || { echo "$FAILED failed"; exit 1; }
