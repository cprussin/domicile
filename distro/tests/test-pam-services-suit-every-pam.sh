#!/usr/bin/env bash
# Tests `distro/pam`: Nix's PAM reads these files too, on a distribution other
# than NixOS, and `@include` is only in Debian's.
set -u

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

if grep -n '^@include' "$ROOT"/distro/pam/*; then
  echo "FAIL: a PAM service uses @include, which only Debian's PAM reads"
  exit 1
fi
echo "PASS: no PAM service uses @include"
