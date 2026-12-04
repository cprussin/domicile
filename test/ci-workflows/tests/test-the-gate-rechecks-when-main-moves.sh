#!/usr/bin/env bash
# Tests that a security gate pass never outlives the main it was judged
# against. When main moves, every open pull request into it is marked pending
# and judged again, and a verdict judged against an older main is not posted.
set -u

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
GATE="$ROOT/.github/workflows/security-gate.yml"
[ -f "$GATE" ] || { echo "no $GATE" >&2; exit 1; }

FAILED=0
ok() { printf '  ok    %s\n' "$1"; }
fail() {
  printf '  FAIL  %s\n    %s\n' "$1" "$2"
  FAILED=$((FAILED + 1))
}
# The lines of one top-level job, comments dropped.
job() {
  awk -v name="$1" '
    /^[[:space:]]*#/ { next }
    /^  [A-Za-z0-9_-]+:/ { inside = ($0 == "  " name ":") }
    inside { print }
  ' "$GATE"
}
has() { grep -qF -- "$2" <<<"$1"; }

echo "the gate rechecks when main moves"

if awk '/^on:/ { on = 1; next } /^[^ ]/ { on = 0 } on' "$GATE" |
  tr -d ' ' | tr '\n' ' ' | grep -q 'push: branches:\[main\]'; then
  ok "a push to main runs the gate"
else
  fail "a push to main runs the gate" "no 'push: branches: [main]' under on:"
fi

RECHECK="$(job recheck)"
if has "$RECHECK" "github.event_name == 'push'"; then
  ok "recheck runs only for a push"
else
  fail "recheck runs only for a push" "its if: isn't the push event"
fi
if has "$RECHECK" "state=pending" && has "$RECHECK" "context=security-gate"; then
  ok "recheck marks each open pull request pending"
else
  fail "recheck marks each open pull request pending" "no pending security-gate status"
fi
if has "$RECHECK" "gh workflow run security-gate.yml" && has "$RECHECK" "pull-request="; then
  ok "recheck judges each open pull request again"
else
  fail "recheck judges each open pull request again" "no dispatch of security-gate.yml"
fi
if has "$RECHECK" "state=open" && has "$RECHECK" "--paginate"; then
  ok "recheck reads every open pull request"
else
  fail "recheck reads every open pull request" "not every page of open pull requests"
fi

if has "$RECHECK" '-f base='; then
  fail "recheck holds every open pull request, whatever its base" "it lists only one base"
else
  ok "recheck holds every open pull request, whatever its base"
fi
if awk '/^on:/ { on = 1; next } /^[^ ]/ { on = 0 } on' "$GATE" | grep -q '^  schedule:' &&
  has "$RECHECK" "github.event_name == 'schedule'" &&
  has "$RECHECK" "context=security-gate-recheck"; then
  ok "a push to main that started no recheck is rechecked on a schedule"
else
  fail "a push to main that started no recheck is rechecked on a schedule" "no schedule, or no mark on main's tip"
fi

RUN="$(job run)"
if has "$RUN" "skip ci" && has "$RUN" "skip-checks"; then
  ok "a pull request that skips CI never passes"
else
  fail "a pull request that skips CI never passes" "run doesn't fail a skip directive"
fi
TRIGGER="$ROOT/.github/workflows/security-gate-trigger.yml"
if grep -qE '^ +types: \[.*edited' "$TRIGGER"; then
  ok "an edited title or base runs the gate"
else
  fail "an edited title or base runs the gate" "the trigger doesn't run on edited"
fi
if [ "$(grep -c 'create-github-app-token' <<<"$RECHECK")" = 1 ] &&
  [ "$(grep -n 'create-github-app-token' <<<"$RECHECK" | cut -d: -f1)" -lt "$(grep -n 'state=open' <<<"$RECHECK" | cut -d: -f1)" ]; then
  ok "recheck lists the pull requests with the app's own rate limit"
else
  fail "recheck lists the pull requests with the app's own rate limit" "no app token before the listing"
fi
if has "$RUN" '!= "$GITHUB_SHA"'; then
  ok "a run judges only against the main its rules came from"
else
  fail "a run judges only against the main its rules came from" "run doesn't compare the fetched base with GITHUB_SHA"
fi

FIND="$(job find)"
if has "$FIND" "push"; then
  fail "a push to main judges no pull request by itself" "find runs on push"
else
  ok "a push to main judges no pull request by itself"
fi

POST="$(job post)"
if has "$POST" 'needs.run.outputs.base' && has "$POST" '[ "$tip" = "$BASE" ]'; then
  ok "a verdict judged against an older main isn't posted"
else
  fail "a verdict judged against an older main isn't posted" "post doesn't compare run's base with the branch's tip"
fi
if has "$POST" "state=pending"; then
  ok "a verdict posted as main moves is put back to pending"
else
  fail "a verdict posted as main moves is put back to pending" "post doesn't recheck the tip after posting"
fi

if [ "$FAILED" -gt 0 ]; then
  echo "$FAILED failed"
  exit 1
fi
echo "all ok"
