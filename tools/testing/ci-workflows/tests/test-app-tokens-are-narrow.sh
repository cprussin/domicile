#!/usr/bin/env bash
# Checks that each GitHub App token a workflow mints names its permissions and
# repositories, in a job whose environment limits who can read the App's key.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
CHECK="$(dirname "$0")/app-tokens-are-narrow.ts"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

FAILED=0
# What the check prints, then how it exited: a crash must not read as a pass.
check() { # dir
  bun "$CHECK" "$1"
  echo "exit $?"
}
expect() { # name wanted got
  if [ "$3" = "$2" ]; then
    printf '  ok    %s\n' "$1"
  else
    printf '  FAIL  %s\n    wanted: %s\n    got:    %s\n' "$1" "$2" "$3"
    FAILED=$((FAILED + 1))
  fi
}

expect "every App token here is" "exit 0" "$(check "$ROOT/.github/workflows")"

cat > "$WORK/wide.yml" <<'YML'
on: push
jobs:
  narrow:
    environment: publish
    steps:
      - run: "true"
      - uses: actions/create-github-app-token@v3
        with: {owner: someone, repositories: one, permission-contents: write}
  wide:
    environment: publish
    steps:
      - uses: actions/create-github-app-token@v3
        with: {owner: someone}
  anywhere:
    steps:
      - uses: actions/create-github-app-token@v3
        with: {permission-contents: write}
  sometimes:
    environment: ${{ github.ref == 'refs/heads/main' && 'publish' || '' }}
    steps:
      - uses: actions/create-github-app-token@v3
        with: {permission-contents: write}
  call:
    uses: ./.github/workflows/other.yml
YML
expect "it lists each token that isn't" \
  "wide.yml wide 0: names no permission, so it gets all the App has
wide.yml wide 0: names an owner and no repositories, so it reaches all the App does
wide.yml anywhere 0: not in a named environment
wide.yml sometimes 0: not in a named environment
exit 0" \
  "$(check "$WORK")"

exit "$FAILED"
