#!/usr/bin/env bash
# Checks that endpoints.json lists exactly the endpoints that shipped desktop
# code names, with the packages naming each. Code that names a new one adds it
# here, which the security gate holds for approval.
set -u

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
want="$(bun "$ROOT/src/tree-endpoints.ts" | jq -S .)"
have="$(jq -S . "$ROOT/endpoints.json")"
if [ "$want" = "$have" ]; then
  echo "ok: endpoints.json matches the $(jq length "$ROOT/endpoints.json") endpoints in the code"
else
  echo "FAIL: endpoints.json differs from the code (< code, > file):"
  diff <(printf '%s\n' "$want") <(printf '%s\n' "$have")
  echo "Regenerate: bun test/security/src/tree-endpoints.ts > test/security/endpoints.json"
  exit 1
fi
