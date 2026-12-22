#!/usr/bin/env bash
# Give this job a CARGO_HOME whose config takes the workspace's dependencies
# from the Nix store.
#
#   .github/scripts/cargo-from-the-store.sh
#
# A crux job starts with an empty CARGO_HOME, so cargo cloned Smithay's fork
# from GitHub each time, and GitHub answers crux with 403 when several jobs do
# so at once. The store outlives the job, and names each download by its hash,
# so one pull request can't change what another builds.
#
# Sets CARGO_HOME for the steps after it, through $GITHUB_ENV. Tested by
# tools/testing/ci-workflows/tests/test-cargo-from-the-store.sh.
set -euo pipefail

config="$(nix build --no-link --print-out-paths .#cargo-config)"
# The runner empties its RUNNER_TEMP before each job.
home="${RUNNER_TEMP:?}/cargo-home"
mkdir -p "$home"
ln -sfn "$config" "$home/config.toml"
echo "CARGO_HOME=$home" >>"${GITHUB_ENV:?}"
