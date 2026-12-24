#!/usr/bin/env bash
# Tests that `full-tests-repeat.sh` answers what `Full tests` answered on the
# commit, waits while it runs, and passes nothing that was not tested.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir "$WORK/bin"

# `gh api <path> --jq <filter>`, answering from files named for the runs.
cat >"$WORK/bin/gh" <<'GH'
#!/usr/bin/env bash
case "$2" in
  */runs\?head_sha=abc\&*) file="$WORK/runs" ;;
  */jobs)
    run=${2%/jobs}
    run=${run##*/}
    file="$WORK/jobs-$run"
    # A second file is what the run answers the next time.
    [ ! -e "$file.next" ] || trap 'mv "$file.next" "$file"' EXIT
    ;;
  *) echo "unexpected: $2" >&2; exit 1 ;;
esac
jq -r "$4" "$file"
GH
chmod +x "$WORK/bin/gh"

FAILED=0
runs() {
  rm -f "$WORK"/jobs-*
  local ids="" id
  for id in "$@"; do ids="$ids,{\"id\":$id}"; done
  echo "{\"workflow_runs\":[${ids#,}]}" >"$WORK/runs"
}
job() { # <file> <name> <conclusion, as JSON>
  echo "{\"jobs\":[{\"name\":\"$2\",\"conclusion\":$3}]}" >"$WORK/jobs-$1"
}
expect() { # <what> <exit status>
  local got=0
  WORK="$WORK" PATH="$WORK/bin:$PATH" POLL=0 GITHUB_RUN_ID=50 GITHUB_REPOSITORY=o/r \
    timeout 20 "$ROOT/.github/scripts/full-tests-repeat.sh" abc >"$WORK/out" 2>&1 || got=$?
  if [ "$got" = "$2" ]; then
    echo "  ok    $1"
  else
    echo "  FAIL  $1: exit $got"
    sed 's/^/          /' "$WORK/out"
    FAILED=1
  fi
}

runs 10 20
job 10 "Full tests" '"success"'
job 20 "the skipped job's expression" '"skipped"'
expect "a pass before a skipped run still counts" 0

runs 10 20
job 10 "Full tests" '"success"'
job 20 "Full tests" '"failure"'
expect "a failure after a pass counts" 1

runs 10
job 10 "Full tests" '"cancelled"'
expect "a canceled run is no pass" 1

runs 10
job 10 "Full tests" null
job 10.next "Full tests" '"success"'
expect "it waits for a run that is testing" 0

runs 10
job 10 "Full tests" null
job 10.next "Full tests" '"failure"'
expect "and answers its failure" 1

runs 60
job 60 "Full tests" '"success"'
expect "it does not count a run newer than its own" 1

runs
expect "nothing tested is no pass" 1

exit "$FAILED"
