#!/usr/bin/env bash
# Tests `cargo-from-the-store.sh`, which has crux's jobs take cargo's
# dependencies from the Nix store, and that each crux job that runs cargo runs
# it first. A job's CARGO_HOME starts empty, and GitHub refused its clones.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
SCRIPT="$ROOT/.github/scripts/cargo-from-the-store.sh"
[ -x "$SCRIPT" ] || { echo "no $SCRIPT" >&2; exit 1; }

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$WORK/bin" "$WORK/temp"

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

echo "the script"
# Stands in for nix: the config it "builds", or a failed build.
cat >"$WORK/bin/nix" <<'NIX'
#!/usr/bin/env bash
[ "$*" = "build --no-link --print-out-paths .#cargo-config" ] || {
  echo "unexpected: nix $*" >&2
  exit 1
}
[ -z "${NIX_FAILS:-}" ] || exit 1
echo "$CONFIG"
NIX
chmod +x "$WORK/bin/nix"
echo '# from the store' >"$WORK/config.toml"
run() { # $1 the job's env file; the rest, the script's environment
  local env="$1"
  shift
  env "$@" PATH="$WORK/bin:$PATH" CONFIG="$WORK/config.toml" \
    RUNNER_TEMP="$WORK/temp" GITHUB_ENV="$env" "$SCRIPT" 2>/dev/null
}
run "$WORK/env"
expect "cargo's config is the store's" "# from the store" \
  "$(cat "$WORK/temp/cargo-home/config.toml" 2>/dev/null)"
expect "later steps use it" "CARGO_HOME=$WORK/temp/cargo-home" \
  "$(cat "$WORK/env" 2>/dev/null)"
run "$WORK/failed" NIX_FAILS=1
expect "a failed build fails the step" 1 "$?"
expect "and sets nothing" "" "$(cat "$WORK/failed" 2>/dev/null)"

echo
echo "the jobs"
# Prints "<workflow> <job> <yes|no>" for each job on crux's runners that runs
# cargo: whether the script's step comes first.
JOBS="$(awk '
  function done() {
    if (job != "" && crux && cargo) print name, job, (step && step < cargo) ? "yes" : "no"
    job = ""; crux = cargo = step = 0
  }
  FNR == 1 { done(); in_jobs = 0; name = FILENAME; sub(/.*\//, "", name) }
  /^[^ #]/ { in_jobs = /^jobs:/ }
  /^ *#/ { next }
  in_jobs && /^  [a-zA-Z0-9_-]+:/ { done(); job = $1; sub(/:$/, "", job) }
  /runs-on:.*crux/ { crux = 1 }
  /cargo-from-the-store\.sh/ { if (!step) step = FNR }
  /cargo (build|test|run)|test:engine|check-the-packaged-release\.sh/ { if (!cargo) cargo = FNR }
  END { done() }
' "$ROOT"/.github/workflows/*.yml)"
[ -n "$JOBS" ] || expect "crux jobs that run cargo were found" "some" "none"
while read -r workflow job first; do
  expect "$workflow's \`$job\` takes them from the store first" yes "$first"
done <<<"$JOBS"

echo
[ "$FAILED" -eq 0 ] && echo "all ok"
exit "$FAILED"
