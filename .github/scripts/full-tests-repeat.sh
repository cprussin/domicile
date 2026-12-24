#!/usr/bin/env bash
# Repeats the result `Full tests` already has on a commit, waiting for it when
# it is still running.
#
#   .github/scripts/full-tests-repeat.sh <sha>
#
# GitHub starts a run for each label added, and takes a required check from the
# newest run only. So the run a later label starts must answer for the one that
# tested.
#
# Reads GITHUB_REPOSITORY, GITHUB_RUN_ID and GH_TOKEN. POLL is the seconds
# between looks.
set -euo pipefail

[ "$#" -eq 1 ] || {
  echo "usage: full-tests-repeat.sh <sha>" >&2
  exit 2
}
sha=$1
repo="repos/$GITHUB_REPOSITORY"

while :; do
  # Older runs only: two labels added at once would wait for each other.
  runs=$(gh api "$repo/actions/workflows/nix-build.yml/runs?head_sha=$sha&event=pull_request&per_page=100" \
    --jq ".workflow_runs | map(select(.id < $GITHUB_RUN_ID)) | sort_by(-.id)[].id")
  result=""
  for run in $runs; do
    result=$(gh api "$repo/actions/runs/$run/jobs" \
      --jq '.jobs[] | select(.name == "Full tests") | .conclusion // "running"')
    [ -z "$result" ] || break
  done
  case "$result" in
    success)
      echo "Full tests passed on $sha: https://github.com/$GITHUB_REPOSITORY/actions/runs/$run"
      exit 0
      ;;
    running) sleep "${POLL:-60}" ;;
    "")
      echo "Full tests have not run on $sha: take the \`full tests\` label off and add it again" >&2
      exit 1
      ;;
    *)
      echo "Full tests ended as \`$result\` on $sha: https://github.com/$GITHUB_REPOSITORY/actions/runs/$run" >&2
      exit 1
      ;;
  esac
done
