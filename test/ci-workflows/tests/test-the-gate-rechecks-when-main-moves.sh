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
if [ "$(grep -E '^    if:' <<<"$RECHECK")" = "    if: github.event_name == 'push' || github.event_name == 'schedule'" ]; then
  ok "recheck runs for a push to main and the schedule, and nothing else"
else
  fail "recheck runs for a push to main and the schedule, and nothing else" "its if: is something else"
fi
# What recheck does is test/security/scripts/recheck.sh's, tested by
# test/security/tests/test-recheck.sh.
if has "$RECHECK" "run: test/security/scripts/recheck.sh" &&
  has "$RECHECK" "sparse-checkout: test/security/scripts/recheck.sh" &&
  has "$RECHECK" "persist-credentials: false"; then
  ok "recheck runs main's own script, and nothing else from the checkout"
else
  fail "recheck runs main's own script, and nothing else from the checkout" "not a sparse checkout of the script"
fi
if [ "$(grep -c 'create-github-app-token' <<<"$RECHECK")" = 1 ] &&
  has "$RECHECK" 'APP_TOKEN: ${{ steps.app.outputs.token }}' &&
  has "$RECHECK" 'GH_TOKEN: ${{ github.token }}'; then
  ok "recheck holds with the app's token and dispatches with GITHUB_TOKEN"
else
  fail "recheck holds with the app's token and dispatches with GITHUB_TOKEN" "its tokens aren't the app's and GITHUB_TOKEN"
fi
if awk '/^on:/ { on = 1; next } /^[^ ]/ { on = 0 } on' "$GATE" | grep -q '^  schedule:'; then
  ok "a push to main that started no recheck is rechecked on a schedule"
else
  fail "a push to main that started no recheck is rechecked on a schedule" "no schedule"
fi
# The sweep finds a pull request's run by its title.
RUN_NAME="$(grep -A1 '^run-name:' "$GATE" | tail -1)"
if has "$RUN_NAME" "inputs.pull-request" && has "$RUN_NAME" "github.event.issue.number" &&
  has "$RUN_NAME" "github.event.workflow_run.head_sha"; then
  ok "each run is named for its pull request or head"
else
  fail "each run is named for its pull request or head" "run-name doesn't name them"
fi

RUN="$(job run)"
if has "$RUN" "skip ci" && has "$RUN" "skip-checks" && has "$RUN" ".title, .body"; then
  ok "a pull request whose commits, title or body skip CI never passes"
else
  fail "a pull request whose commits, title or body skip CI never passes" "run doesn't fail a skip directive"
fi
TRIGGER="$ROOT/.github/workflows/security-gate-trigger.yml"
if grep -qE '^ +types: \[.*edited' "$TRIGGER"; then
  ok "an edited title or base runs the gate"
else
  fail "an edited title or base runs the gate" "the trigger doesn't run on edited"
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
if has "$POST" '[ "$target" = "$TARGET" ] && [ "$target" = "$DEFAULT_BRANCH" ]' &&
  has "$POST" 'branch="$DEFAULT_BRANCH"' && has "$POST" 'branches/$BRANCH'; then
  ok "a pass is checked against main's tip, however the pull request was retargeted"
else
  fail "a pass is checked against main's tip, however the pull request was retargeted" "post checks a pass against the pull request's current base"
fi
if [ "$(grep -n 'state=pending' <<<"$POST" | cut -d: -f1)" -gt "$(grep -n 'state="$STATE"' <<<"$POST" | cut -d: -f1)" ] &&
  has "$POST" '[ "$tip" != "$BASE" ]'; then
  ok "a verdict posted as main moves is put back to pending"
else
  fail "a verdict posted as main moves is put back to pending" "post doesn't recheck the tip after posting"
fi

if has "$POST" '[ "$posted" -ge 950 ]' && has "$POST" "state=failure"; then
  ok "a head near GitHub's 1000 statuses fails, so a pending always fits"
else
  fail "a head near GitHub's 1000 statuses fails, so a pending always fits" "post doesn't count the head's statuses"
fi

if has "$POST" 'group: security-gate-post-${{ needs.run.outputs.head }}' && has "$POST" "cancel-in-progress: false"; then
  ok "posts on one head run one at a time, so its count of statuses holds"
else
  fail "posts on one head run one at a time, so its count of statuses holds" "post's concurrency isn't one queue per head"
fi
if has "$POST" '?base=$BASE"' && has "$POST" "if: always() && steps.verdict.outcome == 'success'"; then
  ok "a verdict names the main it was judged on, and the pending goes back whatever the post did"
else
  fail "a verdict names the main it was judged on, and the pending goes back whatever the post did" "no base in the target or no always() put-back"
fi

if [ "$FAILED" -gt 0 ]; then
  echo "$FAILED failed"
  exit 1
fi
echo "all ok"
