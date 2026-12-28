#!/usr/bin/env bash
# A browser window's page, alive across `domicile load-shell` to a shell with an
# origin of its own: see guard-webview-survives-load-shell.sh, which this runs.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-webview-survives-another-shell.sh /build/chromium/src
set -u

APART=1 exec "$(dirname "$0")/guard-webview-survives-load-shell.sh" "$@"
