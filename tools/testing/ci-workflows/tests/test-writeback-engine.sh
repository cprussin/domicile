#!/usr/bin/env bash
# Tests `writeback-engine.sh`, which publishes the engine a pull request's run
# built and pins it on the branch, holding the publishing keys. What the run
# hands over is the pull request's data, so each file is held to its form, the
# tarball to its hash, and the branch's own code never runs.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
command -v git >/dev/null 2>&1 || { echo "  SKIP: no git"; exit 77; }

WORK="$(mktemp -d)"
trap 'rm -rf "${WORK:?}"' EXIT
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t
# The local bare remote negotiates oddly; the output stays clean without it.
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=push.negotiate GIT_CONFIG_VALUE_0=false
export DOMICILE_WRITEBACK_TOKEN=s3cret GITHUB_OUTPUT="$WORK/output"

FAILED=0
expect() { # name wanted got
  if [ "$3" = "$2" ]; then
    printf '  ok    %s\n' "$1"
  else
    printf '  FAIL  %s\n    wanted: %s\n    got:    %s\n' "$1" "$2" "$3"
    FAILED=$((FAILED + 1))
  fi
}

FILE=platform/core/engine/engine-release.nix
IDENTITY="$(printf 'ab%.0s' $(seq 32))"
PIN="$(printf 'cd%.0s' $(seq 20))"
TARBALL="domicile-engine-s${IDENTITY:0:12}-linux-x64.tar.zst"

# Main's checkout, with the publisher and the generator faked, and a branch
# whose own copies of the scripts say they ran.
git init -q --bare -b main "$WORK/remote"
git init -q -b main "$WORK/main"
repo="$WORK/main"
mkdir -p "$repo/.github/scripts" "$repo/platform/core/engine/build"
cp "$ROOT/.github/scripts/writeback-engine.sh" "$repo/.github/scripts/"
cat >"$repo/.github/scripts/engine-release-publish.sh" <<'FAKE'
#!/usr/bin/env bash
echo "$DOMICILE_ENGINE_IDENTITY $DOMICILE_ENGINE_CHROMIUM_PIN $DOMICILE_ENGINE_COMMIT $2" >"$PUBLISHED"
cat "$1/$2.sha256" >>"$PUBLISHED"
FAKE
cat >"$repo/platform/core/engine/build/update-engine-release.sh" <<'FAKE'
#!/usr/bin/env bash
[ -z "${GENERATOR_FAILS:-}" ] || exit 1
echo "pinned = $DOMICILE_ENGINE_TAG" >"$DOMICILE_ENGINE_PIN_FILE"
FAKE
chmod +x "$repo/.github/scripts/engine-release-publish.sh" \
  "$repo/platform/core/engine/build/update-engine-release.sh"
echo "pinned = 0" >"$repo/$FILE"
git -C "$repo" add -A
git -C "$repo" commit -qm main
git -C "$repo" remote add origin "$WORK/remote"
git -C "$repo" push -q origin main
git clone -q "$WORK/remote" "$WORK/author"
git -C "$WORK/author" checkout -q -b feature
for script in .github/scripts/writeback-engine.sh platform/core/engine/build/update-engine-release.sh; do
  printf '#!/bin/sh\ntouch %s/branch-code-ran\n' "$WORK" >"$WORK/author/$script"
done
git -C "$WORK/author" commit -qam "branch work"
git -C "$WORK/author" push -q origin feature
RAN="$(git -C "$WORK/author" rev-parse HEAD)"
tip() { git -C "$WORK/remote" rev-parse feature; }

# A fresh hand-over and tarball, in a directory of their own.
hand_over() {
  RUN="$(mktemp -d "$WORK/run.XXXXXX")"
  STAGE="$(mktemp -d "$WORK/stage.XXXXXX")"
  export PUBLISHED="$STAGE/published"
  echo "an engine" >"$STAGE/$TARBALL"
  echo "$IDENTITY" >"$RUN/identity"
  echo "$PIN" >"$RUN/pin"
  echo 42 >"$RUN/artifact"
  sha256sum "$STAGE/$TARBALL" | cut -d' ' -f1 >"$RUN/sha256"
}
run() { # args
  : >"$GITHUB_OUTPUT"
  (cd "$repo" && .github/scripts/writeback-engine.sh "$@" >"$WORK/said" 2>&1)
  echo $?
}
published() { if [ -e "$PUBLISHED" ]; then echo yes; else echo no; fi; }

echo "== check =="
hand_over
expect "a hand-over passes" 0 "$(run check "$RUN")"
expect "and names the tarball's artifact" "artifact=42" "$(cat "$GITHUB_OUTPUT")"
for bad in "identity ../../etc" "identity ${IDENTITY:0:12}" "pin \$(id)" "artifact 4 2" "sha256 x" "sha256 "; do
  hand_over
  printf '%s\n' "${bad#* }" >"$RUN/${bad%% *}"
  expect "'$bad' is refused" 1 "$(run check "$RUN")"
done
hand_over
printf '%s\nartifact=7\n' "$IDENTITY" >"$RUN/identity"
expect "a second line is refused" 1 "$(run check "$RUN")"
hand_over
echo >"$RUN/artifact"
echo >"$RUN/sha256"
expect "a series already published needs no tarball" "0 artifact=" \
  "$(run check "$RUN") $(cat "$GITHUB_OUTPUT")"

echo "== publish =="
hand_over
expect "the build is published" 0 "$(run publish "$RUN" "$STAGE" "$RAN")"
expect "as the run's series, pin and commit, with its hash" \
  "$IDENTITY $PIN $RAN $TARBALL
$(cat "$RUN/sha256")  $TARBALL" "$(cat "$PUBLISHED")"
hand_over
echo "another engine" >"$STAGE/$TARBALL"
expect "another tarball is refused" "1 no" "$(run publish "$RUN" "$STAGE" "$RAN") $(published)"
hand_over
mv "$STAGE/$TARBALL" "$STAGE/elsewhere"
ln -s "$STAGE/elsewhere" "$STAGE/$TARBALL"
expect "a link is refused" "1 no" "$(run publish "$RUN" "$STAGE" "$RAN") $(published)"
hand_over
echo kept >"$STAGE/victim"
ln -s "$STAGE/victim" "$STAGE/$TARBALL.sha256"
expect "a link for the digest is replaced" "0 kept" \
  "$(run publish "$RUN" "$STAGE" "$RAN") $(cat "$STAGE/victim")"

echo "== pin =="
hand_over
expect "a generator that fails pushes nothing" "1 $RAN" \
  "$(GENERATOR_FAILS=1 run pin "$RUN" feature "$RAN") $(tip)"
expect "the pin is pushed" 0 "$(run pin "$RUN" feature "$RAN")"
pushed="$(tip)"
expect "and is named for the gate's stamp" "commit=$pushed" "$(cat "$GITHUB_OUTPUT")"
expect "as one commit on the run's" "$RAN" "$(git -C "$WORK/remote" rev-parse "feature^")"
expect "that changes the pin alone" "$FILE" \
  "$(git -C "$WORK/remote" diff --name-only "$RAN" feature)"
expect "to the published series" "pinned = engine-s${IDENTITY:0:12}" \
  "$(git -C "$WORK/remote" show "feature:$FILE")"
expect "main's checkout is untouched" "" "$(git -C "$repo" status --porcelain)"
expect "again, there is nothing to push" "0 $pushed " \
  "$(run pin "$RUN" feature "$pushed") $(tip) $(cat "$GITHUB_OUTPUT")"
expect "a branch that moved since is left alone" "0 $pushed" \
  "$(run pin "$RUN" feature "$RAN") $(tip)"
expect "a branch the repository releases from is refused" 1 \
  "$(run pin "$RUN" main "$RAN")"
expect "no code of the branch ran" no \
  "$(if [ -e "$WORK/branch-code-ran" ]; then echo yes; else echo no; fi)"

exit "$FAILED"
