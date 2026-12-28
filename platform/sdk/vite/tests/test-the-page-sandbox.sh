#!/usr/bin/env bash
# Builds a shell with a hostile dependency in it, and runs it in headless
# Chromium: every way the dependency tries past its grants must be refused, and
# everything the shell's own packages were granted must work.
# DOMICILE_SANDBOX_CHROMIUM names a Chromium in place of Playwright's own.
set -euo pipefail
cd "$(dirname "$0")/.."
exec bun tests/page-sandbox/run.ts ${DOMICILE_SANDBOX_CHROMIUM:+--chromium "$DOMICILE_SANDBOX_CHROMIUM"}
