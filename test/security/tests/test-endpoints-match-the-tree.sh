#!/usr/bin/env bash
# Checks that endpoints.json lists exactly the endpoints that shipped desktop
# code names, with the packages naming each, and says why for every one. Code
# that names a new one adds it here, which the security gate holds for
# approval.
set -u

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
want="$(bun "$ROOT/src/tree-endpoints.ts" | jq -S .)"
have="$(jq -S . "$ROOT/endpoints.json")"
failed=0
if [ "$want" != "$have" ]; then
  echo "FAIL: endpoints.json differs from the code (< code, > file):"
  diff <(printf '%s\n' "$want") <(printf '%s\n' "$have")
  echo "Regenerate: bun test/security/src/tree-endpoints.ts > endpoints.json.new && mv endpoints.json.new test/security/endpoints.json"
  failed=1
fi
unexplained="$(jq -r 'to_entries[] | select(.value.why | test("^\\s*$")) | .key' "$ROOT/endpoints.json")"
if [ -n "$unexplained" ]; then
  echo "FAIL: say in endpoints.json why each of these is reached and what it carries:"
  printf '  %s\n' $unexplained
  failed=1
fi
[ "$failed" = 0 ] && echo "ok: endpoints.json matches and explains the $(jq length "$ROOT/endpoints.json") endpoints in the code"
exit "$failed"
