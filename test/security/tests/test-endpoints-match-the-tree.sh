#!/usr/bin/env bash
# Checks that the network policy (platform/core/network-policy/endpoints.json)
# lists exactly the endpoints that shipped desktop code names, with the
# packages naming each, and gives every one a kind and a reason. Code that
# names a new one adds it there, which the security gate holds for approval.
set -u

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
POLICY="$ROOT/../../platform/core/network-policy/endpoints.json"
want="$(bun "$ROOT/src/tree-endpoints.ts" | jq -S .)"
have="$(jq -S . "$POLICY")"
failed=0
if [ "$want" != "$have" ]; then
  echo "FAIL: the network policy differs from the code (< code, > file):"
  diff <(printf '%s\n' "$want") <(printf '%s\n' "$have")
  echo "Regenerate: bun test/security/src/tree-endpoints.ts > endpoints.json.new && mv endpoints.json.new platform/core/network-policy/endpoints.json"
  failed=1
fi
# Fixed-host entries carry one kind and why; any-host entries one per file.
uses='[to_entries[] | if .value.files then .key as $e | .value.files | to_entries[] | {name: "\($e) in \(.key)", kind: .value.kind, why: .value.why, anyhost: true} else {name: .key, kind: .value.kind, why: .value.why, anyhost: false} end]'
unexplained="$(jq -r "$uses"' | .[] | select((.why | test("^\\s*$")) or .kind == "") | .name' "$POLICY")"
if [ -n "$unexplained" ]; then
  echo "FAIL: give each of these a kind (fetched, opened, not-fetched or build-only) and say why it is reached and what it carries:"
  printf '%s\n' "$unexplained" | sed 's/^/  /'
  failed=1
fi
# A fetched entry is what the run-time choke point allows, so it has to name its
# host: one built at run time would let the desktop reach anywhere.
wildcard="$(jq -r "$uses"' | .[] | select(.anyhost and .kind == "fetched") | .name' "$POLICY")"
if [ -n "$wildcard" ]; then
  echo "FAIL: a fetched entry must name its host; these build it at run time:"
  printf '%s\n' "$wildcard" | sed 's/^/  /'
  failed=1
fi
[ "$failed" = 0 ] && echo "ok: the network policy matches and explains the $(jq length "$POLICY") endpoints in the code"
exit "$failed"
