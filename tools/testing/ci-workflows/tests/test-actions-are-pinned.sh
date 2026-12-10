#!/usr/bin/env bash
# Tests actions-are-pinned.ts, which lists every third-party Action not named
# by a commit SHA, against fixtures and this repository's workflows.
set -u

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../../.." && pwd)"
CHECK="$HERE/actions-are-pinned.ts"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

FAILED=0
expect() {
  if [ "$3" = "$2" ]; then
    printf '  ok    %s\n' "$1"
  else
    printf '  FAIL  %s\n    wanted: %s\n    got:    %s\n' "$1" "$2" "$3"
    FAILED=$((FAILED + 1))
  fi
}
check() { bun "$CHECK" "$1" 2>&1; echo "exit ${PIPESTATUS[0]}"; }
fixture() { rm -rf "$WORK/wf" && mkdir "$WORK/wf" && cat >"$WORK/wf/w.yml"; }

expect "this repository's workflows pin every Action" "exit 0" \
  "$(check "$ROOT/.github/workflows")"

fixture <<'YML'
on: push
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - uses: ./.github/actions/local
      - uses: docker://alpine@sha256:0000000000000000000000000000000000000000000000000000000000000000
      - run: echo hi
  call:
    uses: ./.github/workflows/other.yml
YML
expect "a commit, a local action and a digest-pinned image pass" "exit 0" \
  "$(check "$WORK/wf")"

fixture <<'YML'
on: push
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/cache/save@v6
      - uses: dtolnay/rust-toolchain@stable
      - uses: actions/checkout@3d3c42e5
      - uses: docker://alpine:3
  call:
    uses: someone/repo/.github/workflows/x.yml@main
YML
expect "a tag, a branch, a short SHA, an image tag and a remote workflow are listed" \
  "w.yml build.steps[0] uses actions/checkout@v7, not a commit
w.yml build.steps[1] uses actions/cache/save@v6, not a commit
w.yml build.steps[2] uses dtolnay/rust-toolchain@stable, not a commit
w.yml build.steps[3] uses actions/checkout@3d3c42e5, not a commit
w.yml build.steps[4] uses docker://alpine:3, not a commit
w.yml call uses someone/repo/.github/workflows/x.yml@main, not a commit
exit 0" "$(check "$WORK/wf")"

exit "$FAILED"
