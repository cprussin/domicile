#!/usr/bin/env bash
# Checks what a shell's build and its packages' install can reach, in the box
# the real `domicile-confine` makes. See contained-builds.ts.
#
#   tools/builder/tests/e2e-a-shell-builds-in-a-box.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"

cd "$ROOT"
cargo build -p domicile-confine
cd tools/builder
DOMICILE_CONFINE="$ROOT/target/debug/domicile-confine" bun test ./tests/contained-builds.ts
